import { BoatNavState, BoatSpec, WeatherState } from '../types';
import { ContinuousWaveEffects } from './WavePhysics';

export interface MotorStepResult {
  rpmPct: number;
  targetSpeedKnots: number;
  fuelBurnedL: number;
  effectivePower: number;
}

/**
 * Simulates differentiated motorboat propulsion:
 * - Gradual engine RPM spool-up/down
 * - Engine count & upgrade multipliers
 * - Weight & cargo load impact
 * - Mechanical engine health & storm overheat wear
 * - Fuel consumption proportional to power demand, engine count, load, and wave resistance
 */
export function stepMotorPropulsion(
  state: BoatNavState,
  spec: BoatSpec,
  weather: WeatherState,
  waveEffects: ContinuousWaveEffects,
  params: {
    loadRatio: number;
    overloadPenalty: number;
    engineUpgradeLevel: number;
    hasExtincteur: boolean;
  },
  dt: number
): MotorStepResult {
  const engineBoost = 1 + params.engineUpgradeLevel * 0.09;
  const prevRpm = state.rpmPct ?? Math.abs(state.throttle) * 100;

  if (state.fuelL <= 0) {
    state.fuelL = 0;
    state.engineStalled = true;
    const spunDown = Math.max(0, prevRpm - dt * 65);
    state.rpmPct = Math.round(spunDown);
    return {
      rpmPct: state.rpmPct,
      targetSpeedKnots: 0,
      fuelBurnedL: 0,
      effectivePower: 0,
    };
  }

  if (state.engineStalled) {
    const spunDown = Math.max(0, prevRpm - dt * 65);
    state.rpmPct = Math.round(spunDown);
    return {
      rpmPct: state.rpmPct,
      targetSpeedKnots: 0,
      fuelBurnedL: 0,
      effectivePower: 0,
    };
  }

  // Desired RPM responds smoothly based on throttle & engine responsiveness
  const desiredRpm = Math.min(100, Math.abs(state.throttle) * 100);
  const spoolRate = spec.engineCount >= 2 ? 4.4 : 3.2;
  const nextRpm = prevRpm + (desiredRpm - prevRpm) * Math.min(1, dt * spoolRate);
  state.rpmPct = Math.round(nextRpm);

  // Fuel consumption scales with RPM/power, engine count, cargo load, and head-wave strain
  const rpmFraction = nextRpm / 100;
  const idleFactor = 0.08;
  const powerDemand = idleFactor + Math.pow(rpmFraction, 1.35) * 0.92;
  const twinFactor = spec.engineCount >= 2 ? 1.15 : 1.0;
  const burnPerSec =
    (spec.fuelBurnLPerMin / 60) *
    powerDemand *
    twinFactor *
    (1 + params.loadRatio * 0.28) *
    waveEffects.motorLoadMultiplier;
  const fuelBurnedL = Math.min(state.fuelL, burnPerSec * dt);
  state.fuelL = Math.max(0, state.fuelL - fuelBurnedL);

  // Overheating / mechanical wear only when pushing near redline in severe storm conditions
  if (rpmFraction > 0.92 && weather.seaState === 'tempete') {
    const wearRate = params.hasExtincteur ? 0.2 : 0.48;
    state.engineHealth = Math.max(0, state.engineHealth - wearRate * dt);
    if (state.engineHealth < 12 && Math.random() < 0.06 * dt) {
      state.engineStalled = true;
      state.lastImpactMsg = 'Surchauffe moteur en tempête ! Réduisez le régime ou réparez.';
    }
  }

  // Mechanical engine health factor (healthy = 1.0, worn = slower top speed)
  const mechFactor = 0.42 + 0.58 * (state.engineHealth / 100);
  const signedRpm = state.throttle >= 0 ? rpmFraction : -rpmFraction;
  const effectivePower = signedRpm * mechFactor;

  // Target speed before sea-wave directional multiplier & rough-sea cap
  const rawMax = Math.min(spec.maxSpeedKnots * engineBoost, waveEffects.usableMaxSpeedKnots * engineBoost);
  const targetSpeedKnots = rawMax * effectivePower * params.overloadPenalty * waveEffects.speedMultiplier;

  return {
    rpmPct: state.rpmPct,
    targetSpeedKnots,
    fuelBurnedL,
    effectivePower,
  };
}
