import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { ISLAND_POLYGONS, PORTS } from '../src/game/data/ports';
import { computeSailEfficiency, stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { CameraSystem } from '../src/game/systems/CameraSystem';
import { pointInPolygon } from '../src/game/systems/CollisionManager';
import { createInitialWeather } from '../src/game/systems/WeatherSystem';
import { BoatNavState } from '../src/game/types';

function makeNavState(overrides: Partial<BoatNavState> = {}): BoatNavState {
  return {
    x: 1500,
    y: 1250,
    vx: 0,
    vy: 0,
    headingRad: 0,
    angularVel: 0,
    speedKnots: 0,
    throttle: 0,
    sailAngleRad: 0,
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

describe('Navigation, Geography & Dual Camera Modes', () => {
  it('includes all 12 required Haitian destinations in navigable water outside land polygons', () => {
    expect(PORTS.length).toBe(12);
    const names = PORTS.map((p) => p.name);
    expect(names).toContain('Basse-Terre');
    expect(names).toContain('Port-de-Paix');
    expect(names).toContain('Cap-Haïtien');
    expect(names).toContain('Jean-Rabel');

    for (const port of PORTS) {
      for (const isl of ISLAND_POLYGONS) {
        expect(pointInPolygon(port.x, port.y, isl.points)).toBe(false);
      }
    }
  });

  it('supports Fixed North and Boat-Following camera modes without altering boat physics', () => {
    const camNorth = new CameraSystem();
    camNorth.setMode('FIXED_NORTH');
    const camFollow = new CameraSystem();
    camFollow.setMode('FOLLOW_BOAT');

    const weather = createInitialWeather('debutant', 0.2);
    const spec = getBoatSpec('vedette_moderne');
    const boatA = makeNavState({ headingRad: Math.PI / 3 });
    const boatB = makeNavState({ headingRad: Math.PI / 3 });

    const input = { accelerate: true, brake: false, turnLeft: false, turnRight: true, specialBrake: false };
    const ctx = {
      spec,
      cargoWeightKg: 100,
      passengerCount: 4,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      hasPump: false,
      hasExtincteur: false,
      captainLevel: 2,
    };

    for (let i = 0; i < 20; i++) {
      stepBoatPhysics(boatA, input, weather, ctx, 0.05);
      stepBoatPhysics(boatB, input, weather, ctx, 0.05);
      camNorth.update(boatA.x, boatA.y, boatA.headingRad, 0.05);
      camFollow.update(boatB.x, boatB.y, boatB.headingRad, 0.05);
    }

    // World coordinates and heading remain identical regardless of camera rotation mode!
    expect(boatA.x).toBeCloseTo(boatB.x, 5);
    expect(boatA.y).toBeCloseTo(boatB.y, 5);
    expect(boatA.headingRad).toBeCloseTo(boatB.headingRad, 5);
    // Camera rotations differ properly
    expect(camNorth.rotationRad).toBeCloseTo(0, 2);
    expect(camFollow.rotationRad).not.toBeCloseTo(0, 2);
  });

  it('produces realistic sail efficiency differences based on wind angle', () => {
    const windDir = 0; // wind blowing North
    const beamReachEff = computeSailEfficiency(Math.PI / 2, windDir);
    const intoWindEff = computeSailEfficiency(Math.PI, windDir);
    expect(beamReachEff).toBeGreaterThan(1.0);
    expect(intoWindEff).toBeLessThan(0.25);
  });

  it('differentiates modern speedboat, heavy cargo vessel, and traditional sailboat performance', () => {
    const weather = createInitialWeather('debutant', 0.3);
    const fastSpec = getBoatSpec('bateau_rapide');
    const cargoSpec = getBoatSpec('grand_caboteur');
    const sailSpec = getBoatSpec('voilier_traditionnel');

    const fast = makeNavState({ fuelL: fastSpec.fuelCapacityL });
    const heavy = makeNavState({ fuelL: cargoSpec.fuelCapacityL });
    const sail = makeNavState({ fuelL: 0, headingRad: weather.windDirRad + Math.PI * 0.5 });

    const accel = { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false };
    for (let i = 0; i < 40; i++) {
      stepBoatPhysics(fast, accel, weather, { spec: fastSpec, cargoWeightKg: 0, passengerCount: 1, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4 }, 0.05);
      stepBoatPhysics(heavy, accel, weather, { spec: cargoSpec, cargoWeightKg: 2000, passengerCount: 10, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4 }, 0.05);
      stepBoatPhysics(sail, accel, weather, { spec: sailSpec, cargoWeightKg: 100, passengerCount: 2, hullUpgradeLevel: 0, engineUpgradeLevel: 0, hasPump: false, hasExtincteur: false, captainLevel: 4 }, 0.05);
    }

    expect(fast.speedKnots).toBeGreaterThan(heavy.speedKnots);
    expect(fast.fuelL).toBeLessThan(fastSpec.fuelCapacityL);
    expect(sail.fuelL).toBe(0);
    expect(sail.speedKnots).toBeGreaterThan(2);
  });
});
