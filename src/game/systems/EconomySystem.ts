import { getGoodById } from '../data/goods';
import { getPortById } from '../data/ports';
import { BoatSpec, CargoHoldEntry, FailureCause, OwnedBoatState, PlayerSaveData } from '../types';

export function getPortGoodPrice(portId: string, goodId: string, demandOffset = 0): number {
  const port = getPortById(portId);
  const good = getGoodById(goodId);
  const mod = port.priceModifiers[goodId] ?? 1.0;
  return Math.max(100, Math.round((good.basePriceHTG * mod * (1 + demandOffset)) / 25) * 25);
}

export function getCargoTotalWeight(hold: CargoHoldEntry[]): number {
  return hold.reduce((sum, entry) => sum + entry.quantity * getGoodById(entry.goodId).weightKgPerUnit, 0);
}

export function getCargoMarketValue(hold: CargoHoldEntry[], portId: string): number {
  return hold.reduce((sum, entry) => sum + entry.quantity * getPortGoodPrice(portId, entry.goodId), 0);
}

export function buyGood(
  save: PlayerSaveData,
  boatSpec: BoatSpec,
  portId: string,
  goodId: string,
  quantity: number
): { ok: boolean; error?: string; totalCostHTG?: number } {
  if (quantity <= 0) return { ok: false, error: 'Quantité invalide.' };
  const good = getGoodById(goodId);
  const price = getPortGoodPrice(portId, goodId);
  const totalCost = price * quantity;

  if (save.moneyHTG < totalCost) {
    return { ok: false, error: `Fonds insuffisants (${totalCost.toLocaleString()} HTG requis).` };
  }

  const currentWeight = getCargoTotalWeight(save.cargoHold);
  const addedWeight = good.weightKgPerUnit * quantity;
  if (currentWeight + addedWeight > boatSpec.maxCargoKg) {
    return { ok: false, error: `Capacité de cale dépassée (${boatSpec.maxCargoKg} kg max).` };
  }

  save.moneyHTG -= totalCost;
  const existing = save.cargoHold.find((c) => c.goodId === goodId);
  if (existing) {
    const newQty = existing.quantity + quantity;
    existing.avgPurchasePriceHTG = Math.round(
      (existing.avgPurchasePriceHTG * existing.quantity + totalCost) / newQty
    );
    existing.quantity = newQty;
  } else {
    save.cargoHold.push({ goodId, quantity, avgPurchasePriceHTG: price });
  }

  return { ok: true, totalCostHTG: totalCost };
}

export function sellGood(
  save: PlayerSaveData,
  portId: string,
  goodId: string,
  quantity: number
): { ok: boolean; error?: string; revenueHTG?: number; profitHTG?: number } {
  if (quantity <= 0) return { ok: false, error: 'Quantité invalide.' };
  const existing = save.cargoHold.find((c) => c.goodId === goodId);
  if (!existing || existing.quantity < quantity) {
    return { ok: false, error: 'Stock insuffisant dans la cale.' };
  }

  const unitSell = getPortGoodPrice(portId, goodId);
  const revenue = unitSell * quantity;
  const costBasis = existing.avgPurchasePriceHTG * quantity;
  const profit = revenue - costBasis;

  save.moneyHTG += revenue;
  existing.quantity -= quantity;
  if (existing.quantity <= 0) {
    save.cargoHold = save.cargoHold.filter((c) => c.goodId !== goodId);
  }
  if (profit > 0) {
    save.stats.profitableTrades += 1;
  }

  return { ok: true, revenueHTG: revenue, profitHTG: profit };
}

export function calculateRepairCostHTG(boatSpec: BoatSpec, boatState: OwnedBoatState): number {
  const hullMissing = Math.max(0, 100 - boatState.hullIntegrity);
  const engineMissing = boatSpec.propulsion === 'motor' ? Math.max(0, 100 - boatState.engineHealth) : 0;
  const baseFactor = boatSpec.maintenanceCostHTG / 100;
  return Math.round((hullMissing * baseFactor * 1.8 + engineMissing * baseFactor * 1.4) / 25) * 25;
}

