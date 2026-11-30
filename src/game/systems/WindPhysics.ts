import { BoatSpec, PointOfSail } from '../types';
import { normalizeAngleRad, shortestAngleDiffRad } from './CameraSystem';

export const KMH_PER_KNOT = 1.852;

export function kmhToKnots(kmh: number): number {
  return kmh / KMH_PER_KNOT;
}

export function knotsToKmh(knots: number): number {
  return knots * KMH_PER_KNOT;
}

export interface RelativeWindInfo {
  /** 0° = dead into wind (vent debout), 90° = beam reach (travers), 180° = dead downwind */
  angleFromBowDeg: number;
  angleFromBowRad: number;
  /** Signed angle from bow (-PI..PI) toward wind blow direction for sail boom side */
  signedBlowDiffRad: number;
  pointOfSail: PointOfSail;
  pointOfSailLabel: string;
  optimalTrimPct: number;
}

export const POINT_OF_SAIL_LABELS: Record<PointOfSail, string> = {
  vent_debout: 'Vent debout (zone morte)',
  pres: 'Au près',
  travers: 'Travers',
  largue: 'Largue',
  vent_arriere: 'Vent arrière',
};

/**
 * Computes relative wind angle against boat bow.
 * Remember: windDirRad is the direction wind blows TOWARDS.
 * Therefore wind comes FROM normalizeAngleRad(windDirRad + Math.PI).
 */
export function computeRelativeWind(boatHeadingRad: number, windDirRad: number): RelativeWindInfo {
  const windFromRad = normalizeAngleRad(windDirRad + Math.PI);
  const diffFromBow = shortestAngleDiffRad(boatHeadingRad, windFromRad);
  const angleFromBowRad = Math.abs(diffFromBow);
  const angleFromBowDeg = (angleFromBowRad * 180) / Math.PI;
  const signedBlowDiffRad = shortestAngleDiffRad(boatHeadingRad, windDirRad);

  let pointOfSail: PointOfSail = 'travers';
  let optimalTrimPct = 0.6;

  if (angleFromBowDeg < 34) {
    pointOfSail = 'vent_debout';
    optimalTrimPct = 0.95;
  } else if (angleFromBowDeg < 72) {
    pointOfSail = 'pres';
    optimalTrimPct = 0.85;
  } else if (angleFromBowDeg < 115) {
    pointOfSail = 'travers';
    optimalTrimPct = 0.62;
  } else if (angleFromBowDeg < 152) {
    pointOfSail = 'largue';
    optimalTrimPct = 0.38;
  } else {
    pointOfSail = 'vent_arriere';
    optimalTrimPct = 0.2;
  }

  return {
    angleFromBowDeg,
    angleFromBowRad,
    signedBlowDiffRad,
    pointOfSail,
    pointOfSailLabel: POINT_OF_SAIL_LABELS[pointOfSail],
    optimalTrimPct,
  };
}

export function computeWindLeewayDrift(
  spec: BoatSpec,
  windSpeedKmh: number,
  windDirRad: number,
  boatHeadingRad: number,
  sailAreaPct = 1.0
): { driftVx: number; driftVy: number; beamWindFactor: number } {
  // Beam exposure to wind blows hull slightly leeward
  const beamWindFactor = Math.abs(Math.sin(shortestAngleDiffRad(boatHeadingRad, windDirRad)));
  const sailExtra = spec.propulsion === 'sail' ? 0.8 + sailAreaPct * 0.55 : 0.75;
  const massDamping = Math.max(0.55, Math.min(1.25, 1600 / Math.max(600, spec.massKg)));
  const windPush = (windSpeedKmh / 34) * 3.8 * spec.windageFactor * sailExtra * massDamping * (0.45 + 0.55 * beamWindFactor);

  return {
    driftVx: Math.sin(windDirRad) * windPush,
    driftVy: -Math.cos(windDirRad) * windPush,
    beamWindFactor,
  };
}
