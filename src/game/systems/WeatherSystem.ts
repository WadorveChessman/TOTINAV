import { BoatSpec, DifficultyTier, SeaState, WeatherState } from '../types';
import { kmhToKnots } from './WindPhysics';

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
  let windSpeedKmh = 13 + roll * 13; // 13..26 km/h (7..14 nds)
  let waveHeightM = 0.4 + roll * 0.55;
  let rainIntensity = 0;

  if (difficulty === 'intermediaire') {
    windSpeedKmh = 16 + roll * 16; // 16..32 km/h
    waveHeightM = 0.6 + roll * 0.75;
    rainIntensity = roll > 0.72 ? 0.3 : 0;
  } else if (difficulty === 'avance') {
    windSpeedKmh = 20 + roll * 20; // 20..40 km/h
    waveHeightM = 0.8 + roll * 1.1;
    rainIntensity = roll > 0.58 ? 0.45 : 0.08;
  } else if (difficulty === 'expert') {
    windSpeedKmh = 24 + roll * 22; // 24..46 km/h
    waveHeightM = 1.0 + roll * 1.3;
    rainIntensity = roll > 0.45 ? 0.6 : 0.15;
  }

  // Predominant Caribbean trade winds blow roughly ENE -> WSW
  const windDirRad = 4.2 + (roll - 0.5) * 0.9;
  const gustSpeedKmh = windSpeedKmh * (1.15 + roll * 0.18);

  const state: WeatherState = {
    windSpeedKmh: Math.round(windSpeedKmh),
    windDirRad,
    gustSpeedKmh: Math.round(gustSpeedKmh),
    waveHeightM: Number(waveHeightM.toFixed(1)),
    rainIntensity,
    visibilityNm: rainIntensity > 0.45 ? 4.2 : 8.8,
    visibilityFactor: rainIntensity > 0.45 ? 0.72 : 0.96,
    seaState: 'calme',
    riskScore: 12,
    riskLevel: 'faible',
    lightningTimer: 10,
    lightningFlash: 0,
    alerts: [],
  };

  state.seaState = classifySeaState(state.windSpeedKmh, state.waveHeightM, state.rainIntensity);
  return state;
}

export function classifySeaState(windSpeedKmh: number, waveHeightM: number, rainIntensity: number): SeaState {
  // 25–38 km/h wind with moderate waves is NOT classified as a storm!
  const severity = windSpeedKmh * 0.85 + waveHeightM * 15.5 + rainIntensity * 16;
  if (severity >= 96 || windSpeedKmh >= 58 || waveHeightM >= 2.9) return 'tempete';
  if (severity >= 70 || windSpeedKmh >= 43 || waveHeightM >= 2.0) return 'mauvaise';
  if (severity >= 44 || windSpeedKmh >= 28 || waveHeightM >= 1.15) return 'agitee';
  return 'calme';
}

export function evaluateNavigationRisk(
  weather: WeatherState,
  ctx: WeatherContextInput
): { riskScore: number; riskLevel: 'faible' | 'modere' | 'eleve' | 'critique'; alerts: string[] } {
  let score = 0;
  const alerts: string[] = [];

  // Wind & gusts (gentle below 28 km/h)
  score += Math.max(0, (weather.windSpeedKmh - 18) * 0.6);
  score += Math.max(0, (weather.gustSpeedKmh - 28) * 0.4);

  // Wave height vs boat stability
  const boatStabPenalty = (1 - ctx.boat.stabilityRating) * 20;
  score += Math.max(0, weather.waveHeightM - 0.3) * 13 + (weather.waveHeightM > 1.5 ? boatStabPenalty : 0);

  // Load & stability
  if (ctx.loadRatio > 0.9) {
    score += (ctx.loadRatio - 0.9) * 32;
  }
  if (ctx.stabilityScore < 45) {
    score += (45 - ctx.stabilityScore) * 0.8;
    alerts.push('AVERTISSEMENT : stabilité basse — réduisez la vitesse ou présentez la proue.');
  }

  // Captain experience & safety gear
  score -= Math.min(18, (ctx.captainLevel - 1) * 3);
  if (ctx.equipmentIds.includes('radio')) score -= 4;
  if (ctx.equipmentIds.includes('pompe')) score -= 4;
  if (ctx.equipmentIds.includes('lampe') && weather.visibilityFactor < 0.75) score -= 5;

  const clamped = Math.max(5, Math.min(100, Math.round(score)));
  let riskLevel: 'faible' | 'modere' | 'eleve' | 'critique' = 'faible';
  if (clamped >= 76) riskLevel = 'critique';
  else if (clamped >= 54) riskLevel = 'eleve';
  else if (clamped >= 28) riskLevel = 'modere';

  if (weather.seaState === 'tempete') {
    alerts.unshift('DANGER : vents violents et fortes vagues — réduisez la voilure / l’allure.');
  } else if (weather.seaState === 'mauvaise') {
    alerts.unshift('ALERTE MÉTÉO : mer formée, gardez la proue face aux vagues.');
  } else if (weather.waveHeightM >= 1.65) {
    alerts.push('ALERTE MÉTÉO : houle soutenue dans le canal.');
  }

  if (weather.visibilityFactor < 0.65) {
    alerts.push('ATTENTION : visibilité réduite par le grain.');
  }

  return { riskScore: clamped, riskLevel, alerts };
}

export class WeatherSystem {
  public state: WeatherState;
  private baselineWindKmh: number;
  private baselineWaveM: number;
  private baselineSeaState: SeaState;
  private elapsed = 0;
  private targetWindKmh: number;
  private targetWaveM: number;
  private targetRain: number;
  private nextShiftAt = 48;
  private warningCountdown = 0;
  private pendingShift: { windKmh: number; waveM: number; rain: number; label: string } | null = null;

