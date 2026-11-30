# TÒTINAV — Wout Lanmè Zile latòti a

**Un jeu développé par ING. Worvensky-Wadson PIERRE**  
*Simulation maritime haïtienne 2D entre l’Île de la Tortue et la Grande Terre.*  
*« Chak vwayaj gen yon istwa, chak kapitèn gen yon misyon. »*

---

## Intégration du logo officiel TÒTINAV

Pour afficher votre logo officiel (PNG transparent recommandé, proportions libres conservées automatiquement) sur l’écran d’accueil, l’en-tête et les crédits, déposez simplement votre fichier à l’un des deux emplacements suivants :

- **`public/assets/images/logo-totinav.png`** *(recommandé — servi tel quel sur GitHub Pages et en PWA, voir `public/assets/images/README_LOGO.md`)*
- ou **`src/assets/images/logo-totinav.png`** *(inclus automatiquement dans le bundle Vite ; formats acceptés : `.png`, `.webp`, `.jpg`, `.jpeg`, `.svg`)*

Aucun logo provisoire n’est affiché si le fichier n’est pas encore déposé ; dès que le fichier est présent, le jeu l’affiche sans déformation sur mobile et ordinateur. Exécutez ensuite `npm run icons` pour régénérer automatiquement `favicon.ico`, les favicons PNG (`16×16`, `32×32`, `48×48`), l’icône Apple (`180×180`) et les icônes Android PWA (`192×192`, `512×512`, `maskable`) à partir de votre logo officiel.

---

## Présentation du jeu

**TÒTINAV** est un jeu vidéo indépendant 2D de simulation maritime, d’aventure, de commerce local et de gestion de flotte, consacré au patrimoine maritime de l’Île de la Tortue et du littoral Nord-Ouest / Nord d’Haïti.

Le joueur débute comme apprenti marin à **Basse-Terre** avec une **Petite Chaloupe Motorisée** et progresse à travers 7 rangs jusqu’au titre de **Maître navigateur de la Tortue**, en desservant 12 localités authentiques :

- **Île de la Tortue** : Basse-Terre, Cayonne, Mahé, La Vallée, Pointe-Maçon, Aux Figuiers.
- **Grande Terre** : Port-de-Paix, La Pointe, Saint-Louis-du-Nord, Anse-à-Foleur, Jean-Rabel, Cap-Haïtien.

*Note historique et culturelle :* Les ports et repères côtiers s’inspirent de la géographie réelle du Nord-Ouest et du Nord d’Haïti ; les personnages rencontrés sur les quais et les missions sont des reconstitutions ludiques distinctes des faits historiques documentés.

---

## Architecture technique

L’application est construite en **TypeScript / React / Vite / Tailwind CSS / HTML5 Canvas 2D / Web Audio API / LocalStorage / PWA (`vite-plugin-pwa`)**, sans backend obligatoire ni API payante :

- `src/game/data/` : Géographie côtière (`ports.ts`, récifs, bancs de sable, courants), 13 embarcations traditionnelles et modernes (`boats.ts`), 15 produits commerciaux HTG (`goods.ts`), 10 équipements de sécurité (`equipment.ts`), 7 rangs & médailles (`levels.ts`), générateur des 8 catégories de missions (`missions.ts`).
- `src/game/systems/` :
  - `CameraSystem.ts` : Caméra Mode A (**Nord fixe**) et Mode B (**Caméra suivant le bateau**), rotation fluide `Q/E`, réinitialisation `R`, séparation stricte entre orientation caméra et physique du monde.
  - `CompassSystem.ts` : Cap `0°–359°`, points cardinaux, relèvement et distance en milles nautiques.
  - `BoatPhysics.ts`, `MotorSystem.ts`, `SailingSystem.ts`, `WindPhysics.ts`, `WavePhysics.ts` : Propulsion différenciée moteur et voile, STW/SOG, inertie, gouvernail dépendant de la vitesse, dérive due au vent et aux courants, polaires de navigation et stabilité.
  - `WaveSystem.ts` : Grosses vagues mobiles (`DynamicWave`) avec détection d’impact de face ou de travers.
  - `WeatherSystem.ts` : Prévisions maritimes obligatoires avant départ à 4 niveaux (**FAVORABLE**, **VARIABLE**, **DÉFAVORABLE**, **DANGEREUX**), cohérentes avec l’évolution en mer (vent, rafales, direction et hauteur des vagues, courants sur la route, visibilité, tendance et adéquation du navire).
  - `SafetySystem.ts`, `EconomySystem.ts`, `ProgressionSystem.ts`, `WakeSystem.ts` : Check-list de préparation en 5 points, confirmation explicite en tempête, primes de prudence et de traversée sans accident.
  - `CollisionManager.ts` : Détection multi-points de la coque contre côtes, récifs visibles et immergés, bancs de sable et débris.
