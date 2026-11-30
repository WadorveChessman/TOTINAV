import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Award,
  BookOpen,
  Check,
  Compass,
  Navigation,
  Package,
  Settings,
  Shield,
  Ship,
  Wrench,
} from 'lucide-react';
import captainPortraitImg from './assets/images/totinav_captain_portrait_1796057775398.jpg';
import heroHarborImg from './assets/images/totinav_hero_harbor_1796057775335.jpg';
import { CareerAndMedalsView, CreditsView, HistoryView, SettingsAndSaveView } from './components/CareerHistorySettingsViews';
import { BoatSelectView, EquipmentView, WorkshopView } from './components/FleetWorkshopViews';
import { InteractiveSeaMap } from './components/InteractiveSeaMap';
import { MarketView, MissionResultView, TripPrepAndWeatherView } from './components/MarketAndTripViews';
import { NavigationScene, VoyageFinishPayload } from './components/NavigationScene';
import { OfficialLogo } from './components/OfficialLogo';
import { PortPromenadeCanvas } from './components/PortPromenadeCanvas';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { audioEngine } from './game/audio/AudioEngine';
import { getBoatSpec } from './game/data/boats';
import { getEquipmentById } from './game/data/equipment';
import { getDifficultyForLevel, getRankForXP } from './game/data/levels';
import { generateMissionsForPort } from './game/data/missions';
import { getPortById } from './game/data/ports';
import { t } from './game/i18n';
import {
  createDefaultSave,
  importSaveJSON,
  loadSaveFromStorage,
  persistSaveToStorage,
  resetSaveStorage,
} from './game/storage/SaveManager';
import {
  buyGood,
  calculateFailureFinances,
  calculateRepairCostHTG,
  getCargoTotalWeight,
  sellGood,
} from './game/systems/EconomySystem';
import {
  applyCareerProgression,
  checkAndUnlockMedals,
  evaluateVoyageDecisionBonuses,
  recordAccident,
  recordVoyage,
} from './game/systems/ProgressionSystem';
import { generateRouteForecast } from './game/systems/WeatherSystem';
import {
  ActiveVoyageSummary,
  BoatCategory,
  CameraMode,
  ForecastLevel,
  Language,
  Mission,
  PlayerSaveData,
  RouteWeatherForecast,
  ScreenId,
} from './game/types';

const APP_VERSION = '2.4.0';

