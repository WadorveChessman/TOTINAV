import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { WakeSystem } from '../src/game/systems/WakeSystem';
import { BoatNavState } from '../src/game/types';

function makeBoat(overrides: Partial<BoatNavState> = {}): BoatNavState {
  return {
    x: 1500,
    y: 1200,
    vx: 0,
    vy: 0,
    headingRad: 0,
    angularVel: 0,
    speedKnots: 0,
    speedThroughWaterKnots: 0,
    speedOverGroundKnots: 0,
    throttle: 0,
    rpmPct: 0,
    sailAngleRad: 0,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 85,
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

describe('WakeSystem — World-Space Wake & Motion Feedback', () => {
  it('emits zero wake when boat is stationary (both motorboat and sailboat)', () => {
    const motorSpec = getBoatSpec('petite_chaloupe');
    const sailSpec = getBoatSpec('voilier_traditionnel');

    const wakeMotor = new WakeSystem();
    const wakeSail = new WakeSystem();
    const stoppedMotor = makeBoat({ speedKnots: 0, speedThroughWaterKnots: 0, rpmPct: 0, throttle: 0 });
    const stoppedSail = makeBoat({ speedKnots: 0.1, speedThroughWaterKnots: 0.1, fuelL: 0 });

    for (let i = 0; i < 30; i++) {
      wakeMotor.update(0.05, stoppedMotor, motorSpec);
      wakeSail.update(0.05, stoppedSail, sailSpec);
    }

    expect(wakeMotor.trails.length).toBe(0);
    expect(wakeMotor.particles.length).toBe(0);
    expect(wakeSail.trails.length).toBe(0);
    expect(wakeSail.particles.length).toBe(0);
  });

  it('produces world-space trails behind the stern and scales intensity with speed', () => {
    const spec = getBoatSpec('vedette_moderne');
    const slowWake = new WakeSystem();
    const fastWake = new WakeSystem();

    const slowBoat = makeBoat({ x: 1500, y: 1200, headingRad: 0, speedThroughWaterKnots: 4, speedKnots: 4, rpmPct: 30, throttle: 0.3 });
    const fastBoat = makeBoat({ x: 1500, y: 1200, headingRad: 0, speedThroughWaterKnots: 22, speedKnots: 22, rpmPct: 92, throttle: 1.0 });

    for (let i = 0; i < 20; i++) {
      slowBoat.y -= 4 * 0.05 * 2.5;
      fastBoat.y -= 22 * 0.05 * 2.5;
      slowWake.update(0.05, slowBoat, spec);
      fastWake.update(0.05, fastBoat, spec);
    }

    expect(slowWake.trails.length).toBeGreaterThan(0);
    expect(fastWake.trails.length).toBeGreaterThan(slowWake.trails.length);
    // Stern trails sit behind (greater Y when heading North = 0 rad)
    const latestFastTrail = fastWake.trails[fastWake.trails.length - 1];
    expect(latestFastTrail.y).toBeGreaterThan(fastBoat.y);
    expect(latestFastTrail.speedRatio).toBeGreaterThan(slowWake.trails[slowWake.trails.length - 1].speedRatio);
  });

  it('generates twin wake streams for twin-engine vessels and catamarans', () => {
    const catSpec = getBoatSpec('catamaran_voile');
    const twinMotorSpec = getBoatSpec('bateau_rapide');
    const wakeCat = new WakeSystem();
    const wakeTwin = new WakeSystem();

    const catBoat = makeBoat({ headingRad: Math.PI * 0.5, speedThroughWaterKnots: 14, speedKnots: 14, fuelL: 0 });
    const twinBoat = makeBoat({ headingRad: Math.PI * 0.5, speedThroughWaterKnots: 26, speedKnots: 26, rpmPct: 95, throttle: 1 });

    for (let i = 0; i < 15; i++) {
      catBoat.x += 12;
      twinBoat.x += 20;
      wakeCat.update(0.05, catBoat, catSpec);
      wakeTwin.update(0.05, twinBoat, twinMotorSpec);
    }

    expect(wakeCat.trails.length).toBeGreaterThan(0);
    expect(wakeCat.trails[0].twinOffsets.length).toBe(2);
    expect(wakeTwin.trails[0].twinOffsets.length).toBe(2);
  });

  it('stops emitting wake when grounded and expires old samples cleanly', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const wake = new WakeSystem();
    const boat = makeBoat({ speedThroughWaterKnots: 11, speedKnots: 11, rpmPct: 80, throttle: 0.8 });

    for (let i = 0; i < 10; i++) {
      boat.y -= 10;
      wake.update(0.05, boat, spec);
    }
    expect(wake.trails.length).toBeGreaterThan(0);

    boat.grounded = true;
    boat.speedThroughWaterKnots = 0;
    boat.rpmPct = 0;
    for (let i = 0; i < 80; i++) {
      wake.update(0.05, boat, spec);
    }
    expect(wake.trails.length).toBe(0);
    expect(wake.particles.length).toBe(0);
  });
});
