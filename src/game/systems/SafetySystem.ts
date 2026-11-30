import { getEquipmentById } from '../data/equipment';
import { getGoodById } from '../data/goods';
import { getDistanceNm, getPortById } from '../data/ports';
import {
  BoatSpec,
  CargoHoldEntry,
  Mission,
  OwnedBoatState,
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

  // Check boat availability (repair downtime)
  if (boatState.unavailableUntilTs > Date.now()) {
    blockers.push('Ce bateau est immobilisé à l’atelier pour réparations.');
  }

  // Hull & Engine minimum mechanical checks
  if (boatState.hullIntegrity < 30) {
    blockers.push(`Coque trop endommagée (${Math.round(boatState.hullIntegrity)}%). Réparez avant d’appareiller.`);
  } else if (boatState.hullIntegrity < 60) {
    warnings.push(`Coque affaiblie (${Math.round(boatState.hullIntegrity)}%). Réparation recommandée.`);
  }

  if (boatSpec.propulsion === 'motor' && boatState.engineHealth < 25) {
    blockers.push(`Moteur défaillant (${Math.round(boatState.engineHealth)}%). Révision obligatoire.`);
  }

  // Passenger capacity
  if (passengersCount > boatSpec.maxPassengers) {
    blockers.push(
      `Surcharge passagers (${passengersCount}/${boatSpec.maxPassengers}). Sécurité maritime refusée.`
    );
  }

  // Cargo capacity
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
  if (boatSpec.propulsion === 'motor') {
    const distNm = getDistanceNm(getPortById(originPortId), getPortById(destinationPortId));
    const estimatedMin = (distNm / Math.max(8, boatSpec.maxSpeedKnots)) * 3.5;
    const minFuelNeeded = Math.max(8, estimatedMin * boatSpec.fuelBurnLPerMin * 0.75);
    if (boatState.fuelL < 6) {
      blockers.push('Réservoir presque vide. Faites le plein avant le départ.');
    } else if (boatState.fuelL < minFuelNeeded) {
      warnings.push(`Carburant juste (${Math.round(boatState.fuelL)} L) pour ${distNm.toFixed(1)} NM.`);
    }
  }

  // Weather advisories (never blocks player from choosing to wait or abort, only warns clearly)
  if (weather.seaState === 'tempete') {
    warnings.push('TEMPÊTE ANNONCÉE : sortie extrêmement périlleuse. Reporter le départ est conseillé.');
  } else if (weather.seaState === 'mauvaise') {
    warnings.push('Météo difficile : réduisez la vitesse et gardez la proue face aux vagues.');
  }

  const cargoBalance = totalCargoKg > boatSpec.maxCargoKg * 0.85 ? 0.78 : 0.96;

  return {
    canDepart: blockers.length === 0,
    blockers,
    warnings,
    totalCargoKg,
    passengerWeightKg,
    overloadRatio,
    cargoBalance,
  };
}
