import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { createInitialWeather } from '../src/game/systems/WeatherSystem';
import { KMH_PER_KNOT } from '../src/game/systems/WindPhysics';
import { BoatNavState, WeatherState } from '../src/game/types';

function makeBoat(overrides: Partial<BoatNavState> = {}): BoatNavState {
  return {
    x: 1500,
    y: 1250,
    vx: 0,
    vy: 0,
    headingRad: Math.PI * 0.5, // Beam reach when windDirRad = 0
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
    fuelL: 0,
    grounded: false,
    sunk: false,
    engineStalled: false,
    damageFlash: 0,
    lastImpactMsg: null,
    ...overrides,
  };
}

function makeWeather(windKnots: number, seaState: WeatherState['seaState'], waveHeightM: number): WeatherState {
  const base = createInitialWeather('debutant', 0.2);
  return {
    ...base,
    windDirRad: 0, // Blowing North (from South)
    waveDirRad: 0,
    windSpeedKmh: windKnots * KMH_PER_KNOT,
    gustSpeedKmh: windKnots * KMH_PER_KNOT * 1.15,
    seaState,
    waveHeightM,
  };
}

function simulateSeconds(
  boat: BoatNavState,
  specId: Parameters<typeof getBoatSpec>[0],
  weather: WeatherState,
  seconds: number,
  options: {
    cargoWeightKg?: number;
    passengerCount?: number;
    input?: Partial<Parameters<typeof stepBoatPhysics>[1]>;
  } = {}
): void {
  const spec = getBoatSpec(specId);
  const steps = Math.round(seconds / 0.1);
  const input = {
    accelerate: false,
    brake: false,
    turnLeft: false,
    turnRight: false,
    specialBrake: false,
    ...options.input,
  };
  for (let i = 0; i < steps; i++) {
    stepBoatPhysics(
      boat,
      input,
      weather,
      {
        spec,
        cargoWeightKg: options.cargoWeightKg ?? 80,
        passengerCount: options.passengerCount ?? 1,
        hullUpgradeLevel: 0,
        engineUpgradeLevel: 0,
        hasPump: false,
        hasExtincteur: false,
        captainLevel: 3,
        timeSec: i * 0.1,
      },
      0.1
    );
  }
}

