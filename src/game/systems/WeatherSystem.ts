import { getDistanceNm, getPortById, SEA_CURRENTS } from '../data/ports';
import {
  BoatSpec,
  DifficultyTier,
  ForecastLevel,
  OwnedBoatState,
  RouteCurrentSummary,
  RouteWeatherForecast,
  SeaState,
  WeatherState,
  WeatherTrend,
} from '../types';
import { shortestAngleDiffRad } from './CameraSystem';
import { computeBearingRad, getCardinalLabel, radToDeg360 } from './CompassSystem';
import { kmhToKnots } from './WindPhysics';

export interface WeatherContextInput {
  boat: BoatSpec;
  stabilityScore: number; // 0..100
  loadRatio: number; // 0..1.5
  captainLevel: number;
  equipmentIds: string[];
}

export function createInitialWeather(difficulty: DifficultyTier, seed = 0.5): WeatherState {
  const roll = Math.abs(Math.sin(seed * 91.7)) % 1;
  let windSpeedKmh = 13 + roll * 13; // 13..26 km/h
  let waveHeightM = 0.4 + roll * 0.55;
  let rainIntensity = 0;

  if (difficulty === 'intermediaire') {
    windSpeedKmh = 16 + roll * 18;
    waveHeightM = 0.6 + roll * 0.85;
    rainIntensity = roll > 0.7 ? 0.3 : 0;
  } else if (difficulty === 'avance') {
    windSpeedKmh = 20 + roll * 24;
    waveHeightM = 0.8 + roll * 1.25;
    rainIntensity = roll > 0.56 ? 0.48 : 0.08;
  } else if (difficulty === 'expert') {
    windSpeedKmh = 24 + roll * 30;
    waveHeightM = 1.0 + roll * 1.65;
    rainIntensity = roll > 0.44 ? 0.65 : 0.15;
  }

  const windDirRad = 4.2 + (roll - 0.5) * 0.9;
  const waveDirRad = windDirRad + (roll - 0.5) * 0.25;
  const gustSpeedKmh = windSpeedKmh * (1.15 + roll * 0.18);

  const seaState = classifySeaState(windSpeedKmh, waveHeightM, rainIntensity);
  const forecastLevel = classifyForecastLevel(seaState, windSpeedKmh, waveHeightM, roll);

  return {
    windSpeedKmh: Math.round(windSpeedKmh),
    windDirRad,
    gustSpeedKmh: Math.round(gustSpeedKmh),
    waveHeightM: Number(waveHeightM.toFixed(1)),
    waveDirRad,
    rainIntensity,
    visibilityNm: rainIntensity > 0.45 ? 4.2 : 8.8,
    visibilityFactor: rainIntensity > 0.45 ? 0.72 : 0.96,
    seaState,
    forecastLevel,
    trend: forecastLevel === 'FAVORABLE' ? 'stable' : 'evolution_possible',
    riskScore: 12,
    riskLevel: 'faible',
    lightningTimer: 10,
    lightningFlash: 0,
    alerts: [],
  };
}

export function classifySeaState(windSpeedKmh: number, waveHeightM: number, rainIntensity: number): SeaState {
  const severity = windSpeedKmh * 0.85 + waveHeightM * 15.5 + rainIntensity * 16;
  if (severity >= 96 || windSpeedKmh >= 58 || waveHeightM >= 2.9) return 'tempete';
  if (severity >= 70 || windSpeedKmh >= 43 || waveHeightM >= 2.0) return 'mauvaise';
  if (severity >= 44 || windSpeedKmh >= 28 || waveHeightM >= 1.15) return 'agitee';
  return 'calme';
}

export function classifyForecastLevel(
  seaState: SeaState,
  windSpeedKmh: number,
  waveHeightM: number,
  trendRoll = 0.5
): ForecastLevel {
  if (seaState === 'tempete' || windSpeedKmh >= 55 || waveHeightM >= 2.8) {
    return 'DANGEREUX';
  }
  if (seaState === 'mauvaise' || windSpeedKmh >= 41 || waveHeightM >= 1.9) {
    return 'DEFAVORABLE';
  }
  if (seaState === 'agitee' || windSpeedKmh >= 28 || waveHeightM >= 1.15 || trendRoll > 0.78) {
    return 'VARIABLE';
  }
  return 'FAVORABLE';
}

