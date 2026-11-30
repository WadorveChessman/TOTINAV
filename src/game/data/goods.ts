import { GoodItem } from '../types';

export const GOODS: GoodItem[] = [
  { id: 'riz', name: 'Riz', nameHt: 'Diri', category: 'alimentaire', weightKgPerUnit: 25, basePriceHTG: 1850, unitLabel: 'sac 25kg' },
  { id: 'farine', name: 'Farine', nameHt: 'Farin', category: 'alimentaire', weightKgPerUnit: 25, basePriceHTG: 1650, unitLabel: 'sac 25kg' },
  { id: 'sucre', name: 'Sucre', nameHt: 'Sik', category: 'alimentaire', weightKgPerUnit: 20, basePriceHTG: 1400, unitLabel: 'sac 20kg' },
  { id: 'huile', name: 'Huile végétale', nameHt: 'Lwil', category: 'alimentaire', weightKgPerUnit: 18, basePriceHTG: 2200, unitLabel: 'bidon' },
  { id: 'mais', name: 'Maïs moulu', nameHt: 'Mayi moulen', category: 'alimentaire', weightKgPerUnit: 20, basePriceHTG: 1100, unitLabel: 'sac 20kg' },
  { id: 'haricots', name: 'Haricots', nameHt: 'Pwa', category: 'alimentaire', weightKgPerUnit: 20, basePriceHTG: 1950, unitLabel: 'sac 20kg' },
  { id: 'poisson', name: 'Poisson frais', nameHt: 'Pwason fre', category: 'alimentaire', weightKgPerUnit: 15, basePriceHTG: 1500, unitLabel: 'glacière' },
  { id: 'charbon', name: 'Charbon de bois', nameHt: 'Chabon', category: 'materiaux', weightKgPerUnit: 30, basePriceHTG: 900, unitLabel: 'sac 30kg' },
  { id: 'vetements', name: 'Vêtements', nameHt: 'Rad', category: 'commerce', weightKgPerUnit: 12, basePriceHTG: 2400, unitLabel: 'ballot' },
  { id: 'chaussures', name: 'Chaussures', nameHt: 'Soulye', category: 'commerce', weightKgPerUnit: 14, basePriceHTG: 2750, unitLabel: 'caisse' },
  { id: 'bois', name: 'Bois de charpente', nameHt: 'Bwa konstriksyon', category: 'materiaux', weightKgPerUnit: 40, basePriceHTG: 2100, unitLabel: 'fagot' },
  { id: 'ciment', name: 'Ciment', nameHt: 'Siman', category: 'materiaux', weightKgPerUnit: 42, basePriceHTG: 1350, unitLabel: 'sac 42kg' },
  { id: 'materiel_scolaire', name: 'Matériel scolaire', nameHt: 'Founiti lekòl', category: 'commerce', weightKgPerUnit: 10, basePriceHTG: 2600, unitLabel: 'carton' },
  { id: 'pieces_mecaniques', name: 'Pièces mécaniques', nameHt: 'Pyès mekanik', category: 'equipement', weightKgPerUnit: 18, basePriceHTG: 3900, unitLabel: 'caisse' },
  { id: 'equipements_maritimes', name: 'Équipements maritimes', nameHt: 'Ekipman lanmè', category: 'equipement', weightKgPerUnit: 16, basePriceHTG: 4200, unitLabel: 'lot' },
];

export function getGoodById(id: string): GoodItem {
  return GOODS.find((g) => g.id === id) ?? GOODS[0];
}
