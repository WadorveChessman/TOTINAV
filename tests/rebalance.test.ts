import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { calculateFailureFinances } from '../src/game/systems/EconomySystem';
import { createInitialWeather, WeatherSystem } from '../src/game/systems/WeatherSystem';
import { BoatNavState, OwnedBoatState } from '../src/game/types';

function makeBoat(overrides: Partial<BoatNavState> = {}): BoatNavState {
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
    throttle: 0.75,
    rpmPct: 75,
    sailAngleRad: 0.2,
    sailTrimPct: 0.6,
    sailAreaPct: 1.0,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 75,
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
    ...overrides,
  };
}

describe('Weather, Capsize Rebalancing & Accident Log Fixes', () => {
  it('1. Port-de-Paix to Basse-Terre crossing in 35-38 km/h moderate wind does NOT capsize petite_chaloupe', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const weather = createInitialWeather('intermediaire', 0.5);
    weather.windSpeedKmh = 37;
    weather.gustSpeedKmh = 44;
    weather.waveHeightM = 1.25;
    weather.seaState = 'agitee';

    const boat = makeBoat({ headingRad: 0 });
    const ctx = {
      spec,
      cargoWeightKg: 220, // well within 350kg max
      passengerCount: 3, // within 5 max
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      hasPump: false,
      hasExtincteur: false,
      captainLevel: 1,
      timeSec: 0,
    };

    // Simulate 45 seconds of continuous navigation
    for (let i = 0; i < 450; i++) {
      ctx.timeSec += 0.1;
      stepBoatPhysics(
        boat,
        { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false },
        weather,
        ctx,
        0.1
      );
    }

    expect(boat.sunk).toBe(false);
    expect(boat.capsizeProgress).toBeLessThan(0.1);
    expect(boat.stabilityScore).toBeGreaterThanOrEqual(45);
  });

  it('2. calm departure bulletin on debutant remains calm/moderate without sudden unannounced storms', () => {
    const initial = createInitialWeather('debutant', 0.1);
    expect(initial.seaState).toBe('calme');

    const ws = new WeatherSystem('debutant', initial);
    const spec = getBoatSpec('petite_chaloupe');
    let maxWind = 0;
    for (let i = 0; i < 120; i++) {
      const s = ws.update(1.0, 'debutant', {
        boat: spec,
        stabilityScore: 70,
        loadRatio: 0.6,
        captainLevel: 1,
        equipmentIds: ['gilets', 'boussole'],
      });
      maxWind = Math.max(maxWind, s.windSpeedKmh);
      expect(s.seaState).not.toBe('tempete');
    }
    expect(maxWind).toBeLessThan(43);
  });

  it('3. actual capsize inflicts realistic non-zero hull damage instead of 0%', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const storm = createInitialWeather('expert', 0.9);
    storm.windSpeedKmh = 62;
    storm.waveHeightM = 3.6;
    storm.seaState = 'tempete';

    const boat = makeBoat({
      hullIntegrity: 100,
      cargoShiftOffset: 0.95,
      rollRad: 0.65,
    });

    for (let i = 0; i < 200; i++) {
      stepBoatPhysics(
        boat,
        { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false },
        storm,
        {
          spec,
          cargoWeightKg: 520,
          passengerCount: 6,
          hullUpgradeLevel: 0,
          engineUpgradeLevel: 0,
          hasPump: false,
          hasExtincteur: false,
          captainLevel: 1,
          timeSec: i * 0.1,
        },
        0.1
      );
      if (boat.sunk) break;
    }

    expect(boat.sunk).toBe(true);
    const loggedHullDamagePct = 100 - boat.hullIntegrity;
    expect(loggedHullDamagePct).toBeGreaterThanOrEqual(35);
    expect(boat.hullIntegrity).toBeLessThan(70);
  });

  it('4. calculateFailureFinances varies realistically with wave severity, distance, and hull damage', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const baseBoat: OwnedBoatState = {
      id: 'petite_chaloupe',
      hullIntegrity: 55,
      engineHealth: 75,
      fuelL: 40,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      insured: false,
      unavailableUntilTs: 0,
    };

    const mildNearShore = calculateFailureFinances({
      cause: 'CHAVIREMENT',
      boatSpec: spec,
      boatState: baseBoat,
      cargoHold: [],
      hasRadio: true,
      missionRewardHTG: 3000,
      waveHeightM: 1.4,
      distanceNm: 1.2,
    });

    const severeFarOffshore = calculateFailureFinances({
      cause: 'CHAVIREMENT',
      boatSpec: spec,
      boatState: { ...baseBoat, hullIntegrity: 12, engineHealth: 20 },
      cargoHold: [],
      hasRadio: false,
      missionRewardHTG: 3000,
      waveHeightM: 3.4,
      distanceNm: 8.5,
    });

    expect(severeFarOffshore.netLossHTG).toBeGreaterThan(mildNearShore.netLossHTG + 2000);
    expect(mildNearShore.netLossHTG).not.toBe(7880);
    expect(severeFarOffshore.netLossHTG).not.toBe(7880);
  });
});
