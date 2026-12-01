import { SEA_CURRENTS, UNITS_PER_NM } from '../data/ports';
import { BoatNavState, BoatSpec, WeatherState } from '../types';
import { normalizeAngleRad, shortestAngleDiffRad } from './CameraSystem';
import { stepMotorPropulsion } from './MotorSystem';
import { computePolarPointOfSailFactor, stepSailPropulsion } from './SailingSystem';
import { evaluateContinuousWaveEffects } from './WavePhysics';
import { computeRelativeWind, computeWindLeewayDrift } from './WindPhysics';

export interface NavControlInput {
  accelerate: boolean;
  brake: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  specialBrake: boolean;
  /** Sail controls */
  trimIn?: boolean;
  trimOut?: boolean;
  reefDown?: boolean;
  reefUp?: boolean;
  /** Optional analog joystick vector in screen/camera space or direct steer/throttle */
  steerAxis?: number; // -1..1
  throttleAxis?: number; // -1..1
}

export interface PhysicsContext {
  spec: BoatSpec;
  cargoWeightKg: number;
  passengerCount: number;
  hullUpgradeLevel: number;
  engineUpgradeLevel: number;
  hasPump: boolean;
  hasExtincteur: boolean;
  captainLevel: number;
  prepStabilityBonus?: number;
  timeSec?: number;
}

export function computeSailEfficiency(
  boatHeadingRad: number,
  windDirRad: number,
  spec?: BoatSpec
): number {
  const rel = computeRelativeWind(boatHeadingRad, windDirRad);
  if (spec) {
    return computePolarPointOfSailFactor(rel.angleFromBowDeg, spec);
  }
  if (rel.angleFromBowDeg < 34) return 0.16;
  if (rel.angleFromBowDeg < 72) return 0.72;
  if (rel.angleFromBowDeg < 115) return 1.1;
  if (rel.angleFromBowDeg < 152) return 1.02;
  return 0.84;
}

