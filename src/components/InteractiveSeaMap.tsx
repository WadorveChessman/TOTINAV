import React, { useState } from 'react';
import { Anchor, Compass, Lock, Navigation } from 'lucide-react';
import {
  getDistanceNm,
  getPortById,
  ISLAND_POLYGONS,
  PORTS,
  REEF_ZONES,
  SANDBAR_ZONES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../game/data/ports';
import { PortData } from '../game/types';

interface InteractiveSeaMapProps {
  currentPortId: string;
  selectedDestId: string;
  unlockedPortIds: string[];
  hasGps: boolean;
  onSelectDestination: (portId: string) => void;
  onPrepareVoyage: (portId: string) => void;
}

export const InteractiveSeaMap: React.FC<InteractiveSeaMapProps> = ({
  currentPortId,
  selectedDestId,
  unlockedPortIds,
  hasGps,
  onSelectDestination,
  onPrepareVoyage,
}) => {
  const [inspectPort, setInspectPort] = useState<PortData>(() => getPortById(selectedDestId || currentPortId));
  const currentPort = getPortById(currentPortId);
  const distNm = getDistanceNm(currentPort, inspectPort);
  const isUnlocked = unlockedPortIds.includes(inspectPort.id);
  const isHere = inspectPort.id === currentPortId;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
      {/* SVG Marine Chart (Nord-Ouest & Nord Haiti) */}
      <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-amber-400" />
              Carte maritime — Tortue & Nord d’Haïti
            </h2>
            <p className="text-xs text-slate-400">
              Orientée Nord en haut · Cliquez sur une localité pour inspecter la route et les récifs.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>● Ports débloqués</span>
            <span>·</span>
            <span className="text-red-400">▲ Récifs</span>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#082f49]">
          <svg
            viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
            className="w-full h-auto block"
            role="img"
            aria-label="Carte maritime de l'Île de la Tortue et du Nord d'Haïti"
          >
            <defs>
              <linearGradient id="chartSea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#073b56" />
                <stop offset="50%" stopColor="#0a5675" />
                <stop offset="100%" stopColor="#083b54" />
              </linearGradient>
            </defs>
            <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#chartSea)" />

            {/* Subtle latitude/longitude grid */}
            {[800, 1600, 2400, 3200, 4000].map((gx) => (
              <line key={gx} x1={gx} y1={0} x2={gx} y2={WORLD_HEIGHT} stroke="rgba(148,163,184,0.12)" strokeWidth={4} />
            ))}
            {[700, 1400, 2100].map((gy) => (
              <line key={gy} x1={0} y1={gy} x2={WORLD_WIDTH} y2={gy} stroke="rgba(148,163,184,0.12)" strokeWidth={4} />
            ))}

            {/* Sandbars */}
            {SANDBAR_ZONES.map((sb) => (
              <ellipse
                key={sb.id}
                cx={sb.x}
                cy={sb.y}
                rx={sb.rx}
                ry={sb.ry}
                transform={`rotate(${(sb.rotation * 180) / Math.PI} ${sb.x} ${sb.y})`}
                fill="rgba(253, 230, 138, 0.25)"
              />
            ))}

            {/* Islands & Mainland */}
            {ISLAND_POLYGONS.map((isl) => (
              <polygon
                key={isl.id}
                points={isl.points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="#195937"
                stroke="#e2cc98"
                strokeWidth={16}
                strokeLinejoin="round"
              />
            ))}

            {/* Reefs */}
            {REEF_ZONES.map((r) => {
              if (r.submerged && !hasGps) return null;
              return (
                <g key={r.id}>
                  <circle
                    cx={r.x}
                    cy={r.y}
                    r={r.radius}
                    fill={r.submerged ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.35)'}
                    stroke={r.submerged ? '#f59e0b' : '#ef4444'}
                    strokeWidth={6}
                    strokeDasharray={r.submerged ? '12 10' : undefined}
                  />
                </g>
              );
            })}

            {/* Route line from current port to inspected destination */}
            {!isHere && (
              <line
                x1={currentPort.x}
                y1={currentPort.y}
                x2={inspectPort.x}
                y2={inspectPort.y}
                stroke="#fbbf24"
                strokeWidth={10}
                strokeDasharray="24 18"
                opacity={0.85}
              />
            )}

            {/* Region labels */}
            <text x="1450" y="795" textAnchor="middle" fill="#dcfce7" fontSize="66" fontWeight="700">
              ÎLE DE LA TORTUE
            </text>
            <text x="1450" y="1280" textAnchor="middle" fill="rgba(186,230,253,0.55)" fontSize="54" fontStyle="italic">
              Canal de la Tortue
            </text>

            {/* Ports */}
            {PORTS.map((port) => {
              const unlocked = unlockedPortIds.includes(port.id);
              const isCurrent = port.id === currentPortId;
              const isSelected = port.id === inspectPort.id;
              return (
                <g
                  key={port.id}
                  onClick={() => {
                    setInspectPort(port);
                    if (unlocked && port.id !== currentPortId) {
                      onSelectDestination(port.id);
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={port.x}
                    cy={port.y}
                    r={isSelected ? 52 : 34}
                    fill={isCurrent ? '#38bdf8' : isSelected ? '#fbbf24' : unlocked ? '#f8fafc' : '#475569'}
                    stroke="#020617"
                    strokeWidth={8}
                  />
                  <text
                    x={port.x}
                    y={port.region === 'tortue' ? port.y - 54 : port.y + 82}
                    textAnchor="middle"
                    fill={isSelected ? '#fde68a' : unlocked ? '#f8fafc' : '#94a3b8'}
                    fontSize="44"
                    fontWeight="700"
                  >
                    {port.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Port Inspector Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div>
          <div className="text-xs text-amber-400 font-medium">
            {inspectPort.region === 'tortue' ? 'Île de la Tortue' : 'Grande Terre'} · Niveau {inspectPort.unlockLevel}+
          </div>
          <h3 className="mt-1 text-xl font-bold text-white">{inspectPort.name}</h3>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">{inspectPort.environment}</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-300 space-y-1.5">
          <div className="font-semibold text-slate-200">Repère historique & culturel</div>
          <p className="text-slate-400 leading-relaxed">{inspectPort.historicalNote}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">Distance</div>
            <div className="mt-0.5 font-mono text-base font-bold text-cyan-300 tabular-nums">
              {isHere ? '0.0 NM' : `${distNm.toFixed(1)} NM`}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">Services</div>
            <div className="mt-0.5 text-xs font-medium text-slate-200">
              {inspectPort.hasWorkshop ? 'Atelier · ' : ''}
              {inspectPort.hasMedicalCenter ? 'Centre médical · ' : ''}
              Marché
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Activités portuaires</div>
          <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-300">
            {inspectPort.availableServices.map((srv, idx) => (
              <span key={srv}>
                {idx > 0 && <span className="mr-2 text-slate-600">·</span>}
                {srv}
              </span>
            ))}
          </div>
        </div>

        {isHere ? (
          <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-950/40 px-4 py-3 text-xs font-medium text-sky-200">
            <Anchor className="w-4 h-4 shrink-0" />
            Vous êtes actuellement amarré à {inspectPort.name}.
          </div>
        ) : !isUnlocked ? (
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-xs text-slate-400">
            <Lock className="w-4 h-4 shrink-0" />
            Débloquez ce port en atteignant le niveau {inspectPort.unlockLevel}.
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onPrepareVoyage(inspectPort.id)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <Navigation className="w-4 h-4" />
            Préparer la traversée vers {inspectPort.name}
          </button>
        )}
      </div>
    </div>
  );
};
