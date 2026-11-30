export type Language = 'fr' | 'ht';

export type CameraMode = 'FIXED_NORTH' | 'FOLLOW_BOAT';

export type DifficultyTier = 'debutant' | 'intermediaire' | 'avance' | 'expert';

export type ScreenId =
  | 'SPLASH'
  | 'MAIN_MENU'
  | 'PROFILE_CREATE'
  | 'DASHBOARD'
  | 'MAP'
  | 'BOAT_SELECT'
  | 'TRIP_PREP'
  | 'WEATHER'
  | 'EQUIPMENT'
  | 'NAVIGATION'
  | 'PORT'
  | 'MARKET'
  | 'PASSENGERS'
  | 'WORKSHOP'
  | 'CAREER'
  | 'MEDALS'
  | 'HISTORY'
  | 'SETTINGS'
  | 'SAVE_RESTORE'
  | 'CREDITS'
  | 'MISSION_RESULT';

export type BoatPropulsion = 'motor' | 'sail';

export type BoatCategory =
  | 'petite_chaloupe'
  | 'voilier_traditionnel'
  | 'chaloupe_commerciale'
  | 'vedette_moderne'
  | 'bateau_peche'
  | 'bateau_rapide'
  | 'bateau_commercial_moderne'
  | 'grand_caboteur';

export interface BoatSpec {
  id: BoatCategory;
  name: string;
  nameHt: string;
  subtitle: string;
  subtitleHt: string;
  description: string;
  propulsion: BoatPropulsion;
  lengthPx: number;
  widthPx: number;
  maxSpeedKnots: number;
  acceleration: number; // knots/sec^2 feel
  turnRateRad: number; // rad/sec at optimal speed
  waterDrag: number;
  stabilityRating: number; // 0..1 (higher = harder to capsize)
  hullResistance: number; // 0.5..2.0 (damage multiplier divisor)
  maxCargoKg: number;
  maxPassengers: number;
  fuelCapacityL: number; // 0 for pure sailboat
  fuelBurnLPerMin: number; // at full throttle
  engineCount: number; // 0, 1, or 2
  priceHTG: number;
  maintenanceCostHTG: number;
  unlockLevel: number;
  isModern: boolean;
  visualStyle: {
    hullColor: string;
    deckColor: string;
    trimColor: string;
    cabinColor?: string;
    sailColor?: string;
  };
}

export interface OwnedBoatState {
  id: BoatCategory;
  hullIntegrity: number; // 0..100
  engineHealth: number; // 0..100
  fuelL: number;
  hullUpgradeLevel: number; // 0..3
  engineUpgradeLevel: number; // 0..3
  insured: boolean;
  unavailableUntilTs: number; // repair downtime timestamp
}

export type RegionSide = 'tortue' | 'grande_terre';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PortData {
  id: string;
  name: string;
  region: RegionSide;
  x: number;
  y: number;
  dockRadius: number;
  approachAngleRad: number;
  unlockLevel: number;
  environment: string;
  historicalNote: string;
  hasWorkshop: boolean;
  hasMedicalCenter: boolean;
  marketSize: 'small' | 'medium' | 'large';
  priceModifiers: Record<string, number>;
  stockLevels: Record<string, number>;
  availableServices: string[];
}

export interface IslandPolygon {
  id: string;
  name: string;
  points: Vec2[];
  ridgePoints?: Vec2[];
  color: string;
  beachColor: string;
}

export interface ReefZone {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  submerged: boolean; // harder to see visually on water
  minSafeDepthM: number;
  dangerLevel: 'modere' | 'eleve' | 'critique';
}

export interface SandbarZone {
  id: string;
  name: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  rotation: number;
}

export interface SeaCurrentZone {
  id: string;
  x: number;
  y: number;
  radius: number;
  dirRad: number;
  speedKnots: number;
}

export type SeaState = 'calme' | 'agitee' | 'mauvaise' | 'tempete';

export interface WeatherState {
  windSpeedKmh: number;
  windDirRad: number; // direction wind is blowing TOWARDS
  gustSpeedKmh: number;
  waveHeightM: number;
  rainIntensity: number; // 0..1
  visibilityNm: number; // 0.5..10 nautical miles
  visibilityFactor: number; // 0.25..1.0 visual clarity
  seaState: SeaState;
  riskScore: number; // 0..100
  riskLevel: 'faible' | 'modere' | 'eleve' | 'critique';
  lightningTimer: number;
  lightningFlash: number;
  alerts: string[];
}

export interface DynamicWave {
  id: number;
  x: number;
  y: number;
  dirRad: number;
  speed: number; // world units/sec
  heightM: number; // 0.5..4.5
  width: number; // crest length
  thickness: number; // front-to-back impact zone
  intensity: number; // 0..1
  age: number;
  maxLifetime: number;
  hitBoatCooldown: number;
}

export interface FloatingHazard {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: 'tronc' | 'bouee_derive' | 'epave';
  vx: number;
  vy: number;
}

export interface NpcVessel {
  id: number;
  name: string;
  x: number;
  y: number;
  headingRad: number;
  speed: number;
  kind: 'pecheur' | 'chaloupe' | 'detresse';
  radius: number;
  waypoints: Vec2[];
  waypointIndex: number;
  assisted?: boolean;
}