export function computeRouteCurrentSummary(
  originPortId: string,
  destinationPortId: string
): RouteCurrentSummary {
  const origin = getPortById(originPortId);
  const dest = getPortById(destinationPortId);
  const routeHeading = computeBearingRad(origin.x, origin.y, dest.x, dest.y);

  // Sample route at 25%, 50%, 75% to find dominant intersecting sea current
  let bestCur = SEA_CURRENTS[0];
  let bestWeight = 0;
  for (const t of [0.25, 0.5, 0.75]) {
    const sx = origin.x + (dest.x - origin.x) * t;
    const sy = origin.y + (dest.y - origin.y) * t;
    for (const cur of SEA_CURRENTS) {
      const d = Math.hypot(sx - cur.x, sy - cur.y);
      if (d < cur.radius) {
        const w = (1 - d / cur.radius) * cur.speedKnots;
        if (w > bestWeight) {
          bestWeight = w;
          bestCur = cur;
        }
      }
    }
  }

  if (bestWeight < 0.25) {
    return {
      hasCurrent: false,
      speedKnots: 0.3,
      dirRad: bestCur.dirRad,
      effect: 'negligeable',
      description: 'Courant côtier faible (< 0.4 nds)',
    };
  }

  const diff = Math.abs(shortestAngleDiffRad(routeHeading, bestCur.dirRad));
  const dirDeg = radToDeg360(bestCur.dirRad);
  const cardinal = getCardinalLabel(dirDeg);
  const speedKnots = Number(bestWeight.toFixed(1));

  let effect: RouteCurrentSummary['effect'] = 'travers';
  if (diff < Math.PI * 0.3) effect = 'favorable';
  else if (diff > Math.PI * 0.7) effect = 'contraire';

  const effectTxt =
    effect === 'favorable'
      ? 'portant (aide le trajet)'
      : effect === 'contraire'
      ? 'contraire (ralentit la marche)'
      : 'traversier (dérive latérale)';

  return {
    hasCurrent: true,
    speedKnots,
    dirRad: bestCur.dirRad,
    effect,
    description: `${speedKnots.toFixed(1)} nds vers ${cardinal} (${dirDeg}°) · ${effectTxt}`,
  };
}

/**
 * Generates a route-specific marine weather forecast incorporating:
 * - Origin/Destination coastal & offshore exposure
 * - Sea currents along the route
 * - Selected vessel characteristics & technical condition
 * - Difficulty tier & bulletin seed
 */