export function calculateFailureFinances(params: {
  cause: FailureCause;
  boatSpec: BoatSpec;
  boatState: OwnedBoatState;
  cargoHold: CargoHoldEntry[];
  hasRadio: boolean;
  missionRewardHTG: number;
  waveHeightM?: number;
  distanceNm?: number;
}): {
  repairCostHTG: number;
  rescueTowFeeHTG: number;
  lostCargoValueHTG: number;
  insurancePayoutHTG: number;
  netLossHTG: number;
} {
  const { cause, boatSpec, boatState, cargoHold, hasRadio } = params;
  const waveH = params.waveHeightM ?? 1.4;
  const distNm = params.distanceNm ?? 2.0;

  const cargoValue = cargoHold.reduce(
    (s, c) => s + c.quantity * c.avgPurchasePriceHTG,
    0
  );

  // Real repair cost reflects actual hull & engine damage rather than a static constant floor
  let repairCostHTG = calculateRepairCostHTG(boatSpec, boatState);
  const hullDmgRatio = Math.max(0.2, (100 - boatState.hullIntegrity) / 100);
  const distanceFactor = Math.min(2.2, 0.75 + distNm * 0.16);
  const seaSeverityFactor = Math.min(1.9, 0.8 + waveH * 0.32);
  const massScale = Math.max(0.85, Math.min(2.4, boatSpec.massKg / 1400));

  let rescueTowFeeHTG = 0;
  let lostCargoValueHTG = 0;

  if (cause === 'ABANDON_VOLONTAIRE') {
    rescueTowFeeHTG = 0;
    lostCargoValueHTG = 0;
  } else if (cause === 'NAUFRAGE_TEMPETE' || cause === 'CHAVIREMENT' || cause === 'COQUE_DETRUITE') {
    const salvageBase = Math.round(boatSpec.maintenanceCostHTG * (0.95 + hullDmgRatio * 1.45) * seaSeverityFactor);
    repairCostHTG = Math.max(repairCostHTG, salvageBase);
    const rawTow = (1800 + Math.round(distNm * 380 + waveH * 650)) * massScale;
    rescueTowFeeHTG = Math.round((hasRadio ? rawTow * 0.68 : rawTow) / 50) * 50;
    const cargoLossPct = Math.min(0.95, 0.55 + waveH * 0.12);
    lostCargoValueHTG = Math.round(cargoValue * cargoLossPct);
  } else if (cause === 'ECHOUEMENT') {
    const groundingBase = Math.round(boatSpec.maintenanceCostHTG * (0.85 + hullDmgRatio * 1.15));
    repairCostHTG = Math.max(repairCostHTG, groundingBase);
    const rawTow = (1450 + Math.round(distNm * 310)) * massScale;
    rescueTowFeeHTG = Math.round((hasRadio ? rawTow * 0.7 : rawTow) / 50) * 50;
    lostCargoValueHTG = Math.round(cargoValue * (0.3 + hullDmgRatio * 0.25));
  } else if (cause === 'PANNE_CARBURANT') {
    const rawTow = (1200 + Math.round(distNm * 280)) * massScale;
    rescueTowFeeHTG = Math.round((hasRadio ? rawTow * 0.65 : rawTow) / 50) * 50;
  }

  let insurancePayoutHTG = 0;
  if (boatState.insured && cause !== 'ABANDON_VOLONTAIRE') {
    insurancePayoutHTG = Math.round((repairCostHTG + rescueTowFeeHTG) * 0.55);
  }

  const netLossHTG = Math.max(0, repairCostHTG + rescueTowFeeHTG - insurancePayoutHTG);

  return {
    repairCostHTG,
    rescueTowFeeHTG,
    lostCargoValueHTG,
    insurancePayoutHTG,
    netLossHTG,
  };
}
