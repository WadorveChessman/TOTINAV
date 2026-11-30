import { describe, expect, it } from 'vitest';
import {
  BACKUP_STORAGE_KEY,
  createDefaultSave,
  CURRENT_SAVE_VERSION,
  exportSaveJSON,
  importSaveJSON,
  LEGACY_V1_KEY,
  loadSaveFromStorage,
  persistSaveToStorage,
  SAVE_STORAGE_KEY,
} from '../src/game/storage/SaveManager';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('LocalStorage Save, Migration & Corruption Recovery', () => {
  it('saves, exports, and re-imports valid JSON without data loss', () => {
    const storage = createMemoryStorage();
    const save = createDefaultSave('Kapitèn Pierrot');
    save.xp = 520;
    save.moneyHTG = 42000;
    save.equipmentIds.push('gps');

    expect(persistSaveToStorage(save, storage)).toBe(true);
    const json = exportSaveJSON(save);

    const otherStorage = createMemoryStorage();
    const imported = importSaveJSON(json, otherStorage);
    expect(imported.ok).toBe(true);
    expect(imported.save?.captainName).toBe('Kapitèn Pierrot');
    expect(imported.save?.xp).toBe(520);
    expect(imported.save?.equipmentIds).toContain('gps');
  });

  it('backs up and migrates v1 saves safely to v2', () => {
    const storage = createMemoryStorage();
    const legacyV1 = {
      version: 1,
      captainName: 'Ansyen Kapitèn',
      xp: 200,
      level: 2,
      moneyHTG: 25000,
      currentPortId: 'port_de_paix',
      ownedBoats: createDefaultSave('Ansyen').ownedBoats,
      equipmentIds: ['gilets', 'boussole'],
      unlockedPortIds: ['basse_terre', 'port_de_paix'],
    };
    storage.setItem(LEGACY_V1_KEY, JSON.stringify(legacyV1));

    const loaded = loadSaveFromStorage(storage);
    expect(loaded.migrated).toBe(true);
    expect(loaded.save?.version).toBe(CURRENT_SAVE_VERSION);
    expect(loaded.save?.captainName).toBe('Ansyen Kapitèn');
    expect(storage.getItem(BACKUP_STORAGE_KEY)).not.toBeNull();
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();
  });

  it('rejects corrupted JSON without overwriting valid existing save', () => {
    const storage = createMemoryStorage();
    const valid = createDefaultSave('Kapitèn Sûr');
    persistSaveToStorage(valid, storage);

    const badImport = importSaveJSON('{corrupted_json', storage);
    expect(badImport.ok).toBe(false);

    const reloaded = loadSaveFromStorage(storage);
    expect(reloaded.save?.captainName).toBe('Kapitèn Sûr');
  });
});
