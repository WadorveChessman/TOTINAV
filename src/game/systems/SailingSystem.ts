import { BoatNavState, BoatSpec, WeatherState } from '../types';
import { ContinuousWaveEffects } from './WavePhysics';
import { computeRelativeWind, kmhToKnots } from './WindPhysics';

export interface SailStepResult {
  targetSpeedKnots: number;
  sailEfficiencyPct: number;
  heelTorqueFromSailRad: number;
  isTacking: boolean;
}

/**
 * Polar efficiency factor by relative angle from bow (0° = dead into wind, 180° = downwind).
 */
export function computePolarPointOfSailFactor(angleFromBowDeg: number, spec: BoatSpec): number {
  const isCat = spec.hullCount === 2;
  const isVoilier2 = spec.id === 'voilier_plaisance';
  const isSport = spec.id === 'voilier_sportif';

  if (angleFromBowDeg < 34) {
    // Dead into the wind (no-go zone): zero wind drive!
    return 0.0;
  }
  if (angleFromBowDeg < 50) {
    // Tight close-hauled (près serré)
    return isVoilier2 ? 0.72 : isSport ? 0.64 : isCat ? 0.58 : 0.5;
  }
  if (angleFromBowDeg < 75) {
    // Close-hauled / close reach (au près)
    return isVoilier2 ? 0.92 : isSport ? 0.84 : isCat ? 0.82 : 0.74;
  }
  if (angleFromBowDeg < 115) {
    // Beam reach (travers) — fastest for most modern hulls!
    return isVoilier2 ? 1.12 : isCat ? 1.14 : 1.08;
  }
  if (angleFromBowDeg < 152) {
    // Broad reach (largue / trois-quarts arrière) — peak speed for catamarans & Voilier 2
    return isVoilier2 ? 1.2 : isCat ? 1.22 : 1.05;
  }
  // Dead downwind (vent arrière)
  return isVoilier2 ? 1.02 : isCat ? 0.86 : 0.82;
}

/**
 * Computes realistic sailing propulsion:
 * - Wind speed in knots & point of sail polar efficiency
 * - Captain's sail trim (`sailTrimPct`) matched against optimal angle
 * - Sail reefing (`sailAreaPct`: 0.4..1.0) to prevent overpower & capsizing in strong wind
 * - Tacking carry-over momentum when crossing the wind
 */
