import { DifficultyTier, MedalDef } from '../types';

export interface RankDef {
  level: number;
  title: string;
  titleHt: string;
  minXP: number;
  difficulty: DifficultyTier;
  difficultyLabel: string;
  unlockedPorts: string[];
}

export const RANKS: RankDef[] = [
  {
    level: 1,
    title: 'Apprenti marin',
    titleHt: 'Apranti maren',
    minXP: 0,
    difficulty: 'debutant',
    difficultyLabel: 'Débutant',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe'],
  },
  {
    level: 2,
    title: 'Capitaine débutant',
    titleHt: 'Kapitèn debutan',
    minXP: 180,
    difficulty: 'debutant',
    difficultyLabel: 'Débutant',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord'],
  },
  {
    level: 3,
    title: 'Capitaine commerçant',
    titleHt: 'Kapitèn komèsan',
    minXP: 480,
    difficulty: 'intermediaire',
    difficultyLabel: 'Intermédiaire',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord', 'aux_figuiers', 'anse_a_foleur', 'jean_rabel'],
  },
  {
    level: 4,
    title: 'Navigateur expérimenté',
    titleHt: 'Navigatè eksperimante',
    minXP: 950,
    difficulty: 'intermediaire',
    difficultyLabel: 'Intermédiaire',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord', 'aux_figuiers', 'anse_a_foleur', 'jean_rabel', 'cap_haitien'],
  },
  {
    level: 5,
    title: 'Capitaine de haute mer',
    titleHt: 'Kapitèn wo-lanmè',
    minXP: 1650,
    difficulty: 'avance',
    difficultyLabel: 'Avancé',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord', 'aux_figuiers', 'anse_a_foleur', 'jean_rabel', 'cap_haitien'],
  },
  {
    level: 6,
    title: 'Capitaine professionnel',
    titleHt: 'Kapitèn pwofesyonèl',
    minXP: 2600,
    difficulty: 'expert',
    difficultyLabel: 'Expert',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord', 'aux_figuiers', 'anse_a_foleur', 'jean_rabel', 'cap_haitien'],
  },
  {
    level: 7,
    title: 'Maître navigateur de la Tortue',
    titleHt: 'Mèt navigatè Latòti',
    minXP: 4000,
    difficulty: 'expert',
    difficultyLabel: 'Expert',
    unlockedPorts: ['basse_terre', 'cayonne', 'la_vallee', 'port_de_paix', 'la_pointe', 'mahe', 'pointe_macon', 'saint_louis_du_nord', 'aux_figuiers', 'anse_a_foleur', 'jean_rabel', 'cap_haitien'],
  },
];

export const MEDALS: MedalDef[] = [
  { id: 'premier_voyage', name: 'Premier voyage réussi', description: 'Accomplir votre première traversée maritime sans naufrage.', target: 1 },
  { id: 'cent_passagers', name: '100 passagers transportés', description: 'Assurer la traversée de 100 passagers en sécurité.', target: 100 },
  { id: 'dix_commerces', name: '10 voyages commerciaux rentables', description: 'Réaliser 10 opérations commerciales bénéficiaires.', target: 10 },
  { id: 'dix_sans_accident', name: '10 traversées sans accident', description: 'Enchaîner 10 traversées propres sans collision grave.', target: 10 },
  { id: 'meteo_difficile', name: 'Braveur de houle', description: 'Réussir une traversée par mer mauvaise ou tempête.', target: 1 },
  { id: 'secours_mer', name: 'Sauveteur du Canal', description: 'Porter assistance à une embarcation en détresse.', target: 1 },
  { id: 'maitre_voilier', name: 'Maîtrise du voilier', description: 'Terminer 5 voyages aux commandes du Voilier Traditionnel.', target: 5 },
  { id: 'excellence_securite', name: 'Excellence en sécurité', description: 'Posséder les 10 équipements de sécurité et maintenir une réputation >= 90.', target: 1 },
  { id: 'route_du_cap', name: 'Route du Cap-Haïtien', description: 'Relier avec succès le Nord-Ouest au Cap-Haïtien.', target: 1 },
];

export function getRankForXP(xp: number): RankDef {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (xp >= r.minXP) current = r;
  }
  return current;
}

export function getDifficultyForLevel(level: number): DifficultyTier {
  const r = RANKS.find((x) => x.level === level) ?? RANKS[0];
  return r.difficulty;
}
