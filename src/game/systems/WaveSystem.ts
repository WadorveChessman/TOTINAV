import { BoatNavState, BoatSpec, DynamicWave, WeatherState } from '../types';
import { shortestAngleDiffRad } from './CameraSystem';

export interface WaveImpactResult {
  impacted: boolean;
  angleType: 'face' | 'travers' | 'arriere';
  speedPenaltyKnots: number;
  hullDamage: number;
  rollImpulseRad: number;
  pitchImpulseRad: number;
  cargoShiftDelta: number;
  message: string | null;
}

export class WaveSystem {
  public waves: DynamicWave[] = [];
  private nextWaveId = 1;
  private spawnTimer = 2.0;

  public spawnWaveNear(x: number, y: number, weather: WeatherState, custom?: Partial<DynamicWave>): DynamicWave {
    const dirRad = custom?.dirRad ?? weather.windDirRad + (Math.random() - 0.5) * 0.45;
    const heightM = custom?.heightM ?? Math.max(0.8, weather.waveHeightM * (0.9 + Math.random() * 0.65));
    const speed = custom?.speed ?? (42 + heightM * 18);
    const wave: DynamicWave = {
      id: this.nextWaveId++,
      x,
      y,
      dirRad,
      speed,
      heightM: Number(heightM.toFixed(2)),
      width: custom?.width ?? (120 + heightM * 48),
      thickness: custom?.thickness ?? (28 + heightM * 8),
      intensity: Math.min(1, heightM / 3.4),
      age: 0,
      maxLifetime: custom?.maxLifetime ?? 18,
      hitBoatCooldown: 0,
      ...custom,
    };
    this.waves.push(wave);
    return wave;
  }

  public update(dt: number, boat: BoatNavState, spec: BoatSpec, weather: WeatherState, hasPump: boolean): WaveImpactResult {
    // Spawn traveling waves proportional to sea state
    const spawnInterval =
      weather.seaState === 'tempete'
        ? 2.2
        : weather.seaState === 'mauvaise'
        ? 3.4
        : weather.seaState === 'agitee'
        ? 5.2
        : 9.0;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.waves.length < 18) {
      this.spawnTimer = spawnInterval;
      // Spawn upwind/ahead of the boat so captain sees and steers around or meets them with bow
      const spawnDist = 360 + Math.random() * 260;
      const spread = (Math.random() - 0.5) * 520;
      const wx = weather.windDirRad;
      const dirX = Math.sin(wx);
      const dirY = -Math.cos(wx);
      const perpX = Math.cos(wx);
      const perpY = Math.sin(wx);
      this.spawnWaveNear(boat.x - dirX * spawnDist + perpX * spread, boat.y - dirY * spawnDist + perpY * spread, weather);
    }

    let finalImpact: WaveImpactResult = {
      impacted: false,
      angleType: 'face',
      speedPenaltyKnots: 0,
      hullDamage: 0,
      rollImpulseRad: 0,
      pitchImpulseRad: 0,
      cargoShiftDelta: 0,
      message: null,
    };

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      if (w.hitBoatCooldown > 0) w.hitBoatCooldown = Math.max(0, w.hitBoatCooldown - dt);

      w.x += Math.sin(w.dirRad) * w.speed * dt;
      w.y += -Math.cos(w.dirRad) * w.speed * dt;

      if (w.age >= w.maxLifetime) {
        this.waves.splice(i, 1);
        continue;
      }

      // Check collision with boat in wave's local coordinate frame
      if (w.hitBoatCooldown <= 0 && w.heightM >= 1.1) {
        const dx = boat.x - w.x;
        const dy = boat.y - w.y;
        const sin = Math.sin(w.dirRad);
        const cos = Math.cos(w.dirRad);
        // Forward axis along wave travel is (sin, -cos); lateral crest axis is (cos, sin)
        const alongWave = dx * sin + dy * -cos;
        const acrossCrest = dx * cos + dy * sin;

        if (Math.abs(alongWave) <= w.thickness * 0.65 && Math.abs(acrossCrest) <= w.width * 0.52) {
          w.hitBoatCooldown = 3.2;
          const impact = evaluateWaveHit(w, boat, spec, hasPump);
          finalImpact = impact;
        }
      }
    }

    return finalImpact;
  }
}

export function evaluateWaveHit(
  wave: DynamicWave,
  boat: BoatNavState,
  spec: BoatSpec,
  hasPump: boolean
): WaveImpactResult {
  // Angle between boat heading and incoming wave travel direction:
  // If wave moves opposite to boat heading (diff ~ PI), boat takes wave HEAD-ON (face).
  // If diff ~ +-PI/2, wave strikes BROADSIDE (travers).
  // Otherwise, quartering/following (arriere).
  const relAngle = Math.abs(shortestAngleDiffRad(boat.headingRad, wave.dirRad));

  let angleType: 'face' | 'travers' | 'arriere' = 'arriere';
  if (relAngle > Math.PI * 0.68) {
    angleType = 'face';
  } else if (relAngle > Math.PI * 0.3) {
    angleType = 'travers';
  }

  const speedFactor = Math.max(0.4, Math.abs(boat.speedKnots) / Math.max(8, spec.maxSpeedKnots));
  const pumpMitigation = hasPump ? 0.72 : 1.0;

  if (angleType === 'face') {
    // Bow meets the wave head-on: slows down, bow pitches, hull takes moderate impact if fast
    const speedPenaltyKnots = Math.min(boat.speedKnots * 0.55, wave.heightM * 2.4);
    const hullDamage = Math.max(0, (wave.heightM - 1.3) * 3.8 * speedFactor / spec.hullResistance);
    return {
      impacted: true,
      angleType: 'face',
      speedPenaltyKnots,
      hullDamage,
      rollImpulseRad: (Math.random() - 0.5) * 0.12,
      pitchImpulseRad: 0.22 * wave.intensity,
      cargoShiftDelta: 0,
      message: wave.heightM >= 2.0 ? 'Grosse vague de face ! Vitesse freinée.' : null,
    };
  }

  if (angleType === 'travers') {
    // Broadside wave! High capsize risk, roll torque, cargo shift!
    const sign = shortestAngleDiffRad(boat.headingRad, wave.dirRad) >= 0 ? 1 : -1;
    const rollImpulseRad = sign * (0.28 + wave.intensity * 0.34) * (1.2 - spec.stabilityRating * 0.55) * pumpMitigation;
    const cargoShiftDelta = sign * 0.18 * wave.intensity;
    const hullDamage = Math.max(0, (wave.heightM - 1.4) * 3.2 / spec.hullResistance);
    return {
      impacted: true,
      angleType: 'travers',
      speedPenaltyKnots: wave.heightM * 0.9,
      hullDamage,
      rollImpulseRad,
      pitchImpulseRad: 0.08,
      cargoShiftDelta,
      message: 'Vague de travers ! Risque de chavirement — présentez la proue.',
    };
  }

  // Following wave
  return {
    impacted: true,
    angleType: 'arriere',
    speedPenaltyKnots: 0,
    hullDamage: 0,
    rollImpulseRad: (Math.random() - 0.5) * 0.14,
    pitchImpulseRad: -0.14 * wave.intensity,
    cargoShiftDelta: 0,
    message: null,
  };
}
