import { EQUIPMENT_ITEMS } from '../data/equipment';
import { getRankForXP, MEDALS } from '../data/levels';
import {
  AccidentRecord,
  ForecastLevel,
  PlayerSaveData,
  VoyageDecisionBonuses,
  VoyageRecord,
} from '../types';

export function evaluateVoyageDecisionBonuses(params: {
  preparationScore: number;
  boatSuitability: 'adapte' | 'limite' | 'inadapte';
  forecastLevel: ForecastLevel;
  finalHull: number;
  distanceNm: number;
  prudenceDeferred: boolean;
}): VoyageDecisionBonuses {
  const {
    preparationScore,
    boatSuitability,
    forecastLevel,
    finalHull,
    distanceNm,
    prudenceDeferred,
  } = params;

  const labels: string[] = [];
  let preparationXp = 0;
  let weatherAdaptationXp = 0;
  let safeVoyageBonusHTG = 0;
  let reputationBonus = 0;

  if (preparationScore >= 80) {
    preparationXp = 20;
    labels.push('Préparation complète vérifiée (+20 XP)');
  } else if (preparationScore >= 60) {
    preparationXp = 10;
    labels.push('Préparation satisfaisante (+10 XP)');
  }

  if (boatSuitability === 'adapte') {
    weatherAdaptationXp = forecastLevel === 'FAVORABLE' ? 15 : 10;
    reputationBonus += forecastLevel === 'FAVORABLE' && preparationScore >= 80 ? 2 : 1;
    labels.push(
      `Navire adapté aux conditions ${forecastLevel.toLowerCase()} (+${weatherAdaptationXp} XP, +${reputationBonus} Rép.)`
    );
  }

  const noAccident = finalHull >= 95;
  if (noAccident) {
    safeVoyageBonusHTG = Math.round((preparationScore >= 80 ? 450 : 250) + distanceNm * 65);
    labels.push(`Prime traversée sans accident (+${safeVoyageBonusHTG.toLocaleString()} HTG)`);
  }

  const prudenceRecognition =
    prudenceDeferred && (forecastLevel === 'FAVORABLE' || forecastLevel === 'VARIABLE');
  if (prudenceRecognition) {
    reputationBonus += 2;
    preparationXp += 15;
    labels.push('Reconnaissance Capitaine Prudent : attente d’une accalmie (+15 XP, +2 Rép.)');
  }

  return {
    preparationXp,
    weatherAdaptationXp,
    safeVoyageBonusHTG,
    reputationBonus,
    prudenceRecognition,
    labels,
  };
}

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
