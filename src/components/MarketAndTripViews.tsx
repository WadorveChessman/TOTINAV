import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Anchor,
  ArrowRight,
  Award,
  CheckCircle2,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Navigation,
  Package,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Sun,
  Users,
  Waves,
  Wrench,
} from 'lucide-react';
import { getBoatSpec } from '../game/data/boats';
import { getGoodById, GOODS } from '../game/data/goods';
import { getDistanceNm, getPortById } from '../game/data/ports';
import { getCardinalLabel, radToDeg360 } from '../game/systems/CompassSystem';
import { getCargoTotalWeight, getPortGoodPrice } from '../game/systems/EconomySystem';
import { evaluatePreDepartureSafety } from '../game/systems/SafetySystem';
import {
  ActiveVoyageSummary,
  ForecastLevel,
  Mission,
  PlayerSaveData,
  RouteWeatherForecast,
  WeatherState,
} from '../game/types';

interface MarketViewProps {
  save: PlayerSaveData;
  onBuyGood: (goodId: string, qty: number) => void;
  onSellGood: (goodId: string, qty: number) => void;
}

export const MarketView: React.FC<MarketViewProps> = ({ save, onBuyGood, onSellGood }) => {
  const port = getPortById(save.currentPortId);
  const boatSpec = getBoatSpec(save.selectedBoatId);
  const cargoKg = getCargoTotalWeight(save.cargoHold);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Marché portuaire · {port.name}</h2>
          <p className="mt-1 text-sm text-slate-400">
            Achetez localement au meilleur prix et revendez dans les ports en demande.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-mono tabular-nums">
          Cale : <span className="text-amber-400 font-bold">{cargoKg} kg</span> / {boatSpec.maxCargoKg} kg
        </div>
      </div>

      {save.cargoHold.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <Package className="w-4 h-4 text-amber-400" />
            Marchandises embarquées à bord
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {save.cargoHold.map((entry) => {
              const g = getGoodById(entry.goodId);
              const sellPrice = getPortGoodPrice(port.id, entry.goodId);
              const unitProfit = sellPrice - entry.avgPurchasePriceHTG;
              return (
                <div
                  key={entry.goodId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {g.name} <span className="text-xs text-slate-400">×{entry.quantity}</span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400">
                      Vente {sellPrice.toLocaleString()} HTG ·{' '}
                      <span className={unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {unitProfit >= 0 ? '+' : ''}
                        {unitProfit.toLocaleString()} HTG/u
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSellGood(entry.goodId, 1)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      -1
                    </button>
                    {entry.quantity > 1 && (
                      <button
                        type="button"
                        onClick={() => onSellGood(entry.goodId, entry.quantity)}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-950 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-900"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {GOODS.map((good) => {
          const price = getPortGoodPrice(port.id, good.id);
          const mod = port.priceModifiers[good.id] ?? 1.0;
          const inHold = save.cargoHold.find((c) => c.goodId === good.id)?.quantity ?? 0;
          const canBuy1 = save.moneyHTG >= price && cargoKg + good.weightKgPerUnit <= boatSpec.maxCargoKg;
          const canBuy5 = save.moneyHTG >= price * 5 && cargoKg + good.weightKgPerUnit * 5 <= boatSpec.maxCargoKg;

          return (
            <div
              key={good.id}
              className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">{good.name}</div>
                  <div className="text-xs text-slate-400">
                    {good.nameHt} · {good.unitLabel} ({good.weightKgPerUnit} kg)
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-bold text-amber-400 tabular-nums">
                    {price.toLocaleString()} HTG
                  </div>
                  <div
                    className={`text-[11px] font-medium ${
                      mod <= 0.88 ? 'text-emerald-400' : mod >= 1.18 ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {mod <= 0.88 ? 'Prix bas (abondance)' : mod >= 1.18 ? 'Forte demande' : 'Cours normal'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <span className="text-xs font-mono text-slate-400 tabular-nums">À bord : {inHold}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canBuy1}
                    onClick={() => onBuyGood(good.id, 1)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-35"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={!canBuy5}
                    onClick={() => onBuyGood(good.id, 5)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                  >
                    +5
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface TripPrepProps {
  save: PlayerSaveData;
  missions: Mission[];
  selectedMission: Mission | null;
  destinationPortId: string;
  passengersCount: number;
  forecast: RouteWeatherForecast;
  prudenceDeferred: boolean;
  onSelectMission: (m: Mission | null) => void;
  onChangeDestination: (portId: string) => void;
  onChangePassengers: (count: number) => void;
  onRefreshWeather: (currentLevel: ForecastLevel) => void;
  onLaunchVoyage: (prepScore: number) => void;
  onGoToEquipment: () => void;
  onGoToWorkshop: () => void;
  onGoToMarket: () => void;
  onGoToFleet: () => void;
}

const FORECAST_STYLES: Record<
  ForecastLevel,
  {
    label: string;
    subtitle: string;
    border: string;
    bg: string;
    badgeBg: string;
    text: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  FAVORABLE: {
    label: 'FAVORABLE',
    subtitle: 'Mer calme ou peu agitée · Navigation recommandée',
    border: 'border-emerald-500/50',
    bg: 'bg-emerald-950/25',
    badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    text: 'text-emerald-300',
    Icon: Sun,
  },
  VARIABLE: {
    label: 'VARIABLE',
    subtitle: 'Conditions acceptables mais évolutives · Vigilance requise',
    border: 'border-yellow-500/50',
    bg: 'bg-yellow-950/20',
    badgeBg: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
    text: 'text-yellow-300',
    Icon: CloudSun,
  },
  DEFAVORABLE: {
    label: 'DÉFAVORABLE',
    subtitle: 'Mer agitée & vent soutenu · Risque accru d’avaries',
    border: 'border-orange-500/55',
    bg: 'bg-orange-950/25',
    badgeBg: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    text: 'text-orange-300',
    Icon: CloudRain,
  },
  DANGEREUX: {
    label: 'DANGEREUX',
    subtitle: 'Tempête / fortes vagues · Départ fortement déconseillé',
    border: 'border-red-500/65',
    bg: 'bg-red-950/30',
    badgeBg: 'bg-red-500/25 text-red-200 border-red-500/50',
    text: 'text-red-300',
    Icon: CloudLightning,
  },
};

export const TripPrepAndWeatherView: React.FC<TripPrepProps> = ({
  save,
  missions,
  selectedMission,
  destinationPortId,
  passengersCount,
  forecast,
  prudenceDeferred,
  onSelectMission,
  onChangeDestination,
  onChangePassengers,
  onRefreshWeather,
  onLaunchVoyage,
  onGoToEquipment,
  onGoToWorkshop,
  onGoToMarket,
  onGoToFleet,
}) => {
  const [cargoBalanced, setCargoBalanced] = useState<boolean>(true);
  const [confirmDangerModal, setConfirmDangerModal] = useState<boolean>(false);

  const originPort = getPortById(save.currentPortId);
  const destPort = getPortById(destinationPortId);
  const boatSpec = getBoatSpec(save.selectedBoatId);
  const ownedBoat = save.ownedBoats[save.selectedBoatId];
  const distNm = forecast.distanceNm;

  const safety = evaluatePreDepartureSafety({
    boatSpec,
    boatState: ownedBoat,
    equipmentIds: save.equipmentIds,
    cargoHold: save.cargoHold,
    passengersCount,
    mission: selectedMission,
    originPortId: originPort.id,
    destinationPortId: destPort.id,
    weather: forecast.weatherState,
    forecast,
    cargoBalanced,
  });

  const seaStateLabel: Record<WeatherState['seaState'], string> = {
    calme: 'Mer calme',
    agitee: 'Mer agitée',
    mauvaise: 'Mer forte / mauvaise',
    tempete: 'Tempête',
  };

  const fStyle = FORECAST_STYLES[forecast.forecastLevel];
  const ForecastIcon = fStyle.Icon;
  const windDirDeg = radToDeg360(forecast.windDirRad);
  const waveDirDeg = radToDeg360(forecast.waveDirRad);

  const handleLaunchAttempt = () => {
    if (!safety.canDepart) return;
    if (safety.requiresDangerConfirmation) {
      setConfirmDangerModal(true);
      return;
    }
    onLaunchVoyage(safety.preparationScore);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Préparation du voyage & Bulletin météorologique</h2>
          <p className="mt-1 text-sm text-slate-400">
            Route étudiée : <strong className="text-white">{originPort.name} → {destPort.name}</strong> ({distNm} NM · ~{forecast.estimatedDurationMin} min). Analysez la météo avant de prendre la mer.
          </p>
        </div>
        {prudenceDeferred && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2 text-xs font-medium text-emerald-200">
            Capitaine prudent : vous avez attendu une meilleure fenêtre météo (+bonus à l’arrivée).
          </div>
        )}
      </div>

      {/* Mission Board */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">Missions disponibles au port de {originPort.name}</h3>
          {selectedMission && (
            <button
              type="button"
              onClick={() => onSelectMission(null)}
              className="text-xs text-amber-400 hover:underline"
            >
              Passer en traversée libre
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {missions.map((m) => {
            const active = selectedMission?.id === m.id;
            const dPort = getPortById(m.destinationPortId);
            return (
              <button
                type="button"
                key={m.id}
                onClick={() => onSelectMission(m)}
                className={`text-left rounded-2xl border p-4 transition-colors ${
                  active ? 'border-amber-500 bg-slate-900' : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-400 capitalize">{m.category.replace('_', ' ')}</span>
                  <span className="font-mono text-emerald-400 font-bold tabular-nums">
                    +{m.rewardHTG.toLocaleString()} HTG
                  </span>
                </div>
                <div className="mt-1 font-bold text-white">{m.title}</div>
                <p className="mt-1 text-xs text-slate-400 line-clamp-2">{m.description}</p>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
                  <span>→ {dPort.name}</span>
                  <span>{m.passengersCount} pass. · +{m.rewardXP} XP</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Split: Route-Specific 4-Level Weather Bulletin + Captain Preparation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Route-Specific Weather Bulletin */}
        <div className={`rounded-2xl border ${fStyle.border} ${fStyle.bg} p-5 flex flex-col justify-between gap-4`}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className={`rounded-xl border p-2.5 ${fStyle.badgeBg}`}>
                  <ForecastIcon className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Prévision route · {originPort.name} → {destPort.name}
                  </div>
                  <div className={`text-xl font-extrabold tracking-tight ${fStyle.text}`}>
                    {fStyle.label}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">{fStyle.subtitle}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRefreshWeather(forecast.forecastLevel)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800"
                title="Attendre une évolution de la météo avant de partir"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reporter le départ
              </button>
            </div>

            {/* Detailed Marine Conditions Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono tabular-nums">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">État de la mer</div>
                <div className={`mt-0.5 font-sans font-bold ${fStyle.text}`}>{seaStateLabel[forecast.seaState]}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">Vent & Rafales</div>
                <div className="mt-0.5 font-bold text-white">
                  {forecast.windKnots} nds <span className="text-[11px] text-slate-400">({forecast.windSpeedKmh} km/h)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">Direction vent</div>
                <div className="mt-0.5 font-bold text-cyan-300">
                  {windDirDeg}° {getCardinalLabel(windDirDeg)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">Hauteur vagues</div>
                <div className="mt-0.5 font-bold text-sky-300">{forecast.waveHeightM} m</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">Direction vagues</div>
                <div className="mt-0.5 font-bold text-sky-200">
                  {waveDirDeg}° {getCardinalLabel(waveDirDeg)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="text-slate-400 font-sans">Visibilité</div>
                <div className="mt-0.5 font-bold text-slate-100">{forecast.visibilityNm} NM</div>
              </div>
            </div>

            {/* Currents, Trend & System Recommendation */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <Waves className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-200">Courants marins : </span>
                  <span className="text-slate-300">{forecast.currentSummary.description}</span>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Compass className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-200">Tendance prévue : </span>
                  <span className="text-slate-300">{forecast.trendDescription}</span>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-slate-800 pt-2">
                <span className="text-slate-300 font-semibold">Niveau de risque calculé</span>
                <span className={`font-mono font-bold tabular-nums ${fStyle.text}`}>
                  {forecast.riskScore}/100 ({forecast.riskLevel})
                </span>
              </div>
            </div>

            {/* System & Suitability Advice */}
            <div className={`rounded-xl border p-3 text-xs space-y-1 ${fStyle.badgeBg}`}>
              <div className="font-bold">Recommandation du système</div>
              <p className="leading-relaxed">{forecast.systemRecommendation}</p>
              <p className="text-[11px] opacity-90">Bateau actuel ({boatSpec.name}) : {forecast.suitabilityNote}</p>
            </div>
          </div>
        </div>

        {/* Captain Preparation & Decisions Panel */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                Contrôle & Préparation du capitaine
              </h3>
              <span
                className={`font-mono text-xs font-bold px-2.5 py-1 rounded-lg border ${
                  safety.preparationScore >= 80
                    ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                }`}
              >
                Préparation {safety.preparationScore}%
              </span>
            </div>

            {/* Destination & Passengers Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Destination</label>
                <select
                  value={destinationPortId}
                  disabled={!!selectedMission}
                  onChange={(e) => onChangeDestination(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
                >
                  {save.unlockedPortIds
                    .filter((id) => id !== save.currentPortId)
                    .map((id) => (
                      <option key={id} value={id}>
                        {getPortById(id).name} ({getDistanceNm(originPort, getPortById(id)).toFixed(1)} NM)
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Passagers ({passengersCount}/{boatSpec.maxPassengers})
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!!selectedMission || passengersCount <= 0}
                    onClick={() => onChangePassengers(Math.max(0, passengersCount - 1))}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
                  >
                    -
                  </button>
                  <div className="flex-1 text-center font-mono text-sm font-bold text-white tabular-nums">
                    <Users className="inline w-4 h-4 mr-1 text-amber-400" />
                    {passengersCount}
                  </div>
                  <button
                    type="button"
                    disabled={!!selectedMission || passengersCount >= boatSpec.maxPassengers}
                    onClick={() => onChangePassengers(Math.min(boatSpec.maxPassengers, passengersCount + 1))}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* 5-Point Preparation Checklist */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              {safety.preparationItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full shrink-0 ${item.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    <span className={item.ok ? 'text-slate-200 font-medium' : 'text-amber-200 font-medium'}>
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 text-right">{item.detail}</span>
                </div>
              ))}
            </div>

            {/* Quick Preparation Actions */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onGoToWorkshop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                Atelier & Carburant
              </button>
              <button
                type="button"
                onClick={onGoToFleet}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Ship className="w-3.5 h-3.5 text-cyan-400" />
                Changer de bateau
              </button>
              <button
                type="button"
                onClick={onGoToMarket}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Package className="w-3.5 h-3.5 text-emerald-400" />
                Adapter cargaison
              </button>
              <button
                type="button"
                onClick={onGoToEquipment}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                Sécurité
              </button>
              {save.cargoHold.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCargoBalanced((b) => !b)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    cargoBalanced
                      ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  {cargoBalanced ? 'Cargaison arrimée' : 'Équilibrer cale'}
                </button>
              )}
            </div>

            {/* Potential Risks & Rewards Indicator */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1.5">
              <div className="font-semibold text-white">Risques & Récompenses estimés</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-300 font-mono tabular-nums">
                <span className="text-emerald-400">Risque réduit : -{safety.accidentRiskReductionPct}%</span>
                <span className="text-cyan-300">Bonus prépa/météo : +{safety.potentialXpBonus} XP</span>
                {safety.potentialSafeArrivalBonusHTG > 0 && (
                  <span className="text-amber-300">Prime sans accident : +{safety.potentialSafeArrivalBonusHTG} HTG</span>
                )}
              </div>
            </div>

            {/* Safety Blockers & Warnings */}
            {safety.blockers.length > 0 && (
              <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 space-y-1.5">
                <div className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                  <AlertOctagon className="w-4 h-4" />
                  Départ bloqué par la capitainerie
                </div>
                {safety.blockers.map((b, i) => (
                  <div key={i} className="text-xs text-red-200">
                    • {b}
                  </div>
                ))}
              </div>
            )}

            {safety.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 space-y-1">
                {safety.warnings.map((w, i) => (
                  <div key={i} className="text-xs text-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onRefreshWeather(forecast.forecastLevel)}
              className="sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-3.5 px-4 text-sm font-semibold text-slate-100 hover:bg-slate-700 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Reporter le départ
            </button>

            <button
              type="button"
              disabled={!safety.canDepart}
              onClick={handleLaunchAttempt}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl py-3.5 px-5 text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                forecast.forecastLevel === 'DANGEREUX'
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              <Navigation className="w-4 h-4" />
              Prendre la mer · {destPort.name}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Modal when Forecast is DANGEREUX */}
      {confirmDangerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-500/60 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <CloudLightning className="w-7 h-7 shrink-0" />
              <h3 className="text-lg font-bold text-white">Bulletin DANGEREUX — Confirmer le départ ?</h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Une tempête est active sur la route <strong>{originPort.name} → {destPort.name}</strong> ({forecast.windKnots} nds, vagues de {forecast.waveHeightM} m). Les risques de chavirement, de perte de cargaison et de lourds dégâts sont très élevés.
            </p>
            <p className="text-xs text-amber-300">
              Conseil de la capitainerie : reportez le départ pour attendre une fenêtre météo plus sûre et protéger votre équipage.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDangerModal(false);
                  onRefreshWeather(forecast.forecastLevel);
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Reporter le départ (recommandé)
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDangerModal(false);
                  onLaunchVoyage(safety.preparationScore);
                }}
                className="rounded-xl border border-red-500/60 bg-red-950 px-4 py-2.5 text-sm font-bold text-red-200 hover:bg-red-900"
              >
                Prendre la mer malgré le danger
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface MissionResultViewProps {
  summary: ActiveVoyageSummary;
  onReturnToPort: () => void;
  onOpenWorkshop: () => void;
}

export const MissionResultView: React.FC<MissionResultViewProps> = ({
  summary,
  onReturnToPort,
  onOpenWorkshop,
}) => {
  const origin = getPortById(summary.originPortId);
  const dest = getPortById(summary.destinationPortId);
  const boat = getBoatSpec(summary.boatId);

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-2xl space-y-6">
      <div className="flex items-start gap-4">
        <div
          className={`rounded-2xl p-3.5 shrink-0 ${
            summary.success
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              : summary.abandoned
              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
              : 'bg-red-500/15 text-red-400 border border-red-500/30'
          }`}
        >
          {summary.success ? (
            <CheckCircle2 className="w-8 h-8" />
          ) : summary.abandoned ? (
            <Anchor className="w-8 h-8" />
          ) : (
            <ShieldAlert className="w-8 h-8" />
          )}
        </div>
        <div>
          <div className="text-xs font-medium text-slate-400">
            {origin.name} → {dest.name} · {boat.name}
          </div>
          <h2 className="mt-1 text-2xl font-bold text-white">{summary.headline}</h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">{summary.explanation}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm font-mono tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="text-xs font-sans text-slate-400">Prime mission & sécurité</div>
          <div className={`mt-1 text-base font-bold ${summary.rewardHTG > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
            +{summary.rewardHTG.toLocaleString()} HTG
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="text-xs font-sans text-slate-400">Frais réparation / secours</div>
          <div className="mt-1 text-base font-bold text-rose-400">
            -{(summary.repairCostHTG + summary.rescueTowFeeHTG).toLocaleString()} HTG
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="text-xs font-sans text-slate-400">XP / Réputation</div>
          <div className="mt-1 text-base font-bold text-amber-300">
            +{summary.xpDelta} XP · {summary.reputationDelta >= 0 ? '+' : ''}
            {summary.reputationDelta} Rép.
          </div>
        </div>
      </div>

      {summary.decisionBonuses && summary.decisionBonuses.labels.length > 0 && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4 space-y-1.5">
          <div className="text-xs font-bold text-emerald-300">Récompenses de décisions responsables</div>
          {summary.decisionBonuses.labels.map((lbl, idx) => (
            <div key={idx} className="text-xs text-emerald-100">
              • {lbl}
            </div>
          ))}
        </div>
      )}

      {summary.lostCargoValueHTG > 0 && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-xs text-rose-200">
          Cargaison perdue ou avariée lors de l’incident : valeur estimée à{' '}
          <strong className="font-mono">{summary.lostCargoValueHTG.toLocaleString()} HTG</strong>.
        </div>
      )}

      {summary.newMedals.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 space-y-1.5">
          <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <Award className="w-4 h-4" />
            Nouvelle médaille obtenue !
          </div>
          {summary.newMedals.map((m) => (
            <div key={m} className="text-sm font-semibold text-white">
              • {m}
            </div>
          ))}
        </div>
      )}

      {summary.leveledUpTo && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/40 p-3.5 text-sm font-semibold text-cyan-200">
          Promotion ! Vous atteignez le niveau {summary.leveledUpTo} et débloquez de nouvelles routes.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        {!summary.success && (
          <button
            type="button"
            onClick={onOpenWorkshop}
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Inspecter & réparer à l’atelier
          </button>
        )}
        <button
          type="button"
          onClick={onReturnToPort}
          className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
        >
          Retourner au port
        </button>
      </div>
    </div>
  );
};
