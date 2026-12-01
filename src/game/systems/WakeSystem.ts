import { BoatNavState, BoatSpec } from '../types';

export interface WakeTrailSample {
  x: number;
  y: number;
  headingRad: number;
  halfBeam: number;
  speedRatio: number;
  age: number;
  maxAge: number;
  twinOffsets: number[];
}

export interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  age: number;
  maxAge: number;
  kind: 'foam' | 'bow' | 'prop';
}

const MAX_TRAIL_SAMPLES = 54;
const MAX_PARTICLES = 200;

export class WakeSystem {
  public particles: WakeParticle[] = [];
  public trails: WakeTrailSample[] = [];
  private emitTimer = 0;
  private lastSampleX: number | null = null;
  private lastSampleY: number | null = null;
  private lastSampleAge = 0;

  public update(dt: number, boat: BoatNavState, spec: BoatSpec): void {
    const waterSpeed = Math.max(0, boat.speedThroughWaterKnots ?? boat.speedKnots ?? 0);
    const isMotor = spec.propulsion === 'motor';
    const rpmNorm = isMotor ? Math.max(0, Math.min(1, (boat.rpmPct ?? 0) / 100)) : 0;
    const isActivelyThrusting = isMotor ? rpmNorm > 0.12 && !boat.engineStalled && boat.fuelL > 0 : false;
    const isMoving = waterSpeed > 0.35;

    // Zero fake wake when stationary & not thrusting
    const activeWake = !boat.grounded && !boat.sunk && (isMoving || isActivelyThrusting);

    // Effective speed ratio normalized around vessel capability (0..1.25)
    const refSpeed = Math.max(8, spec.maxSpeedKnots);
    const speedRatio = Math.min(1.25, waterSpeed / refSpeed);
    const decelFactor = isMotor && boat.throttle <= 0.05 && isMoving ? 0.72 : 1.0;

    if (activeWake) {
      const sin = Math.sin(boat.headingRad);
      const cos = Math.cos(boat.headingRad);
      const sternDist = spec.lengthPx * 0.47;
      const sternX = boat.x - sin * sternDist;
      const sternY = boat.y + cos * sternDist;

      // Twin streams for twin-engine motorboats or twin-hull catamarans
      const twinOffsets =
        spec.engineCount >= 2 || spec.hullCount === 2
          ? [-spec.widthPx * 0.28, spec.widthPx * 0.28]
          : [0];

      // 1. World-space continuous wake trail sampling (distance-based + time cap for smooth curves)
      this.lastSampleAge += dt;
      const distFromLast =
        this.lastSampleX === null || this.lastSampleY === null
          ? 999
          : Math.hypot(sternX - this.lastSampleX, sternY - this.lastSampleY);

      const sampleSpacing = Math.max(5.5, Math.min(12, spec.lengthPx * 0.14));
      if (distFromLast >= sampleSpacing || (isMoving && this.lastSampleAge >= 0.18)) {
        this.lastSampleX = sternX;
        this.lastSampleY = sternY;
        this.lastSampleAge = 0;

        // Trail persistence scales with speed & vessel size, softer when slowing down
        const baseLife = isMotor ? 1.35 + speedRatio * 1.45 : 1.15 + speedRatio * 1.25;
        const maxAge = Math.max(0.8, baseLife * (0.7 + 0.3 * decelFactor));

        this.trails.push({
          x: sternX,
          y: sternY,
          headingRad: boat.headingRad,
          halfBeam: spec.widthPx * 0.48,
          speedRatio: Math.max(0.08, speedRatio * decelFactor),
          age: 0,
          maxAge,
          twinOffsets,
        });

        if (this.trails.length > MAX_TRAIL_SAMPLES) {
          this.trails.shift();
        }
      }

      // 2. World-space foam, propeller wash & bow spray particles
      const emitRate =
        (isMoving ? 3.5 + waterSpeed * 1.25 : 0) + (isActivelyThrusting ? rpmNorm * 7.5 : 0);
      this.emitTimer += dt * emitRate;

      while (this.emitTimer >= 1 && this.particles.length < MAX_PARTICLES) {
        this.emitTimer -= 1;

        for (const ox of twinOffsets) {
          const px = sternX + cos * ox;
          const py = sternY + sin * ox;
          const spread = (Math.random() - 0.5) * spec.widthPx * 0.24;

          if (isActivelyThrusting && Math.random() < 0.55) {
            this.particles.push({
              x: px + cos * spread * 0.5,
              y: py + sin * spread * 0.5,
              vx: -sin * (9 + rpmNorm * 16) + (Math.random() - 0.5) * 5,
              vy: cos * (9 + rpmNorm * 16) + (Math.random() - 0.5) * 5,
              radius: 2.1 + (spec.widthPx / 28) * 1.6 + rpmNorm * 1.3,
              alpha: Math.min(0.68, 0.24 + rpmNorm * 0.32),
              age: 0,
              maxAge: 0.55 + Math.random() * 0.35,
              kind: 'prop',
            });
          } else if (isMoving) {
            this.particles.push({
              x: px + cos * spread,
              y: py + sin * spread,
              vx: -sin * (4 + waterSpeed * 0.28) + (Math.random() - 0.5) * 4.5,
              vy: cos * (4 + waterSpeed * 0.28) + (Math.random() - 0.5) * 4.5,
              radius: 2.4 + (spec.widthPx / 24) * 1.8 + speedRatio * 1.4,
              alpha: Math.min(0.55, (0.14 + speedRatio * 0.32) * decelFactor),
              age: 0,
              maxAge: 1.0 + speedRatio * 0.8 + Math.random() * 0.45,
              kind: 'foam',
            });
          }
        }

        // Bow V-spray when slicing through water briskly
        if (waterSpeed > 3.2) {
          const side = Math.random() > 0.5 ? 1 : -1;
          const bowDist = spec.lengthPx * 0.36;
          const bowX = boat.x + sin * bowDist;
          const bowY = boat.y - cos * bowDist;
          const lateral = 6 + waterSpeed * 0.72;
          const aftDrift = 2 + waterSpeed * 0.22;

          this.particles.push({
            x: bowX + cos * side * (spec.widthPx * 0.22),
            y: bowY + sin * side * (spec.widthPx * 0.22),
            vx: cos * side * lateral - sin * aftDrift,
            vy: sin * side * lateral + cos * aftDrift,
            radius: 1.5 + speedRatio * 1.1,
            alpha: Math.min(0.58, 0.18 + speedRatio * 0.34),
            age: 0,
            maxAge: 0.42 + speedRatio * 0.3,
            kind: 'bow',
          });
        }
      }
    } else {
      // Reset distance anchor cleanly when stopped so starting again creates a fresh stern wake
      this.emitTimer = 0;
      this.lastSampleX = null;
      this.lastSampleY = null;
      this.lastSampleAge = 0;
    }

    // Age & fade trail samples
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const s = this.trails[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.trails.splice(i, 1);
      }
    }

