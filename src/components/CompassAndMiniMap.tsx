import React, { useEffect, useRef } from 'react';
import { ISLAND_POLYGONS, PORTS, REEF_ZONES, WORLD_HEIGHT, WORLD_WIDTH } from '../game/data/ports';
import { getCardinalLabel, radToDeg360 } from '../game/systems/CompassSystem';

interface CompassProps {
  boatHeadingRad: number;
  cameraRotationRad: number;
  windDirRad: number;
  bearingToDestRad: number;
}

export const MarineCompass: React.FC<CompassProps> = ({
  boatHeadingRad,
  cameraRotationRad,
  windDirRad,
  bearingToDestRad,
}) => {
  const headingDeg = radToDeg360(boatHeadingRad);
  const cardinal = getCardinalLabel(headingDeg);
  // North needle rotates with cameraRotationRad so it always points toward true world North on screen!
  const northDeg = (cameraRotationRad * 180) / Math.PI;
  const destDeg = ((bearingToDestRad + cameraRotationRad) * 180) / Math.PI;
  const windDeg = ((windDirRad + cameraRotationRad) * 180) / Math.PI;

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/70 bg-slate-950/85 px-2.5 py-2 backdrop-blur-md">
      <div className="relative h-14 w-14 shrink-0 rounded-full border border-slate-600 bg-slate-900/90 flex items-center justify-center">
        {/* Rotating compass rose matching current camera orientation */}
        <svg
          viewBox="0 0 100 100"
          className="h-full w-full"
          style={{ transform: `rotate(${northDeg}deg)` }}
        >
          <circle cx="50" cy="50" r="44" fill="none" stroke="#334155" strokeWidth="1.5" />
          <text x="50" y="16" textAnchor="middle" fill="#fbbf24" fontSize="13" fontWeight="700">
            N
          </text>
          <text x="50" y="92" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="600">
            S
          </text>
          <text x="88" y="54" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="600">
            E
          </text>
          <text x="12" y="54" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="600">
            O
          </text>
          {/* North pointer triangle */}
          <polygon points="50,21 55,46 45,46" fill="#ef4444" />
          <polygon points="50,79 55,54 45,54" fill="#cbd5e1" />
        </svg>

        {/* Destination bearing marker */}
        <div
          className="pointer-events-none absolute inset-0 flex items-start justify-center"
          style={{ transform: `rotate(${destDeg}deg)` }}
          title="Relèvement destination"
        >
          <span className="mt-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
        </div>

        {/* Wind vector indicator */}
        <div
          className="pointer-events-none absolute inset-0 flex items-start justify-center"
          style={{ transform: `rotate(${windDeg}deg)` }}
          title="Direction du vent"
        >
          <span className="mt-1.5 h-2 w-0.5 bg-cyan-400" />
        </div>
      </div>

      <div className="min-w-[66px]">
        <div className="text-[11px] text-slate-400">Cap</div>
        <div className="font-mono text-base font-bold text-white tabular-nums leading-tight">
          {String(headingDeg).padStart(3, '0')}° <span className="text-amber-400">{cardinal}</span>
        </div>
      </div>
    </div>
  );
};

interface MiniMapProps {
  boatX: number;
  boatY: number;
  boatHeadingRad: number;
  targetPortId: string;
  hasGps: boolean;
  unlockedPortIds: string[];
}

/**
 * North-Fixed Mini-Map: NEVER rotates with the main camera,
 * preserving permanent North-Up geographic orientation.
 */
export const NorthFixedMiniMap: React.FC<MiniMapProps> = ({
  boatX,
  boatY,
  boatHeadingRad,
  targetPortId,
  hasGps,
  unlockedPortIds,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const sx = W / WORLD_WIDTH;
    const sy = H / WORLD_HEIGHT;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#082f49';
    ctx.fillRect(0, 0, W, H);

    // Islands & Grande Terre (always North-Up!)
    for (const isl of ISLAND_POLYGONS) {
      ctx.fillStyle = '#166534';
      ctx.beginPath();
      isl.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x * sx, p.y * sy);
        else ctx.lineTo(p.x * sx, p.y * sy);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Reefs (visible ones always shown; submerged shown when GPS equipped)
    for (const reef of REEF_ZONES) {
      if (reef.submerged && !hasGps) continue;
      ctx.fillStyle = reef.submerged ? 'rgba(245, 158, 11, 0.85)' : 'rgba(248, 113, 113, 0.85)';
      ctx.beginPath();
      ctx.arc(reef.x * sx, reef.y * sy, Math.max(2, reef.radius * sx), 0, Math.PI * 2);
      ctx.fill();
    }

    // Ports
    for (const port of PORTS) {
      const isTarget = port.id === targetPortId;
      const unlocked = unlockedPortIds.includes(port.id);
      ctx.fillStyle = isTarget ? '#fbbf24' : unlocked ? '#e2e8f0' : '#64748b';
      ctx.beginPath();
      ctx.arc(port.x * sx, port.y * sy, isTarget ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Boat position & heading arrow
    ctx.save();
    ctx.translate(boatX * sx, boatY * sy);
    ctx.rotate(boatHeadingRad);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [boatX, boatY, boatHeadingRad, targetPortId, hasGps, unlockedPortIds]);

  return (
    <div className="relative rounded-xl border border-slate-700/70 bg-slate-950/85 p-1.5 backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium text-slate-300">
        <span>Nord fixe</span>
        <span className="font-mono text-amber-400">N ↑</span>
      </div>
      <canvas ref={canvasRef} width={152} height={90} className="block rounded-lg border border-slate-800" />
    </div>
  );
};
