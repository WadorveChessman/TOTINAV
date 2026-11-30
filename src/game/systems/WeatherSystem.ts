import { BoatSpec, DifficultyTier, SeaState, WeatherState } from '../types';

export interface WeatherContextInput {
  boat: BoatSpec;
  stabilityScore: number; // 0..100
  loadRatio: number; // 0..1.5
  captainLevel: number;
  equipmentIds: string[];
}

export function createInitialWeather(difficulty: DifficultyTier, seed = 0.5): WeatherState {
  // Deterministic or varied initial marine conditions scaled by difficulty tier
  const roll = Math.abs(Math.sin(seed * 91.7)) % 1;
  let windSpeedKmh = 14 + roll * 14; // 14..28 km/h (Note: 25 km/h is NOT a storm!)
  let waveHeightM = 0.5 + roll * 0.6;
  let rainIntensity = 0;

  if (difficulty === 'intermediaire') {
    windSpeedKmh = 18 + roll * 18;
    waveHeightM = 0.7 + roll * 0.9;
    rainIntensity = roll > 0.65 ? 0.35 : 0;
  } else if (difficulty === 'avance') {
    windSpeedKmh = 22 + roll * 22;
    waveHeightM = 1.0 + roll * 1.3;
    rainIntensity = roll > 0.5 ? 0.55 : 0.1;
  } else if (difficulty === 'expert') {
    windSpeedKmh = 26 + roll * 26;
    waveHeightM = 1.2 + roll * 1.6;
    rainIntensity = roll > 0.4 ? 0.7 : 0.2;
  }

  // Predominant Caribbean trade winds blow roughly ENE -> WSW (heading ~ 250 deg -> ~4.36 rad)
  const windDirRad = 4.2 + (roll - 0.5) * 0.9;
  const gustSpeedKmh = windSpeedKmh * (1.18 + roll * 0.2);

  const state: WeatherState = {
    windSpeedKmh: Math.round(windSpeedKmh),
    windDirRad,
    gustSpeedKmh: Math.round(gustSpeedKmh),
    waveHeightM: Number(waveHeightM.toFixed(1)),
    rainIntensity,
    visibilityNm: rainIntensity > 0.5 ? 3.5 : 8.5,
    visibilityFactor: rainIntensity > 0.5 ? 0.68 : 0.96,
    seaState: 'calme',
    riskScore: 15,
    riskLevel: 'faible',
    lightningTimer: 8,
    lightningFlash: 0,
    alerts: [],
  };

  state.seaState = classifySeaState(state.windSpeedKmh, state.waveHeightM, state.rainIntensity);
  return state;
}

export function classifySeaState(windSpeedKmh: number, waveHeightM: number, rainIntensity: number): SeaState {
  // 25 km/h wind with moderate waves is NOT classified as a storm!
  const severity = windSpeedKmh * 0.9 + waveHeightM * 16 + rainIntensity * 18;
  if (severity >= 92 || windSpeedKmh >= 54 || waveHeightM >= 2.8) return 'tempete';
  if (severity >= 66 || windSpeedKmh >= 40 || waveHeightM >= 1.9) return 'mauvaise';
  if (severity >= 42 || windSpeedKmh >= 27 || waveHeightM >= 1.1) return 'agitee';
  return 'calme';
}

export function evaluateNavigationRisk(
  weather: WeatherState,
  ctx: WeatherContextInput
): { riskScore: number; riskLevel: 'faible' | 'modere' | 'eleve' | 'critique'; alerts: string[] } {
  let score = 0;
  const alerts: string[] = [];

  // Wind & gusts
  score += Math.max(0, (weather.windSpeedKmh - 15) * 0.7);
  score += Math.max(0, (weather.gustSpeedKmh - 25) * 0.45);

  // Wave height vs boat stability
  const boatStabPenalty = (1 - ctx.boat.stabilityRating) * 24;
  score += weather.waveHeightM * 14 + (weather.waveHeightM > 1.3 ? boatStabPenalty : 0);

  // Load & stability
  if (ctx.loadRatio > 0.85) {
    score += (ctx.loadRatio - 0.85) * 35;
  }
  if (ctx.stabilityScore < 55) {
    score += (55 - ctx.stabilityScore) * 0.7;
    alerts.push('AVERTISSEMENT : risque de chavirement. Réduisez votre vitesse.');
  }

  // Captain experience mitigates panic & reading errors
  score -= Math.min(18, (ctx.captainLevel - 1) * 3);

  // Safety gear mitigates risk slightly (never makes invincible)
  if (ctx.equipmentIds.includes('radio')) score -= 4;
  if (ctx.equipmentIds.includes('pompe')) score -= 4;
  if (ctx.equipmentIds.includes('lampe') && weather.visibilityFactor < 0.75) score -= 5;

  const clamped = Math.max(5, Math.min(100, Math.round(score)));
  let riskLevel: 'faible' | 'modere' | 'eleve' | 'critique' = 'faible';
  if (clamped >= 75) riskLevel = 'critique';
  else if (clamped >= 52) riskLevel = 'eleve';
  else if (clamped >= 28) riskLevel = 'modere';

  if (weather.seaState === 'tempete') {
    alerts.unshift('DANGER : vents violents et mer très agitée.');
  } else if (weather.seaState === 'mauvaise') {
    alerts.unshift('ALERTE MÉTÉO : formation de fortes vagues à proximité.');
  } else if (weather.waveHeightM >= 1.5) {
    alerts.push('ALERTE MÉTÉO : houle soutenue dans le canal.');
  }

  if (weather.visibilityFactor < 0.65) {
    alerts.push('ATTENTION : visibilité réduite, navigation dangereuse.');
  }

  return { riskScore: clamped, riskLevel, alerts };
}

