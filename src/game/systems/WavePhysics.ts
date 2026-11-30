import { BoatSpec, WeatherState } from '../types';
import { shortestAngleDiffRad } from './CameraSystem';

export interface ContinuousWaveEffects {
  speedMultiplier: number;
  usableMaxSpeedKnots: number;
  rollTorqueRad: number;
  pitchBiasRad: number;
  yawPerturbation: number;
  steeringDifficulty: number; // 0..1
  motorLoadMultiplier: number;
  beamExposure: number; // 0..1
  headOnExposure: number; // 0..1
  followingExposure: number; // 0..1
}

/**
 * Computes continuous directional wave forces based on wave height, sea state,
 * boat mass/sensitivity, and angle between boat heading and wave travel direction.
 */
export function evaluateContinuousWaveEffects(
  boatHeadingRad: number,
  currentSpeedKnots: number,
  spec: BoatSpec,
  weather: WeatherState,
  timeSec: number
): ContinuousWaveEffects {
  const waveDirRad = weather.windDirRad; // predominant waves travel roughly with wind
  const relAngle = Math.abs(shortestAngleDiffRad(boatHeadingRad, waveDirRad));
  // relAngle ~ PI means heading INTO incoming waves (head-on)
  // relAngle ~ PI/2 means waves striking BROADSIDE
  // relAngle ~ 0 means waves FOLLOWING from astern

  const headOnExposure = Math.max(0, -Math.cos(relAngle)); // 0..1
  const followingExposure = Math.max(0, Math.cos(relAngle)); // 0..1
  const beamExposure = Math.sin(relAngle); // 0..1

  const h = weather.waveHeightM;
  const sens = spec.waveSensitivity;

  // Head-on waves slow the vessel and pitch the bow; heavy vessels resist better
  const headOnDrag = headOnExposure * Math.max(0, h - 0.5) * 0.14 * sens;
  // Following waves slightly accelerate hull on crests but induce mild yaw wobble
  const followingBoost = followingExposure * Math.min(0.14, Math.max(0, h - 0.6) * 0.06);
  // Broadside waves add lateral resistance & slow forward progress slightly
  const broadsideDrag = beamExposure * Math.max(0, h - 0.7) * 0.08 * sens;

  const speedMultiplier = Math.max(0.45, Math.min(1.14, 1 - headOnDrag - broadsideDrag + followingBoost));

  // Rough seas limit safe/usable top speed, especially for light boats
  let roughSeaCapRatio = 1.0;
  if (weather.seaState === 'tempete') {
    roughSeaCapRatio = Math.max(0.54, 0.76 - (sens - 0.8) * 0.14);
  } else if (weather.seaState === 'mauvaise') {
    roughSeaCapRatio = Math.max(0.68, 0.86 - (sens - 0.8) * 0.1);
  } else if (weather.seaState === 'agitee') {
    roughSeaCapRatio = Math.max(0.84, 0.95 - (sens - 0.8) * 0.04);
  }
  const usableMaxSpeedKnots = spec.maxSpeedKnots * roughSeaCapRatio;

  // Broadside roll torque (alternating with wave phase + directional bias)
  const sign = shortestAngleDiffRad(boatHeadingRad, waveDirRad) >= 0 ? 1 : -1;
  const wavePhase = Math.sin(timeSec * (1.35 + h * 0.35));
  const rollTorqueRad =
    sign * beamExposure * Math.max(0, h - 0.65) * 0.095 * sens * (0.45 + 0.55 * wavePhase);

  // Pitch bias (bow rises into head waves, dips slightly in following seas)
  const pitchBiasRad =
    (headOnExposure * 0.07 - followingExposure * 0.05) * Math.min(2.8, h) * (0.6 + 0.4 * wavePhase);

  // Following & broadside waves slightly perturb steering precision
  const steeringDifficulty = Math.min(
    0.65,
    Math.max(0, h - 0.8) * 0.16 * (beamExposure * 0.8 + followingExposure * 0.55) * sens
  );
  const yawPerturbation =
    steeringDifficulty * Math.sin(timeSec * 2.1) * (0.18 + Math.min(0.25, currentSpeedKnots / 45));

  // Head-on waves strain motor propulsion & fuel economy
  const motorLoadMultiplier = 1 + headOnExposure * Math.max(0, h - 0.6) * 0.16 + beamExposure * 0.06;

  return {
    speedMultiplier,
    usableMaxSpeedKnots,
    rollTorqueRad,
    pitchBiasRad,
    yawPerturbation,
    steeringDifficulty,
    motorLoadMultiplier,
    beamExposure,
    headOnExposure,
    followingExposure,
  };
}
