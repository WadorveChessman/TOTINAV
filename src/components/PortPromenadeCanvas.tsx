import React, { useEffect, useRef, useState } from 'react';
import {
  createPortNpcs,
  PortCaptainActor,
  PortNpcActor,
  renderPortPromenade,
} from '../game/renderers/PortSceneRenderer';

interface PortPromenadeCanvasProps {
  portName: string;
  hasWorkshop: boolean;
  onNavigateTab: (tab: 'MARKET' | 'WORKSHOP' | 'MISSIONS' | 'EQUIPMENT') => void;
}

export const PortPromenadeCanvas: React.FC<PortPromenadeCanvasProps> = ({
  portName,
  hasWorkshop,
  onNavigateTab,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const npcsRef = useRef<PortNpcActor[]>([]);
  const captainRef = useRef<PortCaptainActor>({
    x: 400,
    y: 235,
    vx: 0,
    vy: 0,
    facing: 1,
    walkCycle: 0,
    moving: false,
  });
  const targetPointRef = useRef<{ x: number; y: number } | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});

  const [activeNpc, setActiveNpc] = useState<PortNpcActor | null>(null);

  useEffect(() => {
    npcsRef.current = createPortNpcs(portName, hasWorkshop);
    setActiveNpc(npcsRef.current[0] ?? null);
  }, [portName, hasWorkshop]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let last = performance.now();
    let elapsed = 0;
    let raf = 0;
    let lastNearId: string | null = null;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      elapsed += dt;

      const cap = captainRef.current;
      let dx = 0;
      let dy = 0;
      if (keysRef.current['ArrowLeft'] || keysRef.current['KeyA']) dx -= 1;
      if (keysRef.current['ArrowRight'] || keysRef.current['KeyD']) dx += 1;
      if (keysRef.current['ArrowUp'] || keysRef.current['KeyW']) dy -= 1;
      if (keysRef.current['ArrowDown'] || keysRef.current['KeyS']) dy += 1;

      if (dx !== 0 || dy !== 0) {
        targetPointRef.current = null;
      } else if (targetPointRef.current) {
        const tx = targetPointRef.current.x - cap.x;
        const ty = targetPointRef.current.y - cap.y;
        const d = Math.hypot(tx, ty);
        if (d < 8) {
          targetPointRef.current = null;
        } else {
          dx = tx / d;
          dy = ty / d;
        }
      }

      const speed = 155;
      cap.moving = Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05;
      if (cap.moving) {
        const len = Math.hypot(dx, dy) || 1;
        cap.x += (dx / len) * speed * dt;
        cap.y += (dy / len) * speed * dt;
        cap.walkCycle += dt;
      }

      // Dock walkable bounds & NPC collision pushback
      cap.x = Math.max(36, Math.min(764, cap.x));
      cap.y = Math.max(188, Math.min(286, cap.y));

      let nearNpc: PortNpcActor | null = null;
      let minDist = 56;
      for (const npc of npcsRef.current) {
        const dist = Math.hypot(cap.x - npc.x, cap.y - npc.y);
        if (dist < 22) {
          const pushX = (cap.x - npc.x) / (dist || 1);
          const pushY = (cap.y - npc.y) / (dist || 1);
          cap.x = npc.x + pushX * 22;
          cap.y = npc.y + pushY * 22;
        }
        if (dist < minDist) {
          minDist = dist;
          nearNpc = npc;
        }
      }

      if ((nearNpc?.id ?? null) !== lastNearId) {
        lastNearId = nearNpc?.id ?? null;
        if (nearNpc) setActiveNpc(nearNpc);
      }

      renderPortPromenade(
        ctx,
        canvas.width,
        canvas.height,
        cap,
        npcsRef.current,
        nearNpc?.id ?? null,
        portName,
        elapsed
      );
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [portName]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * 800;
    const vy = ((e.clientY - rect.top) / rect.height) * 360;
    targetPointRef.current = { x: vx, y: Math.max(188, Math.min(286, vy)) };
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden">
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={800}
          height={320}
          onClick={handleCanvasClick}
          className="block w-full h-auto cursor-pointer"
        />
        <div className="absolute bottom-2 right-2 rounded-md bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300">
          Cliquez sur le quai ou utilisez les flèches pour marcher
        </div>
      </div>

      {activeNpc && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/60 p-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <span>{activeNpc.name}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 font-normal">{activeNpc.roleLabel}</span>
            </div>
            <p className="mt-1 text-sm text-slate-200">« {activeNpc.dialogue} »</p>
          </div>
          {activeNpc.actionTab && (
            <button
              type="button"
              onClick={() => onNavigateTab(activeNpc.actionTab!)}
              className="shrink-0 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              {activeNpc.actionTab === 'MARKET'
                ? 'Ouvrir le marché'
                : activeNpc.actionTab === 'WORKSHOP'
                ? 'Visiter l’atelier'
                : 'Voir les missions'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