export interface GoodItem {
  id: string;
  name: string;
  nameHt: string;
  category: 'alimentaire' | 'materiaux' | 'commerce' | 'equipement';
  weightKgPerUnit: number;
  basePriceHTG: number;
  unitLabel: string;
}

export interface CargoHoldEntry {
  goodId: string;
  quantity: number;
  avgPurchasePriceHTG: number;
}

export interface EquipmentItem {
  id: string;
  name: string;
  nameHt: string;
  description: string;
  priceHTG: number;
  unlockLevel: number;
  mandatoryForBase: boolean;
  mandatoryForMedical?: boolean;
  effectSummary: string;
}

export type MissionCategory =
  | 'transport'
  | 'commerciale'
  | 'approvisionnement'
  | 'peche'
  | 'familiale'
  | 'medicale'
  | 'secours'
  | 'longue_distance';

export interface Mission {
  id: string;
  category: MissionCategory;
  title: string;
  description: string;
  originPortId: string;
  destinationPortId: string;
  passengersCount: number;
  cargoRequired?: { goodId: string; quantity: number }[];
  rewardHTG: number;
  rewardXP: number;
  rewardReputation: number;
  estimatedMinutes: number;
  difficulty: DifficultyTier;
  requiredEquipmentIds: string[];
  isHistoricalNote?: boolean;
  timeLimitSec?: number;
  rescueCoords?: Vec2;
}

export interface SafetyCheckReport {
  canDepart: boolean;
  blockers: string[];
  warnings: string[];
  totalCargoKg: number;
  passengerWeightKg: number;
  overloadRatio: number;
  cargoBalance: number; // 0..1 (1 = balanced)
}

export type FailureCause =
  | 'ECHOUEMENT'
  | 'NAUFRAGE_TEMPETE'
  | 'CHAVIREMENT'
  | 'COQUE_DETRUITE'
  | 'PANNE_CARBURANT'
  | 'ABANDON_VOLONTAIRE';

export interface AccidentRecord {
  id: string;
  dateISO: string;
  originPortId: string;
  destinationPortId: string;
  boatId: BoatCategory;
  weatherSummary: string;
  cause: FailureCause;
  hullDamagePct: number;
  financialLossHTG: number;
  reputationLost: number;
  outcome: 'echec' | 'abandon' | 'survecu';
}

export interface VoyageRecord {
  id: string;
  dateISO: string;
  originPortId: string;
  destinationPortId: string;
  boatId: BoatCategory;
  missionTitle?: string;
  missionCategory?: MissionCategory;
  success: boolean;
  cause?: FailureCause;
  earningsHTG: number;
  cargoProfitHTG: number;
  xpGained: number;
  durationSec: number;
  distanceNm: number;
  weatherSummary: string;
}

export interface MedalDef {
  id: string;
  name: string;
  description: string;
  target: number;
}

export interface BoatNavState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  headingRad: number; // 0 = North (-Y in canvas), clockwise positive
  angularVel: number;
  speedKnots: number;
  throttle: number; // -0.4 .. 1.0
  sailAngleRad: number;
  rollRad: number; // visual & physics heel/roll angle
  pitchRad: number;
  heaveOffset: number;
  stabilityScore: number; // 0..100 (low = danger of capsize)
  capsizeProgress: number; // 0..1 (1 = capsized!)
  cargoShiftOffset: number; // -1..1 lateral shift caused by waves/impacts
  hullIntegrity: number;
  engineHealth: number;
  fuelL: number;
  grounded: boolean;
  sunk: boolean;
  engineStalled: boolean;
  damageFlash: number;
  lastImpactMsg: string | null;
}

export interface ActiveVoyageSummary {
  success: boolean;
  abandoned: boolean;
  failureCause?: FailureCause;
  headline: string;
  explanation: string;
  originPortId: string;
  destinationPortId: string;
  boatId: BoatCategory;
  mission?: Mission;
  rewardHTG: number;
  cargoProfitHTG: number;
  repairCostHTG: number;
  rescueTowFeeHTG: number;
  insurancePayoutHTG: number;
  lostCargoValueHTG: number;
  xpDelta: number;
  reputationDelta: number;
  distanceNm: number;
  durationSec: number;
  newMedals: string[];
  leveledUpTo?: number;
}

export interface PlayerSaveData {
  version: number;
  captainName: string;
  language: Language;
  xp: number;
  level: number;
  moneyHTG: number;
  reputation: number; // 0..100
  currentPortId: string;
  selectedBoatId: BoatCategory;
  ownedBoats: Record<string, OwnedBoatState>;
  equipmentIds: string[];
  cargoHold: CargoHoldEntry[];
  unlockedPortIds: string[];
  unlockedMedalIds: string[];
  stats: {
    voyagesCompleted: number;
    voyagesWithoutAccident: number;
    passengersTransported: number;
    profitableTrades: number;
    stormVoyagesCompleted: number;
    rescuesCompleted: number;
    sailboatVoyages: number;
    totalDistanceNm: number;
  };
  voyageHistory: VoyageRecord[];
  accidentHistory: AccidentRecord[];
  settings: {
    musicVolume: number;
    sfxVolume: number;
    muted: boolean;
    preferredCameraMode: CameraMode;
    showTouchControls: 'auto' | 'always' | 'off';
  };
}
