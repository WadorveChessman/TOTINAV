import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Fuel,
  Gauge,
  Navigation2,
  Pause,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Waves,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { audioEngine } from '../game/audio/AudioEngine';
import { getBoatSpec } from '../game/data/boats';
import { getDifficultyForLevel } from '../game/data/levels';
import { getPortById, WORLD_HEIGHT, WORLD_WIDTH } from '../game/data/ports';
import { renderDetailedBoat } from '../game/renderers/BoatRenderer';
import { renderMaritimeWorldMap } from '../game/renderers/MapRenderer';
import { renderOceanBase, renderWeatherOverlay, renderWorldOceanDetails } from '../game/renderers/OceanRenderer';
import { NavControlInput, stepBoatPhysics } from '../game/systems/BoatPhysics';
import { CameraSystem } from '../game/systems/CameraSystem';
import { resolveHullCollision } from '../game/systems/CollisionManager';
import { computeBearingRad, computeDistanceNm, getCardinalLabel, radToDeg360 } from '../game/systems/CompassSystem';
import { getCargoTotalWeight } from '../game/systems/EconomySystem';
import { WakeSystem } from '../game/systems/WakeSystem';
import { WaveSystem } from '../game/systems/WaveSystem';
import { WeatherSystem } from '../game/systems/WeatherSystem';
import { kmhToKnots, knotsToKmh, POINT_OF_SAIL_LABELS } from '../game/systems/WindPhysics';
import {
  BoatNavState,
  CameraMode,
  FailureCause,
  FloatingHazard,
  Mission,
  NpcVessel,
  PlayerSaveData,
  PointOfSail,
  WeatherState,
} from '../game/types';
import { MarineCompass, NorthFixedMiniMap } from './CompassAndMiniMap';

export interface VoyageFinishPayload {
  success: boolean;
  abandoned: boolean;
  failureCause?: FailureCause;
  finalHull: number;
  finalEngine: number;
  finalFuelL: number;
  distanceNm: number;
  durationSec: number;
  maxSeaStateReached: WeatherState['seaState'];
  maxWaveHeightM: number;
  rescuedVessel: boolean;
  weatherSummary: string;
}

interface NavigationSceneProps {
  save: PlayerSaveData;
  originPortId: string;
  destinationPortId: string;
  mission: Mission | null;
  passengersCount: number;
  initialWeather: WeatherState;
  prepStabilityBonus?: number;
  onCameraModeChange: (mode: CameraMode) => void;
  onVoyageEnd: (payload: VoyageFinishPayload) => void;
}