describe('Voilier 2 (voilier_plaisance) — Performance & Realism', () => {
  it('reaches realistic target speeds across light, moderate, fresh, and optimal winds', () => {
    // 1. Light wind (~5 nds): target 3..5 nds
    const lightBoat = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62 });
    simulateSeconds(lightBoat, 'voilier_plaisance', makeWeather(5, 'calme', 0.35), 8);
    expect(lightBoat.speedThroughWaterKnots!).toBeGreaterThanOrEqual(3.0);
    expect(lightBoat.speedThroughWaterKnots!).toBeLessThanOrEqual(5.4);

    // 2. Moderate wind (~10 nds): target 6..9 nds
    const modBoat = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62 });
    simulateSeconds(modBoat, 'voilier_plaisance', makeWeather(10, 'calme', 0.6), 8);
    expect(modBoat.speedThroughWaterKnots!).toBeGreaterThanOrEqual(6.0);
    expect(modBoat.speedThroughWaterKnots!).toBeLessThanOrEqual(9.4);

    // 3. Favorable sustained wind (~15.5 nds): target 9..12 nds (broad/beam)
    const freshBoat = makeBoat({ headingRad: (100 * Math.PI) / 180, sailTrimPct: 0.55 });
    simulateSeconds(freshBoat, 'voilier_plaisance', makeWeather(15.5, 'agitee', 1.0), 8);
    expect(freshBoat.speedThroughWaterKnots!).toBeGreaterThanOrEqual(9.0);
    expect(freshBoat.speedThroughWaterKnots!).toBeLessThanOrEqual(12.6);

    // 4. Optimal conditions (~20 nds, broad reach / largue at 130° from wind): 13..15.5 nds
    // wind blows North (0 rad), comes from South (PI). 130° from bow = heading ~50° (0.87 rad)
    const optBoat = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38, sailAreaPct: 1.0 });
    simulateSeconds(optBoat, 'voilier_plaisance', makeWeather(20, 'agitee', 1.0), 8);
    expect(optBoat.speedThroughWaterKnots!).toBeGreaterThanOrEqual(13.0);
    expect(optBoat.speedThroughWaterKnots!).toBeLessThanOrEqual(15.5);
  });

  it('exploits beam reach, broad reach, dead downwind, and keeps momentum when tacking upwind', () => {
    const weather = makeWeather(13, 'calme', 0.7);
    // wind blows North (0 rad) -> comes from South (PI)
    const closeHauled = makeBoat({ headingRad: (125 * Math.PI) / 180, sailTrimPct: 0.85 }); // ~55° from wind
    const beamReach = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62 }); // 90° from wind
    const broadReach = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38 }); // 130° from wind
    const downwind = makeBoat({ headingRad: (10 * Math.PI) / 180, sailTrimPct: 0.2 }); // 170° from wind

    simulateSeconds(closeHauled, 'voilier_plaisance', weather, 7);
    simulateSeconds(beamReach, 'voilier_plaisance', weather, 7);
    simulateSeconds(broadReach, 'voilier_plaisance', weather, 7);
    simulateSeconds(downwind, 'voilier_plaisance', weather, 7);

    expect(broadReach.speedThroughWaterKnots!).toBeGreaterThan(closeHauled.speedThroughWaterKnots!);
    expect(beamReach.speedThroughWaterKnots!).toBeGreaterThan(7.5);
    expect(downwind.speedThroughWaterKnots!).toBeGreaterThan(7.0);

    // Tacking across the wind eye carries momentum instead of stalling to 0
    const tackingBoat = makeBoat({
      headingRad: (155 * Math.PI) / 180, // 25° off wind eye (inside vent_debout)
      angularVel: 0.6,
      speedThroughWaterKnots: 6.5,
      vx: Math.sin((155 * Math.PI) / 180) * 6.5 * (160 * 18 / 3600),
      vy: -Math.cos((155 * Math.PI) / 180) * 6.5 * (160 * 18 / 3600),
      sailTrimPct: 0.9,
    });
    simulateSeconds(tackingBoat, 'voilier_plaisance', weather, 0.5, { input: { turnRight: true } });
    expect(tackingBoat.isTacking).toBe(true);
    expect(tackingBoat.speedThroughWaterKnots!).toBeGreaterThan(3.0);
  });

  it('responds to sail trim (Border/Choquer), reefing (Ris-/Toile+), load, waves, and hull integrity', () => {
    const modWeather = makeWeather(14, 'agitee', 1.1);

    // Sail trim impact
    const wellTrimmed = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62 });
    const poorlyTrimmed = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.1 });
    simulateSeconds(wellTrimmed, 'voilier_plaisance', modWeather, 6);
    simulateSeconds(poorlyTrimmed, 'voilier_plaisance', modWeather, 6);
    expect(wellTrimmed.speedThroughWaterKnots!).toBeGreaterThan(poorlyTrimmed.speedThroughWaterKnots! + 2.0);

    // Reefing impact on speed & stability in strong wind
    const galeWeather = makeWeather(24, 'mauvaise', 2.0);
    const fullCanvas = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62, sailAreaPct: 1.0 });
    const reefed = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62, sailAreaPct: 0.45 });
    simulateSeconds(fullCanvas, 'voilier_plaisance', galeWeather, 6);
    simulateSeconds(reefed, 'voilier_plaisance', galeWeather, 6);
    expect(fullCanvas.speedThroughWaterKnots!).toBeGreaterThan(reefed.speedThroughWaterKnots!);
    expect(reefed.stabilityScore).toBeGreaterThan(fullCanvas.stabilityScore);

    // Cargo load & hull damage impact
    const heavyDamaged = makeBoat({ headingRad: Math.PI * 0.5, sailTrimPct: 0.62, hullIntegrity: 45 });
    simulateSeconds(heavyDamaged, 'voilier_plaisance', modWeather, 6, { cargoWeightKg: 600, passengerCount: 8 });
    expect(wellTrimmed.speedThroughWaterKnots!).toBeGreaterThan(heavyDamaged.speedThroughWaterKnots! + 1.5);
  });

  it('outperforms Voilier 1 (voilier_traditionnel) while remaining slower than Vedette Moderne', () => {
    const weather = makeWeather(15, 'calme', 0.7);
    const voilier1 = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38 });
    const voilier2 = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38 });
    const vedette = makeBoat({
      headingRad: (50 * Math.PI) / 180,
      fuelL: getBoatSpec('vedette_moderne').fuelCapacityL,
    });

    simulateSeconds(voilier1, 'voilier_traditionnel', weather, 8);
    simulateSeconds(voilier2, 'voilier_plaisance', weather, 8);
    simulateSeconds(vedette, 'vedette_moderne', weather, 8, { input: { accelerate: true } });

    expect(voilier2.speedThroughWaterKnots!).toBeGreaterThan(voilier1.speedThroughWaterKnots! + 1.8);
    expect(vedette.speedThroughWaterKnots!).toBeGreaterThan(voilier2.speedThroughWaterKnots! + 8.0);

    // At 20 nds optimal breeze, Voilier 2 pulls decisively ahead into the 13..15.5 nds bracket
    const optWeather = makeWeather(20, 'agitee', 1.0);
    const v1Opt = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38 });
    const v2Opt = makeBoat({ headingRad: (50 * Math.PI) / 180, sailTrimPct: 0.38 });
    simulateSeconds(v1Opt, 'voilier_traditionnel', optWeather, 8);
    simulateSeconds(v2Opt, 'voilier_plaisance', optWeather, 8);
    expect(v2Opt.speedThroughWaterKnots!).toBeGreaterThanOrEqual(13.0);
    expect(v2Opt.speedThroughWaterKnots!).toBeGreaterThan(v1Opt.speedThroughWaterKnots! + 3.0);
  });
});
