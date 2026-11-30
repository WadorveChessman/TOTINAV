import { BOATS } from '../data/boats';
import { RANKS } from '../data/levels';
import { OwnedBoatState, PlayerSaveData } from '../types';

export const SAVE_STORAGE_KEY = 'totinav_save_v2';
export const LEGACY_V1_KEY = 'totinav_save_v1';
export const BACKUP_STORAGE_KEY = 'totinav_backup_pre_migration';
export const CURRENT_SAVE_VERSION = 2;

export function createInitialOwnedBoats(): Record<string, OwnedBoatState> {
  return {
    petite_chaloupe: {
      id: 'petite_chaloupe',
      hullIntegrity: 100,
      engineHealth: 100,
      fuelL: BOATS[0].fuelCapacityL,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      insured: false,
      unavailableUntilTs: 0,
    },
  };
}

export function createDefaultSave(captainName = 'Kapitèn Jean'): PlayerSaveData {
  return {
    version: CURRENT_SAVE_VERSION,
    captainName: captainName.trim() || 'Kapitèn Jean',
    language: 'fr',
    xp: 0,
    level: 1,
    moneyHTG: 18500,
    reputation: 60,
    currentPortId: 'basse_terre',
    selectedBoatId: 'petite_chaloupe',
    ownedBoats: createInitialOwnedBoats(),
    equipmentIds: ['gilets', 'boussole'],
    cargoHold: [],
    unlockedPortIds: [...RANKS[0].unlockedPorts],
    unlockedMedalIds: [],
    stats: {
      voyagesCompleted: 0,
      voyagesWithoutAccident: 0,
      passengersTransported: 0,
      profitableTrades: 0,
      stormVoyagesCompleted: 0,
      rescuesCompleted: 0,
      sailboatVoyages: 0,
      totalDistanceNm: 0,
      prudentDeferrals: 0,
      wellPreparedVoyages: 0,
    },
    voyageHistory: [],
    accidentHistory: [],
    settings: {
      musicVolume: 0.45,
      sfxVolume: 0.7,
      muted: false,
      preferredCameraMode: 'FIXED_NORTH',
      showTouchControls: 'auto',
    },
  };
}

export function validateSaveData(raw: unknown): raw is PlayerSaveData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.captainName !== 'string' || obj.captainName.trim().length === 0) return false;
  if (typeof obj.moneyHTG !== 'number' || Number.isNaN(obj.moneyHTG)) return false;
  if (typeof obj.xp !== 'number' || Number.isNaN(obj.xp)) return false;
  if (typeof obj.level !== 'number' || obj.level < 1) return false;
  if (typeof obj.currentPortId !== 'string') return false;
  if (!obj.ownedBoats || typeof obj.ownedBoats !== 'object') return false;
  if (!Array.isArray(obj.equipmentIds)) return false;
  if (!Array.isArray(obj.unlockedPortIds)) return false;
  return true;
}

export function migrateSaveData(raw: Record<string, unknown>): PlayerSaveData {
  const base = createDefaultSave(typeof raw.captainName === 'string' ? raw.captainName : 'Kapitèn');
  const merged: PlayerSaveData = {
    ...base,
    ...(raw as Partial<PlayerSaveData>),
    version: CURRENT_SAVE_VERSION,
    stats: {
      ...base.stats,
      ...((raw.stats as Partial<PlayerSaveData['stats']>) ?? {}),
    },
    settings: {
      ...base.settings,
      ...((raw.settings as Partial<PlayerSaveData['settings']>) ?? {}),
    },
    accidentHistory: Array.isArray(raw.accidentHistory) ? (raw.accidentHistory as PlayerSaveData['accidentHistory']) : [],
    voyageHistory: Array.isArray(raw.voyageHistory) ? (raw.voyageHistory as PlayerSaveData['voyageHistory']) : [],
    cargoHold: Array.isArray(raw.cargoHold) ? (raw.cargoHold as PlayerSaveData['cargoHold']) : [],
    unlockedMedalIds: Array.isArray(raw.unlockedMedalIds) ? (raw.unlockedMedalIds as string[]) : [],
  };
  return merged;
}

export function loadSaveFromStorage(storage: Storage = window.localStorage): {
  save: PlayerSaveData | null;
  recoveredCorruption: boolean;
  migrated: boolean;
} {
  try {
    const rawStr = storage.getItem(SAVE_STORAGE_KEY);
    if (rawStr) {
      const parsed = JSON.parse(rawStr) as Record<string, unknown>;
      if (validateSaveData(parsed)) {
        if ((parsed.version as number) < CURRENT_SAVE_VERSION) {
          storage.setItem(BACKUP_STORAGE_KEY, rawStr);
          const migrated = migrateSaveData(parsed);
          storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(migrated));
          return { save: migrated, recoveredCorruption: false, migrated: true };
        }
        return { save: migrateSaveData(parsed), recoveredCorruption: false, migrated: false };
      }
      return { save: null, recoveredCorruption: true, migrated: false };
    }

    // Check legacy v1 key
    const v1Str = storage.getItem(LEGACY_V1_KEY);
    if (v1Str) {
      const parsedV1 = JSON.parse(v1Str) as Record<string, unknown>;
      storage.setItem(BACKUP_STORAGE_KEY, v1Str);
      const migrated = migrateSaveData(parsedV1);
      if (validateSaveData(migrated)) {
        storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(migrated));
        return { save: migrated, recoveredCorruption: false, migrated: true };
      }
    }

    return { save: null, recoveredCorruption: false, migrated: false };
  } catch {
    return { save: null, recoveredCorruption: true, migrated: false };
  }
}

export function persistSaveToStorage(
  save: PlayerSaveData,
  storage: Storage = window.localStorage
): boolean {
  if (!validateSaveData(save)) return false;
  try {
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ ...save, version: CURRENT_SAVE_VERSION }));
    return true;
  } catch {
    return false;
  }
}

export function exportSaveJSON(save: PlayerSaveData): string {
  return JSON.stringify({ ...save, version: CURRENT_SAVE_VERSION }, null, 2);
}

export function importSaveJSON(
  jsonText: string,
  storage: Storage = window.localStorage
): { ok: boolean; save?: PlayerSaveData; error?: string } {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const migrated = migrateSaveData(parsed);
    if (!validateSaveData(migrated)) {
      return { ok: false, error: 'Structure de sauvegarde invalide ou incomplète.' };
    }
    // Backup current valid save before overwriting
    const existing = storage.getItem(SAVE_STORAGE_KEY);
    if (existing) {
      storage.setItem(BACKUP_STORAGE_KEY, existing);
    }
    persistSaveToStorage(migrated, storage);
    return { ok: true, save: migrated };
  } catch {
    return { ok: false, error: 'Fichier JSON corrompu ou illisible.' };
  }
}

export function resetSaveStorage(storage: Storage = window.localStorage): void {
  const existing = storage.getItem(SAVE_STORAGE_KEY);
  if (existing) {
    storage.setItem(BACKUP_STORAGE_KEY, existing);
  }
  storage.removeItem(SAVE_STORAGE_KEY);
}
