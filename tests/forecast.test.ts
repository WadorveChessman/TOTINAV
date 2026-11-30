import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { evaluateVoyageDecisionBonuses } from '../src/game/systems/ProgressionSystem';
import { evaluatePreDepartureSafety } from '../src/game/systems/SafetySystem';
import { generateRouteForecast, WeatherSystem } from '../src/game/systems/WeatherSystem';
import { BoatNavState, OwnedBoatState } from '../src/game/types';

function makeBoatState(overrides: Partial<OwnedBoatState> = {}): OwnedBoatState {
  return {
    id: 'petite_chaloupe',
    hullIntegrity: 100,
    engineHealth: 100,
    fuelL: 65,
    hullUpgradeLevel: 0,
    engineUpgradeLevel: 0,
    insured: false,
    unavailableUntilTs: 0,
    ...overrides,
  };
}

function makeNavBoat(): BoatNavState {
  return {
    x: 1500,
    y: 1250,
    vx: 0,
    vy: 0,
    headingRad: 0,
    angularVel: 0,
    speedKnots: 8,
    speedThroughWaterKnots: 8,
    speedOverGroundKnots: 8,
    throttle: 0.7,
    rpmPct: 70,
    sailAngleRad: 0.2,
    sailTrimPct: 0.6,
    sailAreaPct: 1,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 70,
    capsizeProgress: 0,
    cargoShiftOffset: 0,
    hullIntegrity: 100,
    engineHealth: 100,
    fuelL: 60,
    grounded: false,
    sunk: false,
    engineStalled: false,
    damageFlash: 0,
    lastImpactMsg: null,
  };
}

