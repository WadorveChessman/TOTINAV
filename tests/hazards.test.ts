import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import { REEF_ZONES } from '../src/game/data/ports';
import { stepBoatPhysics } from '../src/game/systems/BoatPhysics';
import { resolveHullCollision } from '../src/game/systems/CollisionManager';
import { calculateFailureFinances } from '../src/game/systems/EconomySystem';
import { evaluatePreDepartureSafety } from '../src/game/systems/SafetySystem';
import { evaluateWaveHit } from '../src/game/systems/WaveSystem';
import { createInitialWeather } from '../src/game/systems/WeatherSystem';
import { BoatNavState, DynamicWave, OwnedBoatState } from '../src/game/types';

function makeBoat(overrides: Partial<BoatNavState> = {}): BoatNavState {
  return {
    x: 1500,
    y: 1250,
    vx: 0,
    vy: -40,
    headingRad: 0,
    angularVel: 0,
    speedKnots: 8,
    throttle: 0.6,
    sailAngleRad: 0,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 80,
    capsizeProgress: 0,
    cargoShiftOffset: 0,
    hullIntegrity: 100,
    engineHealth: 100,
    fuelL: 65,
    grounded: false,
    sunk: false,
    engineStalled: false,
    damageFlash: 0,
    lastImpactMsg: null,
    ...overrides,
  };
}