  constructor(difficulty: DifficultyTier, initial?: WeatherState) {
    this.state = initial ? { ...initial } : createInitialWeather(difficulty, Math.random());
    this.baselineWindKmh = this.state.windSpeedKmh;
    this.baselineWaveM = this.state.waveHeightM;
    this.baselineSeaState = this.state.seaState;
    this.targetWindKmh = this.state.windSpeedKmh;
    this.targetWaveM = this.state.waveHeightM;
    this.targetRain = this.state.rainIntensity;
  }

  public update(dt: number, difficulty: DifficultyTier, ctx: WeatherContextInput): WeatherState {
    this.elapsed += dt;

    // If a weather degradation was pre-announced, count down before applying target shift
    if (this.pendingShift && this.warningCountdown > 0) {
      this.warningCountdown = Math.max(0, this.warningCountdown - dt);
      if (this.warningCountdown <= 0) {
        this.targetWindKmh = this.pendingShift.windKmh;
        this.targetWaveM = this.pendingShift.waveM;
        this.targetRain = this.pendingShift.rain;
        this.pendingShift = null;
      }
    }

    // Respect departure forecast: calm starts stay calm/moderate on short trips; storms are rare and gradual
    if (this.elapsed >= this.nextShiftAt && !this.pendingShift) {
      this.nextShiftAt = this.elapsed + 45 + Math.random() * 28;
      const startedCalm = this.baselineSeaState === 'calme';

      const stormChance =
        difficulty === 'expert'
          ? 0.24
          : difficulty === 'avance'
          ? 0.12
          : difficulty === 'intermediaire'
          ? startedCalm
            ? 0.02
            : 0.06
          : 0.0; // Debutant calm crossings never spawn surprise storms

      const roughChance =
        difficulty === 'expert'
          ? 0.34
          : difficulty === 'avance'
          ? 0.24
          : difficulty === 'intermediaire'
          ? startedCalm
            ? 0.12
            : 0.2
          : startedCalm
          ? 0.04
          : 0.12;

      const roll = Math.random();
      if (roll < stormChance) {
        // Early 26s advance warning before storm builds!
        this.warningCountdown = 26;
        this.pendingShift = {
          windKmh: 48 + Math.random() * 16,
          waveM: 2.3 + Math.random() * 1.1,
          rain: 0.65 + Math.random() * 0.3,
          label: 'AVIS MÉTÉO : dégradation orageuse en approche (~25 s). Préparez votre cap.',
        };
      } else if (roll < stormChance + roughChance) {
        this.warningCountdown = 18;
        this.pendingShift = {
          windKmh: Math.min(40, this.baselineWindKmh + 8 + Math.random() * 8),
          waveM: Math.min(1.85, this.baselineWaveM + 0.45 + Math.random() * 0.4),
          rain: 0.22 + Math.random() * 0.22,
          label: 'AVIS MÉTÉO : renforcement progressif du vent et de la houle.',
        };
      } else {
        // Gentle oscillation around the departure weather bulletin
        this.targetWindKmh = Math.max(11, this.baselineWindKmh + (Math.random() - 0.5) * 8);
        this.targetWaveM = Math.max(0.35, this.baselineWaveM + (Math.random() - 0.5) * 0.35);
        this.targetRain = Math.max(0, this.state.rainIntensity * 0.5);
      }
    }

    // Gradual weather interpolation (never instant spikes)
    const rate = 0.032 * dt;
    this.state.windSpeedKmh += (this.targetWindKmh - this.state.windSpeedKmh) * rate;
    this.state.waveHeightM += (this.targetWaveM - this.state.waveHeightM) * rate;
    this.state.rainIntensity += (this.targetRain - this.state.rainIntensity) * rate;

    // Gust oscillation
    const gustPulse = Math.max(0, Math.sin(this.elapsed * 0.35));
    this.state.gustSpeedKmh = this.state.windSpeedKmh * (1.14 + gustPulse * 0.22);

    // Visibility responds to rain & storm fog
    const targetVisFactor = Math.max(
      0.34,
      1.0 - this.state.rainIntensity * 0.54 - (this.state.windSpeedKmh > 50 ? 0.14 : 0)
    );
    this.state.visibilityFactor += (targetVisFactor - this.state.visibilityFactor) * Math.min(1, dt * 0.45);
    this.state.visibilityNm = Number((1.2 + this.state.visibilityFactor * 8.4).toFixed(1));

    this.state.seaState = classifySeaState(this.state.windSpeedKmh, this.state.waveHeightM, this.state.rainIntensity);

    if (this.state.seaState === 'tempete' || (this.state.seaState === 'mauvaise' && this.state.rainIntensity > 0.6)) {
      this.state.lightningTimer -= dt;
      if (this.state.lightningTimer <= 0) {
        this.state.lightningFlash = 1.0;
        this.state.lightningTimer = 8 + Math.random() * 11;
      }
    }
    if (this.state.lightningFlash > 0) {
      this.state.lightningFlash = Math.max(0, this.state.lightningFlash - dt * 2.4);
    }

    const risk = evaluateNavigationRisk(this.state, ctx);
    this.state.riskScore = risk.riskScore;
    this.state.riskLevel = risk.riskLevel;
    this.state.alerts = this.pendingShift
      ? [this.pendingShift.label, ...risk.alerts]
      : risk.alerts;

    return this.state;
  }

  public getWindKnots(): number {
    return kmhToKnots(this.state.windSpeedKmh);
  }
}
