import React from 'react';
import { Check, Fuel, Lock, Shield, ShieldCheck, Wrench } from 'lucide-react';
import { BOATS, getBoatSpec } from '../game/data/boats';
import { EQUIPMENT_ITEMS } from '../game/data/equipment';
import { getPortById } from '../game/data/ports';
import { calculateRepairCostHTG } from '../game/systems/EconomySystem';
import { BoatCategory, PlayerSaveData } from '../game/types';
import { BoatPreviewCanvas } from './BoatPreviewCanvas';

interface FleetViewProps {
  save: PlayerSaveData;
  onSelectBoat: (id: BoatCategory) => void;
  onBuyBoat: (id: BoatCategory) => void;
}

export const BoatSelectView: React.FC<FleetViewProps> = ({ save, onSelectBoat, onBuyBoat }) => {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-white">Flotte & Embarcations</h2>
        <p className="mt-1 text-sm text-slate-400">
          Des chaloupes traditionnelles et voiliers en bois de la Tortue aux vedettes et caboteurs modernes des Caraïbes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {BOATS.map((boat) => {
          const owned = save.ownedBoats[boat.id];
          const isSelected = save.selectedBoatId === boat.id;
          const levelLocked = save.level < boat.unlockLevel;
          const canAfford = save.moneyHTG >= boat.priceHTG;

          return (
            <div
              key={boat.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                isSelected
                  ? 'border-amber-500/70 bg-slate-900'
                  : 'border-slate-800 bg-slate-900/75'
              }`}
            >
              <div className="space-y-3">
                <BoatPreviewCanvas spec={boat} />
                <div>
                  <div className="text-xs text-slate-400">
                    {boat.isModern ? 'Moderne' : 'Traditionnel'} ·{' '}
                    {boat.propulsion === 'sail'
                      ? boat.hullCount === 2
                        ? 'Catamaran à voile'
                        : `Voilier ${boat.mastCount === 2 ? '2 mâts' : `${boat.sailAreaM2} m²`}`
                      : `${boat.engineCount} moteur${boat.engineCount > 1 ? 's' : ''}`}{' '}
                    · Niv. {boat.unlockLevel}+
                  </div>
                  <h3 className="mt-0.5 text-lg font-bold text-white">{boat.name}</h3>
                  <p className="text-xs text-amber-400/90">{boat.subtitle}</p>
                  <p className="mt-2 text-xs text-slate-300 leading-relaxed">{boat.description}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                  <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5 border border-slate-800/80">
                    <span className="text-slate-400 font-sans">Vitesse croisière</span>
                    <div className="text-cyan-300 font-semibold">
                      {boat.minCruiseKnots}–{boat.maxSpeedKnots} nds
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5 border border-slate-800/80">
                    <span className="text-slate-400 font-sans">Stabilité</span>
                    <div className="text-emerald-300 font-semibold">{Math.round(boat.stabilityRating * 100)}%</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5 border border-slate-800/80">
                    <span className="text-slate-400 font-sans">Passagers</span>
                    <div className="text-slate-100 font-semibold">{boat.maxPassengers} max</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5 border border-slate-800/80">
                    <span className="text-slate-400 font-sans">Cale cargo</span>
                    <div className="text-slate-100 font-semibold">{boat.maxCargoKg} kg</div>
                  </div>
                </div>
              </div>

              {owned ? (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
                    <span>Coque {Math.round(owned.hullIntegrity)}%</span>
                    {boat.propulsion === 'motor' ? (
                      <span>Gaz {Math.round(owned.fuelL)}/{boat.fuelCapacityL} L</span>
                    ) : (
                      <span>Propulsion éolienne</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectBoat(boat.id)}
                    className={`w-full rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    {isSelected ? 'Embarcation active' : 'Prendre la barre de ce bateau'}
                  </button>
                </div>
              ) : levelLocked ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 py-2.5 text-xs text-slate-400">
                  <Lock className="w-3.5 h-3.5" />
                  Débloqué au niveau {boat.unlockLevel}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onBuyBoat(boat.id)}
                  className="w-full rounded-xl bg-sky-600 py-2.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Acheter · {boat.priceHTG.toLocaleString()} HTG
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface WorkshopViewProps {
  save: PlayerSaveData;
  onRepair: () => void;
  onRefuel: () => void;
  onUpgradeHull: () => void;
  onUpgradeEngine: () => void;
  onToggleInsurance: () => void;
}

export const WorkshopView: React.FC<WorkshopViewProps> = ({
  save,
  onRepair,
  onRefuel,
  onUpgradeHull,
  onUpgradeEngine,
  onToggleInsurance,
}) => {
  const port = getPortById(save.currentPortId);
  const spec = getBoatSpec(save.selectedBoatId);
  const owned = save.ownedBoats[save.selectedBoatId];
  const repairCost = calculateRepairCostHTG(spec, owned);
  const missingFuel = Math.max(0, spec.fuelCapacityL - owned.fuelL);
  const fuelCost = Math.round(missingFuel * 160);
  const hullUpgradeCost = 8500 * (owned.hullUpgradeLevel + 1);
  const engineUpgradeCost = 9500 * (owned.engineUpgradeLevel + 1);
  const insuranceCost = Math.round(spec.maintenanceCostHTG * 2.5);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-white">Atelier naval & Carburant · {port.name}</h2>
        <p className="mt-1 text-sm text-slate-400">
          Entretenez votre embarcation, faites le plein et souscrivez une assurance maritime.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
          <BoatPreviewCanvas spec={spec} />
          <div>
            <h3 className="text-lg font-bold text-white">{spec.name}</h3>
            <p className="text-xs text-slate-400">{spec.subtitle}</p>
          </div>
          <div className="space-y-2.5 text-sm font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-400 font-sans">Intégrité coque</span>
              <span className={owned.hullIntegrity < 50 ? 'text-red-400' : 'text-emerald-400'}>
                {Math.round(owned.hullIntegrity)}%
              </span>
            </div>
            {spec.propulsion === 'motor' && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">État moteur</span>
                  <span className={owned.engineHealth < 50 ? 'text-red-400' : 'text-cyan-300'}>
                    {Math.round(owned.engineHealth)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Réservoir carburant</span>
                  <span className="text-amber-300">
                    {owned.fuelL.toFixed(1)} / {spec.fuelCapacityL} L
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Repairs */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold">
                <Wrench className="w-4 h-4 text-amber-400" />
                Réparations coque & moteur
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {port.hasWorkshop
                  ? 'Chantier complet disponible dans ce port pour restaurer coque et mécanique à 100%.'
                  : 'Port sans chantier lourd : réparations de fortune (+35% max) disponibles sur place.'}
              </p>
            </div>
            <button
              type="button"
              disabled={repairCost <= 0 || save.moneyHTG < repairCost}
              onClick={onRepair}
              className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
            >
              {repairCost <= 0 ? 'État optimal (100%)' : `Réparer · ${repairCost.toLocaleString()} HTG`}
            </button>
          </div>

          {/* Fuel */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold">
                <Fuel className="w-4 h-4 text-cyan-400" />
                Ravitaillement carburant
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {spec.propulsion === 'sail'
                  ? 'Votre voilier utilise la force du vent et ne consomme aucun carburant.'
                  : 'Ne prenez jamais la mer avec un réservoir insuffisant face au courant.'}
              </p>
            </div>
            {spec.propulsion === 'motor' ? (
              <button
                type="button"
                disabled={missingFuel < 1 || save.moneyHTG < fuelCost}
                onClick={onRefuel}
                className="w-full rounded-xl bg-sky-600 py-2.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-45"
              >
                {missingFuel < 1 ? 'Réservoir plein' : `Faire le plein · ${fuelCost.toLocaleString()} HTG`}
              </button>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-950 py-2.5 text-center text-xs text-emerald-400">
                Navigation à voile gratuite
              </div>
            )}
          </div>

          {/* Hull Upgrade */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Renforcement coque</span>
                <span className="font-mono text-xs text-amber-400">Niv. {owned.hullUpgradeLevel}/3</span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Augmente la résistance aux impacts de vagues et de récifs (+16% par niveau).
              </p>
            </div>
            <button
              type="button"
              disabled={!port.hasWorkshop || owned.hullUpgradeLevel >= 3 || save.moneyHTG < hullUpgradeCost}
              onClick={onUpgradeHull}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-45"
            >
              {!port.hasWorkshop
                ? 'Atelier requis (Basse-Terre / Port-de-Paix / Cap)'
                : owned.hullUpgradeLevel >= 3
                ? 'Niveau maximum atteint'
                : `Renforcer · ${hullUpgradeCost.toLocaleString()} HTG`}
            </button>
          </div>

          {/* Insurance & Engine Upgrade */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-400" />
                  Assurance & Moteur
                </span>
                <span className="font-mono text-xs text-slate-300">
                  {owned.insured ? 'Assuré' : 'Non assuré'}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                L’assurance rembourse 55% des frais de réparation et remorquage en cas d’accident (n’annule pas la perte de réputation).
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {spec.propulsion === 'motor' && (
                <button
                  type="button"
                  disabled={!port.hasWorkshop || owned.engineUpgradeLevel >= 3 || save.moneyHTG < engineUpgradeCost}
                  onClick={onUpgradeEngine}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-45"
                >
                  {owned.engineUpgradeLevel >= 3
                    ? 'Moteur optimisé (3/3)'
                    : `Améliorer moteur (${owned.engineUpgradeLevel}/3) · ${engineUpgradeCost.toLocaleString()} HTG`}
                </button>
              )}
              <button
                type="button"
                disabled={owned.insured || save.moneyHTG < insuranceCost}
                onClick={onToggleInsurance}
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                {owned.insured ? 'Police d’assurance active' : `Souscrire assurance · ${insuranceCost.toLocaleString()} HTG`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface EquipmentViewProps {
  save: PlayerSaveData;
  onBuyEquipment: (id: string) => void;
}

export const EquipmentView: React.FC<EquipmentViewProps> = ({ save, onBuyEquipment }) => {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-white">Équipements de sécurité & Navigation</h2>
        <p className="mt-1 text-sm text-slate-400">
          Chaque équipement produit un effet réel en mer. Le GPS aide à repérer les récifs immergés sans jamais rendre le bateau invincible.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {EQUIPMENT_ITEMS.map((item) => {
          const owned = save.equipmentIds.includes(item.id);
          const locked = save.level < item.unlockLevel;
          const canAfford = save.moneyHTG >= item.priceHTG;

          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                owned ? 'border-emerald-500/40 bg-slate-900' : 'border-slate-800 bg-slate-900/75'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-white flex items-center gap-2">
                      <ShieldCheck className={`w-4 h-4 ${owned ? 'text-emerald-400' : 'text-slate-500'}`} />
                      {item.name}
                    </h3>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {item.nameHt} · Niv. {item.unlockLevel}+
                      {item.mandatoryForBase && ' · Obligatoire'}
                    </div>
                  </div>
                  {owned && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <Check className="w-3.5 h-3.5" /> À bord
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">{item.description}</p>
                <div className="mt-2 text-xs font-medium text-amber-300">{item.effectSummary}</div>
              </div>

              {!owned && (
                <button
                  type="button"
                  disabled={locked || !canAfford}
                  onClick={() => onBuyEquipment(item.id)}
                  className="w-full rounded-xl bg-amber-500 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                >
                  {locked ? `Requis niveau ${item.unlockLevel}` : `Équiper · ${item.priceHTG.toLocaleString()} HTG`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