describe('Maritime Hazards, Reefs, Waves, Capsize & Consequences', () => {
  const reef = REEF_ZONES[0]; // critique reef

  it('1. handles low-speed reef collision as light scrape without irreversible grounding', () => {
    const spec = getBoatSpec('vedette_moderne');
    const boat = makeBoat({ x: reef.x, y: reef.y + reef.radius - 2, speedKnots: 3.2 });
    const res = resolveHullCollision(boat, spec, 0, 'port_de_paix', [], [], { value: 0 }, 0.016);
    expect(res.severity).toBe('legere');
    expect(boat.grounded).toBe(false);
    expect(boat.hullIntegrity).toBeLessThan(100);
  });

  it('2 & 3. handles high-speed reef collision as irreversible grounding & mission failure', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const boat = makeBoat({ x: reef.x, y: reef.y + reef.radius - 4, speedKnots: 12.2 });
    const res = resolveHullCollision(boat, spec, 0, 'port_de_paix', [], [], { value: 0 }, 0.016);
    expect(res.severity).toBe('echouement');
    expect(res.failureCause).toBe('ECHOUEMENT');
    expect(boat.grounded).toBe(true);
    expect(boat.speedKnots).toBe(0);
  });

  it('4. head-on big wave slows boat and damages bow if fast', () => {
    const spec = getBoatSpec('vedette_moderne');
    const boat = makeBoat({ headingRad: 0, speedKnots: 18 });
    const wave: DynamicWave = {
      id: 1,
      x: boat.x,
      y: boat.y,
      dirRad: Math.PI, // moving South directly into North-bound bow
      speed: 65,
      heightM: 2.6,
      width: 200,
      thickness: 40,
      intensity: 0.85,
      age: 1,
      maxLifetime: 15,
      hitBoatCooldown: 0,
    };
    const impact = evaluateWaveHit(wave, boat, spec, false);
    expect(impact.angleType).toBe('face');
    expect(impact.speedPenaltyKnots).toBeGreaterThan(2);
    expect(impact.hullDamage).toBeGreaterThan(0);
  });

  it('5. broadside big wave induces heavy roll impulse and shifts cargo', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const boat = makeBoat({ headingRad: 0, speedKnots: 10 });
    const wave: DynamicWave = {
      id: 2,
      x: boat.x,
      y: boat.y,
      dirRad: Math.PI / 2, // hitting broadside from West->East
      speed: 60,
      heightM: 2.5,
      width: 200,
      thickness: 40,
      intensity: 0.9,
      age: 1,
      maxLifetime: 15,
      hitBoatCooldown: 0,
    };
    const impact = evaluateWaveHit(wave, boat, spec, false);
    expect(impact.angleType).toBe('travers');
    expect(Math.abs(impact.rollImpulseRad)).toBeGreaterThan(0.2);
    expect(Math.abs(impact.cargoShiftDelta)).toBeGreaterThan(0.1);
  });

  it('6 & 8. stability degradation and cargo shift can progress to capsize/shipwreck', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const storm = createInitialWeather('expert', 0.9);
    storm.windSpeedKmh = 58;
    storm.waveHeightM = 3.5;
    storm.seaState = 'tempete';

    const boat = makeBoat({ cargoShiftOffset: 0.9, hullIntegrity: 35, rollRad: 0.65 });
    for (let i = 0; i < 120; i++) {
      stepBoatPhysics(
        boat,
        { accelerate: true, brake: false, turnLeft: false, turnRight: false, specialBrake: false },
        storm,
        {
          spec,
          cargoWeightKg: 480, // overloaded
          passengerCount: 6,
          hullUpgradeLevel: 0,
          engineUpgradeLevel: 0,
          hasPump: false,
          hasExtincteur: false,
          captainLevel: 1,
        },
        0.1
      );
    }
    expect(boat.stabilityScore).toBeLessThan(25);
    expect(boat.sunk).toBe(true);
  });

  it('7. SafetySystem refuses departure when boat is overloaded or lacks mandatory safety gear', () => {
    const spec = getBoatSpec('petite_chaloupe');
    const boatState: OwnedBoatState = {
      id: 'petite_chaloupe',
      hullIntegrity: 100,
      engineHealth: 100,
      fuelL: 60,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      insured: false,
      unavailableUntilTs: 0,
    };
    const weather = createInitialWeather('debutant', 0.1);

    const overloaded = evaluatePreDepartureSafety({
      boatSpec: spec,
      boatState,
      equipmentIds: ['gilets', 'boussole'],
      cargoHold: [{ goodId: 'ciment', quantity: 20, avgPurchasePriceHTG: 1300 }], // 840kg > 350kg max
      passengersCount: 7, // > 5 max
      originPortId: 'basse_terre',
      destinationPortId: 'port_de_paix',
      weather,
    });
    expect(overloaded.canDepart).toBe(false);
    expect(overloaded.blockers.length).toBeGreaterThanOrEqual(2);
  });

  it('12 & 13. distinguishes voluntary abort from shipwreck financial loss and applies insurance payout', () => {
    const spec = getBoatSpec('chaloupe_commerciale');
    const boatState: OwnedBoatState = {
      id: 'chaloupe_commerciale',
      hullIntegrity: 15,
      engineHealth: 40,
      fuelL: 50,
      hullUpgradeLevel: 0,
      engineUpgradeLevel: 0,
      insured: true,
      unavailableUntilTs: 0,
    };
    const hold = [{ goodId: 'riz', quantity: 10, avgPurchasePriceHTG: 1850 }];

    const abortFin = calculateFailureFinances({
      cause: 'ABANDON_VOLONTAIRE',
      boatSpec: spec,
      boatState: { ...boatState, hullIntegrity: 95 },
      cargoHold: hold,
      hasRadio: true,
      missionRewardHTG: 8000,
    });
    const wreckFin = calculateFailureFinances({
      cause: 'NAUFRAGE_TEMPETE',
      boatSpec: spec,
      boatState,
      cargoHold: hold,
      hasRadio: false,
      missionRewardHTG: 8000,
    });

    expect(abortFin.lostCargoValueHTG).toBe(0);
    expect(abortFin.rescueTowFeeHTG).toBe(0);
    expect(wreckFin.lostCargoValueHTG).toBeGreaterThan(10000);
    expect(wreckFin.insurancePayoutHTG).toBeGreaterThan(0);
    expect(wreckFin.netLossHTG).toBeGreaterThan(abortFin.netLossHTG);
  });
});
