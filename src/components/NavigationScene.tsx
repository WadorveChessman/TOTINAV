import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Compass,
  Flag,
  Fuel,
  Gauge,
  Navigation2,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Waves,
  Wind,
  Wrench,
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
  };
  const handleJoyMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!joystickRef.current.active) return;
    const pt = 'touches' in e ? e.touches[0] : e;
    const maxR = 42;
    const dx = Math.max(-1, Math.min(1, (pt.clientX - joystickRef.current.startX) / maxR));
    const dy = Math.max(-1, Math.min(1, (pt.clientY - joystickRef.current.startY) / maxR));
    joystickRef.current.dx = dx;
    joystickRef.current.dy = dy;
    joystickRef.current.curX = pt.clientX;
    joystickRef.current.curY = pt.clientY;
  };
  const handleJoyEnd = () => {
    joystickRef.current.active = false;
    joystickRef.current.dx = 0;
    joystickRef.current.dy = 0;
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

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 select-none">
      <canvas ref={canvasRef} className="block h-full w-full touch-none-canvas" />

      {/* Modern Captain's Top Telemetry Dashboard */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-2 sm:p-3.5">
        {/* Left: Marine Compass + Speed (STW/SOG) + Heading + Destination */}
        <div className="pointer-events-auto flex flex-wrap items-start gap-2">
          <MarineCompass
            boatHeadingRad={hud.headingRad}
            cameraRotationRad={hud.camRotRad}
            windDirRad={hud.windDirRad}
            bearingToDestRad={hud.bearingRad}
          />

          <div className="rounded-xl border border-slate-700/75 bg-slate-950/88 px-3 py-2 backdrop-blur-md shadow-xl">
            <div className="flex items-center gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Vitesse fond (SOG)</div>
                <div className="font-mono text-base font-bold text-cyan-300 tabular-nums leading-tight">
                  {hud.sogKnots.toFixed(1)} <span className="text-[11px] font-normal text-slate-400">nds</span>{' '}
                  <span className="text-[11px] font-normal text-slate-400">({sogKmh} km/h)</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  Surface: {hud.stwKnots.toFixed(1)} nds
                  {Math.abs(hud.currentAssistKnots) >= 0.2 && (
                    <span className={hud.currentAssistKnots > 0 ? ' text-emerald-400' : ' text-amber-400'}>
                      {' '}· Courant {hud.currentAssistKnots > 0 ? '+' : ''}{hud.currentAssistKnots.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>

              <div className="h-9 w-px bg-slate-800" />

              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Cap · {destPort.name}</div>
                <div className="font-mono text-base font-bold text-amber-400 tabular-nums leading-tight">
                  {String(headingDeg).padStart(3, '0')}° {getCardinalLabel(headingDeg)}
                </div>
                <div className="text-[10px] font-mono text-slate-300 tabular-nums">
                  Restant: {hud.distNm.toFixed(1)} NM
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Vessel Propulsion / Sail Telemetry + Environment + North-Fixed Mini-Map */}
        <div className="pointer-events-auto flex items-start gap-2">
          <div className="hidden lg:flex flex-col gap-1.5 rounded-xl border border-slate-700/75 bg-slate-950/88 px-3.5 py-2 backdrop-blur-md text-xs shadow-xl">
            {/* Row 1: Vessel Systems */}
            <div className="flex items-center gap-3.5">
              <div>
                <span className="text-[10px] text-slate-400 block">Coque</span>
                <span className={`font-mono font-bold tabular-nums ${hud.hull < 40 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {hud.hull}%
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Stabilité / Risque</span>
                <span className={`font-mono font-bold tabular-nums ${hud.stability < 38 ? 'text-red-400' : 'text-sky-300'}`}>
                  {hud.stability}%{' '}
                  <span className={`text-[10px] ${hud.capsizeRiskPct >= 40 ? 'text-rose-400' : 'text-slate-400'}`}>
                    ({hud.capsizeRiskPct}%)
                  </span>
                </span>
              </div>

              {!isSailboat ? (
                <>
                  <div>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Gauge className="w-3 h-3 text-cyan-400" /> Régime
                    </span>
                    <span className="font-mono font-bold text-cyan-300 tabular-nums">{hud.rpmPct}%</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Moteur</span>
                    <span className={`font-mono font-bold tabular-nums ${hud.engine < 40 ? 'text-red-400' : 'text-slate-200'}`}>
                      {hud.engine}%
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Fuel className="w-3 h-3 text-amber-400" /> Carburant
                    </span>
                    <span className={`font-mono font-bold tabular-nums ${hud.fuelL < 12 ? 'text-amber-400' : 'text-slate-100'}`}>
                      {hud.fuelL} L
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Wind className="w-3 h-3 text-cyan-300" /> Allure ({hud.relativeWindDeg}°)
                    </span>
                    <span className="font-semibold text-amber-300">
                      {hud.isTacking ? 'Virement de bord' : POINT_OF_SAIL_LABELS[hud.pointOfSail]}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Voile / Voilure</span>
                    <span className="font-mono font-bold text-cyan-300 tabular-nums">
                      {hud.sailTrimPct}% · {hud.sailAreaPct}%
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Efficacité</span>
                    <span className={`font-mono font-bold tabular-nums ${hud.sailEfficiencyPct < 35 ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {hud.sailEfficiencyPct}%
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Row 2: Wind, Waves & Cargo */}
            <div className="flex items-center justify-between gap-4 border-t border-slate-800/90 pt-1 text-[11px] font-mono tabular-nums text-slate-300">
              <span className="flex items-center gap-1.5">
                <Navigation2
                  className="w-3 h-3 text-sky-400"
                  style={{ transform: `rotate(${windDeg}deg)` }}
                />
                Vent {hud.windKnots} nds ({hud.windKmh} km/h) {getCardinalLabel(windDeg)}
              </span>
              <span className="flex items-center gap-1">
                <Waves className="w-3 h-3 text-cyan-400" />
                {seaLabels[hud.seaState]} · {hud.waveM} m
              </span>
              <span>Charge {totalLoadKg} kg</span>
            </div>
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

      {/* Compact Mobile / Tablet Telemetry Row */}
      <div className="pointer-events-none fixed inset-x-0 top-[116px] z-20 flex justify-center px-2 lg:hidden">
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 rounded-lg border border-slate-800 bg-slate-950/88 px-3 py-1 text-[11px] font-mono tabular-nums backdrop-blur-sm">
          <span className={hud.hull < 40 ? 'text-red-400' : 'text-emerald-400'}>Coque {hud.hull}%</span>
          <span className={hud.stability < 38 ? 'text-red-400' : 'text-sky-300'}>Stab {hud.stability}%</span>
          <span className="text-slate-200">{hud.windKnots}nds / {hud.waveM}m</span>
          {!isSailboat ? (
            <>
              <span className="text-cyan-300">RPM {hud.rpmPct}%</span>
              <span className="text-amber-300">{hud.fuelL}L</span>
            </>
          ) : (
            <span className="text-amber-300">
              {POINT_OF_SAIL_LABELS[hud.pointOfSail].split(' ')[0]} · Eff {hud.sailEfficiencyPct}% · Ris {hud.sailAreaPct}%
            </span>
          )}
        </div>
      </div>

      {/* Dynamic Weather & Reef Hazard Alerts */}
      {(hud.reefWarning || hud.alerts.length > 0 || hud.impactBanner) && (
        <div className="pointer-events-none fixed inset-x-0 top-36 sm:top-24 z-20 flex flex-col items-center gap-1.5 px-4">
          {hud.reefWarning && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/60 bg-red-950/90 px-3 py-1.5 text-xs font-semibold text-red-200 shadow-lg">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              {hud.reefWarning}
            </div>
          )}
          {hud.alerts.slice(0, 2).map((alert, i) => (
            <div
              key={i}
              className="flex items-center gap-2 rounded-lg border border-amber-500/50 bg-slate-950/90 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg"
            >
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              {alert}
            </div>
          ))}
          {hud.impactBanner && (
            <div className="rounded-lg border border-cyan-500/40 bg-slate-900/95 px-3 py-1.5 text-xs font-medium text-cyan-100 shadow-lg">
              {hud.impactBanner}
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls: Left Touch Joystick + Right Camera / Propulsion / Sail Controls */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-3 sm:p-5 pb-safe">
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          {showTouch && (
            <div
              onTouchStart={handleJoyStart}
              onTouchMove={handleJoyMove}
              onTouchEnd={handleJoyEnd}
              onMouseDown={handleJoyStart}
              onMouseMove={handleJoyMove}
              onMouseUp={handleJoyEnd}
              onMouseLeave={handleJoyEnd}
              className="relative h-28 w-28 rounded-full border-2 border-slate-600/70 bg-slate-950/65 backdrop-blur-md flex items-center justify-center touch-none-canvas cursor-grab active:cursor-grabbing"
              aria-label="Joystick de barre"
            >
              <div className="h-11 w-11 rounded-full bg-amber-500/80 border-2 border-amber-200 shadow-lg pointer-events-none" />
              <span className="pointer-events-none absolute -top-5 text-[10px] font-medium text-slate-300">
                Barre / Cap
              </span>
            </div>
          )}
          <div className="hidden lg:block rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-400">
            {isSailboat
              ? 'Flèches/ZQSD/WASD : Barre · U/I : Choquer/Border voile · O/P : Ris · J/L : Caméra · C : Mode · Espace : Ralentir'
              : 'Flèches/ZQSD/WASD : Naviguer · J/L : Tourner caméra · R : Réinitialiser · C : Mode caméra · Espace : Freiner'}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {/* Camera Controls */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1.5 backdrop-blur-md">
            <button
              type="button"
              onMouseDown={() => (touchButtonsRef.current.camLeft = true)}
              onMouseUp={() => (touchButtonsRef.current.camLeft = false)}
              onMouseLeave={() => (touchButtonsRef.current.camLeft = false)}
              onTouchStart={() => (touchButtonsRef.current.camLeft = true)}
              onTouchEnd={() => (touchButtonsRef.current.camLeft = false)}
              className="min-h-[40px] min-w-[40px] rounded-lg bg-slate-800/90 p-2 text-slate-200 hover:bg-slate-700 active:scale-95"
              title="Pivoter caméra gauche (J)"
              aria-label="Pivoter caméra gauche"
            >
              <RotateCcw className="w-4 h-4 mx-auto" />
            </button>
            <button
              type="button"
              onClick={() => cameraRef.current.resetOrientation()}
              className="min-h-[40px] rounded-lg bg-slate-800/90 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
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
              className="min-h-[40px] min-w-[40px] rounded-lg bg-slate-800/90 p-2 text-slate-200 hover:bg-slate-700 active:scale-95"
              title="Pivoter caméra droite (L)"
              aria-label="Pivoter caméra droite"
            >
              <RotateCw className="w-4 h-4 mx-auto" />
            </button>
            <button
              type="button"
              onClick={handleToggleCameraMode}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap"
              title="Changer mode caméra (C)"
            >
              <Compass className="w-3.5 h-3.5" />
              {cameraMode === 'FIXED_NORTH' ? 'Nord fixe' : 'Caméra bateau'}
            </button>
          </div>

          {/* Sailboat Trim & Reefing Panel (Desktop + Mobile) */}
          {isSailboat && (
            <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/88 p-1.5 backdrop-blur-md">
              <button
                type="button"
                onMouseDown={() => (touchButtonsRef.current.trimOut = true)}
                onMouseUp={() => (touchButtonsRef.current.trimOut = false)}
                onMouseLeave={() => (touchButtonsRef.current.trimOut = false)}
                onTouchStart={() => (touchButtonsRef.current.trimOut = true)}
                onTouchEnd={() => (touchButtonsRef.current.trimOut = false)}
                className="min-h-[40px] rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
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
                className="min-h-[40px] rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                title="Border l'écoute (I)"
              >
                Border
              </button>
              <button
                type="button"
                onClick={() => handleToggleReefStep(-0.2)}
                className="min-h-[40px] rounded-lg border border-amber-500/40 bg-amber-950/80 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900"
                title="Prendre un ris / Réduire la voilure (O)"
              >
                Ris -
              </button>
              <button
                type="button"
                onClick={() => handleToggleReefStep(0.2)}
                className="min-h-[40px] rounded-lg border border-emerald-500/40 bg-emerald-950/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900"
                title="Hisser plus de toile (P)"
              >
                Toile +
              </button>
            </div>
          )}

          {/* Action & Propulsion Throttle Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {hasRepairKit && (
              <button
                type="button"
                disabled={repairKitUsed}
                onClick={triggerEmergencyRepair}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/85 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40"
              >
                <Wrench className="w-4 h-4" />
                {repairKitUsed ? 'Kit utilisé' : 'Réparer (F)'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmAbort(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/85 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900"
            >
              <Flag className="w-4 h-4" />
              Abandonner
            </button>

            {showTouch && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onTouchStart={() => (touchButtonsRef.current.brake = true)}
                  onTouchEnd={() => (touchButtonsRef.current.brake = false)}
                  onMouseDown={() => (touchButtonsRef.current.brake = true)}
                  onMouseUp={() => (touchButtonsRef.current.brake = false)}
                  onMouseLeave={() => (touchButtonsRef.current.brake = false)}
                  className="min-h-[48px] rounded-xl bg-slate-800/95 border border-slate-600 px-3.5 py-2 text-xs font-semibold text-slate-200 active:bg-slate-700"
                >
                  Ralentir
                </button>
                <button
                  type="button"
                  onTouchStart={() => (touchButtonsRef.current.accel = true)}
                  onTouchEnd={() => (touchButtonsRef.current.accel = false)}
                  onMouseDown={() => (touchButtonsRef.current.accel = true)}
                  onMouseUp={() => (touchButtonsRef.current.accel = false)}
                  onMouseLeave={() => (touchButtonsRef.current.accel = false)}
                  className="min-h-[48px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 active:bg-amber-400 shadow-lg"
                >
                  {isSailboat ? 'Prendre le vent' : 'Accélérer'}
                </button>
              </div>
            )}
          </div>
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
