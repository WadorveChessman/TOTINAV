import { CameraMode, Vec2 } from '../types';

export function normalizeAngleRad(a: number): number {
  let res = a % (Math.PI * 2);
  if (res < 0) res += Math.PI * 2;
  return res;
}

export function shortestAngleDiffRad(from: number, to: number): number {
  let diff = normalizeAngleRad(to) - normalizeAngleRad(from);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class CameraSystem {
  public mode: CameraMode = 'FIXED_NORTH';
  public x = 1380;
  public y = 970;
  /** World-rotation applied to the viewport in radians. 0 = North Up. */
  public rotationRad = 0;
  /** Manual user rotation offset in radians (Q/E or touch buttons). */
  public manualOffsetRad = 0;
  public zoom = 1.15;

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'FIXED_NORTH') {
      this.manualOffsetRad = 0;
    }
  }

  public toggleMode(): CameraMode {
    const next: CameraMode = this.mode === 'FIXED_NORTH' ? 'FOLLOW_BOAT' : 'FIXED_NORTH';
    this.setMode(next);
    return next;
  }

  public rotateManual(deltaRad: number): void {
    this.manualOffsetRad = normalizeAngleRad(this.manualOffsetRad + deltaRad);
  }

  public resetOrientation(): void {
    this.manualOffsetRad = 0;
    if (this.mode === 'FIXED_NORTH') {
      this.rotationRad = 0;
    }
  }

  public update(boatX: number, boatY: number, boatHeadingRad: number, dt: number): void {
    // Smooth position follow
    const posFollow = 1 - Math.exp(-8 * dt);
    this.x += (boatX - this.x) * posFollow;
    this.y += (boatY - this.y) * posFollow;

    // Target camera rotation:
    // Note: in Canvas, rotating the world by -theta makes heading `theta` point UP (-Y).
    const targetRot =
      this.mode === 'FOLLOW_BOAT'
        ? -boatHeadingRad + this.manualOffsetRad
        : this.manualOffsetRad;

    const rotLerp = 1 - Math.exp(-5.5 * dt);
    const diff = shortestAngleDiffRad(this.rotationRad, targetRot);
    this.rotationRad = normalizeAngleRad(this.rotationRad + diff * rotLerp);
  }

  public applyTransform(ctx: CanvasRenderingContext2D, viewportWidth: number, viewportHeight: number): void {
    ctx.translate(viewportWidth * 0.5, viewportHeight * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.rotate(this.rotationRad);
    ctx.translate(-this.x, -this.y);
  }

  public worldToScreen(worldX: number, worldY: number, viewportWidth: number, viewportHeight: number): Vec2 {
    const dx = worldX - this.x;
    const dy = worldY - this.y;
    const cos = Math.cos(this.rotationRad);
    const sin = Math.sin(this.rotationRad);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    return {
      x: viewportWidth * 0.5 + rx * this.zoom,
      y: viewportHeight * 0.5 + ry * this.zoom,
    };
  }

  public screenToWorld(screenX: number, screenY: number, viewportWidth: number, viewportHeight: number): Vec2 {
    const sx = (screenX - viewportWidth * 0.5) / this.zoom;
    const sy = (screenY - viewportHeight * 0.5) / this.zoom;
    const cos = Math.cos(-this.rotationRad);
    const sin = Math.sin(-this.rotationRad);
    return {
      x: this.x + sx * cos - sy * sin,
      y: this.y + sx * sin + sy * cos,
    };
  }
}
