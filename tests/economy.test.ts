import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { createDefaultSave } from '../src/game/storage/SaveManager';
import { buyGood, getPortGoodPrice, sellGood } from '../src/game/systems/EconomySystem';

describe('Economy & Trade System', () => {
  it('prevents purchases with insufficient funds or exceeding cargo capacity', () => {
    const save = createDefaultSave('Testeur');
    save.moneyHTG = 500;
    const spec = getBoatSpec('petite_chaloupe');

    const noMoney = buyGood(save, spec, 'basse_terre', 'riz', 1);
    expect(noMoney.ok).toBe(false);

    save.moneyHTG = 500000;
    const tooHeavy = buyGood(save, spec, 'basse_terre', 'ciment', 20); // 840kg > 350kg
    expect(tooHeavy.ok).toBe(false);
  });

  it('prevents selling goods not in cargo hold and calculates trade profits accurately', () => {
    const save = createDefaultSave('Commerçant');
    save.moneyHTG = 50000;
    const spec = getBoatSpec('chaloupe_commerciale');

    const missing = sellGood(save, 'port_de_paix', 'poisson', 1);
    expect(missing.ok).toBe(false);

    // Buy fish cheap in Cayonne, sell high in Cap-Haitien
    const buyPrice = getPortGoodPrice('cayonne', 'poisson');
    const sellPrice = getPortGoodPrice('cap_haitien', 'poisson');
    expect(sellPrice).toBeGreaterThan(buyPrice);

    const b = buyGood(save, spec, 'cayonne', 'poisson', 5);
    expect(b.ok).toBe(true);

    const s = sellGood(save, 'cap_haitien', 'poisson', 5);
    expect(s.ok).toBe(true);
    expect(s.profitHTG).toBeGreaterThan(0);
    expect(save.stats.profitableTrades).toBe(1);
  });
});
