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
    if (!boat.grounded && !boat.sunk && boat.speedKnots > 1.2) {
      this.emitTimer += dt * (4 + boat.speedKnots * 1.1);
      while (this.emitTimer >= 1 && this.particles.length < 180) {
        this.emitTimer -= 1;
        const sin = Math.sin(boat.headingRad);
        const cos = Math.cos(boat.headingRad);

        // Stern wake foam
        const sternX = boat.x - sin * (spec.lengthPx * 0.48);
        const sternY = boat.y + cos * (spec.lengthPx * 0.48);
        const spread = (Math.random() - 0.5) * spec.widthPx * 0.45;
        this.particles.push({
          x: sternX + cos * spread,
          y: sternY + sin * spread,
          vx: -sin * 8 + (Math.random() - 0.5) * 6,
          vy: cos * 8 + (Math.random() - 0.5) * 6,
          radius: 3.5 + (spec.widthPx / 24) * 2.5,
          alpha: Math.min(0.65, 0.25 + boat.speedKnots * 0.02),
          age: 0,
          maxAge: 1.4 + Math.random() * 0.8,
          kind: 'foam',
        });

        // Bow V-spray when moving briskly
        if (boat.speedKnots > 5.5) {
          const side = Math.random() > 0.5 ? 1 : -1;
          const bowX = boat.x + sin * (spec.lengthPx * 0.36);
          const bowY = boat.y - cos * (spec.lengthPx * 0.36);
          this.particles.push({
            x: bowX + cos * side * (spec.widthPx * 0.28),
            y: bowY + sin * side * (spec.widthPx * 0.28),
            vx: cos * side * (10 + boat.speedKnots * 0.6),
            vy: sin * side * (10 + boat.speedKnots * 0.6),
            radius: 2.2,
            alpha: 0.45,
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
      p.radius += dt * (p.kind === 'foam' ? 5.5 : 3.2);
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
