import { ISLAND_POLYGONS, PORTS, REEF_ZONES, SANDBAR_ZONES, WORLD_HEIGHT, WORLD_WIDTH } from '../data/ports';
import { BoatNavState, BoatSpec, FailureCause, FloatingHazard, NpcVessel, ReefZone, Vec2 } from '../types';

export type CollisionSeverity = 'none' | 'legere' | 'serieuse' | 'echouement' | 'naufrage';

export interface CollisionOutcome {
  severity: CollisionSeverity;
  failureCause?: FailureCause;
  hullDamagePct: number;
  message: string | null;
  cargoShiftDelta: number;
  nearReefWarning: ReefZone | null;
  dockedPortId: string | null;
  rescuedNpcId: number | null;
}

export function pointInPolygon(px: number, py: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getBoatHullPoints(x: number, y: number, headingRad: number, spec: BoatSpec): Vec2[] {
  const halfL = spec.lengthPx * 0.45;
  const halfW = spec.widthPx * 0.45;
  const sin = Math.sin(headingRad);
  const cos = Math.cos(headingRad);

  const localPts: Vec2[] = [
    { x: 0, y: -halfL }, // Bow
    { x: halfW * 0.85, y: -halfL * 0.35 },
    { x: -halfW * 0.85, y: -halfL * 0.35 },
    { x: halfW, y: halfL * 0.3 },
    { x: -halfW, y: halfL * 0.3 },
    { x: 0, y: halfL }, // Stern
  ];

  return localPts.map((p) => ({
    x: x + p.x * cos - p.y * sin,
    y: y + p.x * sin + p.y * cos,
  }));
}

export function resolveHullCollision(
  state: BoatNavState,
  spec: BoatSpec,
  hullUpgradeLevel: number,
  targetPortId: string,
  hazards: FloatingHazard[],
  npcs: NpcVessel[],
  impactCooldownRef: { value: number },
  dt: number
): CollisionOutcome {
  if (impactCooldownRef.value > 0) {
    impactCooldownRef.value = Math.max(0, impactCooldownRef.value - dt);
  }

  const outcome: CollisionOutcome = {
    severity: 'none',
    hullDamagePct: 0,
    message: null,
    cargoShiftDelta: 0,
    nearReefWarning: null,
    dockedPortId: null,
    rescuedNpcId: null,
  };

  // Keep inside world sea boundaries
  const margin = 35;
  if (state.x < margin) {
    state.x = margin;
    state.vx = Math.abs(state.vx) * 0.4;
  } else if (state.x > WORLD_WIDTH - margin) {
    state.x = WORLD_WIDTH - margin;
    state.vx = -Math.abs(state.vx) * 0.4;
  }
  if (state.y < margin) {
    state.y = margin;
    state.vy = Math.abs(state.vy) * 0.4;
  } else if (state.y > WORLD_HEIGHT - margin) {
    state.y = WORLD_HEIGHT - margin;
    state.vy = -Math.abs(state.vy) * 0.4;
  }

  // Check harbor docking zone first
  for (const port of PORTS) {
    const dist = Math.hypot(state.x - port.x, state.y - port.y);
    if (dist <= port.dockRadius && (port.id === targetPortId || state.speedKnots < 6.5)) {
      if (port.id === targetPortId && state.speedKnots <= 8.5) {
        outcome.dockedPortId = port.id;
        return outcome;
      }
    }
  }

  // Check assistance to distressed NPC vessels
  for (const npc of npcs) {
    if (npc.kind === 'detresse' && !npc.assisted) {
      const d = Math.hypot(state.x - npc.x, state.y - npc.y);
      if (d <= npc.radius + spec.lengthPx * 0.7) {
        npc.assisted = true;
        outcome.rescuedNpcId = npc.id;
        outcome.message = `Assistance portée à « ${npc.name} » ! Cap sur le port de destination.`;
      }
    }
  }

  const hullPoints = getBoatHullPoints(state.x, state.y, state.headingRad, spec);
  const hullStrength = spec.hullResistance * (1 + hullUpgradeLevel * 0.16);

  // Check proximity warning for reefs
  let closestReefDist = Infinity;
  for (const reef of REEF_ZONES) {
    const d = Math.hypot(state.x - reef.x, state.y - reef.y) - reef.radius;
    if (d < 130 && d < closestReefDist) {
      closestReefDist = d;
      outcome.nearReefWarning = reef;
    }

    // Check actual hull intersection with reef
    const hitReef = hullPoints.some((pt) => Math.hypot(pt.x - reef.x, pt.y - reef.y) <= reef.radius);
    if (hitReef && impactCooldownRef.value <= 0) {
      impactCooldownRef.value = 0.85;
      const impactSpeed = state.speedKnots;
      const dangerMult = reef.dangerLevel === 'critique' ? 1.35 : reef.dangerLevel === 'eleve' ? 1.1 : 0.85;
      const damage = Math.round(((5 + impactSpeed * 3.1) * dangerMult) / hullStrength);

      state.hullIntegrity = Math.max(0, state.hullIntegrity - damage);
      state.damageFlash = 1.0;

      // Classify severity based on speed, reef danger, and remaining hull
      if (state.hullIntegrity <= 0) {
        state.sunk = true;
        state.vx = 0;
        state.vy = 0;
        outcome.severity = 'naufrage';
        outcome.failureCause = 'NAUFRAGE_TEMPETE';
        outcome.hullDamagePct = damage;
        outcome.message = `Naufrage sur ${reef.name} ! La coque a cédé sous l'impact.`;
        return outcome;
      }

      if (impactSpeed >= 10.5 || (impactSpeed >= 7.5 && reef.dangerLevel === 'critique')) {
        // Irreversible grounding!
        state.grounded = true;
        state.vx = 0;
        state.vy = 0;
        state.speedKnots = 0;
        outcome.severity = 'echouement';
        outcome.failureCause = 'ECHOUEMENT';
        outcome.hullDamagePct = damage;
        outcome.message = `ÉCHOUEMENT IRRÉVERSIBLE sur ${reef.name} (${impactSpeed.toFixed(1)} nds) !`;
        return outcome;
      }

      // Push boat off reef gently if low/medium speed
      const awayX = state.x - reef.x;
      const awayY = state.y - reef.y;
      const awayLen = Math.max(1, Math.hypot(awayX, awayY));
      state.x += (awayX / awayLen) * 14;
      state.y += (awayY / awayLen) * 14;
      state.vx = (awayX / awayLen) * 28;
      state.vy = (awayY / awayLen) * 28;

      if (impactSpeed >= 5.5) {
        state.throttle = Math.min(state.throttle, 0.2);
        outcome.severity = 'serieuse';
        outcome.hullDamagePct = damage;
        outcome.cargoShiftDelta = (Math.random() > 0.5 ? 1 : -1) * 0.22;
        outcome.message = `Collision sérieuse avec ${reef.name} (-${damage}% coque) !`;
      } else {
        outcome.severity = 'legere';
        outcome.hullDamagePct = damage;
        outcome.message = `Talonnement léger sur ${reef.name} (-${damage}% coque).`;
      }
      return outcome;
    }
  }

  // Check island / mainland coastline collision
  for (const island of ISLAND_POLYGONS) {
    const hitShore = hullPoints.some((pt) => pointInPolygon(pt.x, pt.y, island.points));
    if (hitShore && impactCooldownRef.value <= 0) {
      impactCooldownRef.value = 0.7;
      const impactSpeed = state.speedKnots;
      const damage = Math.round((4 + impactSpeed * 2.4) / hullStrength);
      state.hullIntegrity = Math.max(0, state.hullIntegrity - damage);
      state.damageFlash = 1.0;

      if (state.hullIntegrity <= 0) {
        state.sunk = true;
        outcome.severity = 'naufrage';
        outcome.failureCause = 'COQUE_DETRUITE';
        outcome.hullDamagePct = damage;
        outcome.message = `Coque brisée contre la côte de ${island.name} !`;
        return outcome;
      }

      if (impactSpeed >= 12.0) {
        state.grounded = true;
        state.vx = 0;
        state.vy = 0;
        outcome.severity = 'echouement';
        outcome.failureCause = 'ECHOUEMENT';
        outcome.hullDamagePct = damage;
        outcome.message = `Échouement violent sur le littoral de ${island.name} !`;
        return outcome;
      }

      // Bounce back into water
      state.x -= state.vx * 0.22;
      state.y -= state.vy * 0.22;
      state.vx *= -0.35;
      state.vy *= -0.35;
      outcome.severity = impactSpeed >= 6 ? 'serieuse' : 'legere';
      outcome.hullDamagePct = damage;
      outcome.message = `Contact littoral (${island.name}) : -${damage}% coque.`;
      return outcome;
    }
  }

  // Sandbars: drag slowdown + mild scrape if fast
  for (const sb of SANDBAR_ZONES) {
    const dx = state.x - sb.x;
    const dy = state.y - sb.y;
    const cos = Math.cos(-sb.rotation);
    const sin = Math.sin(-sb.rotation);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const normDist = (lx * lx) / (sb.rx * sb.rx) + (ly * ly) / (sb.ry * sb.ry);
    if (normDist <= 1.0) {
      state.vx *= 0.94;
      state.vy *= 0.94;
      if (state.speedKnots > 8 && impactCooldownRef.value <= 0) {
        impactCooldownRef.value = 1.2;
        const dmg = Math.max(2, Math.round(4 / hullStrength));
        state.hullIntegrity = Math.max(0, state.hullIntegrity - dmg);
        outcome.severity = 'legere';
        outcome.hullDamagePct = dmg;
        outcome.message = `Frottement sur ${sb.name} : ralentissez !`;
      }
    }
  }

  // Floating debris hazards
  for (const haz of hazards) {
    const d = Math.hypot(state.x - haz.x, state.y - haz.y);
    if (d <= haz.radius + spec.widthPx * 0.55 && impactCooldownRef.value <= 0) {
      impactCooldownRef.value = 1.0;
      const dmg = Math.round((4 + state.speedKnots * 1.1) / hullStrength);
      state.hullIntegrity = Math.max(0, state.hullIntegrity - dmg);
      state.damageFlash = 0.85;
      state.vx *= 0.55;
      state.vy *= 0.55;
      outcome.severity = state.speedKnots > 10 ? 'serieuse' : 'legere';
      outcome.hullDamagePct = dmg;
      outcome.message = `Choc avec un obstacle flottant (-${dmg}% coque) !`;
      if (state.hullIntegrity <= 0) {
        state.sunk = true;
        outcome.severity = 'naufrage';
        outcome.failureCause = 'COQUE_DETRUITE';
      }
      return outcome;
    }
  }

  return outcome;
}
