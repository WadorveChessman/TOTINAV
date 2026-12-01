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
  const isCatamaran = spec.hullCount === 2;

  ctx.save();
  ctx.translate(state.x, state.y + state.heaveOffset);
  ctx.rotate(state.headingRad);

  // 2.5D roll/heel perspective & pitch micro-scale
  const heelCos = Math.max(0.45, Math.cos(state.rollRad * 1.3));
  const capsizeAngle = state.capsizeProgress > 0.6 ? (state.capsizeProgress - 0.6) * 1.4 : 0;
  ctx.rotate(capsizeAngle);

  // Water shadow
  ctx.save();
  ctx.translate(4 + state.rollRad * 8, 6);
  ctx.scale(heelCos, 1);
  ctx.fillStyle = 'rgba(2, 18, 32, 0.36)';
  if (isCatamaran) {
    traceCatamaranShadow(ctx, halfL, halfW);
  } else {
    traceHullPath(ctx, halfL, halfW, spec.isModern);
    ctx.fill();
  }
  ctx.restore();

  ctx.scale(heelCos, 1);

  // Speed-proportional bow waterline foam V-crest (zero when stationary)
  const waterSpeed = Math.max(0, state.speedThroughWaterKnots ?? state.speedKnots ?? 0);
  if (!state.grounded && !state.sunk && waterSpeed > 0.6) {
    const foamStrength = Math.min(1, waterSpeed / Math.max(10, spec.maxSpeedKnots * 0.85));
    const ripple = Math.sin(extras.timeSec * (8 + waterSpeed * 0.5)) * 1.2;
    ctx.strokeStyle = `rgba(240, 253, 255, ${(0.22 + foamStrength * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1.6 + foamStrength * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (isCatamaran) {
      const amaOffset = halfW * 0.7;
      for (const side of [-1, 1]) {
        const bx = side * amaOffset;
        ctx.moveTo(bx, -halfL * 1.02);
        ctx.quadraticCurveTo(bx - halfW * 0.25, -halfL * 0.35, bx - halfW * 0.34 - ripple * 0.3, halfL * 0.45);
        ctx.moveTo(bx, -halfL * 1.02);
        ctx.quadraticCurveTo(bx + halfW * 0.25, -halfL * 0.35, bx + halfW * 0.34 + ripple * 0.3, halfL * 0.45);
      }
    } else {
      ctx.moveTo(0, -halfL * 1.02);
      ctx.quadraticCurveTo(-halfW * 0.85, -halfL * 0.38, -halfW * (1.02 + foamStrength * 0.14) - ripple * 0.35, halfL * 0.55);
      ctx.moveTo(0, -halfL * 1.02);
      ctx.quadraticCurveTo(halfW * 0.85, -halfL * 0.38, halfW * (1.02 + foamStrength * 0.14) + ripple * 0.35, halfL * 0.55);
    }
    ctx.stroke();
  }

  if (isCatamaran) {
    renderCatamaranHull(ctx, state, spec, halfL, halfW, extras);
  } else {
    renderMonohullBody(ctx, state, spec, halfL, halfW, extras);
  }

  // Captain at helm / steering pedestal
  const helmY = isCatamaran ? halfL * 0.34 : spec.isModern ? (spec.propulsion === 'sail' ? halfL * 0.58 : halfL * 0.04) : halfL * 0.55;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(0, helmY, 4.2, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, helmY - 0.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-1, helmY - 2.6, 2, 1.2);

  // Animated Sails & Masts for Sailboats (Traditional, Modern Sloop, Sport, Transport, Ketch, Catamaran)
  if (spec.propulsion === 'sail') {
    const sailArea = state.sailAreaPct ?? 1.0;
    const trim = state.sailTrimPct ?? 0.6;
    const mastPositions =
      spec.mastCount === 2 ? [-halfL * 0.24, halfL * 0.34] : [-halfL * 0.12];

    mastPositions.forEach((mastY, idx) => {
      const isMizzen = idx === 1;
      const scaleMast = isMizzen ? 0.68 : 1.0;
      renderSailRig(ctx, state, spec, halfL, halfW, mastY, scaleMast, sailArea, trim, extras, !isMizzen && spec.isModern);
    });
  }

  // Navigation lights (Port Red, Starboard Green)
  if (extras.showLights || spec.isModern) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-halfW * 0.78, -halfL * 0.25, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(halfW * 0.78, -halfL * 0.25, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grounding / engine stall smoke indicator
  if (state.grounded || state.engineStalled) {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    const puff = Math.sin(extras.timeSec * 6) * 2;
    ctx.beginPath();
    ctx.arc(0, halfL * 0.6, 5 + puff, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderCatamaranHull(
  ctx: CanvasRenderingContext2D,
  state: BoatNavState,
  spec: BoatSpec,
  halfL: number,
  halfW: number,
  extras: BoatRenderExtras
): void {
  const { visualStyle } = spec;
  const amaW = halfW * 0.3;
  const amaOffset = halfW * 0.7;

  // Crossbeams (forward & aft akas)
  ctx.fillStyle = '#475569';
  ctx.fillRect(-amaOffset, -halfL * 0.34, amaOffset * 2, 4);
  ctx.fillRect(-amaOffset, halfL * 0.52, amaOffset * 2, 4.5);

  // Trampoline & central bridge deck
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-amaOffset * 0.75, -halfL * 0.32, amaOffset * 1.5, halfL * 0.42);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-amaOffset * 0.75, -halfL * 0.32, amaOffset * 1.5, halfL * 0.42);

  // Saloon coachroof & aft cockpit
  ctx.fillStyle = visualStyle.deckColor;
  ctx.beginPath();
  ctx.roundRect(-amaOffset * 0.78, halfL * 0.08, amaOffset * 1.56, halfL * 0.56, 4);
  ctx.fill();
  ctx.fillStyle = visualStyle.cabinColor ?? '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-amaOffset * 0.64, halfL * 0.08, amaOffset * 1.28, halfL * 0.24, 3);
  ctx.fill();
  // Tinted bridge window
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-amaOffset * 0.52, halfL * 0.09, amaOffset * 1.04, 3.5);

  // Twin sleek hulls (port & starboard)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * amaOffset, 0);
    ctx.fillStyle = state.damageFlash > 0.2 ? '#ef4444' : visualStyle.hullColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    traceHullPath(ctx, halfL, amaW, true);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = visualStyle.trimColor;
    ctx.lineWidth = 1.2;
    traceHullPath(ctx, halfL * 0.92, amaW * 0.84, true);
    ctx.stroke();
    ctx.restore();
  }

  // Twin rudders at sterns
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.8;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * amaOffset, halfL);
    ctx.lineTo(side * amaOffset - state.angularVel * 2, halfL + 5);
    ctx.stroke();
  }

  // Passengers seated on bridge deck
  renderPassengers(ctx, halfL * 0.28, amaOffset * 0.52, extras.passengersCount, 6);
}

function renderMonohullBody(
  ctx: CanvasRenderingContext2D,
  state: BoatNavState,
  spec: BoatSpec,
  halfL: number,
  halfW: number,
  extras: BoatRenderExtras
): void {
  const { visualStyle } = spec;
  const rpmRatio = (state.rpmPct ?? Math.abs(state.throttle) * 100) / 100;

  // 1. Outboard engine(s) behind stern
  if (spec.propulsion === 'motor' && spec.engineCount > 0) {
    const offsets = spec.engineCount === 2 ? [-halfW * 0.36, halfW * 0.36] : [0];
    for (const ox of offsets) {
      if (rpmRatio > 0.08 && !state.engineStalled && !state.grounded) {
        const washPulse = 1 + Math.sin(extras.timeSec * (16 + rpmRatio * 18)) * 0.28;
        ctx.fillStyle = `rgba(224, 242, 254, ${(0.35 + rpmRatio * 0.35).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(ox, halfL + 7, (3 + rpmRatio * 2.2) * washPulse, (5 + rpmRatio * 4.5) * washPulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = spec.isModern ? '#1e293b' : '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(ox - 3.6, halfL - 2, 7.2, 8.5, 2);
      ctx.fill();
      ctx.stroke();
      if (spec.isModern) {
        ctx.fillStyle = visualStyle.trimColor;
        ctx.fillRect(ox - 2.4, halfL + 1, 4.8, 1.8);
      }
    }
  } else if (spec.propulsion === 'sail') {
    // Rudder blade at stern
    ctx.strokeStyle = spec.isModern ? '#0f172a' : '#78350f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, halfL);
    ctx.lineTo(-state.angularVel * 2.5, halfL + 5.5);
    ctx.stroke();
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

  if (!spec.isModern) {
    ctx.strokeStyle = 'rgba(92, 54, 24, 0.28)';
    ctx.lineWidth = 0.9;
    for (let px = -halfW * 0.5; px <= halfW * 0.5; px += 4) {
      ctx.beginPath();
      ctx.moveTo(px, -halfL * 0.65);
      ctx.lineTo(px, halfL * 0.72);
      ctx.stroke();
    }
    ctx.fillStyle = '#8b5a2b';
    [-halfL * 0.3, 0, halfL * 0.35].forEach((by) => {
      ctx.fillRect(-halfW * 0.68, by - 2, halfW * 1.36, 4);
    });
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.fillRect(-halfW * 0.58, -halfL * 0.45, halfW * 1.16, halfL * 1.1);
  }

  // 5. Cargo visuals
  const visibleCargo = Math.min(8, Math.ceil(extras.cargoUnitsCount / 2));
  for (let i = 0; i < visibleCargo; i++) {
    const col = i % 2 === 0 ? -halfW * 0.32 : halfW * 0.32;
    const row = -halfL * 0.25 + Math.floor(i / 2) * 8;
    const shiftX = state.cargoShiftOffset * 4;
    if (i % 3 === 0) {
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(col + shiftX, row, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    } else {
      ctx.fillStyle = i % 2 === 0 ? '#e7d3a3' : '#b45309';
      ctx.fillRect(col - 3.5 + shiftX, row - 2.6, 7, 5.2);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(col - 3.5 + shiftX, row - 2.6, 7, 5.2);
    }
  }

  // 6. Fishing boat gear
  if (spec.id === 'bateau_peche') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 1;
    ctx.fillRect(-halfW * 0.5, -halfL * 0.1, halfW, halfL * 0.28);
    ctx.strokeRect(-halfW * 0.5, -halfL * 0.1, halfW, halfL * 0.28);
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(halfW * 0.35, halfL * 0.55, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Modern boat console / cabin / sailboat coachroof
  if (spec.isModern) {
    if (spec.propulsion === 'sail') {
      // Sleek modern sailboat coachroof cabin + aft steering wheel
      ctx.fillStyle = visualStyle.cabinColor ?? '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-halfW * 0.45, -halfL * 0.12, halfW * 0.9, halfL * 0.38, 5);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-halfW * 0.34, -halfL * 0.08, halfW * 0.68, 3);
      // Helm wheel ring
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, halfL * 0.52, 3.8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (spec.id === 'grand_caboteur' || spec.id === 'bateau_commercial_moderne') {
      ctx.fillStyle = visualStyle.cabinColor ?? '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-halfW * 0.58, -halfL * 0.42, halfW * 1.16, halfL * 0.36, 4);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-halfW * 0.48, -halfL * 0.42, halfW * 0.96, 4.5);
    } else {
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

    // Life buoys
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-halfW * 0.72, halfL * 0.15, 2.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(halfW * 0.72, halfL * 0.15, 2.6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 8. Seated passengers
  renderPassengers(ctx, -halfL * 0.05, halfW * 0.45, extras.passengersCount, 10);
}

function renderPassengers(
  ctx: CanvasRenderingContext2D,
  startY: number,
  xSpread: number,
  passengersCount: number,
  maxShow: number
): void {
  const visiblePax = Math.min(maxShow, passengersCount);
  const paxColors = ['#f59e0b', '#10b981', '#ec4899', '#38bdf8', '#f97316', '#a855f7'];
  for (let p = 0; p < visiblePax; p++) {
    const px = (p % 2 === 0 ? -1 : 1) * xSpread;
    const py = startY + Math.floor(p / 2) * 7.5;
    ctx.fillStyle = paxColors[p % paxColors.length];
    ctx.beginPath();
    ctx.arc(px, py, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b2314';
    ctx.beginPath();
    ctx.arc(px, py, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderSailRig(
  ctx: CanvasRenderingContext2D,
  state: BoatNavState,
  spec: BoatSpec,
  halfL: number,
  halfW: number,
  mastY: number,
  scaleMast: number,
  sailArea: number,
  trim: number,
  extras: BoatRenderExtras,
  hasForesailJib: boolean
): void {
  ctx.save();
  ctx.translate(0, mastY);

  // Shrouds & forestay / backstay rigging cables
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.6)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-halfW * 0.78, halfL * 0.24 * scaleMast);
  ctx.moveTo(0, 0);
  ctx.lineTo(halfW * 0.78, halfL * 0.24 * scaleMast);
  if (hasForesailJib) {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -halfL * 0.78); // forestay to bow
  }
  ctx.stroke();

  // Foresail / Jib on modern sloops & catamaran
  const sign = state.sailAngleRad >= 0 ? 1 : -1;
  const billow = Math.min(11, (3.2 + extras.windSpeedKmh * 0.16) * (0.55 + sailArea * 0.45));
  if (hasForesailJib) {
    ctx.save();
    ctx.rotate(state.sailAngleRad * 0.72);
    ctx.fillStyle = spec.visualStyle.sailColor ?? '#f8fafc';
    ctx.strokeStyle = spec.visualStyle.trimColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -halfL * 0.72 * sailArea);
    ctx.quadraticCurveTo(sign * billow * 0.75, -halfL * 0.3, 0, -halfL * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Mainsail & Boom (scales down cleanly when reefed!)
  ctx.rotate(state.sailAngleRad);
  const boomLen = halfL * (spec.isModern ? 0.62 : 0.56) * scaleMast * (0.58 + sailArea * 0.42);
  const headY = -halfL * (spec.isModern ? 0.36 : 0.42) * scaleMast * (0.62 + sailArea * 0.38);

  ctx.fillStyle = spec.visualStyle.sailColor ?? '#fefce8';
  ctx.strokeStyle = spec.isModern ? spec.visualStyle.trimColor : '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, headY);
  ctx.quadraticCurveTo(sign * billow * (0.7 + trim * 0.35), (headY + boomLen) * 0.45, 0, boomLen);
  ctx.lineTo(0, headY);
  ctx.fill();
  ctx.stroke();

  // Reefing stripes indicator on mainsail when modern
  if (spec.isModern && sailArea < 0.9) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, boomLen * 0.72);
    ctx.lineTo(sign * billow * 0.45, boomLen * 0.65);
    ctx.stroke();
  }

  // Boom & Mast spar
  ctx.strokeStyle = spec.isModern ? '#cbd5e1' : '#78350f';
  ctx.lineWidth = spec.isModern ? 2.1 : 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, boomLen);
  ctx.stroke();
  ctx.fillStyle = spec.isModern ? '#0f172a' : '#451a03';
  ctx.beginPath();
  ctx.arc(0, 0, 2.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function traceCatamaranShadow(ctx: CanvasRenderingContext2D, halfL: number, halfW: number): void {
  const amaW = halfW * 0.3;
  const amaOffset = halfW * 0.7;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * amaOffset, 0);
    traceHullPath(ctx, halfL, amaW, true);
    ctx.fill();
    ctx.restore();
  }
}

function traceHullPath(
  ctx: CanvasRenderingContext2D,
  halfL: number,
  halfW: number,
  isModern: boolean
): void {
  ctx.beginPath();
  ctx.moveTo(0, -halfL);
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
