import { SEA_CURRENTS, UNITS_PER_NM } from '../data/ports';
import { BoatNavState, BoatSpec, WeatherState } from '../types';
import { normalizeAngleRad, shortestAngleDiffRad } from './CameraSystem';

export interface NavControlInput {
  accelerate: boolean;
  brake: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  specialBrake: boolean;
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
}

export function computeSailEfficiency(boatHeadingRad: number, windDirRad: number): number {
  // windDirRad = direction wind blows TOWARDS.
  // Relative angle between boat heading and wind blow vector:
  // 0 = dead downwind (running) -> ~0.82 efficiency
  // PI/2 = beam reach (vent de travers) -> 1.08 optimal efficiency!
  // PI = dead into the wind (vent debout / "no-go zone") -> 0.18 minimal headway!
  const rel = Math.abs(shortestAngleDiffRad(boatHeadingRad, windDirRad));
  if (rel > Math.PI * 0.82) {
    // Dead into the wind: sailboat stalls unless tacking
    return 0.16;
  }
  if (rel >= Math.PI * 0.35 && rel <= Math.PI * 0.72) {
    // Beam/broad reach: fastest point of sail!
    return 1.12;
  }
  if (rel < Math.PI * 0.35) {
    // Downwind running
    return 0.85;
  }
  // Close-hauled
  return 0.65;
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
    return;
  }

  const { spec } = ctx;
  const maxAllowedWeight = Math.max(1, spec.maxCargoKg + spec.maxPassengers * 72);
  const actualWeight = ctx.cargoWeightKg + ctx.passengerCount * 72;
  const loadRatio = actualWeight / maxAllowedWeight; // >1 means overloaded!
  const overloadPenalty = loadRatio > 1 ? Math.max(0.55, 1 - (loadRatio - 1) * 0.65) : 1 - loadRatio * 0.15;

  // Throttle control (progressive, realistic inertia)
  const engineBoost = 1 + ctx.engineUpgradeLevel * 0.1;
  if (input.throttleAxis !== undefined && Math.abs(input.throttleAxis) > 0.05) {
    state.throttle += (input.throttleAxis - state.throttle) * Math.min(1, dt * 3.5);
  } else {
    if (input.accelerate) {
      state.throttle = Math.min(1, state.throttle + dt * 0.85);
    } else if (input.brake) {
      state.throttle = Math.max(-0.35, state.throttle - dt * 1.1);
    } else if (input.specialBrake) {
      state.throttle *= Math.exp(-3.5 * dt);
    } else {
      // Throttle coasts gently down if no input? No—real boats hold throttle lever or ease gently; let's ease gently so keyboard release slows gradually with water inertia
      state.throttle *= Math.exp(-0.45 * dt);
    }
  }

  // Fuel & engine check for motorized vessels
  let effectivePower = state.throttle;
  if (spec.propulsion === 'motor') {
    if (state.fuelL <= 0) {
      state.fuelL = 0;
      effectivePower = 0;
      state.engineStalled = true;
    } else if (state.engineStalled) {
      effectivePower = 0;
    } else {
      // Fuel consumption proportional to throttle & load
      const burnPerSec = (spec.fuelBurnLPerMin / 60) * (0.15 + Math.abs(state.throttle) * 0.85) * (1 + loadRatio * 0.25);
      state.fuelL = Math.max(0, state.fuelL - burnPerSec * dt);

      // Engine wear / overheat risk when pushing full throttle in storms with damaged engine
      if (Math.abs(state.throttle) > 0.9 && weather.seaState === 'tempete') {
        const wearRate = ctx.hasExtincteur ? 0.25 : 0.55;
        state.engineHealth = Math.max(0, state.engineHealth - wearRate * dt);
        if (state.engineHealth < 15 && Math.random() < 0.08 * dt) {
          state.engineStalled = true;
          state.lastImpactMsg = 'Panne moteur due à la surcharge en tempête !';
        }
      }
      // Damaged engine reduces top power
      effectivePower *= 0.45 + 0.55 * (state.engineHealth / 100);
    }
  }

  // Sailboat aerodynamics vs Motor propulsion
  let targetSpeedKnots = 0;
  if (spec.propulsion === 'sail') {
    const sailEff = computeSailEfficiency(state.headingRad, weather.windDirRad);
    const windBonus = Math.min(1.35, Math.max(0.35, weather.windSpeedKmh / 24));
    const sailTrim = Math.max(0, state.throttle); // throttle controls sail sheet / trim!
    targetSpeedKnots = spec.maxSpeedKnots * sailEff * windBonus * (0.25 + 0.75 * sailTrim) * overloadPenalty;

    // Animate boom / sail angle smoothly toward leeward side of wind
    const relWind = shortestAngleDiffRad(state.headingRad, weather.windDirRad);
    const desiredBoom = Math.max(-1.15, Math.min(1.15, relWind * 0.55));
    state.sailAngleRad += (desiredBoom - state.sailAngleRad) * Math.min(1, dt * 3.0);
  } else {
    targetSpeedKnots = spec.maxSpeedKnots * engineBoost * effectivePower * overloadPenalty;
  }

  // Rudder / steering depends on water flow over rudder & boat turn rate
  let steerInput = 0;
  if (input.steerAxis !== undefined && Math.abs(input.steerAxis) > 0.05) {
    steerInput = Math.max(-1, Math.min(1, input.steerAxis));
  } else {
    if (input.turnLeft) steerInput -= 1;
    if (input.turnRight) steerInput += 1;
  }

  const speedFlowFactor = 0.32 + 0.68 * Math.min(1, Math.abs(state.speedKnots) / Math.max(4, spec.maxSpeedKnots * 0.5));
  const heavySteerDamping = loadRatio > 1 ? 0.72 : 1.0;
  const targetAngVel = steerInput * spec.turnRateRad * speedFlowFactor * heavySteerDamping;
  state.angularVel += (targetAngVel - state.angularVel) * Math.min(1, dt * 6.0);
  state.headingRad = normalizeAngleRad(state.headingRad + state.angularVel * dt);

  // Convert target speed (knots) -> world units/sec
  // 1 knot = 1 NM/hour. For exciting playable pacing, 1 sim-second ≈ 16 real-world maritime seconds
  const SIM_TIME_SCALE = 18;
  const knotsToWorldPerSec = (UNITS_PER_NM / 3600) * SIM_TIME_SCALE;

  const forwardX = Math.sin(state.headingRad);
  const forwardY = -Math.cos(state.headingRad);

  const desiredVx = forwardX * targetSpeedKnots * knotsToWorldPerSec;
  const desiredVy = forwardY * targetSpeedKnots * knotsToWorldPerSec;

  // Acceleration vs water drag inertia
  const accelRate = (Math.abs(effectivePower) > 0.05 ? spec.acceleration * 0.55 : spec.waterDrag * 1.1) * dt;
  const blend = Math.min(1, accelRate);
  state.vx += (desiredVx - state.vx) * blend;
  state.vy += (desiredVy - state.vy) * blend;

  // Lateral keel resistance (boats slide sideways much less than forward, creating realistic drift/leeway)
  const rightX = Math.cos(state.headingRad);
  const rightY = Math.sin(state.headingRad);
  const lateralVel = state.vx * rightX + state.vy * rightY;
  const keelGrip = Math.exp(-3.4 * dt);
  state.vx -= rightX * lateralVel * (1 - keelGrip);
  state.vy -= rightY * lateralVel * (1 - keelGrip);

  // Wind leeway & sea currents
  const windPush = (weather.windSpeedKmh / 35) * (spec.propulsion === 'sail' ? 6.5 : 4.2);
  let driftVx = Math.sin(weather.windDirRad) * windPush;
  let driftVy = -Math.cos(weather.windDirRad) * windPush;

  for (const cur of SEA_CURRENTS) {
    const d = Math.hypot(state.x - cur.x, state.y - cur.y);
    if (d < cur.radius) {
      const falloff = 1 - d / cur.radius;
      const curVel = cur.speedKnots * knotsToWorldPerSec * falloff;
      driftVx += Math.sin(cur.dirRad) * curVel;
      driftVy += -Math.cos(cur.dirRad) * curVel;
    }
  }

  state.x += (state.vx + driftVx) * dt;
  state.y += (state.vy + driftVy) * dt;

  state.speedKnots = Math.hypot(state.vx, state.vy) / knotsToWorldPerSec;

  // Dynamic stability, heel/roll & capsize calculation
  const beamWindFactor = Math.abs(Math.sin(shortestAngleDiffRad(state.headingRad, weather.windDirRad)));
  const windHeel = (weather.windSpeedKmh / 60) * beamWindFactor * (1.15 - spec.stabilityRating * 0.65);
  const turnHeel = state.angularVel * (state.speedKnots / Math.max(8, spec.maxSpeedKnots)) * 0.14;
  const cargoShiftPenalty = Math.abs(state.cargoShiftOffset) * 28;
  const overloadPenaltyStab = loadRatio > 1 ? (loadRatio - 1) * 55 : 0;
  const pumpBonus = ctx.hasPump ? 10 : 0;
  const expBonus = Math.min(12, (ctx.captainLevel - 1) * 2);

  // Wave swell rolling & heave
  const swellFreq = 1.6 + weather.waveHeightM * 0.45;
  const tNow = performance.now() * 0.001;
  const ambientRoll = Math.sin(tNow * swellFreq) * (weather.waveHeightM * 0.065) * (1.15 - spec.stabilityRating * 0.5);
  state.heaveOffset = Math.sin(tNow * (swellFreq * 1.15)) * Math.min(4.5, weather.waveHeightM * 1.5);

  const targetRoll = turnHeel + windHeel * 0.3 + state.cargoShiftOffset * 0.25 + ambientRoll;
  state.rollRad += (targetRoll - state.rollRad) * Math.min(1, dt * 4.2);
  state.pitchRad *= Math.exp(-3.2 * dt);

  // Compute instantaneous stability score 0..100
  const rawStability =
    spec.stabilityRating * 95 +
    pumpBonus +
    expBonus -
    weather.waveHeightM * 11 -
    (weather.windSpeedKmh > 35 ? (weather.windSpeedKmh - 35) * 0.7 : 0) -
    Math.abs(state.rollRad) * 55 -
    cargoShiftPenalty -
    overloadPenaltyStab -
    (100 - state.hullIntegrity) * 0.25;

  state.stabilityScore = Math.max(0, Math.min(100, Math.round(rawStability)));

  // Capsize progression when stability is critically low (< 22)
  if (state.stabilityScore < 22) {
    const dangerRate = ((22 - state.stabilityScore) / 22) * 0.28;
    state.capsizeProgress = Math.min(1, state.capsizeProgress + dangerRate * dt);
    if (state.capsizeProgress >= 1) {
      state.sunk = true;
      state.lastImpactMsg = 'Le bateau a chaviré sous la violence de la mer !';
    }
  } else {
    state.capsizeProgress = Math.max(0, state.capsizeProgress - 0.14 * dt);
  }

  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 2.2);
  }
}