export function generateRouteForecast(params: {
  originPortId: string;
  destinationPortId: string;
  boatSpec: BoatSpec;
  boatState?: OwnedBoatState;
  equipmentIds: string[];
  loadRatio: number;
  captainLevel: number;
  difficulty: DifficultyTier;
  seed: number;
  forceLevel?: ForecastLevel;
}): RouteWeatherForecast {
  const {
    originPortId,
    destinationPortId,
    boatSpec,
    boatState,
    equipmentIds,
    loadRatio,
    captainLevel,
    difficulty,
    seed,
    forceLevel,
  } = params;

  const origin = getPortById(originPortId);
  const dest = getPortById(destinationPortId);
  const distanceNm = Number(getDistanceNm(origin, dest).toFixed(1));
  const midX = (origin.x + dest.x) * 0.5;
  const midY = (origin.y + dest.y) * 0.5;

  // Geographic micro-climate offset per route corridor (distinct per destination!)
  const destHash = destinationPortId
    .split('')
    .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 1), 0);
  const routeOffset = ((destHash % 19) - 9) * 0.032; // -0.29 .. +0.29
  const isOpenAtlanticWest = midX < 1050 || destinationPortId === 'jean_rabel' || destinationPortId === 'pointe_macon';
  const isLongEastCorridor = distanceNm >= 14 || destinationPortId === 'cap_haitien' || destinationPortId === 'anse_a_foleur';
  const exposureBoost = (isOpenAtlanticWest ? 1.18 : 1.0) * (isLongEastCorridor ? 1.12 : 0.96);

  const localRoll = Math.abs(Math.sin(seed * 91.7 + destHash * 0.37)) % 1;
  const base = createInitialWeather(difficulty, seed + routeOffset);

  let windSpeedKmh = Math.round(
    Math.max(10, Math.min(68, base.windSpeedKmh * exposureBoost + (localRoll - 0.5) * 8))
  );
  let waveHeightM = Number(
    Math.max(0.3, Math.min(3.5, base.waveHeightM * exposureBoost + (localRoll - 0.5) * 0.35)).toFixed(1)
  );
  let rainIntensity = base.rainIntensity;
  const windDirRad = base.windDirRad + routeOffset * 0.85;
  const waveDirRad = windDirRad + (localRoll - 0.5) * 0.28;

  if (forceLevel === 'FAVORABLE') {
    windSpeedKmh = Math.round(12 + localRoll * 10);
    waveHeightM = Number((0.4 + localRoll * 0.45).toFixed(1));
    rainIntensity = 0;
  } else if (forceLevel === 'VARIABLE') {
    windSpeedKmh = Math.round(28 + localRoll * 9);
    waveHeightM = Number((1.2 + localRoll * 0.5).toFixed(1));
    rainIntensity = 0.22;
  } else if (forceLevel === 'DEFAVORABLE') {
    windSpeedKmh = Math.round(42 + localRoll * 10);
    waveHeightM = Number((2.0 + localRoll * 0.65).toFixed(1));
    rainIntensity = 0.52;
  } else if (forceLevel === 'DANGEREUX') {
    windSpeedKmh = Math.round(58 + localRoll * 12);
    waveHeightM = Number((2.9 + localRoll * 0.8).toFixed(1));
    rainIntensity = 0.85;
  }

  const gustSpeedKmh = Math.round(windSpeedKmh * (1.16 + localRoll * 0.18));
  const seaState = classifySeaState(windSpeedKmh, waveHeightM, rainIntensity);
  const forecastLevel =
    forceLevel ?? classifyForecastLevel(seaState, windSpeedKmh, waveHeightM, localRoll);

  let trend: WeatherTrend = 'stable';
  let trendDescription = 'Temps stable sur l’ensemble de la traversée.';
  if (forecastLevel === 'FAVORABLE') {
    trend = 'stable';
    trendDescription =
      distanceNm > 12
        ? 'Brise régulière sur le trajet ; légère houle au large possible.'
        : 'Conditions calmes et stables prévues jusqu’à l’arrivée.';
  } else if (forecastLevel === 'VARIABLE') {
    if (localRoll > 0.55) {
      trend = 'evolution_possible';
      trendDescription = 'Vent variable : rafales modérées et hausse progressive de la houle possibles.';
    } else {
      trend = 'amelioration';
      trendDescription = 'Mer encore un peu agitée au départ, tendance à l’accalmie.';
    }
  } else if (forecastLevel === 'DEFAVORABLE') {
    if (localRoll > 0.5) {
      trend = 'degradation';
      trendDescription = 'Houle soutenue et grains actifs ; risque d’aggravation sur les passes exposées.';
    } else {
      trend = 'evolution_possible';
      trendDescription = 'Conditions difficiles durables sur le canal, amélioration lente attendue plus tard.';
    }
  } else {
    trend = 'degradation';
    trendDescription = 'Régime de tempête actif avec déferlantes et visibilité réduite.';
  }

  const visibilityFactor = Math.max(
    0.34,
    1.0 - rainIntensity * 0.52 - (windSpeedKmh > 48 ? 0.14 : 0)
  );
  const visibilityNm = Number((1.2 + visibilityFactor * 8.4).toFixed(1));

  const currentSummary = computeRouteCurrentSummary(originPortId, destinationPortId);

  const weatherState: WeatherState = {
    windSpeedKmh,
    windDirRad,
    gustSpeedKmh,
    waveHeightM,
    waveDirRad,
    rainIntensity,
    visibilityNm,
    visibilityFactor,
    seaState,
    forecastLevel,
    trend,
    riskScore: 15,
    riskLevel: 'faible',
    lightningTimer: 10,
    lightningFlash: 0,
    alerts: [],
  };

  const estStab = Math.max(
    15,
    Math.round(
      48 +
        boatSpec.stabilityRating * 42 -
        Math.max(0, waveHeightM - 0.8) * 10 * boatSpec.waveSensitivity -
        (loadRatio > 1 ? (loadRatio - 1) * 40 : 0) -
        (boatState ? (100 - boatState.hullIntegrity) * 0.22 : 0)
    )
  );

  const risk = evaluateNavigationRisk(weatherState, {
    boat: boatSpec,
    stabilityScore: estStab,
    loadRatio,
    captainLevel,
    equipmentIds,
  });
  weatherState.riskScore = risk.riskScore;
  weatherState.riskLevel = risk.riskLevel;
  weatherState.alerts = risk.alerts;

  // Vessel suitability evaluation
  let boatSuitability: RouteWeatherForecast['boatSuitability'] = 'adapte';
  let suitabilityNote = `${boatSpec.name} est bien adapté à cette traversée.`;

  if (forecastLevel === 'DANGEREUX') {
    if (boatSpec.stabilityRating < 0.78 || boatSpec.massKg < 2500) {
      boatSuitability = 'inadapte';
      suitabilityNote = `${boatSpec.name} est trop vulnérable face à une tempête de ${waveHeightM.toFixed(1)} m.`;
    } else {
      boatSuitability = 'limite';
      suitabilityNote = `Même un grand navire (${boatSpec.name}) court un risque sérieux en tempête.`;
    }
  } else if (forecastLevel === 'DEFAVORABLE') {
    if (boatSpec.stabilityRating < 0.56 || (distanceNm > 12 && boatSpec.maxCargoKg < 600)) {
      boatSuitability = 'inadapte';
      suitabilityNote = `Embarcation légère peu adaptée à cette houle (${waveHeightM.toFixed(1)} m) sur ${distanceNm} NM.`;
    } else if (boatSpec.stabilityRating < 0.7 || loadRatio > 0.82) {
      boatSuitability = 'limite';
      suitabilityNote = `Traversée possible avec prudence : réduisez la cargaison ou privilégiez un bateau plus stable.`;
    }
  } else if (forecastLevel === 'VARIABLE' && boatSpec.stabilityRating < 0.52 && distanceNm > 10) {
    boatSuitability = 'limite';
    suitabilityNote = `Route longue pour une petite embarcation si le vent se renforce.`;
  }

  let systemRecommendation =
    'Conditions favorables : vérifiez votre check-list de préparation et profitez du bonus de départ.';
  if (forecastLevel === 'VARIABLE') {
    systemRecommendation =
      'Conditions variables : surveillez l’évolution du vent, sécurisez vos équipements et gardez du carburant de réserve.';
  } else if (forecastLevel === 'DEFAVORABLE') {
    systemRecommendation =
      'Conditions défavorables : envisagez de reporter le départ, d’alléger la cale ou de choisir un navire plus stable.';
  } else if (forecastLevel === 'DANGEREUX') {
    systemRecommendation =
      'AVIS CRITIQUE : ne prenez pas la mer ! Reportez le départ pour attendre une amélioration météorologique.';
  }

  // Estimated real-play crossing duration in minutes
  const effectiveCruiseKnots = Math.max(
    4,
    boatSpec.maxSpeedKnots * (boatSpec.propulsion === 'sail' ? 0.62 : 0.78) +
      (currentSummary.effect === 'favorable'
        ? currentSummary.speedKnots * 0.5
        : currentSummary.effect === 'contraire'
        ? -currentSummary.speedKnots * 0.5
        : 0)
  );
  const estimatedDurationMin = Number(((distanceNm / effectiveCruiseKnots) * 60 / 18).toFixed(1));

  return {
    originPortId,
    destinationPortId,
    distanceNm,
    estimatedDurationMin,
    forecastLevel,
    seaState,
    windSpeedKmh,
    windKnots: Number(kmhToKnots(windSpeedKmh).toFixed(1)),
    windDirRad,
    gustSpeedKmh,
    waveHeightM,
    waveDirRad,
    visibilityNm,
    trend,
    trendDescription,
    currentSummary,
    riskScore: risk.riskScore,
    riskLevel: risk.riskLevel,
    boatSuitability,
    suitabilityNote,
    systemRecommendation,
    weatherState,
  };
}

