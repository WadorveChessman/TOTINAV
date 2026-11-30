import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Anchor,
  ArrowRight,
  Award,
  CheckCircle2,
  CloudRain,
  Compass,
  Navigation,
  Package,
  RefreshCw,
  ShieldAlert,
  Users,
  Wind,
} from 'lucide-react';
import { getBoatSpec } from '../game/data/boats';
import { getGoodById, GOODS } from '../game/data/goods';
import { getDistanceNm, getPortById } from '../game/data/ports';
import { getCardinalLabel, radToDeg360 } from '../game/systems/CompassSystem';
import { getCargoTotalWeight, getPortGoodPrice } from '../game/systems/EconomySystem';
import { evaluatePreDepartureSafety } from '../game/systems/SafetySystem';
import { kmhToKnots } from '../game/systems/WindPhysics';
import {
  ActiveVoyageSummary,
  Mission,
  PlayerSaveData,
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

      {/* Current Cargo Hold */}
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

      {/* Port Goods Table */}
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
  weather: WeatherState;
  onSelectMission: (m: Mission | null) => void;
  onChangeDestination: (portId: string) => void;
  onChangePassengers: (count: number) => void;
  onRefreshWeather: () => void;
  onLaunchVoyage: () => void;
  onGoToEquipment: () => void;
  onGoToWorkshop: () => void;
}

export const TripPrepAndWeatherView: React.FC<TripPrepProps> = ({
  save,
  missions,
  selectedMission,
  destinationPortId,
  passengersCount,
  weather,
  onSelectMission,
  onChangeDestination,
  onChangePassengers,
  onRefreshWeather,
  onLaunchVoyage,
  onGoToEquipment,
  onGoToWorkshop,
}) => {
  const originPort = getPortById(save.currentPortId);
  const destPort = getPortById(destinationPortId);
  const boatSpec = getBoatSpec(save.selectedBoatId);
  const ownedBoat = save.ownedBoats[save.selectedBoatId];
  const distNm = getDistanceNm(originPort, destPort);

  const safety = evaluatePreDepartureSafety({
    boatSpec,
    boatState: ownedBoat,
    equipmentIds: save.equipmentIds,
    cargoHold: save.cargoHold,
    passengersCount,
    mission: selectedMission,
    originPortId: originPort.id,
    destinationPortId: destPort.id,
    weather,
  });

  const seaStateLabel: Record<WeatherState['seaState'], string> = {
    calme: 'Mer calme',
    agitee: 'Mer agitée',
    mauvaise: 'Mauvaises conditions',
    tempete: 'Tempête dangereuse',
  };

  const windDirDeg = radToDeg360(weather.windDirRad);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Préparation du voyage & Bulletin météo</h2>
          <p className="mt-1 text-sm text-slate-400">
            Choisissez une mission ou une traversée libre depuis {originPort.name}, vérifiez la météo et la sécurité.
          </p>
        </div>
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

      {/* 2-Column Split: Weather Bulletin + Safety Inspection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Weather Bulletin */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <CloudRain className="w-5 h-5 text-cyan-400" />
                Bulletin météorologique
              </h3>
              <button
                type="button"
                onClick={onRefreshWeather}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                title="Reporter le départ et observer l'évolution météo"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reporter le départ
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">Vent moyen</div>
                <div className="mt-0.5 text-base font-bold text-white">
                  {kmhToKnots(weather.windSpeedKmh).toFixed(1)} nds{' '}
                  <span className="text-xs font-normal text-slate-400">({weather.windSpeedKmh} km/h)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">Direction vent</div>
                <div className="mt-0.5 text-base font-bold text-cyan-300">
                  {windDirDeg}° {getCardinalLabel(windDirDeg)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">Rafales</div>
                <div className="mt-0.5 text-base font-bold text-amber-300">{weather.gustSpeedKmh} km/h</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">Hauteur vagues</div>
                <div className="mt-0.5 text-base font-bold text-sky-300">{weather.waveHeightM} m</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">Visibilité</div>
                <div className="mt-0.5 text-base font-bold text-slate-100">{weather.visibilityNm} NM</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400 font-sans">État de la mer</div>
                <div
                  className={`mt-0.5 text-xs font-sans font-bold ${
                    weather.seaState === 'tempete'
                      ? 'text-red-400'
                      : weather.seaState === 'mauvaise'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {seaStateLabel[weather.seaState]}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Indice de risque calculé (bateau + charge + météo)</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    weather.riskScore >= 70
                      ? 'text-red-400'
                      : weather.riskScore >= 45
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {weather.riskScore}/100 ({weather.riskLevel})
                </span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Conseil : si la mer est trop dangereuse pour votre embarcation, utilisez « Reporter le départ » pour laisser passer le grain sans pénalité.
          </p>
        </div>

        {/* Route, Passengers & Safety Checklist */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-amber-400" />
              Contrôle avant appareillage
            </h3>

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

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs font-mono tabular-nums flex flex-wrap gap-x-4 gap-y-1 text-slate-300">
              <span>Distance : {distNm.toFixed(1)} NM</span>
              <span>Charge : {safety.totalCargoKg + safety.passengerWeightKg} kg</span>
              <span>Coque : {Math.round(ownedBoat.hullIntegrity)}%</span>
              {boatSpec.propulsion === 'motor' && <span>Gaz : {ownedBoat.fuelL.toFixed(0)} L</span>}
            </div>

            {/* Safety Blockers & Warnings */}
            {safety.blockers.length > 0 && (
              <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 space-y-1.5">
                <div className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                  <AlertOctagon className="w-4 h-4" />
                  Départ refusé par la capitainerie
                </div>
                {safety.blockers.map((b, i) => (
                  <div key={i} className="text-xs text-red-200">
                    • {b}
                  </div>
                ))}
                <div className="pt-1 flex gap-2">
                  <button
                    type="button"
                    onClick={onGoToEquipment}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Voir équipements
                  </button>
                  <button
                    type="button"
                    onClick={onGoToWorkshop}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Aller à l’atelier
                  </button>
                </div>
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

          <button
            type="button"
            disabled={!safety.canDepart}
            onClick={onLaunchVoyage}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3.5 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Navigation className="w-4 h-4" />
            Appareiller vers {destPort.name}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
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

      {/* Financial & Career Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm font-mono tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="text-xs font-sans text-slate-400">Prime mission</div>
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
          <div className="text-xs font-sans text-slate-400">Assurance / Réputation</div>
          <div className="mt-1 text-base font-bold text-amber-300">
            {summary.insurancePayoutHTG > 0 ? `+${summary.insurancePayoutHTG.toLocaleString()} HTG · ` : ''}
            {summary.reputationDelta >= 0 ? '+' : ''}
            {summary.reputationDelta} Rép.
          </div>
        </div>
      </div>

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