    // Age & expand particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - Math.min(0.6, dt * 1.4);
      p.vy *= 1 - Math.min(0.6, dt * 1.4);
      p.radius += dt * (p.kind === 'foam' ? 4.6 : p.kind === 'prop' ? 3.8 : 2.2);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. World-space Kelvin V-wake arms & stern foam ribbons (always aligned in world coords)
    if (this.trails.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = 1; i < this.trails.length; i++) {
        const prev = this.trails[i - 1];
        const curr = this.trails[i];

        // Skip discontinuous gaps if boat stopped and restarted
        const segDist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
        if (segDist > 55) continue;

        const lifeRatio = 1 - curr.age / curr.maxAge;
        if (lifeRatio <= 0.02) continue;

        const prevCos = Math.cos(prev.headingRad);
        const prevSin = Math.sin(prev.headingRad);
        const currCos = Math.cos(curr.headingRad);
        const currSin = Math.sin(curr.headingRad);

        // Kelvin V-arms widen progressively with age (~19 deg divergence feel)
        const prevSpread = prev.halfBeam * (0.75 + prev.age * (1.2 + prev.speedRatio * 0.95));
        const currSpread = curr.halfBeam * (0.75 + curr.age * (1.2 + curr.speedRatio * 0.95));

        const vAlpha = Math.min(0.52, lifeRatio * lifeRatio * (0.16 + curr.speedRatio * 0.34));
        ctx.strokeStyle = `rgba(224, 247, 255, ${vAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (2.2 + curr.speedRatio * 2.6) * (0.45 + lifeRatio * 0.55));

        // Port & Starboard V-wave crests
        ctx.beginPath();
        ctx.moveTo(prev.x - prevCos * prevSpread, prev.y - prevSin * prevSpread);
        ctx.lineTo(curr.x - currCos * currSpread, curr.y - currSin * currSpread);
        ctx.moveTo(prev.x + prevCos * prevSpread, prev.y + prevSin * prevSpread);
        ctx.lineTo(curr.x + currCos * currSpread, curr.y + currSin * currSpread);
        ctx.stroke();

        // Inner frothy stern ribbon(s)
        const foamAlpha = Math.min(0.36, lifeRatio * (0.1 + curr.speedRatio * 0.24));
        ctx.strokeStyle = `rgba(248, 253, 255, ${foamAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.4, (prev.halfBeam * 0.55 + prev.age * 3.5) * lifeRatio);
        ctx.beginPath();
        for (const ox of curr.twinOffsets) {
          ctx.moveTo(prev.x + prevCos * ox, prev.y + prevSin * ox);
          ctx.lineTo(curr.x + currCos * ox, curr.y + currSin * ox);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Foam eddies, prop wash & bow spray particles
    for (const p of this.particles) {
      const t = p.age / p.maxAge;
      const a = p.alpha * (1 - t);
      if (a <= 0.015) continue;
      ctx.fillStyle =
        p.kind === 'bow'
          ? `rgba(248, 253, 255, ${a.toFixed(3)})`
          : `rgba(224, 247, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
