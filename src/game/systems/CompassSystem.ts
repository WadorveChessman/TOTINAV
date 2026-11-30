import { UNITS_PER_NM } from '../data/ports';
import { normalizeAngleRad } from './CameraSystem';

export function radToDeg360(rad: number): number {
  const deg = Math.round((normalizeAngleRad(rad) * 180) / Math.PI) % 360;
  return deg < 0 ? deg + 360 : deg;
}

export function getCardinalLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export function computeBearingRad(fromX: number, fromY: number, toX: number, toY: number): number {
  // 0 rad = North (-Y), clockwise positive (+X is PI/2)
  const dx = toX - fromX;
  const dy = toY - fromY;
  return normalizeAngleRad(Math.atan2(dx, -dy));
}

export function computeDistanceNm(fromX: number, fromY: number, toX: number, toY: number): number {
  return Math.hypot(toX - fromX, toY - fromY) / UNITS_PER_NM;
}
