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
  // Render animated sea swells & sunlight glints in a grid around the camera (fast & bounded!)
  const span = Math.max(viewW, viewH) * 0.85;
  const step = 95;
  const startX = Math.floor((camX - span) / step) * step;
  const endX = camX + span;
  const startY = Math.floor((camY - span) / step) * step;
  const endY = camY + span;

  const windSin = Math.sin(weather.windDirRad);
  const windCos = -Math.cos(weather.windDirRad);
  const drift = timeSec * (18 + weather.windSpeedKmh * 0.5);

  ctx.lineWidth = 1.6;
  for (let gx = startX; gx <= endX; gx += step) {
    for (let gy = startY; gy <= endY; gy += step) {
      const hash = Math.sin(gx * 0.017 + gy * 0.031);
      const wx = gx + ((drift * windSin) % step) + hash * 16;
      const wy = gy + ((drift * windCos) % step) + Math.cos(gx * 0.021) * 16;
      const alpha = 0.08 + Math.min(0.24, weather.waveHeightM * 0.07);
      ctx.strokeStyle = `rgba(186, 230, 253, ${alpha.toFixed(2)})`;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(weather.windDirRad + Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.quadraticCurveTo(0, -4 - weather.waveHeightM * 2, 16, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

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
