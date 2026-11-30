import {
  ISLAND_POLYGONS,
  PORTS,
  REEF_ZONES,
  SANDBAR_ZONES,
  SEA_CURRENTS,
} from '../data/ports';
import { FloatingHazard, NpcVessel } from '../types';

export function renderMaritimeWorldMap(
  ctx: CanvasRenderingContext2D,
  targetPortId: string,
  hasGps: boolean,
  hazards: FloatingHazard[],
  npcs: NpcVessel[],
  timeSec: number
): void {
  // 1. Subtle sea current flow arrows
  for (const cur of SEA_CURRENTS) {
    ctx.save();
    ctx.translate(cur.x, cur.y);
    ctx.rotate(cur.dirRad);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 2;
    for (let k = -1; k <= 1; k++) {
      const offset = ((timeSec * 25 + k * 60) % 140) - 70;
      ctx.beginPath();
      ctx.moveTo(k * 55, offset + 18);
      ctx.lineTo(k * 55, offset - 18);
      ctx.lineTo(k * 55 - 6, offset - 10);
      ctx.moveTo(k * 55, offset - 18);
      ctx.lineTo(k * 55 + 6, offset - 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Sandbars (shallow turquoise/golden ovals)
  for (const sb of SANDBAR_ZONES) {
    ctx.save();
    ctx.translate(sb.x, sb.y);
    ctx.rotate(sb.rotation);
    ctx.fillStyle = 'rgba(253, 230, 138, 0.34)';
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, sb.rx, sb.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 3. Reefs (visible coral rocks + breaking white surf; submerged ones harder to see without GPS)
  for (const reef of REEF_ZONES) {
    const surfPulse = 1 + Math.sin(timeSec * 3.2 + reef.x) * 0.06;
    if (!reef.submerged) {
      // Breaking white surf ring
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(reef.x, reef.y, reef.radius * surfPulse, 0, Math.PI * 2);
      ctx.stroke();

      // Coral/rock formations
      ctx.fillStyle = 'rgba(15, 118, 110, 0.65)';
      ctx.beginPath();
      ctx.arc(reef.x, reef.y, reef.radius * 0.86, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(reef.x - reef.radius * 0.25, reef.y - 4, reef.radius * 0.28, 0, Math.PI * 2);
      ctx.arc(reef.x + reef.radius * 0.22, reef.y + 6, reef.radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Submerged reef: faint turquoise patch, clearer if GPS equipped
      ctx.fillStyle = hasGps ? 'rgba(245, 158, 11, 0.26)' : 'rgba(20, 184, 166, 0.16)';
      ctx.beginPath();
      ctx.arc(reef.x, reef.y, reef.radius, 0, Math.PI * 2);
      ctx.fill();
      if (hasGps) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // 4. Islands & Mainland Grande Terre
  for (const island of ISLAND_POLYGONS) {
    // Shallow coastal water aura
    ctx.save();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.38)';
    ctx.lineWidth = 24;
    ctx.lineJoin = 'round';
    tracePoly(ctx, island.points);
    ctx.stroke();

    // Sandy beach rim
    ctx.strokeStyle = island.beachColor;
    ctx.lineWidth = 11;
    tracePoly(ctx, island.points);
    ctx.stroke();

    // Lush tropical land fill
    ctx.fillStyle = island.color;
    tracePoly(ctx, island.points);
    ctx.fill();

    // Mountain ridge highlights
    if (island.ridgePoints && island.ridgePoints.length >= 2) {
      ctx.strokeStyle = '#14472a';
      ctx.lineWidth = 28;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(island.ridgePoints[0].x, island.ridgePoints[0].y);
      for (let i = 1; i < island.ridgePoints.length; i++) {
        ctx.lineTo(island.ridgePoints[i].x, island.ridgePoints[i].y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#2d7a4d';
      ctx.lineWidth = 10;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Ports: wooden piers, village roofs, docking beacons
  for (const port of PORTS) {
    const isTarget = port.id === targetPortId;

    // Pier extending toward harbor water
    ctx.save();
    ctx.translate(port.x, port.y);

    // Docking zone ring
    ctx.strokeStyle = isTarget
      ? `rgba(251, 191, 36, ${(0.55 + Math.sin(timeSec * 4) * 0.25).toFixed(2)})`
      : 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = isTarget ? 3 : 1.4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, port.dockRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Wooden dock structure on landward edge
    const shoreOffset = port.region === 'tortue' ? -36 : 36;
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-16, shoreOffset > 0 ? 12 : -36, 32, 24);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-6, shoreOffset > 0 ? 4 : -18, 12, 20);

    // Colorful Haitian coastal market roofs near shore
    const roofColors = ['#dc2626', '#2563eb', '#f59e0b', '#10b981'];
    for (let h = -2; h <= 2; h++) {
      if (h === 0) continue;
      ctx.fillStyle = roofColors[Math.abs(h) % roofColors.length];
      ctx.fillRect(h * 16 - 6, shoreOffset > 0 ? 40 : -52, 12, 10);
    }

    // Port beacon
    if (isTarget) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Floating debris hazards
  for (const haz of hazards) {
    ctx.save();
    ctx.translate(haz.x, haz.y);
    if (haz.kind === 'tronc') {
      ctx.rotate(0.4);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-12, -4, 24, 8);
    } else {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7. NPC vessels & distressed boats
  for (const npc of npcs) {
    ctx.save();
    ctx.translate(npc.x, npc.y);
    ctx.rotate(npc.headingRad);
    ctx.fillStyle = npc.kind === 'detresse' ? '#ef4444' : '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.quadraticCurveTo(9, 0, 6, 15);
    ctx.lineTo(-6, 15);
    ctx.quadraticCurveTo(-9, 0, 0, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (npc.kind === 'detresse' && !npc.assisted) {
      const flare = 12 + Math.sin(timeSec * 6) * 5;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(npc.x, npc.y, flare, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}
