import React, { useEffect, useRef } from 'react';
import { renderDetailedBoat } from '../game/renderers/BoatRenderer';
import { BoatNavState, BoatSpec } from '../game/types';

export const BoatPreviewCanvas: React.FC<{ spec: BoatSpec }> = ({ spec }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(1, '#0d9488');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle water ripples
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 18; y < H; y += 26) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.quadraticCurveTo(W * 0.5, y - 5, W - 10, y);
      ctx.stroke();
    }

    const dummyState: BoatNavState = {
      x: W * 0.5,
      y: H * 0.52,
      vx: 0,
      vy: 0,
      headingRad: Math.PI * 0.35,
      angularVel: 0,
      speedKnots: 4,
      throttle: 0.4,
      rpmPct: 45,
      sailAngleRad: 0.5,
      sailTrimPct: 0.65,
      sailAreaPct: 1.0,
      rollRad: 0.04,
      pitchRad: 0,
      heaveOffset: 0,
      stabilityScore: 95,
      capsizeProgress: 0,
      cargoShiftOffset: 0,
      hullIntegrity: 100,
      engineHealth: 100,
      fuelL: spec.fuelCapacityL,
      grounded: false,
      sunk: false,
      engineStalled: false,
      damageFlash: 0,
      lastImpactMsg: null,
    };

    ctx.save();
    const scale = spec.lengthPx > 70 ? 1.1 : 1.35;
    ctx.translate(W * 0.5, H * 0.52);
    ctx.scale(scale, scale);
    ctx.translate(-W * 0.5, -H * 0.52);
    renderDetailedBoat(ctx, dummyState, spec, {
      passengersCount: Math.min(4, spec.maxPassengers),
      cargoUnitsCount: 4,
      windSpeedKmh: 20,
      timeSec: 1.2,
      showLights: spec.isModern,
    });
    ctx.restore();
  }, [spec]);

  return (
    <canvas
      ref={canvasRef}
      width={220}
      height={110}
      className="w-full h-28 rounded-xl border border-slate-800 object-cover"
    />
  );
};
