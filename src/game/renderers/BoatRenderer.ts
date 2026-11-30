import { BoatNavState, BoatSpec } from '../types';

export interface BoatRenderExtras {
  passengersCount: number;
  cargoUnitsCount: number;
  windSpeedKmh: number;
  timeSec: number;
  showLights: boolean;
}

export function renderDetailedBoat(
  ctx: CanvasRenderingContext2D,
  state: BoatNavState,
  spec: BoatSpec,
  extras: BoatRenderExtras
): void {
  const { lengthPx: L, widthPx: W, visualStyle } = spec;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  ctx.save();
  ctx.translate(state.x, state.y + state.heaveOffset);
  ctx.rotate(state.headingRad);

  // Simulate 2.5D roll/heel perspective by gently squashing lateral width & offsetting shadow
  const heelCos = Math.max(0.45, Math.cos(state.rollRad * 1.3));
  const capsizeAngle = state.capsizeProgress > 0.6 ? (state.capsizeProgress - 0.6) * 1.4 : 0;
  ctx.rotate(capsizeAngle);

  // Water shadow
  ctx.save();
  ctx.translate(4 + state.rollRad * 8, 6);
  ctx.scale(heelCos, 1);
  ctx.fillStyle = 'rgba(2, 18, 32, 0.36)';
  traceHullPath(ctx, halfL, halfW, spec.isModern);
  ctx.fill();
  ctx.restore();

  ctx.scale(heelCos, 1);

  // 1. Outboard engine(s) behind stern
  if (spec.propulsion === 'motor' && spec.engineCount > 0) {
    const offsets = spec.engineCount === 2 ? [-halfW * 0.36, halfW * 0.36] : [0];
    for (const ox of offsets) {
      // Propeller wash ring when throttle > 0
      if (Math.abs(state.throttle) > 0.08 && !state.engineStalled && !state.grounded) {
        const washPulse = 1 + Math.sin(extras.timeSec * 24) * 0.25;
        ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
        ctx.beginPath();
        ctx.ellipse(ox, halfL + 7, 3.5 * washPulse, 6.5 * washPulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Engine cowling
      ctx.fillStyle = spec.isModern ? '#1e293b' : '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(ox - 3.6, halfL - 2, 7.2, 8.5, 2);
      ctx.fill();
      ctx.stroke();
      // Trim stripe on modern outboard
      if (spec.isModern) {
        ctx.fillStyle = visualStyle.trimColor;
        ctx.fillRect(ox - 2.4, halfL + 1, 4.8, 1.8);
      }
    }
  }

  // 2. Outer hull
  ctx.fillStyle = state.damageFlash > 0.2 ? '#ef4444' : visualStyle.hullColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  traceHullPath(ctx, halfL, halfW, spec.isModern);
  ctx.fill();
  ctx.stroke();

  // 3. Gunwale / rim highlight
  ctx.strokeStyle = visualStyle.trimColor;
  ctx.lineWidth = 1.3;
  traceHullPath(ctx, halfL * 0.94, halfW * 0.92, spec.isModern);
  ctx.stroke();

  // 4. Inner deck / cockpit
  ctx.fillStyle = visualStyle.deckColor;
  traceHullPath(ctx, halfL * 0.86, halfW * 0.78, spec.isModern);
  ctx.fill();

  // Wooden planks lines on traditional boats
  if (!spec.isModern) {
    ctx.strokeStyle = 'rgba(92, 54, 24, 0.28)';
    ctx.lineWidth = 0.9;
    for (let px = -halfW * 0.5; px <= halfW * 0.5; px += 4) {
      ctx.beginPath();
      ctx.moveTo(px, -halfL * 0.65);
      ctx.lineTo(px, halfL * 0.72);
      ctx.stroke();
    }
    // Wooden thwarts / benches
    ctx.fillStyle = '#8b5a2b';
    [-halfL * 0.3, 0, halfL * 0.35].forEach((by) => {
      ctx.fillRect(-halfW * 0.68, by - 2, halfW * 1.36, 4);
    });
  } else {
    // Modern boat non-skid deck detail & side seating rails
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.fillRect(-halfW * 0.58, -halfL * 0.45, halfW * 1.16, halfL * 1.1);
  }

  // 5. Cargo visuals (rice sacks, drums, crates) in mid/forward hold
  const visibleCargo = Math.min(8, Math.ceil(extras.cargoUnitsCount / 2));
  for (let i = 0; i < visibleCargo; i++) {
    const col = i % 2 === 0 ? -halfW * 0.32 : halfW * 0.32;
    const row = -halfL * 0.25 + Math.floor(i / 2) * 8;
    const shiftX = state.cargoShiftOffset * 4;
    if (i % 3 === 0) {
      // Blue fuel/oil drum
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(col + shiftX, row, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    } else {
      // Tan rice/flour sack or crate
      ctx.fillStyle = i % 2 === 0 ? '#e7d3a3' : '#b45309';
      ctx.fillRect(col - 3.5 + shiftX, row - 2.6, 7, 5.2);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(col - 3.5 + shiftX, row - 2.6, 7, 5.2);
    }
  }

  // 6. Fishing boat ice hold & net gear
  if (spec.id === 'bateau_peche') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 1;
    ctx.fillRect(-halfW * 0.5, -halfL * 0.1, halfW, halfL * 0.28);
    ctx.strokeRect(-halfW * 0.5, -halfL * 0.1, halfW, halfL * 0.28);
    // Coiled fishing net at stern
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(halfW * 0.35, halfL * 0.55, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Modern boat console, windshield & cabin
  if (spec.isModern) {
    if (spec.id === 'grand_caboteur' || spec.id === 'bateau_commercial_moderne') {
      // Wheelhouse cabin
      ctx.fillStyle = visualStyle.cabinColor ?? '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-halfW * 0.58, -halfL * 0.42, halfW * 1.16, halfL * 0.36, 4);
      ctx.fill();
      // Panoramic tinted bridge windshield
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-halfW * 0.48, -halfL * 0.42, halfW * 0.96, 4.5);
    } else {
      // Center steering console + curved windshield
      ctx.fillStyle = visualStyle.cabinColor ?? '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-halfW * 0.42, -halfL * 0.15, halfW * 0.84, halfL * 0.24, 3);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.42, -halfL * 0.12);
      ctx.quadraticCurveTo(0, -halfL * 0.22, halfW * 0.42, -halfL * 0.12);
      ctx.stroke();
    }

    // Orange life buoys mounted on rails
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-halfW * 0.72, halfL * 0.15, 2.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(halfW * 0.72, halfL * 0.15, 2.8, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 8. Seated passengers (visible heads & shoulders)
  const visiblePax = Math.min(10, extras.passengersCount);
  const paxColors = ['#f59e0b', '#10b981', '#ec4899', '#38bdf8', '#f97316', '#a855f7'];
  for (let p = 0; p < visiblePax; p++) {
    const px = (p % 2 === 0 ? -1 : 1) * halfW * 0.45;
    const py = -halfL * 0.05 + Math.floor(p / 2) * 7.5;
    ctx.fillStyle = paxColors[p % paxColors.length];
    ctx.beginPath();
    ctx.arc(px, py, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b2314';
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 9. Captain at the helm / tiller
  const helmY = spec.isModern ? halfL * 0.02 : halfL * 0.55;
  ctx.fillStyle = '#0f172a'; // shoulders
  ctx.beginPath();
  ctx.ellipse(0, helmY, 4.2, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Captain cap
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, helmY - 0.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-1, helmY - 2.6, 2, 1.2);

  // 10. Animated Sail & Mast for Voilier Traditionnel
  if (spec.propulsion === 'sail') {
    ctx.save();
    ctx.translate(0, -halfL * 0.12);
    // Rigging shrouds
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-halfW * 0.75, halfL * 0.25);
    ctx.moveTo(0, 0);
    ctx.lineTo(halfW * 0.75, halfL * 0.25);
    ctx.stroke();

    // Rotating boom & billowing lateen sail
    ctx.rotate(state.sailAngleRad);
    const billow = Math.min(9, 3 + extras.windSpeedKmh * 0.16);
    const sign = state.sailAngleRad >= 0 ? 1 : -1;
    ctx.fillStyle = visualStyle.sailColor ?? '#fefce8';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -halfL * 0.42);
    ctx.quadraticCurveTo(sign * billow, halfL * 0.1, 0, halfL * 0.56);
    ctx.lineTo(0, -halfL * 0.42);
    ctx.fill();
    ctx.stroke();

    // Wooden mast & boom
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, halfL * 0.58);
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 11. Navigation lights (Port Red, Starboard Green, Stern White)
  if (extras.showLights || spec.isModern) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-halfW * 0.75, -halfL * 0.25, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(halfW * 0.75, -halfL * 0.25, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grounding / critical damage smoke indicator
  if (state.grounded || state.engineStalled) {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    const puff = Math.sin(extras.timeSec * 6) * 2;
    ctx.beginPath();
    ctx.arc(0, halfL * 0.6, 5 + puff, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function traceHullPath(
  ctx: CanvasRenderingContext2D,
  halfL: number,
  halfW: number,
  isModern: boolean
): void {
  ctx.beginPath();
  ctx.moveTo(0, -halfL); // pointed bow
  if (isModern) {
    ctx.bezierCurveTo(halfW * 0.85, -halfL * 0.55, halfW, halfL * 0.15, halfW * 0.82, halfL * 0.92);
    ctx.lineTo(halfW * 0.65, halfL);
    ctx.lineTo(-halfW * 0.65, halfL);
    ctx.lineTo(-halfW * 0.82, halfL * 0.92);
    ctx.bezierCurveTo(-halfW, halfL * 0.15, -halfW * 0.85, -halfL * 0.55, 0, -halfL);
  } else {
    ctx.quadraticCurveTo(halfW * 1.05, -halfL * 0.15, halfW * 0.78, halfL * 0.85);
    ctx.quadraticCurveTo(0, halfL * 1.08, -halfW * 0.78, halfL * 0.85);
    ctx.quadraticCurveTo(-halfW * 1.05, -halfL * 0.15, 0, -halfL);
  }
  ctx.closePath();
}