export function stepBoatPhysics(
  state: BoatNavState,
  input: NavControlInput,
  weather: WeatherState,
  ctx: PhysicsContext,
  dt: number
): void {
  if (state.grounded || state.sunk) {
    state.vx *= Math.exp(-5 * dt);
    state.vy *= Math.exp(-5 * dt);
    state.speedKnots = 0;
    state.speedThroughWaterKnots = 0;
    state.speedOverGroundKnots = 0;
    state.rpmPct = 0;
    return;
  }

  const { spec } = ctx;
  const maxAllowedWeight = Math.max(1, spec.maxCargoKg + spec.maxPassengers * 72);
  const actualWeight = ctx.cargoWeightKg + ctx.passengerCount * 72;
  const loadRatio = actualWeight / maxAllowedWeight; // >1 means overloaded!
  const overloadPenalty = loadRatio > 1 ? Math.max(0.55, 1 - (loadRatio - 1) * 0.65) : 1 - loadRatio * 0.14;
  const tNow = ctx.timeSec ?? (typeof performance !== 'undefined' ? performance.now() * 0.001 : 0);

  // Mass + load inertia factor (heavier ships accelerate & decelerate more gradually)
  const totalMassKg = spec.massKg + actualWeight;
  const massInertiaFactor = Math.max(0.45, Math.min(1.25, 1500 / Math.max(600, totalMassKg)));

  // 1. Controls: Throttle (motor) OR Sail Trim + Reefing (sail)
  if (spec.propulsion === 'motor') {
    if (input.throttleAxis !== undefined && Math.abs(input.throttleAxis) > 0.05) {
      state.throttle += (input.throttleAxis - state.throttle) * Math.min(1, dt * 3.5);
    } else if (input.accelerate) {
      state.throttle = Math.min(1, state.throttle + dt * 0.85);
    } else if (input.brake) {
      state.throttle = Math.max(-0.35, state.throttle - dt * 1.1);
    } else if (input.specialBrake) {
      state.throttle *= Math.exp(-3.8 * dt);
    } else {
      // Gentle throttle coast-down so inertia carries the hull smoothly
      state.throttle *= Math.exp(-0.32 * dt);
    }
  } else {
    // Sailboat controls: sheet trim & reefing
    if (state.sailTrimPct === undefined) {
      state.sailTrimPct = computeRelativeWind(state.headingRad, weather.windDirRad).optimalTrimPct;
    }
    if (state.sailAreaPct === undefined) {
      state.sailAreaPct = 1.0;
    }

    if (input.trimIn) {
      state.sailTrimPct = Math.min(1, state.sailTrimPct + dt * 0.55);
    } else if (input.trimOut) {
      state.sailTrimPct = Math.max(0, state.sailTrimPct - dt * 0.55);
    } else if (input.accelerate) {
      // Gently assist trim toward optimal angle when captain pushes forward input
      const opt = computeRelativeWind(state.headingRad, weather.windDirRad).optimalTrimPct;
      state.sailTrimPct += (opt - state.sailTrimPct) * Math.min(1, dt * 1.6);
      state.throttle = Math.min(1, state.throttle + dt * 0.8);
    } else if (input.brake || input.specialBrake) {
      // Spill wind (choquer en grand / ralentir)
      state.sailTrimPct = Math.max(0.05, state.sailTrimPct - dt * 0.75);
      state.throttle = Math.max(0, state.throttle - dt * 1.2);
    }

    if (input.reefDown) {
      state.sailAreaPct = Math.max(0.4, state.sailAreaPct - dt * 0.55);
    } else if (input.reefUp) {
      state.sailAreaPct = Math.min(1.0, state.sailAreaPct + dt * 0.55);
    }
  }

  // 2. Continuous directional wave effects
  const currentStw = state.speedThroughWaterKnots ?? state.speedKnots;
  const waveEffects = evaluateContinuousWaveEffects(state.headingRad, currentStw, spec, weather, tNow);
  state.steeringDifficulty = Number(waveEffects.steeringDifficulty.toFixed(2));

  // 3. Differentiated Propulsion (Motor vs Sail)
  let targetSpeedKnots = 0;
  let effectivePower = 0;
  let sailHeelTorqueRad = 0;

  if (spec.propulsion === 'motor') {
    const motorRes = stepMotorPropulsion(
      state,
      spec,
      weather,
      waveEffects,
      {
        loadRatio,
        overloadPenalty,
        engineUpgradeLevel: ctx.engineUpgradeLevel,
        hasExtincteur: ctx.hasExtincteur,
      },
      dt
    );
    targetSpeedKnots = motorRes.targetSpeedKnots;
    effectivePower = motorRes.effectivePower;
  } else {
    state.rpmPct = 0;
    const sailRes = stepSailPropulsion(state, spec, weather, waveEffects, overloadPenalty, dt);
    targetSpeedKnots = sailRes.targetSpeedKnots;
    effectivePower = sailRes.sailEfficiencyPct / 100;
    sailHeelTorqueRad = sailRes.heelTorqueFromSailRad;
  }

  // 4. Rudder & Steering (affected by speed over rudder, load, and wave perturbation)
  let steerInput = 0;
  if (input.steerAxis !== undefined && Math.abs(input.steerAxis) > 0.05) {
    steerInput = Math.max(-1, Math.min(1, input.steerAxis));
  } else {
    if (input.turnLeft) steerInput -= 1;
    if (input.turnRight) steerInput += 1;
  }

  const speedFlowFactor =
    0.34 + 0.66 * Math.min(1, Math.abs(currentStw) / Math.max(4, spec.maxSpeedKnots * 0.45));
  const heavySteerDamping = loadRatio > 1 ? 0.72 : 1.0;
  const waveSteerLoss = 1 - waveEffects.steeringDifficulty * 0.35;
  const targetAngVel =
    steerInput * spec.turnRateRad * speedFlowFactor * heavySteerDamping * waveSteerLoss + waveEffects.yawPerturbation;
  state.angularVel += (targetAngVel - state.angularVel) * Math.min(1, dt * 6.0);
  state.headingRad = normalizeAngleRad(state.headingRad + state.angularVel * dt);

  // 5. Hydrodynamics: Water velocity (STW) vs Sea currents & Wind leeway (SOG)
  const SIM_TIME_SCALE = 18;
  const knotsToWorldPerSec = (UNITS_PER_NM / 3600) * SIM_TIME_SCALE;

  const forwardX = Math.sin(state.headingRad);
  const forwardY = -Math.cos(state.headingRad);

  const desiredVx = forwardX * targetSpeedKnots * knotsToWorldPerSec;
  const desiredVy = forwardY * targetSpeedKnots * knotsToWorldPerSec;

  const hasActiveDrive =
    spec.propulsion === 'motor' ? Math.abs(effectivePower) > 0.05 : Math.abs(targetSpeedKnots) > 0.6;
  const sloopResponseBoost = spec.id === 'voilier_plaisance' ? 1.24 : 1.0;
  const accelRate =
    (hasActiveDrive
      ? spec.acceleration * 0.52 * massInertiaFactor * sloopResponseBoost
      : spec.waterDrag * 0.72 * massInertiaFactor) * dt;
  const blend = Math.min(1, accelRate);
  state.vx += (desiredVx - state.vx) * blend;
  state.vy += (desiredVy - state.vy) * blend;

  // Extra hydrodynamic braking if specialBrake (Space) is pressed
  if (input.specialBrake) {
    const brakeDecay = Math.exp(-1.6 * dt);
    state.vx *= brakeDecay;
    state.vy *= brakeDecay;
  }

  // Lateral keel resistance (catamarans & keels track straighter with less sideslip)
  const rightX = Math.cos(state.headingRad);
  const rightY = Math.sin(state.headingRad);
  const lateralVel = state.vx * rightX + state.vy * rightY;
  const keelCoeff =
    spec.hullCount === 2 ? 4.4 : spec.id === 'voilier_plaisance' ? 4.2 : spec.propulsion === 'sail' ? 3.9 : 3.2;
  const keelGrip = Math.exp(-keelCoeff * dt);
  state.vx -= rightX * lateralVel * (1 - keelGrip);
  state.vy -= rightY * lateralVel * (1 - keelGrip);

  // Wind leeway + sea currents
  const windDrift = computeWindLeewayDrift(
    spec,
    weather.windSpeedKmh,
    weather.windDirRad,
    state.headingRad,
    state.sailAreaPct ?? 1.0
  );
  let driftVx = windDrift.driftVx;
  let driftVy = windDrift.driftVy;
  let currentVx = 0;
  let currentVy = 0;

  for (const cur of SEA_CURRENTS) {
    const d = Math.hypot(state.x - cur.x, state.y - cur.y);
    if (d < cur.radius) {
      const falloff = 1 - d / cur.radius;
      const curVel = cur.speedKnots * knotsToWorldPerSec * falloff;
      currentVx += Math.sin(cur.dirRad) * curVel;
      currentVy += -Math.cos(cur.dirRad) * curVel;
    }
  }
  driftVx += currentVx;
  driftVy += currentVy;

  state.x += (state.vx + driftVx) * dt;
  state.y += (state.vy + driftVy) * dt;

  // Distinguish Speed Through Water (STW) vs Speed Over Ground (SOG)
  const stwKnots = Math.hypot(state.vx, state.vy) / knotsToWorldPerSec;
  const sogKnots = Math.hypot(state.vx + driftVx, state.vy + driftVy) / knotsToWorldPerSec;
  const currentVectorAlongHeading =
    (currentVx * forwardX + currentVy * forwardY) / knotsToWorldPerSec;

  state.speedThroughWaterKnots = Number(stwKnots.toFixed(2));
  state.speedOverGroundKnots = Number(sogKnots.toFixed(2));
  state.currentAssistKnots = Number(currentVectorAlongHeading.toFixed(2));
  state.speedKnots = sogKnots;

  // 6. Roll, Pitch, Heave & Realistic Multi-Factor Stability / Capsize Physics
  const windHeel =
    (weather.windSpeedKmh / 68) * windDrift.beamWindFactor * (1.05 - spec.stabilityRating * 0.65);
  const turnHeel =
    state.angularVel * (stwKnots / Math.max(8, spec.maxSpeedKnots)) * (spec.hullCount === 2 ? 0.08 : 0.14);
  const swellFreq = 1.55 + weather.waveHeightM * 0.42;
  const ambientRoll =
    Math.sin(tNow * swellFreq) * (weather.waveHeightM * 0.048) * (1.08 - spec.stabilityRating * 0.5);
  state.heaveOffset = Math.sin(tNow * (swellFreq * 1.15)) * Math.min(4.5, weather.waveHeightM * 1.45);

  const targetRoll =
    turnHeel +
    windHeel * 0.24 +
    sailHeelTorqueRad +
    waveEffects.rollTorqueRad +
    state.cargoShiftOffset * 0.24 +
    ambientRoll;
  state.rollRad += (targetRoll - state.rollRad) * Math.min(1, dt * 4.2);
  state.pitchRad += (waveEffects.pitchBiasRad - state.pitchRad) * Math.min(1, dt * 2.8);

  // Calibrated multi-factor stability score (0..100):
  // Calm & moderate seas (<1.5m, <38 km/h) keep well-loaded intact vessels solidly stable (~55..90%)!
  const baseHullStab = 48 + spec.stabilityRating * 42 + ctx.hullUpgradeLevel * 2.5 + (ctx.prepStabilityBonus ?? 0);
  const pumpBonus = ctx.hasPump ? 8 : 0;
  const expBonus = Math.min(10, (ctx.captainLevel - 1) * 2);
  const reefingBonus =
    spec.propulsion === 'sail' && weather.windSpeedKmh > 30
      ? (1 - (state.sailAreaPct ?? 1.0)) * 18
      : 0;

  const waveHeightPenalty = Math.max(0, weather.waveHeightM - 0.8) * (10.5 * spec.waveSensitivity);
  const beamWavePenalty = waveEffects.beamExposure * Math.max(0, weather.waveHeightM - 1.1) * 9.0;
  const highWindPenalty =
    weather.windSpeedKmh > 38
      ? (weather.windSpeedKmh - 38) * (spec.propulsion === 'sail' ? 0.65 * (state.sailAreaPct ?? 1) : 0.48)
      : 0;
  const excessSpeedRoughSeaPenalty =
    weather.waveHeightM > 1.55
      ? Math.max(0, stwKnots / Math.max(8, waveEffects.usableMaxSpeedKnots) - 0.78) * 32
      : 0;
  const heelPenalty = Math.max(0, Math.abs(state.rollRad) - 0.16) * 28;
  const cargoShiftPenalty = Math.abs(state.cargoShiftOffset) * 24;
  const overloadStabPenalty =
    loadRatio > 1 ? (loadRatio - 1) * 44 : Math.max(0, loadRatio - 0.85) * 10;
  const hullDamagePenalty = (100 - state.hullIntegrity) * 0.22;

  const rawStability =
    baseHullStab +
    pumpBonus +
    expBonus +
    reefingBonus -
    waveHeightPenalty -
    beamWavePenalty -
    highWindPenalty -
    excessSpeedRoughSeaPenalty -
    heelPenalty -
    cargoShiftPenalty -
    overloadStabPenalty -
    hullDamagePenalty;

  state.stabilityScore = Math.max(0, Math.min(100, Math.round(rawStability)));

  // Progressive capsize buildup when stability < 28 (gives clear time & warnings to slow/turn/reef!)
  if (state.stabilityScore < 28) {
    const dangerRate = ((28 - state.stabilityScore) / 28) * 0.16;
    state.capsizeProgress = Math.min(1, state.capsizeProgress + dangerRate * dt);
    if (state.capsizeProgress >= 1) {
      state.sunk = true;
      // Apply realistic structural hull & engine damage upon capsize!
      const rawHullLoss =
        (42 + weather.waveHeightM * 11 + Math.min(20, stwKnots * 0.75)) / Math.max(0.75, spec.hullResistance);
      const boundedLoss = Math.max(35, Math.min(state.hullIntegrity - 8, Math.round(rawHullLoss)));
      state.hullIntegrity = Math.max(8, Math.round(state.hullIntegrity - boundedLoss));
      if (spec.propulsion === 'motor') {
        state.engineHealth = Math.max(12, Math.round(state.engineHealth - (24 + weather.waveHeightM * 7)));
      }
      state.damageFlash = 1.0;
      state.lastImpactMsg = 'Chavirement ! La coque a subi de lourds dégâts sous les déferlantes.';
    }
  } else {
    state.capsizeProgress = Math.max(0, state.capsizeProgress - 0.18 * dt);
  }

  // Capsize risk % gauge combines current capsize progress + low-stability threat
  const instRisk = state.stabilityScore < 55 ? ((55 - state.stabilityScore) / 55) * 70 : 0;
  state.capsizeRiskPct = Math.round(Math.min(100, Math.max(state.capsizeProgress * 100, instRisk)));

  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 2.2);
  }
}
