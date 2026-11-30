import { DifficultyTier, Mission, MissionCategory } from '../types';
import { getDistanceNm, getPortById } from './ports';
import { getDifficultyForLevel } from './levels';

const MISSION_TEMPLATES: {
  category: MissionCategory;
  title: string;
  description: string;
  minLevel: number;
  passengers: [number, number];
  cargo?: { goodId: string; quantity: number }[];
  requiredEq: string[];
  baseReward: number;
  forceDest?: string;
}[] = [
  {
    category: 'transport',
    title: 'Traversée des travailleurs du matin',
    description: 'Des habitants de la Tortue se rendent au marché et aux bureaux de la Grande Terre.',
    minLevel: 1,
    passengers: [3, 5],
    requiredEq: ['gilets', 'boussole'],
    baseReward: 3800,
  },
  {
    category: 'familiale',
    title: 'Voyage familial vers les proches',
    description: 'Une famille complète traverse avec ses paniers et effets personnels. Navigation douce exigée.',
    minLevel: 1,
    passengers: [4, 6],
    requiredEq: ['gilets', 'boussole'],
    baseReward: 4400,
  },
  {
    category: 'peche',
    title: 'Livraison de poisson frais',
    description: 'Les pêcheurs locaux confient leurs glacières de vivaneaux et lambis avant la chaleur de midi.',
    minLevel: 1,
    passengers: [1, 2],
    cargo: [{ goodId: 'poisson', quantity: 6 }],
    requiredEq: ['boussole'],
    baseReward: 4600,
  },
  {
    category: 'approvisionnement',
    title: 'Ravitaillement en vivres essentiels',
    description: 'Acheminement de sacs de riz, farine et huile végétale vers les boutiques côtières.',
    minLevel: 1,
    passengers: [1, 2],
    cargo: [
      { goodId: 'riz', quantity: 4 },
      { goodId: 'huile', quantity: 2 },
    ],
    requiredEq: ['boussole'],
    baseReward: 5600,
  },
  {
    category: 'commerciale',
    title: 'Convoi de marchands côtiers',
    description: 'Des Madan Sara embarquent avec leurs marchandises vers un marché voisin.',
    minLevel: 2,
    passengers: [4, 8],
    cargo: [
      { goodId: 'haricots', quantity: 4 },
      { goodId: 'vetements', quantity: 3 },
    ],
    requiredEq: ['gilets', 'boussole'],
    baseReward: 7800,
  },
  {
    category: 'medicale',
    title: 'Évacuation médicale prioritaire',
    description: 'Un patient blessé doit rejoindre un centre médical sans délai. Trousse médicale et gilets obligatoires.',
    minLevel: 2,
    passengers: [2, 3],
    requiredEq: ['gilets', 'boussole', 'trousse_medicale'],
    baseReward: 9500,
  },
  {
    category: 'secours',
    title: 'Assistance embarcation en détresse',
    description: 'Une barque signale une panne de moteur dans le canal. Portez-lui secours puis ralliez le port.',
    minLevel: 2,
    passengers: [2, 4],
    requiredEq: ['gilets', 'bouees', 'boussole'],
    baseReward: 11200,
  },
  {
    category: 'longue_distance',
    title: 'Grande traversée vers Cap-Haïtien',
    description: 'Expédition côtière exigeante vers la baie du Cap-Haïtien en passant devant les récifs du Borgne.',
    minLevel: 4,
    passengers: [6, 12],
    cargo: [
      { goodId: 'bois', quantity: 5 },
      { goodId: 'charbon', quantity: 6 },
    ],
    requiredEq: ['gilets', 'boussole', 'radio'],
    baseReward: 24500,
    forceDest: 'cap_haitien',
  },
];

export function generateMissionsForPort(
  originPortId: string,
  unlockedPortIds: string[],
  playerLevel: number,
  seedOffset = 0
): Mission[] {
  const origin = getPortById(originPortId);
  const candidates = unlockedPortIds.filter((id) => id !== originPortId);
  if (candidates.length === 0) return [];

  const diff: DifficultyTier = getDifficultyForLevel(playerLevel);
  const missions: Mission[] = [];

  for (let i = 0; i < MISSION_TEMPLATES.length; i++) {
    const tpl = MISSION_TEMPLATES[i];
    if (playerLevel < tpl.minLevel) continue;

    let destId = tpl.forceDest;
    if (destId && (!unlockedPortIds.includes(destId) || destId === originPortId)) {
      continue;
    }
    if (!destId) {
      if (tpl.category === 'medicale') {
        const medPorts = candidates.filter((id) => getPortById(id).hasMedicalCenter);
        destId = medPorts.length > 0 ? medPorts[(i + seedOffset) % medPorts.length] : 'port_de_paix';
        if (destId === originPortId) continue;
      } else {
        destId = candidates[(i * 3 + seedOffset) % candidates.length];
      }
    }

    const dest = getPortById(destId);
    const distNm = Math.max(2.5, getDistanceNm(origin, dest));
    const paxMin = tpl.passengers[0];
    const paxMax = tpl.passengers[1];
    const pax = paxMin + ((seedOffset + i) % Math.max(1, paxMax - paxMin + 1));

    const rewardHTG = Math.round((tpl.baseReward + distNm * 650) / 50) * 50;
    const rewardXP = Math.round(45 + distNm * 9 + (tpl.category === 'medicale' || tpl.category === 'secours' ? 35 : 0));

    let rescueCoords;
    if (tpl.category === 'secours') {
      rescueCoords = {
        x: (origin.x + dest.x) * 0.5 + ((seedOffset % 2 === 0 ? 1 : -1) * 95),
        y: (origin.y + dest.y) * 0.5 + 45,
      };
    }

    missions.push({
      id: `m_${originPortId}_${destId}_${tpl.category}_${seedOffset}`,
      category: tpl.category,
      title: tpl.title,
      description: tpl.description,
      originPortId,
      destinationPortId: destId,
      passengersCount: pax,
      cargoRequired: tpl.cargo,
      rewardHTG,
      rewardXP,
      rewardReputation: tpl.category === 'medicale' || tpl.category === 'secours' ? 6 : 3,
      estimatedMinutes: Math.max(1, Math.round((distNm / 10) * 3.2)),
      difficulty: tpl.category === 'longue_distance' ? 'expert' : diff,
      requiredEquipmentIds: tpl.requiredEq,
      timeLimitSec: tpl.category === 'medicale' ? Math.round(95 + distNm * 12) : undefined,
      rescueCoords,
    });
  }

  return missions.slice(0, 6);
}