export default function App() {
  const [save, setSave] = useState<PlayerSaveData | null>(() => {
    const loaded = loadSaveFromStorage();
    return loaded.save;
  });

  const [screen, setScreen] = useState<ScreenId>('MAIN_MENU');
  const [newCaptainName, setNewCaptainName] = useState('Kapitèn Wadson');
  const [newCaptainLang, setNewCaptainLang] = useState<Language>('fr');
  const [toast, setToast] = useState<string | null>(null);
  const [savePulse, setSavePulse] = useState<boolean>(false);

  // Active trip planning state
  const [selectedMission, setSelectedMission] = useState<Mission | null>(null);
  const [destinationPortId, setDestinationPortId] = useState<string>('port_de_paix');
  const [passengersCount, setPassengersCount] = useState<number>(2);
  const [weatherSeed, setWeatherSeed] = useState<number>(0.42);
  const [prudenceDeferred, setPrudenceDeferred] = useState<boolean>(false);
  const [lastPrepScore, setLastPrepScore] = useState<number>(80);
  const [voyageSummary, setVoyageSummary] = useState<ActiveVoyageSummary | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Persist save automatically & sync audio volumes
  useEffect(() => {
    if (!save) return;
    const ok = persistSaveToStorage(save);
    audioEngine.setVolumes(save.settings.musicVolume, save.settings.sfxVolume, save.settings.muted);
    if (ok) {
      setSavePulse(true);
      const timer = window.setTimeout(() => setSavePulse(false), 1800);
      return () => window.clearTimeout(timer);
    }
  }, [save]);

  // Ensure destination port is valid and different from current port
  useEffect(() => {
    if (!save) return;
    if (destinationPortId === save.currentPortId || !save.unlockedPortIds.includes(destinationPortId)) {
      const next = save.unlockedPortIds.find((id) => id !== save.currentPortId) ?? 'port_de_paix';
      setDestinationPortId(next);
    }
  }, [save?.currentPortId, save?.unlockedPortIds]);

  const routeForecast: RouteWeatherForecast = useMemo(() => {
    const lvl = save?.level ?? 1;
    const originId = save?.currentPortId ?? 'basse_terre';
    const destId = destinationPortId === originId ? 'port_de_paix' : destinationPortId;
    const boatId: BoatCategory = save?.selectedBoatId ?? 'petite_chaloupe';
    const boatSpec = getBoatSpec(boatId);
    const boatState = save?.ownedBoats[boatId];
    const cargoKg = save ? getCargoTotalWeight(save.cargoHold) : 0;
    const maxCap = Math.max(1, boatSpec.maxCargoKg + boatSpec.maxPassengers * 72);
    const loadRatio = (cargoKg + passengersCount * 72) / maxCap;

    return generateRouteForecast({
      originPortId: originId,
      destinationPortId: destId,
      boatSpec,
      boatState,
      equipmentIds: save?.equipmentIds ?? [],
      loadRatio,
      captainLevel: lvl,
      difficulty: getDifficultyForLevel(lvl),
      seed: weatherSeed,
    });
  }, [
    save?.level,
    save?.currentPortId,
    save?.selectedBoatId,
    save?.ownedBoats,
    save?.equipmentIds,
    save?.cargoHold,
    destinationPortId,
    passengersCount,
    weatherSeed,
  ]);

  const portMissions = useMemo(() => {
    if (!save) return [];
    return generateMissionsForPort(
      save.currentPortId,
      save.unlockedPortIds,
      save.level,
      Math.round(weatherSeed * 100)
    );
  }, [save?.currentPortId, save?.unlockedPortIds, save?.level, weatherSeed]);

  const mutateSave = (updater: (draft: PlayerSaveData) => void) => {
    setSave((prev) => {
      if (!prev) return prev;
      const cloned: PlayerSaveData = JSON.parse(JSON.stringify(prev));
      updater(cloned);
      return cloned;
    });
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createDefaultSave(newCaptainName);
    created.language = newCaptainLang;
    persistSaveToStorage(created);
    setSave(created);
    audioEngine.startAmbientMusic();
    setScreen('PORT');
  };

  const handleContinueGame = () => {
    audioEngine.startAmbientMusic();
    setScreen('PORT');
  };

  const handleSelectMission = (m: Mission | null) => {
    setSelectedMission(m);
    if (m) {
      setDestinationPortId(m.destinationPortId);
      setPassengersCount(m.passengersCount);
    }
  };

  const handleVoyageEnd = (payload: VoyageFinishPayload) => {
    if (!save) return;
    const cloned: PlayerSaveData = JSON.parse(JSON.stringify(save));
    const originId = cloned.currentPortId;
    const boatSpec = getBoatSpec(cloned.selectedBoatId);
    const ownedBoat = cloned.ownedBoats[cloned.selectedBoatId];

    ownedBoat.hullIntegrity = Math.max(0, Math.min(100, payload.finalHull));
    ownedBoat.engineHealth = Math.max(0, Math.min(100, payload.finalEngine));
    ownedBoat.fuelL = Math.max(0, payload.finalFuelL);

    if (payload.success) {
      cloned.currentPortId = destinationPortId;
      cloned.stats.voyagesCompleted += 1;
      cloned.stats.totalDistanceNm = Number((cloned.stats.totalDistanceNm + payload.distanceNm).toFixed(2));
      cloned.stats.passengersTransported += passengersCount;
      if (boatSpec.propulsion === 'sail') {
        cloned.stats.sailboatVoyages += 1;
      }
      if (payload.maxSeaStateReached === 'mauvaise' || payload.maxSeaStateReached === 'tempete') {
        cloned.stats.stormVoyagesCompleted += 1;
      }
      if (payload.rescuedVessel) {
        cloned.stats.rescuesCompleted += 1;
      }
      if (payload.finalHull >= 92) {
        cloned.stats.voyagesWithoutAccident += 1;
      } else {
        cloned.stats.voyagesWithoutAccident = 0;
      }

      if (lastPrepScore >= 80) {
        cloned.stats.wellPreparedVoyages = (cloned.stats.wellPreparedVoyages ?? 0) + 1;
      }

      const decisionBonuses = evaluateVoyageDecisionBonuses({
        preparationScore: lastPrepScore,
        boatSuitability: routeForecast.boatSuitability,
        forecastLevel: routeForecast.forecastLevel,
        finalHull: payload.finalHull,
        distanceNm: payload.distanceNm,
        prudenceDeferred,
      });

      const paxFare = passengersCount * 380;
      const baseReward = selectedMission ? selectedMission.rewardHTG : paxFare;
      const missionReward = baseReward + decisionBonuses.safeVoyageBonusHTG;
      const baseXp = selectedMission ? selectedMission.rewardXP : Math.round(25 + payload.distanceNm * 6);
      const xpGain = baseXp + decisionBonuses.preparationXp + decisionBonuses.weatherAdaptationXp;
      const repDelta = (selectedMission ? selectedMission.rewardReputation : 2) + decisionBonuses.reputationBonus;

      cloned.moneyHTG += missionReward;
      const prog = applyCareerProgression(cloned, xpGain, repDelta);
      const newMedals = checkAndUnlockMedals(cloned);

      recordVoyage(cloned, {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dateISO: new Date().toISOString(),
        originPortId: originId,
        destinationPortId,
        boatId: cloned.selectedBoatId,
        missionTitle: selectedMission?.title,
        missionCategory: selectedMission?.category,
        success: true,
        earningsHTG: missionReward,
        cargoProfitHTG: 0,
        xpGained: xpGain,
        durationSec: payload.durationSec,
        distanceNm: payload.distanceNm,
        weatherSummary: payload.weatherSummary,
      });

      setVoyageSummary({
        success: true,
        abandoned: false,
        headline: `Arrivée réussie à ${getPortById(destinationPortId).name}`,
        explanation:
          'Vous avez mené votre équipage, vos passagers et votre cargaison à bon port malgré les conditions du canal.',
        originPortId: originId,
        destinationPortId,
        boatId: cloned.selectedBoatId,
        mission: selectedMission ?? undefined,
        rewardHTG: missionReward,
        cargoProfitHTG: 0,
        repairCostHTG: 0,
        rescueTowFeeHTG: 0,
        insurancePayoutHTG: 0,
        lostCargoValueHTG: 0,
        xpDelta: xpGain,
        reputationDelta: repDelta,
        distanceNm: payload.distanceNm,
        durationSec: payload.durationSec,
        newMedals,
        leveledUpTo: prog.leveledUpTo,
        decisionBonuses,
      });
    } else {
      const cause = payload.failureCause ?? 'ECHOUEMENT';
      const isCapsizeOrWreck =
        cause === 'NAUFRAGE_TEMPETE' || cause === 'CHAVIREMENT' || cause === 'COQUE_DETRUITE';

      // Ensure capsizes / groundings reflect real structural hull damage (never 0%)
      if (isCapsizeOrWreck && ownedBoat.hullIntegrity > 65) {
        ownedBoat.hullIntegrity = Math.max(15, Math.round(52 - payload.maxWaveHeightM * 8));
      } else if (cause === 'ECHOUEMENT' && ownedBoat.hullIntegrity > 75) {
        ownedBoat.hullIntegrity = Math.max(18, Math.round(ownedBoat.hullIntegrity * 0.55));
      }

      const hullDamagePct = Math.max(0, Math.round(100 - ownedBoat.hullIntegrity));

      const finances = calculateFailureFinances({
        cause,
        boatSpec,
        boatState: ownedBoat,
        cargoHold: cloned.cargoHold,
        hasRadio: cloned.equipmentIds.includes('radio'),
        missionRewardHTG: selectedMission?.rewardHTG ?? 0,
        waveHeightM: payload.maxWaveHeightM,
        distanceNm: payload.distanceNm,
      });

      cloned.stats.voyagesWithoutAccident = 0;

      let repLost = 4;
      let headline = 'MISSION ABANDONNÉE';
      let explanation =
        'Vous avez décidé de ne pas poursuivre le voyage en raison des conditions dangereuses. Votre équipage est en sécurité, mais le contrat est annulé.';

      if (cause === 'ECHOUEMENT') {
        repLost = 12;
        headline = 'ÉCHEC DE MISSION — ÉCHOUEMENT';
        explanation =
          'Votre embarcation a heurté un récif. La coque est endommagée et nécessite une inspection à l’atelier.';
      } else if (isCapsizeOrWreck) {
        repLost = 15;
        headline = 'ÉCHEC DE MISSION — CHAVIREMENT / AVARIE';
        explanation =
          'La combinaison des vagues, du vent et de la gîte a provoqué un chavirement. La coque a encaissé de sérieux dégâts.';
        if (boatSpec.propulsion === 'motor') {
          ownedBoat.engineHealth = Math.max(12, Math.min(ownedBoat.engineHealth, 65));
        }
        cloned.cargoHold = [];
      } else if (cause === 'PANNE_CARBURANT') {
        repLost = 8;
        headline = 'ÉCHEC DE MISSION — PANNE DE CARBURANT';
        explanation =
          'Votre réservoir s’est vidé en pleine mer. Un remorquage portuaire a dû intervenir pour ramener l’équipage.';
      }

      const netCashCost = finances.rescueTowFeeHTG;
      cloned.moneyHTG = Math.max(0, cloned.moneyHTG - netCashCost + finances.insurancePayoutHTG);

      applyCareerProgression(cloned, 0, -repLost);

      const accidentId = `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      recordAccident(cloned, {
        id: accidentId,
        dateISO: new Date().toISOString(),
        originPortId: originId,
        destinationPortId,
        boatId: cloned.selectedBoatId,
        weatherSummary: payload.weatherSummary,
        cause,
        hullDamagePct,
        financialLossHTG: finances.netLossHTG + finances.lostCargoValueHTG,
        reputationLost: repLost,
        outcome: payload.abandoned ? 'abandon' : 'echec',
      });

      recordVoyage(cloned, {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dateISO: new Date().toISOString(),
        originPortId: originId,
        destinationPortId,
        boatId: cloned.selectedBoatId,
        missionTitle: selectedMission?.title,
        missionCategory: selectedMission?.category,
        success: false,
        cause,
        earningsHTG: 0,
        cargoProfitHTG: 0,
        xpGained: 0,
        durationSec: payload.durationSec,
        distanceNm: payload.distanceNm,
        weatherSummary: payload.weatherSummary,
      });

      setVoyageSummary({
        success: false,
        abandoned: payload.abandoned,
        failureCause: cause,
        headline,
        explanation,
        originPortId: originId,
        destinationPortId,
        boatId: cloned.selectedBoatId,
        mission: selectedMission ?? undefined,
        rewardHTG: 0,
        cargoProfitHTG: 0,
        repairCostHTG: finances.repairCostHTG,
        rescueTowFeeHTG: finances.rescueTowFeeHTG,
        insurancePayoutHTG: finances.insurancePayoutHTG,
        lostCargoValueHTG: finances.lostCargoValueHTG,
        xpDelta: 0,
        reputationDelta: -repLost,
        distanceNm: payload.distanceNm,
        durationSec: payload.durationSec,
        newMedals: [],
      });
    }

    setSelectedMission(null);
    setPrudenceDeferred(false);
    setWeatherSeed(Math.random());
    setSave(cloned);
    setScreen('MISSION_RESULT');
  };

  // Fullscreen real-time Canvas Navigation View
  if (screen === 'NAVIGATION' && save) {
    return (
      <>
        <NavigationScene
          save={save}
          originPortId={save.currentPortId}
          destinationPortId={destinationPortId}
          mission={selectedMission}
          passengersCount={passengersCount}
          initialWeather={routeForecast.weatherState}
          prepStabilityBonus={lastPrepScore >= 80 ? 8 : lastPrepScore >= 60 ? 4 : 0}
          onCameraModeChange={(mode: CameraMode) =>
            mutateSave((d) => {
              d.settings.preferredCameraMode = mode;
            })
          }
          onVoyageEnd={handleVoyageEnd}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Main Menu / Splash Screen
  if (screen === 'MAIN_MENU' || screen === 'SPLASH') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col pt-safe pb-safe">
        <div className="relative flex-1 flex items-center justify-center p-4 sm:p-8 overflow-hidden">
          <img
            src={heroHarborImg}
            alt="Port de Basse-Terre sur l'Île de la Tortue"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/50" />

          <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 gap-6 items-center animate-totinav-in">
            <div className="lg:col-span-3 space-y-5">
              <OfficialLogo size="lg" className="mb-1" />
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide text-amber-400">
                <span>Wout Lanmè Tòti a · Île de la Tortue, Haïti</span>
                <span className="font-mono text-[11px] text-cyan-300/90 border border-cyan-500/30 bg-slate-900/70 rounded-md px-2 py-0.5">
                  v{APP_VERSION}
                </span>
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold text-white tracking-tight text-balance">
                TÒTINAV
              </h1>
              <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl">
                Chak vwayaj gen yon istwa, chak kapitèn gen yon misyon. Prenez la barre entre l’Île de la Tortue et la Grande Terre, anticipez les récifs, affrontez la houle et bâtissez votre réputation maritime.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {save ? (
                  <>
                    <button
                      type="button"
                      onClick={handleContinueGame}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 min-h-[46px] text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/15 hover:bg-amber-400 active:scale-[0.98] transition-all"
                    >
                      <Navigation className="w-4 h-4" />
                      Reprendre ({save.captainName})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScreen('PROFILE_CREATE')}
                      className="rounded-xl border border-slate-700 bg-slate-900/90 px-5 py-3.5 min-h-[46px] text-sm font-semibold text-slate-200 hover:bg-slate-800 active:scale-[0.98] transition-all"
                    >
                      Nouveau capitaine
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setScreen('PROFILE_CREATE')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 min-h-[46px] text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/15 hover:bg-amber-400 active:scale-[0.98] transition-all"
                  >
                    <Anchor className="w-4 h-4" />
                    Créer mon profil de capitaine
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScreen('CREDITS')}
                  className="rounded-xl border border-slate-700/80 bg-slate-950/75 px-4 py-3.5 min-h-[46px] text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-900 active:scale-[0.98] transition-all"
                >
                  À propos & Crédits
                </button>
                <PWAInstallButton />
              </div>

              <div className="pt-1 text-xs text-slate-400">
                Un jeu développé par <strong className="text-slate-200">ING. Worvensky-Wadson PIERRE</strong>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-slate-700/70 bg-slate-900/85 p-5 backdrop-blur-md space-y-3 text-xs text-slate-300 shadow-2xl">
              <div className="font-semibold text-sm text-white">Ce qui vous attend en mer</div>
              <div className="space-y-2 leading-relaxed">
                <p>• 12 localités authentiques de la Tortue au Cap-Haïtien.</p>
                <p>• 13 embarcations détaillées : chaloupes, voiliers modernes, catamaran et vedettes rapides.</p>
                <p>• Bulletin météo complet à 4 niveaux et préparation du navire avant chaque départ.</p>
                <p>• Caméra Nord fixe ou rotative suivant le bateau, boussole, courants et économie HTG.</p>
              </div>
              <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>
                  Un jeu développé par <strong className="text-amber-300">ING. Worvensky-Wadson PIERRE</strong>
                </span>
                <span className="font-mono text-slate-500 shrink-0">v{APP_VERSION}</span>
              </div>
            </div>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // Credits accessible from Main Menu even before profile creation
  if (screen === 'CREDITS' && !save) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 flex flex-col items-center justify-center gap-4 pt-safe pb-safe">
        <CreditsView version={APP_VERSION} />
        <button
          type="button"
          onClick={() => setScreen('MAIN_MENU')}
          className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          Retour à l’accueil
        </button>
      </div>
    );
  }

  // Captain Profile Creation Screen
  if (screen === 'PROFILE_CREATE' || !save) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={handleCreateProfile}
          className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-4">
            <img
              src={captainPortraitImg}
              alt="Capitaine haïtien"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-xl object-cover border border-amber-500/40"
            />
            <div>
              <div className="text-xs font-semibold text-amber-400">Île de la Tortue · Basse-Terre</div>
              <h2 className="text-xl font-bold text-white">Profil du capitaine</h2>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Nom du capitaine</label>
            <input
              type="text"
              required
              maxLength={28}
              value={newCaptainName}
              onChange={(e) => setNewCaptainName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Langue principale</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewCaptainLang('fr')}
                className={`rounded-xl py-2.5 text-xs font-semibold border ${
                  newCaptainLang === 'fr'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                Français
              </button>
              <button
                type="button"
                onClick={() => setNewCaptainLang('ht')}
                className={`rounded-xl py-2.5 text-xs font-semibold border ${
                  newCaptainLang === 'ht'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                Kreyòl Ayisyen
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-1">
            <div className="font-semibold text-white">Dotation de départ</div>
            <p>Port d’attache : Basse-Terre · Embarcation : Petite Chaloupe Motorisée · Capital : 18 500 HTG</p>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setScreen('MAIN_MENU')}
              className="rounded-xl border border-slate-700 px-4 py-3 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Retour
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"
            >
              Commencer la carrière
            </button>
          </div>
        </form>
      </div>
    );
  }

  const currentPort = getPortById(save.currentPortId);
  const currentBoatSpec = getBoatSpec(save.selectedBoatId);
  const currentOwnedBoat = save.ownedBoats[save.selectedBoatId];
  const currentRank = getRankForXP(save.xp);

  const navItems: { id: ScreenId; label: string }[] = [
    { id: 'PORT', label: t(save.language, 'port') },
    { id: 'MAP', label: t(save.language, 'seaMap') },
    { id: 'TRIP_PREP', label: 'Voyage' },
    { id: 'MARKET', label: t(save.language, 'market') },
    { id: 'BOAT_SELECT', label: t(save.language, 'fleet') },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-8">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md pt-safe">
        <div className="mx-auto max-w-7xl flex items-center justify-between gap-3 sm:gap-8 px-3 sm:px-6 h-14">
          {/* Zone 1: Official logo (when present) + Wordmark */}
          <button
            type="button"
            onClick={() => setScreen('PORT')}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            <OfficialLogo size="sm" />
            <span>TÒTINAV</span>
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScreen(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  screen === item.id ? 'text-amber-400 font-semibold' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary contextual balance & action */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="font-mono text-xs sm:text-sm font-bold text-amber-400 tabular-nums whitespace-nowrap">
              {save.moneyHTG.toLocaleString()} HTG
            </span>
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setScreen('TRIP_PREP')}
              className="rounded-lg bg-amber-500 px-3 sm:px-3.5 py-2 min-h-[38px] text-xs font-bold text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              Appareiller
            </button>
          </div>
        </div>
      </header>

      {/* Secondary Workspace Sub-Toolbar (Workshops, Equipment, Career, History, Settings) */}
      <div className="border-b border-slate-900 bg-slate-950">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 py-2 flex items-center justify-between gap-2 overflow-x-auto text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {[
              { id: 'WORKSHOP' as ScreenId, label: 'Atelier & Gaz', icon: Wrench },
              { id: 'EQUIPMENT' as ScreenId, label: 'Sécurité', icon: Shield },
              { id: 'CAREER' as ScreenId, label: 'Carrière & Médailles', icon: Award },
              { id: 'HISTORY' as ScreenId, label: 'Journal & Accidents', icon: BookOpen },
              { id: 'SETTINGS' as ScreenId, label: 'Paramètres & Sauvegarde', icon: Settings },
              { id: 'CREDITS' as ScreenId, label: 'À propos', icon: Anchor },
            ].map((sub) => {
              const Icon = sub.icon;
              const active = screen === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setScreen(sub.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 min-h-[34px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {sub.label}
                </button>
              );
            })}
          </div>
          <span
            className={`hidden sm:inline-flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0 transition-opacity duration-300 ${
              savePulse ? 'text-emerald-400 opacity-100' : 'text-slate-500 opacity-80'
            }`}
            title="Progression enregistrée automatiquement dans LocalStorage"
          >
            <Check className="w-3 h-3" />
            {savePulse ? 'Sauvegardé' : 'Sauvegarde auto'}
          </span>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6 animate-totinav-in">
        {toast && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-2.5 text-sm font-medium text-amber-200 animate-totinav-in">
            {toast}
          </div>
        )}

        {(screen === 'PORT' || screen === 'DASHBOARD') && (
          <div className="space-y-6">
            {/* Captain & Port KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">Port actuel</div>
                <div className="mt-1 text-lg font-bold text-white truncate">{currentPort.name}</div>
                <div className="text-xs text-amber-400 mt-0.5">
                  {currentPort.region === 'tortue' ? 'Île de la Tortue' : 'Grande Terre'}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">Rang du capitaine</div>
                <div className="mt-1 text-base font-bold text-white truncate">{currentRank.title}</div>
                <div className="text-xs font-mono text-cyan-300 mt-0.5 tabular-nums">
                  Niv. {save.level} · {save.xp} XP · Rép {save.reputation}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">Embarcation active</div>
                <div className="mt-1 text-base font-bold text-white truncate">{currentBoatSpec.name}</div>
                <div className="text-xs font-mono text-emerald-400 mt-0.5 tabular-nums">
                  Coque {Math.round(currentOwnedBoat.hullIntegrity)}%
                  {currentBoatSpec.propulsion === 'motor' ? ` · Gaz ${currentOwnedBoat.fuelL.toFixed(0)} L` : ' · Voile'}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 flex flex-col justify-between">
                <div className="text-xs text-slate-400">Prochaine traversée</div>
                <button
                  type="button"
                  onClick={() => setScreen('TRIP_PREP')}
                  className="mt-2 w-full rounded-xl bg-amber-500 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Préparer mon voyage
                </button>
              </div>
            </div>

            {/* Interactive Animated 2D Port Promenade */}
            <PortPromenadeCanvas
              portName={currentPort.name}
              hasWorkshop={currentPort.hasWorkshop}
              onNavigateTab={(tab) => {
                if (tab === 'MARKET') setScreen('MARKET');
                else if (tab === 'WORKSHOP') setScreen('WORKSHOP');
                else if (tab === 'EQUIPMENT') setScreen('EQUIPMENT');
                else setScreen('TRIP_PREP');
              }}
            />
          </div>
        )}

        {screen === 'MAP' && (
          <InteractiveSeaMap
            currentPortId={save.currentPortId}
            selectedDestId={destinationPortId}
            unlockedPortIds={save.unlockedPortIds}
            hasGps={save.equipmentIds.includes('gps')}
            onSelectDestination={(id) => setDestinationPortId(id)}
            onPrepareVoyage={(id) => {
              setSelectedMission(null);
              setDestinationPortId(id);
              setScreen('TRIP_PREP');
            }}
          />
        )}

        {screen === 'BOAT_SELECT' && (
          <BoatSelectView
            save={save}
            onSelectBoat={(id: BoatCategory) => {
              mutateSave((d) => {
                d.selectedBoatId = id;
              });
              showToast(`${getBoatSpec(id).name} sélectionné.`);
            }}
            onBuyBoat={(id: BoatCategory) => {
              const spec = getBoatSpec(id);
              if (save.moneyHTG < spec.priceHTG) {
                showToast('Fonds insuffisants pour acheter ce bateau.');
                return;
              }
              mutateSave((d) => {
                d.moneyHTG -= spec.priceHTG;
                d.ownedBoats[id] = {
                  id,
                  hullIntegrity: 100,
                  engineHealth: 100,
                  fuelL: spec.fuelCapacityL,
                  hullUpgradeLevel: 0,
                  engineUpgradeLevel: 0,
                  insured: false,
                  unavailableUntilTs: 0,
                };
                d.selectedBoatId = id;
              });
              audioEngine.playSuccess();
              showToast(`Félicitations ! Vous avez acquis : ${spec.name}.`);
            }}
          />
        )}

        {screen === 'WORKSHOP' && (
          <WorkshopView
            save={save}
            onRepair={() => {
              const cost = calculateRepairCostHTG(currentBoatSpec, currentOwnedBoat);
              if (cost <= 0 || save.moneyHTG < cost) return;
              mutateSave((d) => {
                d.moneyHTG -= cost;
                const ob = d.ownedBoats[d.selectedBoatId];
                if (currentPort.hasWorkshop) {
                  ob.hullIntegrity = 100;
                  ob.engineHealth = 100;
                } else {
                  ob.hullIntegrity = Math.min(100, ob.hullIntegrity + 45);
                  ob.engineHealth = Math.min(100, ob.engineHealth + 45);
                }
              });
              audioEngine.playSuccess();
              showToast('Réparations effectuées.');
            }}
            onRefuel={() => {
              const missing = Math.max(0, currentBoatSpec.fuelCapacityL - currentOwnedBoat.fuelL);
              const cost = Math.round(missing * 160);
              if (missing < 1 || save.moneyHTG < cost) return;
              mutateSave((d) => {
                d.moneyHTG -= cost;
                d.ownedBoats[d.selectedBoatId].fuelL = currentBoatSpec.fuelCapacityL;
              });
              showToast('Réservoir rempli à 100%.');
            }}
            onUpgradeHull={() => {
              const cost = 8500 * (currentOwnedBoat.hullUpgradeLevel + 1);
              if (!currentPort.hasWorkshop || currentOwnedBoat.hullUpgradeLevel >= 3 || save.moneyHTG < cost) return;
              mutateSave((d) => {
                d.moneyHTG -= cost;
                d.ownedBoats[d.selectedBoatId].hullUpgradeLevel += 1;
              });
              showToast('Coque renforcée avec succès.');
            }}
            onUpgradeEngine={() => {
              const cost = 9500 * (currentOwnedBoat.engineUpgradeLevel + 1);
              if (!currentPort.hasWorkshop || currentOwnedBoat.engineUpgradeLevel >= 3 || save.moneyHTG < cost) return;
              mutateSave((d) => {
                d.moneyHTG -= cost;
                d.ownedBoats[d.selectedBoatId].engineUpgradeLevel += 1;
              });
              showToast('Moteur amélioré.');
            }}
            onToggleInsurance={() => {
              const cost = Math.round(currentBoatSpec.maintenanceCostHTG * 2.5);
              if (currentOwnedBoat.insured || save.moneyHTG < cost) return;
              mutateSave((d) => {
                d.moneyHTG -= cost;
                d.ownedBoats[d.selectedBoatId].insured = true;
              });
              showToast('Assurance maritime activée pour cette embarcation.');
            }}
          />
        )}

        {screen === 'EQUIPMENT' && (
          <EquipmentView
            save={save}
            onBuyEquipment={(id) => {
              const item = getEquipmentById(id);
              if (!item || save.equipmentIds.includes(id) || save.moneyHTG < item.priceHTG) return;
              mutateSave((d) => {
                d.moneyHTG -= item.priceHTG;
                d.equipmentIds.push(id);
                checkAndUnlockMedals(d);
              });
              audioEngine.playSuccess();
              showToast(`${item.name} ajouté à votre inventaire de sécurité.`);
            }}
          />
        )}

        {screen === 'MARKET' && (
          <MarketView
            save={save}
            onBuyGood={(goodId, qty) => {
              mutateSave((d) => {
                const res = buyGood(d, getBoatSpec(d.selectedBoatId), d.currentPortId, goodId, qty);
                if (!res.ok && res.error) showToast(res.error);
              });
            }}
            onSellGood={(goodId, qty) => {
              mutateSave((d) => {
                const res = sellGood(d, d.currentPortId, goodId, qty);
                if (res.ok) {
                  checkAndUnlockMedals(d);
                  showToast(`Vendu pour ${res.revenueHTG?.toLocaleString()} HTG.`);
                } else if (res.error) {
                  showToast(res.error);
                }
              });
            }}
          />
        )}

        {(screen === 'TRIP_PREP' || screen === 'WEATHER' || screen === 'PASSENGERS') && (
          <TripPrepAndWeatherView
            save={save}
            missions={portMissions}
            selectedMission={selectedMission}
            destinationPortId={destinationPortId}
            passengersCount={passengersCount}
            forecast={routeForecast}
            prudenceDeferred={prudenceDeferred}
            onSelectMission={handleSelectMission}
            onChangeDestination={(id) => setDestinationPortId(id)}
            onChangePassengers={(n) => setPassengersCount(n)}
            onRefreshWeather={(currentLevel: ForecastLevel) => {
              setWeatherSeed(Math.random());
              if (currentLevel === 'DEFAVORABLE' || currentLevel === 'DANGEREUX') {
                setPrudenceDeferred(true);
                mutateSave((d) => {
                  d.stats.prudentDeferrals = (d.stats.prudentDeferrals ?? 0) + 1;
                });
                showToast('Départ reporté prudemment : attente d’une amélioration météo.');
              } else {
                showToast('Départ reporté : nouveau bulletin météorologique reçu.');
              }
            }}
            onLaunchVoyage={(prepScore: number) => {
              setLastPrepScore(prepScore);
              audioEngine.resume();
              setScreen('NAVIGATION');
            }}
            onGoToEquipment={() => setScreen('EQUIPMENT')}
            onGoToWorkshop={() => setScreen('WORKSHOP')}
            onGoToMarket={() => setScreen('MARKET')}
            onGoToFleet={() => setScreen('BOAT_SELECT')}
          />
        )}

        {screen === 'MISSION_RESULT' && voyageSummary && (
          <MissionResultView
            summary={voyageSummary}
            onReturnToPort={() => setScreen('PORT')}
            onOpenWorkshop={() => setScreen('WORKSHOP')}
          />
        )}

        {(screen === 'CAREER' || screen === 'MEDALS') && <CareerAndMedalsView save={save} />}
        {screen === 'HISTORY' && <HistoryView save={save} />}

        {(screen === 'SETTINGS' || screen === 'SAVE_RESTORE') && (
          <SettingsAndSaveView
            save={save}
            onUpdateSettings={(partial) =>
              mutateSave((d) => {
                d.settings = { ...d.settings, ...partial };
              })
            }
            onChangeLanguage={(lang) =>
              mutateSave((d) => {
                d.language = lang;
              })
            }
            onImportJson={(jsonText) => {
              const res = importSaveJSON(jsonText);
              if (res.ok && res.save) {
                setSave(res.save);
              }
              return { ok: res.ok, error: res.error };
            }}
            onResetCareer={() => {
              resetSaveStorage();
              setSave(null);
              setScreen('MAIN_MENU');
            }}
          />
        )}

        {screen === 'CREDITS' && <CreditsView version={APP_VERSION} />}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md grid grid-cols-5 h-16 pb-safe">
        {[
          { id: 'PORT' as ScreenId, label: 'Port', icon: Anchor },
          { id: 'MAP' as ScreenId, label: 'Carte', icon: Compass },
          { id: 'TRIP_PREP' as ScreenId, label: 'Voyage', icon: Navigation },
          { id: 'MARKET' as ScreenId, label: 'Marché', icon: Package },
          { id: 'BOAT_SELECT' as ScreenId, label: 'Flotte', icon: Ship },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = screen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScreen(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-amber-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