export class WeatherSystem {
  public state: WeatherState;
  private elapsed = 0;
  private targetWindKmh: number;
  private targetWaveM: number;
  private targetRain: number;
  private nextShiftAt = 24;

  constructor(difficulty: DifficultyTier, initial?: WeatherState) {
    this.state = initial ? { ...initial } : createInitialWeather(difficulty, Math.random());
    this.targetWindKmh = this.state.windSpeedKmh;
    this.targetWaveM = this.state.waveHeightM;
    this.targetRain = this.state.rainIntensity;
  }

  public update(dt: number, difficulty: DifficultyTier, ctx: WeatherContextInput): WeatherState {
    this.elapsed += dt;

    // Progressive evolution of weather during the trip
    if (this.elapsed >= this.nextShiftAt) {
      this.nextShiftAt = this.elapsed + 22 + Math.random() * 18;
      const stormChance =
        difficulty === 'expert' ? 0.45 : difficulty === 'avance' ? 0.32 : difficulty === 'intermediaire' ? 0.18 : 0.06;
      const roll = Math.random();
      if (roll < stormChance) {
        this.targetWindKmh = 46 + Math.random() * 20;
        this.targetWaveM = 2.2 + Math.random() * 1.4;
        this.targetRain = 0.65 + Math.random() * 0.35;
      } else if (roll < stormChance + 0.32) {
        this.targetWindKmh = 28 + Math.random() * 14;
        this.targetWaveM = 1.3 + Math.random() * 0.8;
        this.targetRain = 0.25 + Math.random() * 0.3;
      } else {
        this.targetWindKmh = 14 + Math.random() * 12;
        this.targetWaveM = 0.5 + Math.random() * 0.6;
        this.targetRain = 0;
      }
    }

    const rate = 0.06 * dt;
    this.state.windSpeedKmh += (this.targetWindKmh - this.state.windSpeedKmh) * rate;
    this.state.waveHeightM += (this.targetWaveM - this.state.waveHeightM) * rate;
    this.state.rainIntensity += (this.targetRain - this.state.rainIntensity) * rate;

    // Gust oscillation
    const gustPulse = Math.max(0, Math.sin(this.elapsed * 0.35));
    this.state.gustSpeedKmh = this.state.windSpeedKmh * (1.15 + gustPulse * 0.25);

    // Visibility responds to rain & storm fog
    const targetVisFactor = Math.max(0.32, 1.0 - this.state.rainIntensity * 0.58 - (this.state.windSpeedKmh > 48 ? 0.15 : 0));
    this.state.visibilityFactor += (targetVisFactor - this.state.visibilityFactor) * Math.min(1, dt * 0.5);
    this.state.visibilityNm = Number((1.0 + this.state.visibilityFactor * 8.5).toFixed(1));

    this.state.seaState = classifySeaState(this.state.windSpeedKmh, this.state.waveHeightM, this.state.rainIntensity);

    // Lightning in storm conditions
    if (this.state.seaState === 'tempete' || (this.state.seaState === 'mauvaise' && this.state.rainIntensity > 0.6)) {
      this.state.lightningTimer -= dt;
      if (this.state.lightningTimer <= 0) {
        this.state.lightningFlash = 1.0;
        this.state.lightningTimer = 7 + Math.random() * 11;
      }
    }
    if (this.state.lightningFlash > 0) {
      this.state.lightningFlash = Math.max(0, this.state.lightningFlash - dt * 2.4);
    }

    const risk = evaluateNavigationRisk(this.state, ctx);
    this.state.riskScore = risk.riskScore;
    this.state.riskLevel = risk.riskLevel;
    this.state.alerts = risk.alerts;

    return this.state;
  }
}
