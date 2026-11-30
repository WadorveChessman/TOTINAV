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
  private spawnTimer = 2.5;

  public spawnWaveNear(x: number, y: number, weather: WeatherState, custom?: Partial<DynamicWave>): DynamicWave {
    const dirRad = custom?.dirRad ?? weather.windDirRad + (Math.random() - 0.5) * 0.4;
    const heightM = custom?.heightM ?? Math.max(0.65, weather.waveHeightM * (0.85 + Math.random() * 0.45));
    const speed = custom?.speed ?? (40 + heightM * 17);
    const wave: DynamicWave = {
      id: this.nextWaveId++,
      x,
      y,
      dirRad,
      speed,
      heightM: Number(heightM.toFixed(2)),
      width: custom?.width ?? (120 + heightM * 44),
      thickness: custom?.thickness ?? (26 + heightM * 8),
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
        ? 2.4
        : weather.seaState === 'mauvaise'
        ? 3.8
        : weather.seaState === 'agitee'
        ? 5.8
        : 10.5;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.waves.length < 16) {
      this.spawnTimer = spawnInterval;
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

      // Dynamic crest impact triggers above 1.25 m (moderate calm swells don't abruptly slam the hull)
      if (w.hitBoatCooldown <= 0 && w.heightM >= 1.25) {
        const dx = boat.x - w.x;
        const dy = boat.y - w.y;
        const sin = Math.sin(w.dirRad);
        const cos = Math.cos(w.dirRad);
        const alongWave = dx * sin + dy * -cos;
        const acrossCrest = dx * cos + dy * sin;

        if (Math.abs(alongWave) <= w.thickness * 0.65 && Math.abs(acrossCrest) <= w.width * 0.52) {
          w.hitBoatCooldown = 3.6;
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
    const speedPenaltyKnots = Math.min(boat.speedKnots * 0.52, wave.heightM * 2.2 * spec.waveSensitivity);
    const hullDamage = Math.max(0, ((wave.heightM - 1.55) * 3.2 * speedFactor) / spec.hullResistance);
    return {
      impacted: true,
      angleType: 'face',
      speedPenaltyKnots,
      hullDamage,
      rollImpulseRad: (Math.random() - 0.5) * 0.1,
      pitchImpulseRad: 0.2 * wave.intensity,
      cargoShiftDelta: 0,
      message: wave.heightM >= 2.1 ? 'Grosse vague de face ! Vitesse freinée.' : null,
    };
  }

  if (angleType === 'travers') {
    const sign = shortestAngleDiffRad(boat.headingRad, wave.dirRad) >= 0 ? 1 : -1;
    const rollImpulseRad =
      sign * (0.24 + wave.intensity * 0.28) * (1.15 - spec.stabilityRating * 0.52) * pumpMitigation;
    const cargoShiftDelta = wave.heightM >= 1.85 ? sign * 0.14 * wave.intensity : 0;
    const hullDamage = Math.max(0, ((wave.heightM - 1.65) * 2.8) / spec.hullResistance);
    return {
      impacted: true,
      angleType: 'travers',
      speedPenaltyKnots: wave.heightM * 0.8,
      hullDamage,
      rollImpulseRad,
      pitchImpulseRad: 0.08,
      cargoShiftDelta,
      message: wave.heightM >= 1.8 ? 'Vague de travers ! Présentez la proue aux vagues.' : null,
    };
  }

  return {
    impacted: true,
    angleType: 'arriere',
    speedPenaltyKnots: 0,
    hullDamage: 0,
    rollImpulseRad: (Math.random() - 0.5) * 0.12,
    pitchImpulseRad: -0.14 * wave.intensity,
    cargoShiftDelta: 0,
    message: null,
  };
}