- `src/game/renderers/` : Rendu Canvas 2D détaillé des bateaux (coques, consoles, pare-brises, hors-bords, voiles animées, cargaisons, passagers, capitaine), océan dynamique et promenade portuaire animée avec PNJ.
- `src/game/storage/SaveManager.ts` : Sauvegarde locale versionnée (`totinav_save_v2`) avec sauvegarde de secours avant migration, gestion des données corrompues, export/import JSON et réinitialisation confirmée.

> **Important concernant LocalStorage :** La sauvegarde `LocalStorage` est propre au navigateur et à l’appareil utilisé. Pour transférer votre carrière entre plusieurs téléphones ou ordinateurs, utilisez la fonction **Exporter / Importer JSON** dans l’onglet *Paramètres & Sauvegarde*.

---

## Commandes de jeu

### Ordinateur
- `Flèche Haut` / `W` : Accélérer (ou border la voile)
- `Flèche Bas` / `S` : Ralentir / marche arrière
- `Flèche Gauche` / `Flèche Droite` : Gouverner à gauche / droite
- `Espace` : Freinage d’urgence / mise en panne
- `Q` / `E` : Pivoter la caméra à gauche / droite
- `R` : Réinitialiser l’orientation de la caméra
- `C` : Basculer entre **Nord fixe** et **Caméra suivant le bateau**
- `F` : Utiliser le kit de réparation d’urgence en mer

### Mobile & Tactile
- **Joystick virtuel** à gauche pour la barre et l’allure
- **Boutons tactiles** à droite pour accélérer, ralentir, pivoter la caméra, recentrer (`0°`), changer de mode caméra et abandonner volontairement

---

## Lancer le projet localement

```bash
npm install
npm run dev
```

Puis ouvrir `http://localhost:3000`.

### Exécuter les tests et vérifications

```bash
npm test
npm run lint
npm run build
```

---

## Hébergement sur GitHub Pages

Le projet utilise `base: './'` dans `vite.config.ts` : tous les scripts, styles, images et fichiers PWA fonctionnent automatiquement dans n'importe quel sous-dossier GitHub Pages (`https://<utilisateur>.github.io/<depot>/`).

**Méthode recommandée (automatique avec GitHub Actions) :**
1. Poussez ce dépôt sur GitHub (branche `main`). Le workflow `.github/workflows/deploy.yml` est déjà inclus.
2. Dans votre dépôt GitHub, ouvrez **Settings → Pages → Build and deployment → Source** et sélectionnez **GitHub Actions**.
3. À chaque push sur `main`, GitHub compile `npm run build` et publie automatiquement le contenu du dossier `dist/`.

> **Important :** Ne publiez pas la branche source brute (`Deploy from a branch -> main / (root)`) sans compilation : les navigateurs ne peuvent pas exécuter directement `src/main.tsx` (TypeScript/JSX), ce qui produirait une page blanche. Si vous déployez manuellement, exécutez `npm run build` puis publiez uniquement le contenu du dossier `dist/`.

## Installation sur Android (PWA)

1. Ouvrir l’URL du jeu dans **Google Chrome** sur votre téléphone Android (`https://wadorvechessman.github.io/TOTINAV/`).
2. Appuyer sur le bouton **Installer l’application** (ou **Installer sur Android**) affiché à l’accueil ou dans la barre supérieure, **ou** ouvrir le menu Chrome **`⋮`** en haut à droite puis choisir **« Installer l’application »** / **« Ajouter à l’écran d’accueil »**.
3. Confirmer l’ajout : l’icône **TÒTINAV** apparaît sur votre écran d’accueil Android.
4. Lancer le jeu depuis cette icône : **TÒTINAV** s’ouvre en mode application autonome sans barre de navigateur, reste jouable **hors ligne**, sauvegarde vos données localement et se met à jour automatiquement dès qu’une nouvelle version est publiée.
