import { describe, expect, it } from 'vitest';
import { getBoatSpec } from '../src/game/data/boats';
import {
  classifySeaState,
  createInitialWeather,
  evaluateNavigationRisk,
  WeatherSystem,
} from '../src/game/systems/WeatherSystem';

describe('Weather & Sea Risk System', () => {
  it('does NOT classify 25 km/h wind with moderate waves as a storm', () => {
    const sea = classifySeaState(25, 0.9, 0.1);
    expect(sea).not.toBe('tempete');
    expect(['calme', 'agitee']).toContain(sea);
  });

  it('evaluates risk using multiple variables (boat stability, load, captain experience)', () => {
    const weather = createInitialWeather('intermediaire', 0.6);
    weather.windSpeedKmh = 36;
    weather.waveHeightM = 1.9;
    weather.seaState = 'mauvaise';

    const smallBoatRisk = evaluateNavigationRisk(weather, {
      boat: getBoatSpec('petite_chaloupe'),
      stabilityScore: 42,
      loadRatio: 1.05,
      captainLevel: 1,
      equipmentIds: [],
    });

    const largeBoatRisk = evaluateNavigationRisk(weather, {
      boat: getBoatSpec('grand_caboteur'),
      stabilityScore: 86,
      loadRatio: 0.5,
      captainLevel: 6,
      equipmentIds: ['radio', 'pompe', 'lampe'],
    });

    expect(smallBoatRisk.riskScore).toBeGreaterThan(largeBoatRisk.riskScore);
    expect(smallBoatRisk.alerts.length).toBeGreaterThan(0);
  });

  it('evolves weather dynamically over time', () => {
    const ws = new WeatherSystem('avance');
    const spec = getBoatSpec('vedette_moderne');
    const state = ws.update(2.0, 'avance', {
      boat: spec,
      stabilityScore: 75,
      loadRatio: 0.6,
      captainLevel: 4,
      equipmentIds: ['radio'],
    });
    expect(state.windSpeedKmh).toBeGreaterThan(0);
    expect(state.visibilityNm).toBeGreaterThan(0);
  });
});
