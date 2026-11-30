import { EQUIPMENT_ITEMS } from '../data/equipment';
import { getRankForXP, MEDALS } from '../data/levels';
import { AccidentRecord, PlayerSaveData, VoyageRecord } from '../types';

export function checkAndUnlockMedals(save: PlayerSaveData): string[] {
  const newlyUnlocked: string[] = [];

  const grant = (id: string) => {
    if (!save.unlockedMedalIds.includes(id)) {
      save.unlockedMedalIds.push(id);
      const med = MEDALS.find((m) => m.id === id);
      if (med) newlyUnlocked.push(med.name);
    }
  };

  if (save.stats.voyagesCompleted >= 1) grant('premier_voyage');
  if (save.stats.passengersTransported >= 100) grant('cent_passagers');
  if (save.stats.profitableTrades >= 10) grant('dix_commerces');
  if (save.stats.voyagesWithoutAccident >= 10) grant('dix_sans_accident');
  if (save.stats.stormVoyagesCompleted >= 1) grant('meteo_difficile');
  if (save.stats.rescuesCompleted >= 1) grant('secours_mer');
  if (save.stats.sailboatVoyages >= 5) grant('maitre_voilier');
  if (save.equipmentIds.length >= EQUIPMENT_ITEMS.length && save.reputation >= 90) {
    grant('excellence_securite');
  }
  if (save.voyageHistory.some((v) => v.success && v.destinationPortId === 'cap_haitien')) {
    grant('route_du_cap');
  }

  return newlyUnlocked;
}

export function applyCareerProgression(
  save: PlayerSaveData,
  xpGain: number,
  reputationDelta: number
): { leveledUpTo?: number } {
  const prevLevel = save.level;
  save.xp = Math.max(0, save.xp + xpGain);
  save.reputation = Math.max(0, Math.min(100, save.reputation + reputationDelta));

  const newRank = getRankForXP(save.xp);
  save.level = newRank.level;
  for (const pid of newRank.unlockedPorts) {
    if (!save.unlockedPortIds.includes(pid)) {
      save.unlockedPortIds.push(pid);
    }
  }

  return {
    leveledUpTo: newRank.level > prevLevel ? newRank.level : undefined,
  };
}

export function recordVoyage(save: PlayerSaveData, record: VoyageRecord): void {
  save.voyageHistory.unshift(record);
  if (save.voyageHistory.length > 60) {
    save.voyageHistory = save.voyageHistory.slice(0, 60);
  }
}

export function recordAccident(save: PlayerSaveData, record: AccidentRecord): void {
  save.accidentHistory.unshift(record);
  if (save.accidentHistory.length > 40) {
    save.accidentHistory = save.accidentHistory.slice(0, 40);
  }
}
