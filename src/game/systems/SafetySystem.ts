import { getEquipmentById } from '../data/equipment';
import { getGoodById } from '../data/goods';
import { getDistanceNm, getPortById } from '../data/ports';
import {
  BoatSpec,
  CargoHoldEntry,
  ForecastLevel,
  Mission,
  OwnedBoatState,
  PreparationCheckItem,
  RouteWeatherForecast,
  SafetyCheckReport,
  WeatherState,
} from '../types';

export function evaluatePreDepartureSafety(params: {
  boatSpec: BoatSpec;
  boatState: OwnedBoatState;
  equipmentIds: string[];
  cargoHold: CargoHoldEntry[];
  passengersCount: number;
  mission?: Mission | null;
  originPortId: string;
  destinationPortId: string;
  weather: WeatherState;
  forecast?: RouteWeatherForecast;
  cargoBalanced?: boolean;
  allowOverloadForTest?: boolean;
}): SafetyCheckReport {
  const {
    boatSpec,
    boatState,
    equipmentIds,
    cargoHold,
    passengersCount,
    mission,
    originPortId,
    destinationPortId,
    weather,
    forecast,
    cargoBalanced = true,
  } = params;

  const blockers: string[] = [];
  const warnings: string[] = [];

  const totalCargoKg = cargoHold.reduce(
    (sum, item) => sum + item.quantity * getGoodById(item.goodId).weightKgPerUnit,
    0
  );
  const passengerWeightKg = passengersCount * 72;
  const maxCombinedKg = boatSpec.maxCargoKg + boatSpec.maxPassengers * 72;
  const overloadRatio = (totalCargoKg + passengerWeightKg) / Math.max(1, maxCombinedKg);
  const distNm = getDistanceNm(getPortById(originPortId), getPortById(destinationPortId));

  // Availability & Mechanical checks
  if (boatState.unavailableUntilTs > Date.now()) {
    blockers.push('Ce bateau est immobilisé à l’atelier pour réparations.');
  }

  if (boatState.hullIntegrity < 30) {
    blockers.push(`Coque trop endommagée (${Math.round(boatState.hullIntegrity)}%). Réparez avant d’appareiller.`);
  } else if (boatState.hullIntegrity < 65) {
    warnings.push(`Coque affaiblie (${Math.round(boatState.hullIntegrity)}%). Réparation recommandée.`);
  }

  if (boatSpec.propulsion === 'motor' && boatState.engineHealth < 25) {
    blockers.push(`Moteur défaillant (${Math.round(boatState.engineHealth)}%). Révision obligatoire.`);
  } else if (boatSpec.propulsion === 'motor' && boatState.engineHealth < 65) {
    warnings.push(`Moteur fatigué (${Math.round(boatState.engineHealth)}%). Révision conseillée avant départ.`);
  }

  // Capacity checks
  if (passengersCount > boatSpec.maxPassengers) {
    blockers.push(
      `Surcharge passagers (${passengersCount}/${boatSpec.maxPassengers}). Sécurité maritime refusée.`
    );
  }
  if (totalCargoKg > boatSpec.maxCargoKg) {
    blockers.push(
      `Surcharge cargaison (${totalCargoKg} kg / ${boatSpec.maxCargoKg} kg max). Déchargez du fret.`
    );
  }

  // Mandatory equipment checks
  if (!equipmentIds.includes('boussole')) {
    blockers.push('Boussole marine obligatoire pour prendre la mer.');
  }
  if (passengersCount > 0 && !equipmentIds.includes('gilets')) {
    blockers.push('Gilets de sauvetage obligatoires pour embarquer des passagers.');
  }

  if (mission) {
    for (const reqId of mission.requiredEquipmentIds) {
      if (!equipmentIds.includes(reqId)) {
        const eq = getEquipmentById(reqId);
        blockers.push(`Équipement requis pour la mission manquant : ${eq?.name ?? reqId}.`);
      }
    }
    if (mission.category === 'medicale' && !equipmentIds.includes('trousse_medicale')) {
      blockers.push('Trousse médicale obligatoire pour une évacuation médicale.');
    }
  }

  // Fuel check vs route distance
  let fuelSafe = true;
  if (boatSpec.propulsion === 'motor') {
    const estimatedMin = (distNm / Math.max(8, boatSpec.maxSpeedKnots)) * 3.5;
    const minFuelNeeded = Math.max(8, estimatedMin * boatSpec.fuelBurnLPerMin * 0.9);
    if (boatState.fuelL < 6) {
      blockers.push('Réservoir presque vide. Faites le plein avant le départ.');
      fuelSafe = false;
    } else if (boatState.fuelL < minFuelNeeded) {
      warnings.push(`Carburant juste (${Math.round(boatState.fuelL)} L) pour ${distNm.toFixed(1)} NM.`);
      fuelSafe = false;
    }
  }

  const fLevel: ForecastLevel =
    forecast?.forecastLevel ??
    weather.forecastLevel ??
    (weather.seaState === 'tempete'
      ? 'DANGEREUX'
      : weather.seaState === 'mauvaise'
      ? 'DEFAVORABLE'
      : weather.seaState === 'agitee'
      ? 'VARIABLE'
      : 'FAVORABLE');

  const requiresDangerConfirmation = fLevel === 'DANGEREUX';

  if (fLevel === 'DANGEREUX') {
    warnings.push('TEMPÊTE ANNONCÉE : départ fortement déconseillé. Confirmation explicite requise.');
  } else if (fLevel === 'DEFAVORABLE') {
    warnings.push('Météo défavorable : envisagez de reporter le départ, d’alléger la cale ou de changer de bateau.');
  }

  const rawCargoRatio = boatSpec.maxCargoKg > 0 ? totalCargoKg / boatSpec.maxCargoKg : 0;
  const cargoBalancedScore =
    cargoBalanced && rawCargoRatio <= (fLevel === 'DEFAVORABLE' || fLevel === 'DANGEREUX' ? 0.78 : 0.92)
      ? 0.97
      : cargoBalanced
      ? 0.84
      : 0.66;

  // Preparation checklist items (5 structured pillars)
  const techOk =
    boatState.hullIntegrity >= 80 && (boatSpec.propulsion === 'sail' || boatState.engineHealth >= 75);
  const cargoOk =
    totalCargoKg <= boatSpec.maxCargoKg &&
    cargoBalanced &&
    (fLevel === 'FAVORABLE' || fLevel === 'VARIABLE' || rawCargoRatio <= 0.78);
  const gearOk =
    equipmentIds.includes('gilets') &&
    equipmentIds.includes('boussole') &&
    (fLevel === 'FAVORABLE' || equipmentIds.includes('radio') || equipmentIds.includes('pompe'));
  const boatAdaptedOk = forecast ? forecast.boatSuitability === 'adapte' : boatSpec.stabilityRating >= 0.55;

  const preparationItems: PreparationCheckItem[] = [
    {
      id: 'tech',
      label: 'État technique du navire',
      ok: techOk,
      detail:
        boatSpec.propulsion === 'motor'
          ? `Coque ${Math.round(boatState.hullIntegrity)}% · Moteur ${Math.round(boatState.engineHealth)}%`
          : `Coque ${Math.round(boatState.hullIntegrity)}% · Gréement prêt`,
    },
    {
      id: 'fuel',
      label: boatSpec.propulsion === 'motor' ? 'Réserve de carburant' : 'Propulsion éolienne',
      ok: fuelSafe,
      detail:
        boatSpec.propulsion === 'motor'
          ? `${boatState.fuelL.toFixed(0)} / ${boatSpec.fuelCapacityL} L`
          : 'Aucune consommation carburant',
    },
    {
      id: 'cargo',
      label: 'Cargaison & répartition',
      ok: cargoOk,
      detail: `${totalCargoKg}/${boatSpec.maxCargoKg} kg · ${cargoBalanced ? 'Arrimage équilibré' : 'À équilibrer'}`,
    },
    {
      id: 'gear',
      label: 'Équipements de sécurité',
      ok: gearOk,
      detail: `${equipmentIds.length} équipement(s) à bord`,
    },
    {
      id: 'suitability',
      label: 'Adéquation bateau / météo',
      ok: boatAdaptedOk,
      detail: forecast?.suitabilityNote ?? 'Vérifié pour la traversée',
    },
  ];

  const okCount = preparationItems.filter((i) => i.ok).length;
  const preparationScore = Math.round((okCount / preparationItems.length) * 100);
  const accidentRiskReductionPct = Math.round((preparationScore / 100) * 32);

  // Smart rewards preview for responsible decisions
  const potentialXpBonus =
    (preparationScore >= 80 ? 20 : preparationScore >= 60 ? 10 : 0) +
    (fLevel === 'FAVORABLE' && boatAdaptedOk ? 15 : boatAdaptedOk ? 10 : 0);
  const potentialRepBonus =
    (fLevel === 'FAVORABLE' && preparationScore >= 80 ? 2 : boatAdaptedOk && preparationScore >= 80 ? 1 : 0);
  const potentialSafeArrivalBonusHTG =
    preparationScore >= 80 ? Math.round(450 + distNm * 65) : 0;

  return {
    canDepart: blockers.length === 0,
    requiresDangerConfirmation,
    blockers,
    warnings,
    totalCargoKg,
    passengerWeightKg,
    overloadRatio,
    cargoBalance: cargoBalancedScore,
    preparationScore,
    preparationItems,
    accidentRiskReductionPct,
    potentialXpBonus,
    potentialRepBonus,
    potentialSafeArrivalBonusHTG,
  };
}
