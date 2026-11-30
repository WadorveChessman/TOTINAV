import { BoatNavState, BoatSpec } from '../types';

export interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  age: number;
  maxAge: number;
  kind: 'foam' | 'bow';
}

export class WakeSystem {
  public particles: WakeParticle[] = [];
  private emitTimer = 0;

  public update(dt: number, boat: BoatNavState, spec: BoatSpec): void {
    const waterSpeed = boat.speedThroughWaterKnots ?? boat.speedKnots;
    const rpmBoost = spec.propulsion === 'motor' ? ((boat.rpmPct ?? 0) / 100) * 0.8 : 0.25;

    if (!boat.grounded && !boat.sunk && (waterSpeed > 1.0 || rpmBoost > 0.35)) {
      this.emitTimer += dt * (4 + waterSpeed * 1.15 + rpmBoost * 8);
      while (this.emitTimer >= 1 && this.particles.length < 220) {
        this.emitTimer -= 1;
        const sin = Math.sin(boat.headingRad);
        const cos = Math.cos(boat.headingRad);

        // Stern wake foam (twin streams for dual engines or twin-hull catamaran!)
        const offsets =
          spec.engineCount >= 2 || spec.hullCount === 2
            ? [-spec.widthPx * 0.28, spec.widthPx * 0.28]
            : [0];

        for (const ox of offsets) {
          const sternX = boat.x - sin * (spec.lengthPx * 0.48) + cos * ox;
          const sternY = boat.y + cos * (spec.lengthPx * 0.48) + sin * ox;
          const spread = (Math.random() - 0.5) * spec.widthPx * 0.28;
          this.particles.push({
            x: sternX + cos * spread,
            y: sternY + sin * spread,
            vx: -sin * (7 + waterSpeed * 0.35) + (Math.random() - 0.5) * 6,
            vy: cos * (7 + waterSpeed * 0.35) + (Math.random() - 0.5) * 6,
            radius: 3.0 + (spec.widthPx / 24) * 2.2 + rpmBoost * 1.4,
            alpha: Math.min(0.7, 0.22 + waterSpeed * 0.02 + rpmBoost * 0.18),
            age: 0,
            maxAge: 1.3 + Math.random() * 0.8,
            kind: 'foam',
          });
        }

        // Bow V-spray when moving briskly through water
        if (waterSpeed > 5.5) {
          const side = Math.random() > 0.5 ? 1 : -1;
          const bowX = boat.x + sin * (spec.lengthPx * 0.36);
          const bowY = boat.y - cos * (spec.lengthPx * 0.36);
          this.particles.push({
            x: bowX + cos * side * (spec.widthPx * 0.28),
            y: bowY + sin * side * (spec.widthPx * 0.28),
            vx: cos * side * (10 + waterSpeed * 0.6),
            vy: sin * side * (10 + waterSpeed * 0.6),
            radius: 2.2,
            alpha: Math.min(0.65, 0.35 + waterSpeed * 0.012),
            age: 0,
            maxAge: 0.65,
            kind: 'bow',
          });
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.radius += dt * (p.kind === 'foam' ? 5.2 : 3.0);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const t = p.age / p.maxAge;
      const a = p.alpha * (1 - t);
      ctx.fillStyle = `rgba(236, 254, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
