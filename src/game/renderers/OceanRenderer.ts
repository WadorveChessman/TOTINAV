import { DynamicWave, WeatherState } from '../types';

export function renderOceanBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  weather: WeatherState
): void {
  // Base Caribbean gradient shifts with sea state
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (weather.seaState === 'tempete') {
    grad.addColorStop(0, '#092434');
    grad.addColorStop(0.5, '#0f3648');
    grad.addColorStop(1, '#08202c');
  } else if (weather.seaState === 'mauvaise') {
    grad.addColorStop(0, '#0a334a');
    grad.addColorStop(0.5, '#0f4c68');
    grad.addColorStop(1, '#0b3a50');
  } else if (weather.seaState === 'agitee') {
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(0.5, '#0e6988');
    grad.addColorStop(1, '#0a4a63');
  } else {
    grad.addColorStop(0, '#0369a1');
    grad.addColorStop(0.5, '#0891b2');
    grad.addColorStop(1, '#0e7490');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

export function renderWorldOceanDetails(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  weather: WeatherState,
  waves: DynamicWave[],
  timeSec: number
): void {
  // 1. Lightweight world-anchored surface ripples & sunlit flecks (clear reference for boat speed far from shore)
  const span = Math.max(viewW, viewH) * 0.85;
  const step = 88;
  const startCellX = Math.floor((camX - span) / step);
  const endCellX = Math.ceil((camX + span) / step);
  const startCellY = Math.floor((camY - span) / step);
  const endCellY = Math.ceil((camY + span) / step);

  const crestAngle = weather.windDirRad + Math.PI * 0.5;
  const cCos = Math.cos(crestAngle);
  const cSin = Math.sin(crestAngle);
  const windSin = Math.sin(weather.windDirRad);
  const windCos = -Math.cos(weather.windDirRad);
  const swellShift = (timeSec * (10 + weather.windSpeedKmh * 0.35)) % step;

  // Fixed world-grid micro-glints / water texture (zero ctx.save/restore per cell for smooth mobile FPS)
  const glintAlpha = weather.seaState === 'tempete' ? 0.08 : 0.14;
  ctx.fillStyle = `rgba(224, 242, 254, ${glintAlpha})`;
  ctx.beginPath();
  for (let ix = startCellX; ix <= endCellX; ix++) {
    for (let iy = startCellY; iy <= endCellY; iy++) {
      const h1 = Math.sin(ix * 12.9898 + iy * 78.233) * 43758.5453;
      const frac1 = h1 - Math.floor(h1);
      const h2 = Math.sin(ix * 39.346 + iy * 11.135) * 24634.6345;
      const frac2 = h2 - Math.floor(h2);

      const ax = ix * step + (frac1 - 0.5) * step * 0.72;
      const ay = iy * step + (frac2 - 0.5) * step * 0.72;
      const shimmer = 0.7 + 0.5 * Math.sin(timeSec * 2.1 + frac1 * 6.28);
      const r = (1.1 + frac2 * 0.9) * shimmer;
      ctx.moveTo(ax + r, ay);
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  // Batched wind-aligned sea wavelets
  const waveAlpha = 0.09 + Math.min(0.22, weather.waveHeightM * 0.065);
  const crestBow = 4 + weather.waveHeightM * 2.1;
  ctx.strokeStyle = `rgba(186, 230, 253, ${waveAlpha.toFixed(2)})`;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let ix = startCellX; ix <= endCellX; ix++) {
    for (let iy = startCellY; iy <= endCellY; iy++) {
      const hash = Math.sin(ix * 1.49 + iy * 2.71);
      const hash2 = Math.cos(ix * 1.87 - iy * 1.13);
      const wx = ix * step + swellShift * windSin + hash * 18;
      const wy = iy * step + swellShift * windCos + hash2 * 18;

      const x0 = wx - cCos * 14;
      const y0 = wy - cSin * 14;
      const x1 = wx + cCos * 14;
      const y1 = wy + cSin * 14;
      // Normal perpendicular to crest line
      const cx = wx + cSin * crestBow;
      const cy = wy - cCos * crestBow;

      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
    }
  }
  ctx.stroke();


  // Render dynamic traveling big waves (obstacles the captain must avoid or meet bow-first!)
  for (const w of waves) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.dirRad);

    // Dark trough behind the wave
    const troughGrad = ctx.createLinearGradient(0, -w.thickness, 0, w.thickness);
    troughGrad.addColorStop(0, 'rgba(240, 249, 255, 0.0)');
    troughGrad.addColorStop(0.45, `rgba(12, 74, 110, ${(0.45 * w.intensity).toFixed(2)})`);
    troughGrad.addColorStop(0.75, `rgba(224, 242, 254, ${(0.72 * w.intensity).toFixed(2)})`);
    troughGrad.addColorStop(1, 'rgba(240, 249, 255, 0.0)');

    ctx.fillStyle = troughGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, w.width * 0.52, w.thickness * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Foamy whitecap crest line
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.55 + w.intensity * 0.4).toFixed(2)})`;
    ctx.lineWidth = 2.5 + w.heightM * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w.width * 0.46, -w.thickness * 0.15);
    ctx.quadraticCurveTo(0, -w.thickness * 0.35, w.width * 0.46, -w.thickness * 0.15);
    ctx.stroke();

    // Subtle warning crest height badge if huge wave >= 1.8m
    if (w.heightM >= 1.8) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.beginPath();
      ctx.moveTo(0, -w.thickness * 0.55);
      ctx.lineTo(-5, -w.thickness * 0.32);
      ctx.lineTo(5, -w.thickness * 0.32);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }
}

export function renderWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  weather: WeatherState,
  timeSec: number,
  hasNavigationLamp: boolean
): void {
  // Fog / reduced visibility veil
  const visClarity = hasNavigationLamp
    ? Math.min(1, weather.visibilityFactor + 0.18)
    : weather.visibilityFactor;
  if (visClarity < 0.92) {
    const fogAlpha = Math.min(0.62, (1 - visClarity) * 0.85);
    const rad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.16,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.65
    );
    rad.addColorStop(0, `rgba(148, 163, 184, ${(fogAlpha * 0.25).toFixed(2)})`);
    rad.addColorStop(1, `rgba(15, 23, 42, ${fogAlpha.toFixed(2)})`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
  }

  // Rain streaks
  if (weather.rainIntensity > 0.08) {
    const count = Math.round(weather.rainIntensity * 95);
    ctx.strokeStyle = `rgba(224, 242, 254, ${(0.22 + weather.rainIntensity * 0.35).toFixed(2)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const rx = ((i * 173 + timeSec * 420) % (width + 80)) - 40;
      const ry = ((i * 251 + timeSec * 780) % (height + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 9, ry + 20);
    }
    ctx.stroke();
  }

  // Lightning flash
  if (weather.lightningFlash > 0.02) {
    ctx.fillStyle = `rgba(248, 250, 252, ${(weather.lightningFlash * 0.45).toFixed(2)})`;
    ctx.fillRect(0, 0, width, height);
  }
}
