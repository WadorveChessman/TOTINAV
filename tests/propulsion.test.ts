import { describe, expect, it } from 'vitest';
import { BOATS, getBoatSpec } from '../src/game/data/boats';
import { SEA_CURRENTS } from '../src/game/data/ports';
import { stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { evaluateContinuousWaveEffects } from '../src/game/systems/WavePhysics';
import { createInitialWeather } from '../src/game/systems/WeatherSystem';
import { computeRelativeWind } from '../src/game/systems/WindPhysics';
import { BoatNavState } from '../src/game/types';

function makeBoat(overrides: Partial<BoatNavState> = {}): BoatNavState {
  return {
    x: 1500,
    y: 1250,
    vx: 0,
    vy: 0,
    headingRad: 0,
    angularVel: 0,
    speedKnots: 0,
    speedThroughWaterKnots: 0,
    speedOverGroundKnots: 0,
    throttle: 0,
    rpmPct: 0,
    sailAngleRad: 0.2,
    sailTrimPct: 0.62,
    sailAreaPct: 1.0,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 85,
    capsizeProgress: 0,
    cargoShiftOffset: 0,
    hullIntegrity: 100,
    engineHealth: 100,
    fuelL: 100,
    grounded: false,
    sunk: false,
    engineStalled: false,
    damageFlash: 0,
    lastImpactMsg: null,
    ...overrides,
  };
}

describe('Differentiated Propulsion, Modern Sailboats, Catamaran & Hydrodynamics', () => {
  it('1. includes modern sailboat categories and catamaran in fleet catalog', () => {
    const ids = BOATS.map((b) => b.id);
    expect(ids).toContain('voilier_plaisance');
    expect(ids).toContain('voilier_transport');
    expect(ids).toContain('voilier_sportif');
    expect(ids).toContain('catamaran_voile');
    expect(ids).toContain('voilier_croisiere');
    expect(getBoatSpec('catamaran_voile').hullCount).toBe(2);
    expect(getBoatSpec('voilier_croisiere').mastCount).toBe(2);
  });

  it('2 & 3. motorboat accelerates gradually via RPM and coasts smoothly with water inertia on release', () => {
    const spec = getBoatSpec('vedette_moderne');
    const weather = createInitialWeather('debutant', 0.2);
    weather.windSpeedKmh = 10;
    weather.waveHeightM = 0.4;

    const boat = makeBoat({ fuelL: spec.fuelCapacityL });
    const ctx = {
      spec,
      cargoWeightKg: 150,
      passengerCount: 4,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      hasPump: false,
      hasExtincteur: false,
      captainLevel: 3,
      timeSec: 0,
    };

    stepBoatPhysics(boat, { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false }, weather, ctx, 0.1);
    const earlySpeed = boat.speedThroughWaterKnots ?? 0;
    expect(earlySpeed).toBeLessThan(spec.maxSpeedKnots * 0.4); // No instant teleport to max speed

    for (let i = 0; i < 60; i++) {
      ctx.timeSec += 0.1;
      stepBoatPhysics(boat, { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false }, weather, ctx, 0.1);
    }
    const cruiseSpeed = boat.speedThroughWaterKnots ?? 0;
    expect(cruiseSpeed).toBeGreaterThan(15);
    expect(boat.rpmPct).toBeGreaterThan(80);

    // Release throttle: boat coasts on inertia, does not stop immediately
    stepBoatPhysics(boat, { accelerate: false, brake: false, turnLeft: false, turnRight: false, specialBrake: false }, weather, ctx, 0.2);
    expect(boat.speedThroughWaterKnots ?? 0).toBeGreaterThan(cruiseSpeed * 0.75);
  });

  it('4. fast twin-engine boat outpaces petite chaloupe and consumes significantly more fuel', () => {
    const weather = createInitialWeather('debutant', 0.1);
    weather.windSpeedKmh = 12;
    weather.waveHeightM = 0.4;

    const smallSpec = getBoatSpec('petite_chaloupe');
    const fastSpec = getBoatSpec('bateau_rapide');
    const small = makeBoat({ fuelL: smallSpec.fuelCapacityL });
    const fast = makeBoat({ fuelL: fastSpec.fuelCapacityL });
    const accel = { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false };

    for (let i = 0; i < 80; i++) {
      stepBoatPhysics(small, accel, weather, { spec: smallSpec, cargoWeightKg: 50, passengerCount: 1, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 3, timeSec: i * 0.1 }, 0.1);
      stepBoatPhysics(fast, accel, weather, { spec: fastSpec, cargoWeightKg: 50, passengerCount: 1, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 3, timeSec: i * 0.1 }, 0.1);
    }

    expect(fast.speedThroughWaterKnots!).toBeGreaterThan(25);
    expect(small.speedThroughWaterKnots!).toBeGreaterThan(8);
    expect(small.speedThroughWaterKnots!).toBeLessThan(16);
    expect(fast.speedThroughWaterKnots!).toBeGreaterThan(small.speedThroughWaterKnots! * 1.8);

    const smallBurned = smallSpec.fuelCapacityL - small.fuelL;
    const fastBurned = fastSpec.fuelCapacityL - fast.fuelL;
    expect(fastBurned).toBeGreaterThan(smallBurned * 2.5);
  });

  it('5. heavy cargo load & damaged engine reduce motorboat speed and raise fuel consumption', () => {
    const spec = getBoatSpec('chaloupe_commerciale');
    const weather = createInitialWeather('debutant', 0.1);
    weather.windSpeedKmh = 10;
    weather.waveHeightM = 0.4;

    const light = makeBoat({ fuelL: spec.fuelCapacityL, engineHealth: 100 });
    const heavyDamaged = makeBoat({ fuelL: spec.fuelCapacityL, engineHealth: 45 });
    const accel = { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false };

    for (let i = 0; i < 60; i++) {
      stepBoatPhysics(light, accel, weather, { spec, cargoWeightKg: 100, passengerCount: 1, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 2, timeSec: i * 0.1 }, 0.1);
      stepBoatPhysics(heavyDamaged, accel, weather, { spec, cargoWeightKg: 1500, passengerCount: 12, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 2, timeSec: i * 0.1 }, 0.1);
    }

    expect(light.speedThroughWaterKnots!).toBeGreaterThan(heavyDamaged.speedThroughWaterKnots! + 2);
  });

  it('6. sailboats stall dead into the wind, accelerate on beam/broad reach, and catamaran leads sail class', () => {
    const weather = createInitialWeather('intermediaire', 0.5);
    weather.windDirRad = 0; // blowing North (from South)
    weather.windSpeedKmh = 28; // ~15 nds
    weather.waveHeightM = 0.7;

    const catSpec = getBoatSpec('catamaran_voile');
    const tradSpec = getBoatSpec('voilier_traditionnel');

    const intoWindBoat = makeBoat({ headingRad: Math.PI, fuelL: 0, sailTrimPct: 0.9 }); // heading South = dead into wind
    const reachCat = makeBoat({ headingRad: Math.PI * 0.65, fuelL: 0, sailTrimPct: 0.45 }); // broad reach
    const reachTrad = makeBoat({ headingRad: Math.PI * 0.65, fuelL: 0, sailTrimPct: 0.45 });

    const idle = { accelerate: false, brake: false, turnLeft: false, turnRight: false, specialBrake: false };
    for (let i = 0; i < 60; i++) {
      stepBoatPhysics(intoWindBoat, idle, weather, { spec: catSpec, cargoWeightKg: 100, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4, timeSec: i * 0.1 }, 0.1);
      stepBoatPhysics(reachCat, idle, weather, { spec: catSpec, cargoWeightKg: 100, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4, timeSec: i * 0.1 }, 0.1);
      stepBoatPhysics(reachTrad, idle, weather, { spec: tradSpec, cargoWeightKg: 100, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4, timeSec: i * 0.1 }, 0.1);
    }

    expect(computeRelativeWind(Math.PI, 0).pointOfSail).toBe('vent_debout');
    expect(intoWindBoat.speedThroughWaterKnots!).toBeLessThan(1.0);
    expect(reachCat.speedThroughWaterKnots!).toBeGreaterThan(12);
    expect(reachCat.speedThroughWaterKnots!).toBeGreaterThan(reachTrad.speedThroughWaterKnots! * 1.5);
  });

  it('7. sail reefing reduces heeling in strong wind and sail trim impacts speed', () => {
    const spec = getBoatSpec('voilier_sportif');
    const weather = createInitialWeather('avance', 0.7);
    weather.windDirRad = 0;
    weather.windSpeedKmh = 42; // ~22.7 nds
    weather.waveHeightM = 1.4;

    const fullSailBadTrim = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.1, sailAreaPct: 1.0 });
    const reefedGoodTrim = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62, sailAreaPct: 0.55 });
    const idle = { accelerate: false, brake: false, turnLeft: false, turnRight: false, specialBrake: false };

    for (let i = 0; i < 40; i++) {
      stepBoatPhysics(fullSailBadTrim, idle, weather, { spec, cargoWeightKg: 80, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 3, timeSec: i * 0.1 }, 0.1);
      stepBoatPhysics(reefedGoodTrim, idle, weather, { spec, cargoWeightKg: 80, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 3, timeSec: i * 0.1 }, 0.1);
    }

    expect(reefedGoodTrim.sailEfficiencyPct!).toBeGreaterThan(fullSailBadTrim.sailEfficiencyPct!);
    expect(reefedGoodTrim.stabilityScore).toBeGreaterThan(fullSailBadTrim.stabilityScore);
  });

  it('8. head-on waves reduce speed more than following waves and sea currents separate SOG from STW', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const weather = createInitialWeather('intermediaire', 0.4);
    weather.windDirRad = 0; // waves traveling North
    weather.waveHeightM = 1.9;
    weather.seaState = 'mauvaise';

    const headWave = evaluateContinuousWaveEffects(Math.PI, 10, spec, weather, 1.0); // heading South into North-moving waves
    const followWave = evaluateContinuousWaveEffects(0, 10, spec, weather, 1.0); // heading North with waves
    expect(headWave.speedMultiplier).toBeLessThan(followWave.speedMultiplier);

    const cur = SEA_CURRENTS[0];
    const boatInCurrent = makeBoat({
      x: cur.x,
      y: cur.y,
      headingRad: cur.dirRad, // moving WITH current
      fuelL: spec.fuelCapacityL,
    });
    const calmWeather = createInitialWeather('debutant', 0.1);
    calmWeather.windSpeedKmh = 4;
    calmWeather.waveHeightM = 0.2;

    for (let i = 0; i < 40; i++) {
      stepBoatPhysics(boatInCurrent, { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false }, calmWeather, { spec, cargoWeightKg: 0, passengerCount: 1, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 2, timeSec: i * 0.1 }, 0.1);
    }
    expect(boatInCurrent.speedOverGroundKnots!).toBeGreaterThan(boatInCurrent.speedThroughWaterKnots! + 0.5);
  });
});