describe('Pre-Departure Forecast, Preparation & Decision Bonuses', () => {
  it('generates all 4 distinct forecast levels with complete maritime data', () => {
    const spec = getBoatSpec('bateau_commercial_moderne');
    const state = makeBoatState({ id: 'bateau_commercial_moderne', fuelL: spec.fuelCapacityL });

    const favorable = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.5,
      captainLevel: 3,
      difficulty: 'intermediaire',
      seed: 0.4,
      forceLevel: 'FAVORABLE',
    });

    const variable = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.5,
      captainLevel: 3,
      difficulty: 'intermediaire',
      seed: 0.4,
      forceLevel: 'VARIABLE',
    });

    const defavorable = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.5,
      captainLevel: 3,
      difficulty: 'intermediaire',
      seed: 0.4,
      forceLevel: 'DEFAVORABLE',
    });

    const dangereux = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.5,
      captainLevel: 3,
      difficulty: 'intermediaire',
      seed: 0.4,
      forceLevel: 'DANGEREUX',
    });

    expect(favorable.forecastLevel).toBe('FAVORABLE');
    expect(variable.forecastLevel).toBe('VARIABLE');
    expect(defavorable.forecastLevel).toBe('DEFAVORABLE');
    expect(dangereux.forecastLevel).toBe('DANGEREUX');

    expect(favorable.waveHeightM).toBeLessThan(variable.waveHeightM);
    expect(variable.waveHeightM).toBeLessThan(defavorable.waveHeightM);
    expect(defavorable.waveHeightM).toBeLessThan(dangereux.waveHeightM);

    expect(dangereux.windSpeedKmh).toBeGreaterThan(defavorable.windSpeedKmh);
    expect(dangereux.waveDirRad).toBeTypeOf('number');
    expect(dangereux.visibilityNm).toBeLessThan(favorable.visibilityNm);
    expect(dangereux.currentSummary.description.length).toBeGreaterThan(5);
  });

  it('produces route-specific forecasts for different destinations', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const state = makeBoatState();

    const toPortDePaix = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole'],
      loadRatio: 0.4,
      captainLevel: 2,
      difficulty: 'intermediaire',
      seed: 0.55,
    });

    const toCapHaitien = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'cap_haitien',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole'],
      loadRatio: 0.4,
      captainLevel: 2,
      difficulty: 'intermediaire',
      seed: 0.55,
    });

    expect(toCapHaitien.distanceNm).toBeGreaterThan(toPortDePaix.distanceNm);
    expect(toCapHaitien.estimatedDurationMin).toBeGreaterThan(toPortDePaix.estimatedDurationMin);
    expect(
      toCapHaitien.windSpeedKmh !== toPortDePaix.windSpeedKmh ||
        toCapHaitien.waveHeightM !== toPortDePaix.waveHeightM ||
        toCapHaitien.currentSummary.description !== toPortDePaix.currentSummary.description
    ).toBe(true);
  });

  it('maintains coherence between FAVORABLE pre-departure forecast and runtime WeatherSystem', () => {
    const spec = getBoatSpec('vedette_moderne');
    const state = makeBoatState({ id: 'vedette_moderne', fuelL: spec.fuelCapacityL });
    const forecast = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.5,
      captainLevel: 3,
      difficulty: 'avance',
      seed: 0.3,
      forceLevel: 'FAVORABLE',
    });

    const ws = new WeatherSystem('avance', forecast.weatherState);
    for (let i = 0; i < 180; i++) {
      const w = ws.update(1.0, 'avance', {
        boat: spec,
        stabilityScore: 80,
        loadRatio: 0.5,
        captainLevel: 3,
        equipmentIds: ['gilets', 'boussole', 'radio'],
      });
      expect(w.seaState).not.toBe('tempete');
      expect(w.windSpeedKmh).toBeLessThan(35);
    }
  });

  it('requires explicit danger confirmation only for DANGEREUX forecast and computes 5-point prep score', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const state = makeBoatState();

    const favForecast = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.4,
      captainLevel: 2,
      difficulty: 'debutant',
      seed: 0.2,
      forceLevel: 'FAVORABLE',
    });

    const dangerForecast = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      loadRatio: 0.4,
      captainLevel: 2,
      difficulty: 'expert',
      seed: 0.9,
      forceLevel: 'DANGEREUX',
    });

    const safeReport = evaluatePreDepartureSafety({
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      cargoHold: [],
      passengersCount: 2,
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      weather: favForecast.weatherState,
      forecast: favForecast,
      cargoBalanced: true,
    });

    const dangerReport = evaluatePreDepartureSafety({
      boatSpec: spec,
      boatState: state,
      equipmentIds: ['gilets', 'boussole', 'radio'],
      cargoHold: [],
      passengersCount: 2,
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      weather: dangerForecast.weatherState,
      forecast: dangerForecast,
      cargoBalanced: true,
    });

    expect(safeReport.requiresDangerConfirmation).toBe(false);
    expect(safeReport.preparationItems).toHaveLength(5);
    expect(safeReport.preparationScore).toBe(100);
    expect(safeReport.accidentRiskReductionPct).toBeGreaterThan(20);

    expect(dangerReport.requiresDangerConfirmation).toBe(true);
    expect(dangerForecast.boatSuitability).toBe('inadapte');
  });

  it('applies prepStabilityBonus to improve physical stability in BoatPhysics', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const forecast = generateRouteForecast({
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      boatSpec: spec,
      boatState: makeBoatState(),
      equipmentIds: ['gilets', 'boussole'],
      loadRatio: 0.6,
      captainLevel: 2,
      difficulty: 'intermediaire',
      seed: 0.5,
      forceLevel: 'VARIABLE',
    });

    const boatWithoutPrep = makeNavBoat();
    const boatWithPrep = makeNavBoat();

    stepBoatPhysics(
      boatWithoutPrep,
      { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false },
      forecast.weatherState,
      {
        spec,
        cargoWeightKg: 150,
        passengerCount: 2,
        hullUpgradeLevel: 0,
        engineUpgradeLevel: 0,
        hasPump: false,
        hasExtincteur: false,
        captainLevel: 2,
        timeSec: 1,
        prepStabilityBonus: 0,
      },
      0.1
    );

    stepBoatPhysics(
      boatWithPrep,
      { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false },
      forecast.weatherState,
      {
        spec,
        cargoWeightKg: 150,
        passengerCount: 2,
        hullUpgradeLevel: 0,
        engineUpgradeLevel: 0,
        hasPump: false,
        hasExtincteur: false,
        captainLevel: 2,
        timeSec: 1,
        prepStabilityBonus: 8,
      },
      0.1
    );

    expect(boatWithPrep.stabilityScore).toBeGreaterThan(boatWithoutPrep.stabilityScore);
  });

  it('rewards responsible captain decisions (preparation, suitability, safe arrival, prudent deferral)', () => {
    const rewards = evaluateVoyageDecisionBonuses({
      preparationScore: 100,
      boatSuitability: 'adapte',
      forecastLevel: 'FAVORABLE',
      finalHull: 100,
      distanceNm: 8.0,
      prudenceDeferred: true,
    });

    expect(rewards.preparationXp).toBe(35); // 20 prep + 15 prudent deferral
    expect(rewards.weatherAdaptationXp).toBe(15);
    expect(rewards.safeVoyageBonusHTG).toBe(Math.round(450 + 8.0 * 65));
    expect(rewards.reputationBonus).toBe(4); // 2 adapted favorable + 2 prudent deferral
    expect(rewards.prudenceRecognition).toBe(true);
    expect(rewards.labels.length).toBeGreaterThanOrEqual(4);
  });
});