export function stepSailPropulsion(
  state: BoatNavState,
  spec: BoatSpec,
  weather: WeatherState,
  waveEffects: ContinuousWaveEffects,
  overloadPenalty: number,
  dt: number
): SailStepResult {
  const isVoilier2 = spec.id === 'voilier_plaisance';
  const rel = computeRelativeWind(state.headingRad, weather.windDirRad);
  state.pointOfSail = rel.pointOfSail;
  state.relativeWindDeg = Math.round(rel.angleFromBowDeg);

  // Initialize sail trim & reefing defaults if undefined
  if (state.sailTrimPct === undefined) {
    state.sailTrimPct = rel.optimalTrimPct;
  }
  if (state.sailAreaPct === undefined) {
    state.sailAreaPct = 1.0;
  }

  const sailTrim = Math.max(0, Math.min(1, state.sailTrimPct));
  const sailArea = Math.max(0.35, Math.min(1, state.sailAreaPct));

  // Polar point-of-sail speed factor
  const polarFactor = computePolarPointOfSailFactor(rel.angleFromBowDeg, spec);

  // Trim alignment efficiency: best when captain matches sheet trim to point of sail
  const trimDiff = Math.abs(sailTrim - rel.optimalTrimPct);
  const trimMatch = isVoilier2
    ? rel.pointOfSail === 'vent_debout'
      ? 0.18
      : Math.max(0.42, 1.08 - trimDiff * 1.02)
    : rel.pointOfSail === 'vent_debout'
      ? 0.15
      : Math.max(0.35, 1.05 - trimDiff * 0.82);

  // Wind speed response in knots
  const windKnots = kmhToKnots(weather.windSpeedKmh);
  let windPowerFactor = 0;
  if (isVoilier2) {
    if (windKnots < 2) {
      windPowerFactor = windKnots * 0.08;
    } else if (windKnots <= 7.5) {
      // Vent faible (3..5 nds)
      windPowerFactor = 0.15 + ((windKnots - 2) / 5.5) * 0.2;
    } else if (windKnots <= 14.5) {
      // Vent modéré à soutenu (6..11 nds)
      windPowerFactor = 0.35 + ((windKnots - 7.5) / 7) * 0.26;
    } else if (windKnots <= 21) {
      // Vent favorable soutenu / optimal (10..15 nds)
      windPowerFactor = 0.61 + ((windKnots - 14.5) / 6.5) * 0.26;
    } else {
      // Vents forts : rendement plafonné, la réduction de voilure stabilise le navire
      windPowerFactor = 0.87 + Math.min(0.11, (windKnots - 21) * 0.015);
    }
  } else if (windKnots < 2) {
    windPowerFactor = windKnots * 0.12;
  } else if (windKnots <= 18) {
    windPowerFactor = 0.25 + (windKnots / 18) * 0.85;
  } else {
    // Diminishing returns above 18 nds + penalty if fully canvassed (> 24 nds)
    const excess = windKnots - 18;
    windPowerFactor = 1.1 + Math.min(0.28, excess * 0.025);
  }

  // Reefing scales sail drive smoothly (at 50% reef, ~62% drive but much less heeling!)
  const areaDriveFactor = 0.22 + sailArea * 0.78;

  // Hull condition impact on hydrodynamic glide for Voilier 2
  const hullFactor = isVoilier2
    ? 0.68 + 0.32 * (Math.max(0, Math.min(100, state.hullIntegrity)) / 100)
    : 1.0;

  // Tacking detection: crossing through wind eye with residual forward momentum
  const currentStw = state.speedThroughWaterKnots ?? state.speedKnots;
  const tackAngThreshold = isVoilier2 ? 0.16 : 0.25;
  const tackSpeedThreshold = isVoilier2 ? 1.4 : 1.8;
  const isTacking =
    rel.pointOfSail === 'vent_debout' &&
    Math.abs(state.angularVel) > tackAngThreshold &&
    currentStw > tackSpeedThreshold;
  state.isTacking = isTacking;

  const combinedEff = polarFactor * trimMatch * areaDriveFactor;
  state.sailEfficiencyPct = Math.round(Math.max(0, Math.min(125, combinedEff * 100)));

  const usableCap = Math.min(spec.maxSpeedKnots, waveEffects.usableMaxSpeedKnots);
  let targetSpeedKnots =
    usableCap * combinedEff * windPowerFactor * overloadPenalty * hullFactor * waveEffects.speedMultiplier;

  if (isVoilier2) {
    // Preserve realistic hull speed cap so Voilier 2 never exceeds its design envelope
    targetSpeedKnots = Math.min(spec.maxSpeedKnots, Math.min(usableCap * 1.04, targetSpeedKnots));
  }

  // If dead into the wind and NOT carrying tack momentum, boat stalls / backs gently
  if (rel.pointOfSail === 'vent_debout') {
    if (isVoilier2) {
      targetSpeedKnots = isTacking ? Math.max(2.2, currentStw * 0.78) : -0.25;
    } else {
      targetSpeedKnots = isTacking ? Math.max(1.2, currentStw * 0.55) : -0.4;
    }
  }

  // Sail heel torque: strong close/beam winds heel monohulls more than catamarans,
  // and reefing (`sailArea`) + easing sheet (`1 - sailTrim`) dramatically reduces heeling!
  const leewardSign = rel.signedBlowDiffRad >= 0 ? 1 : -1;
  const hullRightingDivisor = spec.hullCount === 2 ? 1.85 : 0.85 + spec.stabilityRating * 0.5;
  const lateralWindComponent = Math.sin(rel.angleFromBowRad);
  const overpowerRatio = Math.max(0, (windKnots - 11) / 18);
  const heelTorqueFromSailRad =
    leewardSign *
    overpowerRatio *
    lateralWindComponent *
    sailArea *
    (0.45 + sailTrim * 0.55) *
    (0.32 / hullRightingDivisor);

  // Visual boom angle swings leeward and reflects sheet trim
  const maxBoomSwing = 0.22 + (1 - sailTrim) * 0.98;
  const desiredBoom = rel.pointOfSail === 'vent_debout'
    ? Math.sin(performance.now() * 0.012) * 0.14 // luffing / faseyement into the wind
    : leewardSign * Math.min(maxBoomSwing, Math.max(0.18, (rel.angleFromBowDeg / 180) * 1.15));
  state.sailAngleRad += (desiredBoom - state.sailAngleRad) * Math.min(1, dt * 3.4);

  return {
    targetSpeedKnots,
    sailEfficiencyPct: state.sailEfficiencyPct,
    heelTorqueFromSailRad,
    isTacking,
  };
}