export const NavigationScene: React.FC<NavigationSceneProps> = ({
  save,
  originPortId,
  destinationPortId,
  mission,
  passengersCount,
  initialWeather,
  prepStabilityBonus = 0,
  onCameraModeChange,
  onVoyageEnd,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const originPort = getPortById(originPortId);
  const destPort = getPortById(destinationPortId);
  const boatSpec = getBoatSpec(save.selectedBoatId);
  const ownedBoat = save.ownedBoats[save.selectedBoatId];
  const cargoKg = getCargoTotalWeight(save.cargoHold);
  const totalLoadKg = cargoKg + passengersCount * 72;
  const cargoUnitsCount = save.cargoHold.reduce((s, c) => s + c.quantity, 0);
  const hasGps = save.equipmentIds.includes('gps');
  const hasPump = save.equipmentIds.includes('pompe');
  const hasLamp = save.equipmentIds.includes('lampe');
  const hasExtincteur = save.equipmentIds.includes('extincteur');
  const hasRepairKit = save.equipmentIds.includes('kit_reparation');

  const [paused, setPaused] = useState(false);
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [repairKitUsed, setRepairKitUsed] = useState(false);
  const [showSecondaryHud, setShowSecondaryHud] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [dismissedAlerts, setDismissedAlerts] = useState<string[]>([]);
  const [cameraMode, setCameraMode] = useState<CameraMode>(save.settings.preferredCameraMode);
  const [hud, setHud] = useState({
    x: originPort.x,
    y: originPort.y,
    headingRad: computeBearingRad(originPort.x, originPort.y, destPort.x, destPort.y),
    camRotRad: 0,
    stwKnots: 0,
    sogKnots: 0,
    currentAssistKnots: 0,
    rpmPct: 0,
    sailTrimPct: 62,
    sailAreaPct: 100,
    sailEfficiencyPct: 100,
    pointOfSail: 'travers' as PointOfSail,
    relativeWindDeg: 90,
    isTacking: false,
    hull: ownedBoat.hullIntegrity,
    engine: ownedBoat.engineHealth,
    fuelL: ownedBoat.fuelL,
    stability: 90,
    capsizeRiskPct: 0,
    windKmh: initialWeather.windSpeedKmh,
    windKnots: Number(kmhToKnots(initialWeather.windSpeedKmh).toFixed(1)),
    windDirRad: initialWeather.windDirRad,
    waveM: initialWeather.waveHeightM,
    seaState: initialWeather.seaState,
    visibilityNm: initialWeather.visibilityNm,
    distNm: computeDistanceNm(originPort.x, originPort.y, destPort.x, destPort.y),
    bearingRad: computeBearingRad(originPort.x, originPort.y, destPort.x, destPort.y),
    alerts: initialWeather.alerts,
    reefWarning: null as string | null,
    impactBanner: null as string | null,
    rescued: false,
    elapsedSec: 0,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const touchButtonsRef = useRef({
    accel: false,
    brake: false,
    camLeft: false,
    camRight: false,
    trimIn: false,
    trimOut: false,
    reefDown: false,
    reefUp: false,
  });
  const joystickRef = useRef({ active: false, dx: 0, dy: 0, startX: 0, startY: 0, curX: 0, curY: 0 });
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<CameraSystem>(new CameraSystem());
  const boatRef = useRef<BoatNavState>({
    x: originPort.x,
    y: originPort.y,
    vx: 0,
    vy: 0,
    headingRad: computeBearingRad(originPort.x, originPort.y, destPort.x, destPort.y),
    angularVel: 0,
    speedKnots: 0,
    speedThroughWaterKnots: 0,
    speedOverGroundKnots: 0,
    currentAssistKnots: 0,
    throttle: 0,
    rpmPct: 0,
    sailAngleRad: 0.25,
    sailTrimPct: 0.62,
    sailAreaPct: 1.0,
    pointOfSail: 'travers',
    relativeWindDeg: 90,
    sailEfficiencyPct: 90,
    isTacking: false,
    steeringDifficulty: 0,
    rollRad: 0,
    pitchRad: 0,
    heaveOffset: 0,
    stabilityScore: 88,
    capsizeProgress: 0,
    capsizeRiskPct: 0,
    cargoShiftOffset: 0,
    hullIntegrity: ownedBoat.hullIntegrity,
    engineHealth: ownedBoat.engineHealth,
    fuelL: ownedBoat.fuelL,
    grounded: false,
    sunk: false,
    engineStalled: false,
    damageFlash: 0,
    lastImpactMsg: null,
  });

  const finishedRef = useRef(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const endVoyageOnce = (payload: VoyageFinishPayload) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    audioEngine.updateNavigationSound(0, boatSpec.propulsion === 'motor', 0, false);
    onVoyageEnd(payload);
  };

  useEffect(() => {
    const cam = cameraRef.current;
    cam.x = originPort.x;
    cam.y = originPort.y;
    cam.setMode(cameraMode);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (e.code === 'KeyC') {
        const next = cameraRef.current.toggleMode();
        setCameraMode(next);
        onCameraModeChange(next);
      } else if (e.code === 'KeyR') {
        cameraRef.current.resetOrientation();
      } else if (e.code === 'KeyF') {
        triggerEmergencyRepair();
      } else if (e.code === 'Escape') {
        setPaused((p) => !p);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onVisibility = () => {
      if (document.hidden) {
        setPaused(true);
        audioEngine.updateNavigationSound(0, boatSpec.propulsion === 'motor', 0, false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
      audioEngine.updateNavigationSound(0, boatSpec.propulsion === 'motor', 0, false);
    };
  }, [boatSpec.propulsion, onCameraModeChange]);

  const triggerEmergencyRepair = () => {
    if (!hasRepairKit || repairKitUsed) return;
    setRepairKitUsed(true);
    const b = boatRef.current;
    b.hullIntegrity = Math.min(100, b.hullIntegrity + 18);
    b.engineHealth = Math.min(100, b.engineHealth + 25);
    b.engineStalled = false;
    b.lastImpactMsg = 'Kit de réparation appliqué (+18% coque, moteur relancé).';
    audioEngine.playSuccess();
  };

  const handleToggleCameraMode = () => {
    const next = cameraRef.current.toggleMode();
    setCameraMode(next);
    onCameraModeChange(next);
  };

  const handleToggleReefStep = (delta: number) => {
    const b = boatRef.current;
    const cur = b.sailAreaPct ?? 1.0;
    b.sailAreaPct = Math.max(0.4, Math.min(1.0, Number((cur + delta).toFixed(2))));
    b.lastImpactMsg =
      delta < 0
        ? `Voilure réduite à ${Math.round(b.sailAreaPct * 100)}% (prise de ris)`
        : `Voilure hissée à ${Math.round(b.sailAreaPct * 100)}%`;
  };

  const isOrdinaryMessage = (msg: string | null): boolean => {
    if (!msg) return false;
    return (
      msg.startsWith('Voilure réduite') ||
      msg.startsWith('Voilure hissée') ||
      msg.startsWith('Kit de réparation') ||
      msg.includes('prise en remorque')
    );
  };

  useEffect(() => {
    if (!hud.impactBanner || !isOrdinaryMessage(hud.impactBanner)) return;
    const msgAtSchedule = hud.impactBanner;
    const timer = window.setTimeout(() => {
      if (boatRef.current.lastImpactMsg === msgAtSchedule) {
        boatRef.current.lastImpactMsg = null;
      }
      setHud((prev) => (prev.impactBanner === msgAtSchedule ? { ...prev, impactBanner: null } : prev));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [hud.impactBanner]);

  const handleDismissImpactBanner = () => {
    boatRef.current.lastImpactMsg = null;
    setHud((prev) => ({ ...prev, impactBanner: null }));
  };

  const handleDismissWeatherAlert = (alertText: string) => {
    setDismissedAlerts((prev) => (prev.includes(alertText) ? prev : [...prev, alertText]));
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const difficulty = getDifficultyForLevel(save.level);
    const weatherSystem = new WeatherSystem(difficulty, initialWeather);
    const waveSystem = new WaveSystem();
    const wakeSystem = new WakeSystem();

    const hazards: FloatingHazard[] = Array.from({ length: 8 }, (_, idx) => ({
      id: idx + 1,
      x: 900 + ((idx * 430) % (WORLD_WIDTH - 1400)),
      y: 1080 + ((idx * 170) % 410),
      radius: 12,
      kind: idx % 2 === 0 ? 'tronc' : 'bouee_derive',
      vx: -4 - (idx % 3) * 2,
      vy: (idx % 2 === 0 ? 1 : -1) * 1.5,
    }));

    const npcs: NpcVessel[] = [
      {
        id: 1,
        name: 'Chaloup Espwa',
        x: 1450,
        y: 1240,
        headingRad: 0.2,
        speed: 18,
        kind: 'chaloupe',
        radius: 16,
        waypoints: [
          { x: 1450, y: 1240 },
          { x: 1680, y: 1120 },
          { x: 1420, y: 1380 },
        ],
        waypointIndex: 1,
      },
      {
        id: 2,
        name: 'Kanòt Solèy',
        x: 1960,
        y: 1290,
        headingRad: 1.4,
        speed: 14,
        kind: 'pecheur',
        radius: 15,
        waypoints: [
          { x: 1960, y: 1290 },
          { x: 2240, y: 1340 },
          { x: 1820, y: 1410 },
        ],
        waypointIndex: 1,
      },
    ];

    if (mission?.category === 'secours' && mission.rescueCoords) {
      npcs.push({
        id: 99,
        name: 'Barque Lanmè Lib',
        x: mission.rescueCoords.x,
        y: mission.rescueCoords.y,
        headingRad: 0.8,
        speed: 0,
        kind: 'detresse',
        radius: 22,
        waypoints: [],
        waypointIndex: 0,
        assisted: false,
      });
    }

    const impactCooldownRef = { value: 0 };
    let lastTime = performance.now();
    let elapsedSec = 0;
    let totalDistanceNm = 0;
    let hudTimer = 0;
    let failureDelayTimer = -1;
    let pendingFailureCause: FailureCause | null = null;
    let maxSeaState: WeatherState['seaState'] = initialWeather.seaState;
    let maxWaveHeightM = initialWeather.waveHeightM;
    let rescuedVessel = false;
    let prevX = boatRef.current.x;
    let prevY = boatRef.current.y;
    let prevAlertCount = 0;
    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(parent.clientWidth * dpr);
      canvas.height = Math.floor(parent.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      const viewW = canvas.clientWidth || window.innerWidth;
      const viewH = canvas.clientHeight || window.innerHeight;
      const boat = boatRef.current;
      const cam = cameraRef.current;

      if (!pausedRef.current && !finishedRef.current) {
        elapsedSec += dt;

        // Manual camera rotation (J/L, [/], or on-screen rotate buttons — keeping Q free for AZERTY left rudder!)
        const camRotSpeed = 1.65;
        if (keysRef.current['KeyJ'] || keysRef.current['BracketLeft'] || touchButtonsRef.current.camLeft) {
          cam.rotateManual(-camRotSpeed * dt);
        }
        if (keysRef.current['KeyL'] || keysRef.current['BracketRight'] || touchButtonsRef.current.camRight) {
          cam.rotateManual(camRotSpeed * dt);
        }

        // Boat controls (supports Arrows + WASD + AZERTY ZQSD + Virtual Joystick + Sail Trim/Reef)
        const joy = joystickRef.current;
        let steerAxis: number | undefined;
        let throttleAxis: number | undefined;
        if (joy.active) {
          steerAxis = Math.max(-1, Math.min(1, joy.dx));
          throttleAxis = Math.max(-0.4, Math.min(1, -joy.dy));
        }
        if (touchButtonsRef.current.accel) throttleAxis = 1;
        if (touchButtonsRef.current.brake) throttleAxis = -0.35;

        const input: NavControlInput = {
          accelerate: Boolean(
            keysRef.current['ArrowUp'] ||
              keysRef.current['KeyW'] ||
              keysRef.current['KeyZ'] ||
              touchButtonsRef.current.accel
          ),
          brake: Boolean(
            keysRef.current['ArrowDown'] || keysRef.current['KeyS'] || touchButtonsRef.current.brake
          ),
          turnLeft: Boolean(
            keysRef.current['ArrowLeft'] || keysRef.current['KeyA'] || keysRef.current['KeyQ']
          ),
          turnRight: Boolean(keysRef.current['ArrowRight'] || keysRef.current['KeyD']),
          specialBrake: Boolean(keysRef.current['Space']),
          trimIn: Boolean(keysRef.current['KeyI'] || touchButtonsRef.current.trimIn),
          trimOut: Boolean(keysRef.current['KeyU'] || touchButtonsRef.current.trimOut),
          reefDown: Boolean(keysRef.current['KeyO'] || touchButtonsRef.current.reefDown),
          reefUp: Boolean(keysRef.current['KeyP'] || touchButtonsRef.current.reefUp),
          steerAxis,
          throttleAxis,
        };

        const loadRatio =
          totalLoadKg / Math.max(1, boatSpec.maxCargoKg + boatSpec.maxPassengers * 72);

        const weather = weatherSystem.update(dt, difficulty, {
          boat: boatSpec,
          stabilityScore: boat.stabilityScore,
          loadRatio,
          captainLevel: save.level,
          equipmentIds: save.equipmentIds,
        });

        const order = { calme: 0, agitee: 1, mauvaise: 2, tempete: 3 };
        if (order[weather.seaState] > order[maxSeaState]) {
          maxSeaState = weather.seaState;
        }
        if (weather.waveHeightM > maxWaveHeightM) {
          maxWaveHeightM = weather.waveHeightM;
        }
        if (weather.lightningFlash > 0.92) {
          audioEngine.playThunder();
        }
        if (weather.alerts.length > prevAlertCount) {
          audioEngine.playAlert();
        }
        prevAlertCount = weather.alerts.length;

        for (const h of hazards) {
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          if (h.x < 400) h.x = WORLD_WIDTH - 400;
        }
        for (const npc of npcs) {
          if (npc.waypoints.length > 0 && npc.speed > 0) {
            const wp = npc.waypoints[npc.waypointIndex];
            const dx = wp.x - npc.x;
            const dy = wp.y - npc.y;
            const d = Math.hypot(dx, dy);
            if (d < 25) {
              npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
            } else {
              npc.headingRad = Math.atan2(dx, -dy);
              npc.x += (dx / d) * npc.speed * dt;
              npc.y += (dy / d) * npc.speed * dt;
            }
          }
        }

        // Physics step (differentiated propulsion, waves, wind, STW vs SOG)
        stepBoatPhysics(
          boat,
          input,
          weather,
          {
            spec: boatSpec,
            cargoWeightKg: cargoKg,
            passengerCount: passengersCount,
            hullUpgradeLevel: ownedBoat.hullUpgradeLevel,
            engineUpgradeLevel: ownedBoat.engineUpgradeLevel,
            hasPump,
            hasExtincteur,
            captainLevel: save.level,
            prepStabilityBonus,
            timeSec: elapsedSec,
          },
          dt
        );

        const waveImpact = waveSystem.update(dt, boat, boatSpec, weather, hasPump);
        if (waveImpact.impacted) {
          if (waveImpact.speedPenaltyKnots > 0) {
            const slowScale = Math.max(0.28, 1 - waveImpact.speedPenaltyKnots / Math.max(8, boat.speedKnots));
            boat.vx *= slowScale;
            boat.vy *= slowScale;
          }
          if (waveImpact.hullDamage > 0) {
            boat.hullIntegrity = Math.max(0, boat.hullIntegrity - waveImpact.hullDamage);
            boat.damageFlash = 0.65;
          }
          boat.rollRad += waveImpact.rollImpulseRad;
          boat.pitchRad += waveImpact.pitchImpulseRad;
          boat.cargoShiftOffset = Math.max(-1, Math.min(1, boat.cargoShiftOffset + waveImpact.cargoShiftDelta));
          if (waveImpact.message) {
            boat.lastImpactMsg = waveImpact.message;
          }
        }

        const collision = resolveHullCollision(
          boat,
          boatSpec,
          ownedBoat.hullUpgradeLevel,
          destinationPortId,
          hazards,
          npcs,
          impactCooldownRef,
          dt
        );

        if (collision.rescuedNpcId !== null) {
          rescuedVessel = true;
          boat.lastImpactMsg = collision.message;
          audioEngine.playSuccess();
        }
        if (collision.hullDamagePct > 0) {
          audioEngine.playCollision();
        }
        if (collision.cargoShiftDelta !== 0) {
          boat.cargoShiftOffset = Math.max(-1, Math.min(1, boat.cargoShiftOffset + collision.cargoShiftDelta));
        }
        if (collision.message) {
          boat.lastImpactMsg = collision.message;
        }

        if (boatSpec.propulsion === 'motor' && boat.fuelL <= 0 && (boat.speedThroughWaterKnots ?? boat.speedKnots) < 0.4 && failureDelayTimer < 0) {
          pendingFailureCause = 'PANNE_CARBURANT';
          failureDelayTimer = 1.6;
          boat.lastImpactMsg = 'Réservoir à sec ! Le bateau dérive sans propulsion.';
        }

        if ((boat.grounded || boat.sunk) && failureDelayTimer < 0) {
          pendingFailureCause =
            collision.failureCause ?? (boat.capsizeProgress >= 1 ? 'CHAVIREMENT' : 'NAUFRAGE_TEMPETE');
          failureDelayTimer = 1.5;
          audioEngine.playCollision();
        }

        if (mission?.timeLimitSec && elapsedSec > mission.timeLimitSec + 35 && failureDelayTimer < 0) {
          pendingFailureCause = 'ABANDON_VOLONTAIRE';
          failureDelayTimer = 1.0;
          boat.lastImpactMsg = 'Délai critique d’évacuation médicale dépassé.';
        }

        if (failureDelayTimer >= 0) {
          failureDelayTimer -= dt;
          if (failureDelayTimer <= 0 && pendingFailureCause) {
            endVoyageOnce({
              success: false,
              abandoned: false,
              failureCause: pendingFailureCause,
              finalHull: Math.round(boat.hullIntegrity),
              finalEngine: Math.round(boat.engineHealth),
              finalFuelL: Number(boat.fuelL.toFixed(1)),
              distanceNm: Number(totalDistanceNm.toFixed(2)),
              durationSec: Math.round(elapsedSec),
              maxSeaStateReached: maxSeaState,
              maxWaveHeightM: Number(maxWaveHeightM.toFixed(1)),
              rescuedVessel,
              weatherSummary: `${weather.seaState} (${Math.round(weather.windSpeedKmh)} km/h · ${weather.waveHeightM.toFixed(1)}m)`,
            });
            return;
          }
        }

        if (collision.dockedPortId === destinationPortId) {
          if (mission?.category === 'secours' && !rescuedVessel) {
            boat.lastImpactMsg = 'Port atteint, mais l’embarcation en détresse n’a pas encore été assistée !';
          } else {
            audioEngine.playSuccess();
            endVoyageOnce({
              success: true,
              abandoned: false,
              finalHull: Math.round(boat.hullIntegrity),
              finalEngine: Math.round(boat.engineHealth),
              finalFuelL: Number(boat.fuelL.toFixed(1)),
              distanceNm: Number(totalDistanceNm.toFixed(2)),
              durationSec: Math.round(elapsedSec),
              maxSeaStateReached: maxSeaState,
              maxWaveHeightM: Number(maxWaveHeightM.toFixed(1)),
              rescuedVessel,
              weatherSummary: `${weather.seaState} (${Math.round(weather.windSpeedKmh)} km/h · ${weather.waveHeightM.toFixed(1)}m)`,
            });
            return;
          }
        }

        totalDistanceNm += computeDistanceNm(prevX, prevY, boat.x, boat.y);
        prevX = boat.x;
        prevY = boat.y;

        wakeSystem.update(dt, boat, boatSpec);
        cam.update(boat.x, boat.y, boat.headingRad, dt);

        // Sound engine responds to actual RPM % for motorboats
        const rpmFraction = (boat.rpmPct ?? Math.abs(boat.throttle) * 100) / 100;
        audioEngine.updateNavigationSound(
          rpmFraction,
          boatSpec.propulsion === 'motor',
          weather.waveHeightM,
          true
        );

        hudTimer += dt;
        if (hudTimer >= 0.1) {
          hudTimer = 0;
          setHud({
            x: boat.x,
            y: boat.y,
            headingRad: boat.headingRad,
            camRotRad: cam.rotationRad,
            stwKnots: boat.speedThroughWaterKnots ?? boat.speedKnots,
            sogKnots: boat.speedOverGroundKnots ?? boat.speedKnots,
            currentAssistKnots: boat.currentAssistKnots ?? 0,
            rpmPct: boat.rpmPct ?? 0,
            sailTrimPct: Math.round((boat.sailTrimPct ?? 0.6) * 100),
            sailAreaPct: Math.round((boat.sailAreaPct ?? 1.0) * 100),
            sailEfficiencyPct: boat.sailEfficiencyPct ?? 0,
            pointOfSail: boat.pointOfSail ?? 'travers',
            relativeWindDeg: boat.relativeWindDeg ?? 90,
            isTacking: Boolean(boat.isTacking),
            hull: Math.round(boat.hullIntegrity),
            engine: Math.round(boat.engineHealth),
            fuelL: Number(boat.fuelL.toFixed(1)),
            stability: boat.stabilityScore,
            capsizeRiskPct: boat.capsizeRiskPct ?? 0,
            windKmh: Math.round(weather.windSpeedKmh),
            windKnots: Number(kmhToKnots(weather.windSpeedKmh).toFixed(1)),
            windDirRad: weather.windDirRad,
            waveM: Number(weather.waveHeightM.toFixed(1)),
            seaState: weather.seaState,
            visibilityNm: weather.visibilityNm,
            distNm: Number(computeDistanceNm(boat.x, boat.y, destPort.x, destPort.y).toFixed(1)),
            bearingRad: computeBearingRad(boat.x, boat.y, destPort.x, destPort.y),
            alerts: weather.alerts,
            reefWarning: collision.nearReefWarning ? `Récif proche : ${collision.nearReefWarning.name}` : null,
            impactBanner: boat.lastImpactMsg,
            rescued: rescuedVessel,
            elapsedSec: Math.round(elapsedSec),
          });
        }
      }

      const weather = weatherSystem.state;
      renderOceanBase(ctx, viewW, viewH, weather);

      ctx.save();
      cam.applyTransform(ctx, viewW, viewH);

      renderWorldOceanDetails(ctx, cam.x, cam.y, viewW, viewH, weather, waveSystem.waves, elapsedSec);
      renderMaritimeWorldMap(ctx, destinationPortId, hasGps, hazards, npcs, elapsedSec);
      wakeSystem.render(ctx);
      renderDetailedBoat(ctx, boat, boatSpec, {
        passengersCount,
        cargoUnitsCount,
        windSpeedKmh: weather.windSpeedKmh,
        timeSec: elapsedSec,
        showLights: hasLamp || weather.visibilityFactor < 0.8,
      });

      ctx.restore();

      renderWeatherOverlay(ctx, viewW, viewH, weather, elapsedSec, hasLamp);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleAbortConfirm = () => {
    const boat = boatRef.current;
    endVoyageOnce({
      success: false,
      abandoned: true,
      failureCause: 'ABANDON_VOLONTAIRE',
      finalHull: Math.round(boat.hullIntegrity),
      finalEngine: Math.round(boat.engineHealth),
      finalFuelL: Number(boat.fuelL.toFixed(1)),
      distanceNm: 0,
      durationSec: hud.elapsedSec,
      maxSeaStateReached: hud.seaState,
      maxWaveHeightM: hud.waveM,
      rescuedVessel: hud.rescued,
      weatherSummary: `${hud.seaState} (${hud.windKmh} km/h · ${hud.waveM}m)`,
    });
  };

  const handleJoyStart = (e: React.TouchEvent | React.MouseEvent) => {
    const pt = 'touches' in e ? e.touches[0] : e;
    joystickRef.current = {
      active: true,
      dx: 0,
      dy: 0,
      startX: pt.clientX,
      startY: pt.clientY,
      curX: pt.clientX,
      curY: pt.clientY,
    };
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };
  const handleJoyMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!joystickRef.current.active) return;
    const pt = 'touches' in e ? e.touches[0] : e;
    const maxR = 36;
    const dx = Math.max(-1, Math.min(1, (pt.clientX - joystickRef.current.startX) / maxR));
    const dy = Math.max(-1, Math.min(1, (pt.clientY - joystickRef.current.startY) / maxR));
    joystickRef.current.dx = dx;
    joystickRef.current.dy = dy;
    joystickRef.current.curX = pt.clientX;
    joystickRef.current.curY = pt.clientY;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate3d(${(dx * 22).toFixed(1)}px, ${(dy * 22).toFixed(1)}px, 0px)`;
    }
  };
  const handleJoyEnd = () => {
    joystickRef.current.active = false;
    joystickRef.current.dx = 0;
    joystickRef.current.dy = 0;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const seaLabels: Record<WeatherState['seaState'], string> = {
    calme: 'Mer calme',
    agitee: 'Mer agitée',
    mauvaise: 'Mauvaise mer',
    tempete: 'Tempête',
  };

  const headingDeg = radToDeg360(hud.headingRad);
  const windDeg = radToDeg360(hud.windDirRad);
  const sogKmh = Math.round(knotsToKmh(hud.sogKnots));
  const showTouch = save.settings.showTouchControls !== 'off';
  const isSailboat = boatSpec.propulsion === 'sail';

  const visibleAlerts = hud.alerts.filter((a) => !dismissedAlerts.includes(a));
  const criticalImpact = hud.impactBanner && !isOrdinaryMessage(hud.impactBanner);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 select-none">
      <canvas ref={canvasRef} className="block h-full w-full touch-none-canvas" />

      {/* Compact Top Navigation HUD (Single Row on Portrait & Landscape) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-1.5 p-1.5 sm:p-3 pt-safe [@media(max-height:480px)]:p-1.5">
        {/* Left: Pure Compass Rose + Unified Compact Speed / Heading / Vitals Card */}
        <div className="pointer-events-auto flex items-start gap-1.5 min-w-0">
          <MarineCompass
            boatHeadingRad={hud.headingRad}
            cameraRotationRad={hud.camRotRad}
            windDirRad={hud.windDirRad}
            bearingToDestRad={hud.bearingRad}
            showHeadingText={false}
          />

          <div className="rounded-xl border border-slate-700/75 bg-slate-950/88 px-2 py-1 sm:px-3 sm:py-1.5 backdrop-blur-md shadow-lg min-w-0">
            <div className="flex items-center gap-2 sm:gap-3">
              <div>
                <div className="font-mono text-sm sm:text-base font-bold text-cyan-300 tabular-nums leading-tight">
                  {hud.sogKnots.toFixed(1)} <span className="text-[10px] font-normal text-slate-400">nds</span>
                  <span className="hidden sm:inline text-[10px] font-normal text-slate-400"> ({sogKmh} km/h)</span>
                </div>
                <div className="text-[10px] text-slate-400 leading-tight">
                  Fond · <span className="font-mono text-slate-300">{hud.distNm.toFixed(1)} NM</span>
                </div>
              </div>

              <div className="h-7 w-px bg-slate-800 shrink-0" />

              <div className="min-w-0">
                <div className="font-mono text-sm sm:text-base font-bold text-amber-400 tabular-nums leading-tight">
                  {String(headingDeg).padStart(3, '0')}° {getCardinalLabel(headingDeg)}
                </div>
                <div className="truncate max-w-[84px] sm:max-w-[140px] text-[10px] text-slate-300 leading-tight">
                  {destPort.name}
                </div>
              </div>
            </div>

            {/* Compact Primary Vitals Line */}
            <div className="mt-1 flex items-center gap-2 border-t border-slate-800/90 pt-0.5 text-[10px] font-mono tabular-nums">
              <span className={hud.hull < 40 ? 'text-red-400 font-semibold' : 'text-emerald-400'}>
                Coque {hud.hull}%
              </span>
              <span className={hud.stability < 38 ? 'text-red-400 font-semibold' : 'text-sky-300'}>
                Stab {hud.stability}%
              </span>
              {!isSailboat ? (
                <span className={hud.fuelL < 12 ? 'text-amber-400 font-semibold' : 'text-slate-200'}>
                  {hud.fuelL}L
                </span>
              ) : (
                <span className="text-amber-300">Ris {hud.sailAreaPct}%</span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Discrete Details Toggle + Pause + Compact North-Fixed Mini-Map */}
        <div className="pointer-events-auto flex items-start gap-1.5 shrink-0">
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowSecondaryHud((v) => !v)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/88 px-2 py-1 text-[10px] sm:text-[11px] font-medium text-slate-200 hover:bg-slate-800 backdrop-blur-md"
                aria-expanded={showSecondaryHud}
                title="Afficher ou masquer les informations secondaires"
              >
                <span>Infos</span>
                {showSecondaryHud ? <ChevronUp className="h-3 w-3 text-cyan-400" /> : <ChevronDown className="h-3 w-3 text-slate-400" />}
              </button>
              <button
                type="button"
                onClick={() => setPaused(true)}
                className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/88 p-1.5 text-slate-200 hover:bg-slate-800 backdrop-blur-md"
                aria-label="Mettre en pause"
                title="Pause (Échap)"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Collapsible Discrete Secondary Telemetry Panel */}
            {showSecondaryHud && (
              <div className="w-[210px] sm:w-[290px] rounded-xl border border-slate-700/75 bg-slate-950/90 px-2.5 py-1.5 backdrop-blur-md text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-200 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
                  <span>Surface {hud.stwKnots.toFixed(1)} nds</span>
                  {Math.abs(hud.currentAssistKnots) >= 0.2 && (
                    <span className={hud.currentAssistKnots > 0 ? 'text-emerald-400' : 'text-amber-400'}>
                      Courant {hud.currentAssistKnots > 0 ? '+' : ''}{hud.currentAssistKnots.toFixed(1)}
                    </span>
                  )}
                  <span className={hud.capsizeRiskPct >= 40 ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                    Chav. {hud.capsizeRiskPct}%
                  </span>
                </div>

                {!isSailboat ? (
                  <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-1">
                    <span className="flex items-center gap-1 text-cyan-300">
                      <Gauge className="h-3 w-3" /> {hud.rpmPct}%
                    </span>
                    <span className={hud.engine < 40 ? 'text-red-400' : 'text-slate-300'}>
                      Moteur {hud.engine}%
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <Fuel className="h-3 w-3" /> {hud.fuelL} L
                    </span>
                  </div>
                ) : (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-slate-800/80 pt-1">
                    <span className="flex items-center gap-1 text-amber-300">
                      <Wind className="h-3 w-3 text-cyan-300" />
                      {hud.isTacking ? 'Virement' : POINT_OF_SAIL_LABELS[hud.pointOfSail]} ({hud.relativeWindDeg}°)
                    </span>
                    <span className="text-cyan-300">
                      Voile {hud.sailTrimPct}% · Eff {hud.sailEfficiencyPct}%
                    </span>
                  </div>
                )}

                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-slate-800/80 pt-1 text-slate-300">
                  <span className="flex items-center gap-1">
                    <Navigation2 className="h-3 w-3 text-sky-400" style={{ transform: `rotate(${windDeg}deg)` }} />
                    {hud.windKnots} nds {getCardinalLabel(windDeg)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Waves className="h-3 w-3 text-cyan-400" />
                    {seaLabels[hud.seaState]} · {hud.waveM}m
                  </span>
                  <span className="text-slate-400">{totalLoadKg} kg</span>
                </div>
              </div>
            )}
          </div>

          <NorthFixedMiniMap
            boatX={hud.x}
            boatY={hud.y}
            boatHeadingRad={hud.headingRad}
            targetPortId={destinationPortId}
            hasGps={hasGps}
            unlockedPortIds={save.unlockedPortIds}
          />
        </div>
      </div>

      {/* Non-intrusive Compact Alerts Stack (Top-aligned, never across center sea) */}
      {(hud.reefWarning || visibleAlerts.length > 0 || hud.impactBanner) && (
        <div className="pointer-events-none fixed inset-x-0 top-[62px] sm:top-[84px] [@media(max-height:480px)]:top-[54px] z-20 flex flex-col items-center gap-1 px-3">
          {hud.reefWarning && (
            <div className="flex max-w-xs sm:max-w-md items-center gap-1.5 rounded-lg border border-red-500/65 bg-red-950/92 px-2.5 py-1 text-[11px] font-semibold text-red-100 shadow-lg">
              <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
              <span className="truncate">{hud.reefWarning}</span>
            </div>
          )}
          {visibleAlerts.slice(0, 1).map((alert) => (
            <div
              key={alert}
              className="pointer-events-auto flex max-w-xs sm:max-w-md items-center gap-1.5 rounded-lg border border-amber-500/55 bg-slate-950/92 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="leading-snug">{alert}</span>
              <button
                type="button"
                onClick={() => handleDismissWeatherAlert(alert)}
                className="ml-1 rounded p-0.5 text-amber-300/80 hover:bg-amber-900/50 hover:text-white"
                aria-label="Fermer l'alerte"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {hud.impactBanner && (
            <div
              className={`${
                criticalImpact ? 'pointer-events-auto border-rose-500/60 bg-rose-950/92 text-rose-100' : 'border-cyan-500/40 bg-slate-900/92 text-cyan-100'
              } flex max-w-xs sm:max-w-md items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-lg`}
            >
              <span className="leading-snug">{hud.impactBanner}</span>
              {criticalImpact && (
                <button
                  type="button"
                  onClick={handleDismissImpactBanner}
                  className="ml-1 rounded p-0.5 text-rose-200 hover:bg-rose-900/60 hover:text-white"
                  aria-label="Acquitter le message"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls: Compact Left Joystick + Ergonomic Right Action Cluster */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-2 sm:p-4 pb-safe [@media(max-height:480px)]:p-1.5">
        <div className="pointer-events-auto flex flex-col items-start gap-1.5">
          {showTouch && (
            <div
              onTouchStart={handleJoyStart}
              onTouchMove={handleJoyMove}
              onTouchEnd={handleJoyEnd}
              onMouseDown={handleJoyStart}
              onMouseMove={handleJoyMove}
              onMouseUp={handleJoyEnd}
              onMouseLeave={handleJoyEnd}
              className="relative h-20 w-20 sm:h-24 sm:w-24 [@media(max-height:480px)]:h-[74px] [@media(max-height:480px)]:w-[74px] rounded-full border-2 border-slate-600/70 bg-slate-950/60 backdrop-blur-md flex items-center justify-center touch-none-canvas cursor-grab active:cursor-grabbing shadow-lg"
              aria-label="Joystick de barre"
            >
              <div
                ref={joyKnobRef}
                className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-amber-500/85 border-2 border-amber-200 shadow-lg pointer-events-none transition-transform duration-75"
              />
            </div>
          )}
          <div className="hidden lg:block rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-400">
            {isSailboat
              ? 'Flèches/ZQSD/WASD : Barre · U/I : Choquer/Border · O/P : Ris · J/L : Caméra · C : Mode · Espace : Ralentir'
              : 'Flèches/ZQSD/WASD : Naviguer · J/L : Caméra · R : Réinitialiser · C : Mode · Espace : Freiner'}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          {/* Compact Camera + Utility Row */}
          <div className="flex flex-wrap items-center justify-end gap-1 rounded-xl border border-slate-700/70 bg-slate-950/82 p-1 backdrop-blur-md">
            <button
              type="button"
              onMouseDown={() => (touchButtonsRef.current.camLeft = true)}
              onMouseUp={() => (touchButtonsRef.current.camLeft = false)}
              onMouseLeave={() => (touchButtonsRef.current.camLeft = false)}
              onTouchStart={() => (touchButtonsRef.current.camLeft = true)}
              onTouchEnd={() => (touchButtonsRef.current.camLeft = false)}
              className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg bg-slate-800/90 p-1.5 text-slate-200 hover:bg-slate-700 active:scale-95"
              title="Pivoter caméra gauche (J)"
              aria-label="Pivoter caméra gauche"
            >
              <RotateCcw className="w-3.5 h-3.5 mx-auto" />
            </button>
            <button
              type="button"
              onClick={() => cameraRef.current.resetOrientation()}
              className="min-h-[34px] sm:min-h-[38px] rounded-lg bg-slate-800/90 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
              title="Réinitialiser l'orientation (R)"
            >
              0°
            </button>
            <button
              type="button"
              onMouseDown={() => (touchButtonsRef.current.camRight = true)}
              onMouseUp={() => (touchButtonsRef.current.camRight = false)}
              onMouseLeave={() => (touchButtonsRef.current.camRight = false)}
              onTouchStart={() => (touchButtonsRef.current.camRight = true)}
              onTouchEnd={() => (touchButtonsRef.current.camRight = false)}
              className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg bg-slate-800/90 p-1.5 text-slate-200 hover:bg-slate-700 active:scale-95"
              title="Pivoter caméra droite (L)"
              aria-label="Pivoter caméra droite"
            >
              <RotateCw className="w-3.5 h-3.5 mx-auto" />
            </button>
            <button
              type="button"
              onClick={handleToggleCameraMode}
              className="min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 sm:px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 whitespace-nowrap"
              title="Changer mode caméra (C)"
            >
              <Compass className="w-3.5 h-3.5" />
              {cameraMode === 'FIXED_NORTH' ? 'Nord' : 'Bateau'}
            </button>

            {hasRepairKit && (
              <button
                type="button"
                disabled={repairKitUsed}
                onClick={triggerEmergencyRepair}
                className="min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/90 px-2 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40"
                title="Utiliser le kit de réparation (F)"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{repairKitUsed ? 'Utilisé' : 'Réparer'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmAbort(true)}
              className="min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/90 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900"
              title="Abandonner la traversée"
              aria-label="Abandonner"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Abandonner</span>
            </button>
          </div>

          {/* Sailboat Trim & Reefing Panel (Compact Single Row) */}
          {isSailboat && (
            <div className="flex items-center justify-end gap-1 rounded-xl border border-slate-700/70 bg-slate-950/82 p-1 backdrop-blur-md">
              <button
                type="button"
                onMouseDown={() => (touchButtonsRef.current.trimOut = true)}
                onMouseUp={() => (touchButtonsRef.current.trimOut = false)}
                onMouseLeave={() => (touchButtonsRef.current.trimOut = false)}
                onTouchStart={() => (touchButtonsRef.current.trimOut = true)}
                onTouchEnd={() => (touchButtonsRef.current.trimOut = false)}
                onTouchCancel={() => (touchButtonsRef.current.trimOut = false)}
                className="min-h-[34px] sm:min-h-[38px] rounded-lg bg-slate-800 px-2 sm:px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                title="Choquer l'écoute (U)"
              >
                Choquer
              </button>
              <button
                type="button"
                onMouseDown={() => (touchButtonsRef.current.trimIn = true)}
                onMouseUp={() => (touchButtonsRef.current.trimIn = false)}
                onMouseLeave={() => (touchButtonsRef.current.trimIn = false)}
                onTouchStart={() => (touchButtonsRef.current.trimIn = true)}
                onTouchEnd={() => (touchButtonsRef.current.trimIn = false)}
                onTouchCancel={() => (touchButtonsRef.current.trimIn = false)}
                className="min-h-[34px] sm:min-h-[38px] rounded-lg bg-cyan-600 px-2 sm:px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
                title="Border l'écoute (I)"
              >
                Border
              </button>
              <button
                type="button"
                onClick={() => handleToggleReefStep(-0.2)}
                className="min-h-[34px] sm:min-h-[38px] rounded-lg border border-amber-500/40 bg-amber-950/85 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900"
                title="Prendre un ris / Réduire la voilure (O)"
              >
                Ris -
              </button>
              <button
                type="button"
                onClick={() => handleToggleReefStep(0.2)}
                className="min-h-[34px] sm:min-h-[38px] rounded-lg border border-emerald-500/40 bg-emerald-950/85 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900"
                title="Hisser plus de toile (P)"
              >
                Toile +
              </button>
            </div>
          )}

          {/* Primary Propulsion Touch Buttons */}
          {showTouch && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onTouchStart={() => (touchButtonsRef.current.brake = true)}
                onTouchEnd={() => (touchButtonsRef.current.brake = false)}
                onTouchCancel={() => (touchButtonsRef.current.brake = false)}
                onMouseDown={() => (touchButtonsRef.current.brake = true)}
                onMouseUp={() => (touchButtonsRef.current.brake = false)}
                onMouseLeave={() => (touchButtonsRef.current.brake = false)}
                className="min-h-[42px] sm:min-h-[46px] [@media(max-height:480px)]:min-h-[38px] rounded-xl bg-slate-800/95 border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 active:bg-slate-700 shadow"
              >
                Ralentir
              </button>
              <button
                type="button"
                onTouchStart={() => (touchButtonsRef.current.accel = true)}
                onTouchEnd={() => (touchButtonsRef.current.accel = false)}
                onTouchCancel={() => (touchButtonsRef.current.accel = false)}
                onMouseDown={() => (touchButtonsRef.current.accel = true)}
                onMouseUp={() => (touchButtonsRef.current.accel = false)}
                onMouseLeave={() => (touchButtonsRef.current.accel = false)}
                className="min-h-[42px] sm:min-h-[46px] [@media(max-height:480px)]:min-h-[38px] rounded-xl bg-amber-500 px-3.5 sm:px-4 py-1.5 text-xs font-bold text-slate-950 active:bg-amber-400 shadow-lg"
              >
                {isSailboat ? 'Prendre le vent' : 'Accélérer'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pause Overlay */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center shadow-2xl">
            <Anchor className="mx-auto h-8 w-8 text-amber-400" />
            <h3 className="mt-3 text-xl font-bold text-white">Navigation en pause</h3>
            <p className="mt-1 text-sm text-slate-400">
              {originPort.name} → {destPort.name}
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                Reprendre la barre
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setConfirmAbort(true);
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                Abandonner et rentrer au port
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voluntary Abort Confirmation Modal */}
      {confirmAbort && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Abandonner la traversée ?</h3>
            <p className="mt-2 text-sm text-slate-300">
              Vous allez faire demi-tour pour protéger l’équipage et votre embarcation. Le contrat en cours sera annulé avec une légère pénalité de réputation, mais vous évitez le naufrage.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmAbort(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Continuer
              </button>
              <button
                type="button"
                onClick={handleAbortConfirm}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Confirmer l’abandon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