export function evaluateNavigationRisk(
  weather: WeatherState,
  ctx: WeatherContextInput
): { riskScore: number; riskLevel: 'faible' | 'modere' | 'eleve' | 'critique'; alerts: string[] } {
  let score = 0;
  const alerts: string[] = [];

  score += Math.max(0, (weather.windSpeedKmh - 18) * 0.6);
  score += Math.max(0, (weather.gustSpeedKmh - 28) * 0.4);

  const boatStabPenalty = (1 - ctx.boat.stabilityRating) * 20;
  score += Math.max(0, weather.waveHeightM - 0.3) * 13 + (weather.waveHeightM > 1.5 ? boatStabPenalty : 0);

  if (ctx.loadRatio > 0.9) {
    score += (ctx.loadRatio - 0.9) * 32;
  }
  if (ctx.stabilityScore < 45) {
    score += (45 - ctx.stabilityScore) * 0.8;
    alerts.push('AVERTISSEMENT : stabilité basse — réduisez la vitesse ou présentez la proue.');
  }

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
  private forecastLevel: ForecastLevel;
  private trend: WeatherTrend;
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
    this.forecastLevel =
      this.state.forecastLevel ??
      classifyForecastLevel(this.state.seaState, this.state.windSpeedKmh, this.state.waveHeightM);
    this.trend = this.state.trend ?? 'stable';
    this.targetWindKmh = this.state.windSpeedKmh;
    this.targetWaveM = this.state.waveHeightM;
    this.targetRain = this.state.rainIntensity;
  }

  public update(dt: number, difficulty: DifficultyTier, ctx: WeatherContextInput): WeatherState {
    this.elapsed += dt;

    if (this.pendingShift && this.warningCountdown > 0) {
      this.warningCountdown = Math.max(0, this.warningCountdown - dt);
      if (this.warningCountdown <= 0) {
        this.targetWindKmh = this.pendingShift.windKmh;
        this.targetWaveM = this.pendingShift.waveM;
        this.targetRain = this.pendingShift.rain;
        this.pendingShift = null;
      }
    }

    // Strict coherence with pre-departure forecast!
    if (this.elapsed >= this.nextShiftAt && !this.pendingShift) {
      this.nextShiftAt = this.elapsed + 45 + Math.random() * 28;

      if (this.forecastLevel === 'FAVORABLE') {
        // Favorable forecasts remain favorable during short crossings: gentle breeze ripple only
        this.targetWindKmh = Math.max(10, Math.min(27, this.baselineWindKmh + (Math.random() - 0.5) * 6));
        this.targetWaveM = Math.max(0.35, Math.min(1.05, this.baselineWaveM + (Math.random() - 0.5) * 0.25));
        this.targetRain = 0;
      } else if (this.forecastLevel === 'VARIABLE') {
        const roll = Math.random();
        if (this.trend === 'amelioration' && roll < 0.65) {
          this.targetWindKmh = Math.max(14, this.baselineWindKmh - 6);
          this.targetWaveM = Math.max(0.55, this.baselineWaveM - 0.35);
          this.targetRain = 0;
        } else if (roll < (difficulty === 'expert' ? 0.22 : 0.12)) {
          this.warningCountdown = 24;
          this.pendingShift = {
            windKmh: Math.min(44, this.baselineWindKmh + 10),
            waveM: Math.min(1.95, this.baselineWaveM + 0.55),
            rain: 0.35,
            label: 'AVIS MÉTÉO : grain passager en formation (~25 s).',
          };
        } else {
          this.targetWindKmh = Math.max(16, Math.min(36, this.baselineWindKmh + (Math.random() - 0.5) * 8));
          this.targetWaveM = Math.max(0.7, Math.min(1.6, this.baselineWaveM + (Math.random() - 0.5) * 0.35));
        }
      } else if (this.forecastLevel === 'DEFAVORABLE') {
        const roll = Math.random();
        if (this.trend === 'degradation' && roll < 0.28) {
          this.warningCountdown = 25;
          this.pendingShift = {
            windKmh: 54 + Math.random() * 10,
            waveM: 2.5 + Math.random() * 0.6,
            rain: 0.72,
            label: 'AVIS MÉTÉO : renforcement orageux imminent (~25 s) !',
          };
        } else {
          this.targetWindKmh = Math.max(30, this.baselineWindKmh + (Math.random() - 0.5) * 8);
          this.targetWaveM = Math.max(1.5, this.baselineWaveM + (Math.random() - 0.5) * 0.4);
        }
      } else {
        // DANGEREUX: sustained storm coherent with bulletin, occasional calm eye slight dip
        this.targetWindKmh = Math.max(46, this.baselineWindKmh + (Math.random() - 0.5) * 10);
        this.targetWaveM = Math.max(2.3, this.baselineWaveM + (Math.random() - 0.5) * 0.45);
        this.targetRain = Math.max(0.5, this.state.rainIntensity);
      }
    }

    const rate = 0.032 * dt;
    this.state.windSpeedKmh += (this.targetWindKmh - this.state.windSpeedKmh) * rate;
    this.state.waveHeightM += (this.targetWaveM - this.state.waveHeightM) * rate;
    this.state.rainIntensity += (this.targetRain - this.state.rainIntensity) * rate;

    const gustPulse = Math.max(0, Math.sin(this.elapsed * 0.35));
    this.state.gustSpeedKmh = this.state.windSpeedKmh * (1.14 + gustPulse * 0.22);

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
