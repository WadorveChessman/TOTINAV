import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Compass,
  Download,
  RotateCcw,
  Shield,
  Upload,
  Volume2,
} from 'lucide-react';
import captainPortraitImg from '../assets/images/totinav_captain_portrait_1796057775398.jpg';
import { getBoatSpec } from '../game/data/boats';
import { getRankForXP, MEDALS, RANKS } from '../game/data/levels';
import { getPortById } from '../game/data/ports';
import { exportSaveJSON } from '../game/storage/SaveManager';
import { CameraMode, Language, PlayerSaveData } from '../game/types';
import { OfficialLogo } from './OfficialLogo';

export const CareerAndMedalsView: React.FC<{ save: PlayerSaveData }> = ({ save }) => {
  const currentRank = getRankForXP(save.xp);
  const nextRank = RANKS.find((r) => r.level === currentRank.level + 1);
  const xpProgress = nextRank
    ? Math.min(100, Math.round(((save.xp - currentRank.minXP) / (nextRank.minXP - currentRank.minXP)) * 100))
    : 100;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Carrière, Rangs & Médailles</h2>
        <p className="mt-1 text-sm text-slate-400">
          Chaque rang augmente les exigences maritimes et ouvre de nouvelles liaisons sur la côte Nord.
        </p>
      </div>

      {/* Rank Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={captainPortraitImg}
              alt="Portrait du capitaine"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-xl object-cover border border-amber-500/40"
            />
            <div>
              <div className="text-xs text-amber-400 font-semibold">
                Niveau {currentRank.level} · Difficulté {currentRank.difficultyLabel}
              </div>
              <h3 className="text-xl font-bold text-white">{save.captainName}</h3>
              <div className="text-sm text-slate-300">{currentRank.title}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center font-mono tabular-nums">
            <div>
              <div className="text-xs font-sans text-slate-400">XP</div>
              <div className="text-lg font-bold text-cyan-300">{save.xp}</div>
            </div>
            <div>
              <div className="text-xs font-sans text-slate-400">Réputation</div>
              <div className="text-lg font-bold text-emerald-400">{save.reputation}/100</div>
            </div>
            <div>
              <div className="text-xs font-sans text-slate-400">Traversées</div>
              <div className="text-lg font-bold text-amber-400">{save.stats.voyagesCompleted}</div>
            </div>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs text-slate-400 mb-1.5">
            <span>Progression vers le prochain rang</span>
            <span className="font-mono tabular-nums">
              {nextRank ? `${save.xp} / ${nextRank.minXP} XP (${nextRank.title})` : 'Rang maximal atteint'}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-amber-500 transition-all" style={{ width: `${xpProgress}%` }} />
          </div>
        </div>
      </div>

      {/* Career Ladder */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {RANKS.map((r) => {
          const achieved = save.level >= r.level;
          return (
            <div
              key={r.level}
              className={`rounded-xl border p-3.5 ${
                achieved ? 'border-amber-500/40 bg-slate-900' : 'border-slate-800/80 bg-slate-950/60 opacity-65'
              }`}
            >
              <div className="text-xs font-mono text-amber-400">Niveau {r.level} · {r.minXP} XP</div>
              <div className="mt-1 font-bold text-sm text-white">{r.title}</div>
              <div className="mt-1 text-xs text-slate-400">
                {r.difficultyLabel} · {r.unlockedPorts.length} ports
              </div>
            </div>
          );
        })}
      </div>

      {/* Medals */}
      <div className="space-y-3">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-400" />
          Médailles maritimes ({save.unlockedMedalIds.length}/{MEDALS.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {MEDALS.map((m) => {
            const unlocked = save.unlockedMedalIds.includes(m.id);
            return (
              <div
                key={m.id}
                className={`rounded-xl border p-4 ${
                  unlocked ? 'border-emerald-500/40 bg-slate-900' : 'border-slate-800 bg-slate-950/60 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-white">{m.name}</span>
                  {unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{m.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const HistoryView: React.FC<{ save: PlayerSaveData }> = ({ save }) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Journal de bord & Historique des accidents</h2>
        <p className="mt-1 text-sm text-slate-400">
          Analysez vos traversées et vos incidents passés pour perfectionner vos décisions en mer.
        </p>
      </div>

      {/* Accident History */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400" />
          Registre des accidents & échecs ({save.accidentHistory.length})
        </h3>
        {save.accidentHistory.length === 0 ? (
          <p className="text-sm text-slate-400">Aucun accident enregistré pour le moment. Continuez à naviguer avec prudence.</p>
        ) : (
          <div className="space-y-2.5">
            {save.accidentHistory.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-slate-950/70 p-3.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-rose-300">
                    {acc.cause.replace('_', ' ')} · {getPortById(acc.originPortId).name} →{' '}
                    {getPortById(acc.destinationPortId).name}
                  </div>
                  <div className="mt-0.5 text-slate-400">
                    {new Date(acc.dateISO).toLocaleDateString('fr-FR')} · {getBoatSpec(acc.boatId).name} · {acc.weatherSummary}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-right text-slate-300">
                  <div>-{acc.financialLossHTG.toLocaleString()} HTG</div>
                  <div className="text-rose-400">-{acc.reputationLost} Rép. · {acc.hullDamagePct}% dégâts</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Voyage Log */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Compass className="w-4 h-4 text-cyan-400" />
          Historique des voyages ({save.voyageHistory.length})
        </h3>
        {save.voyageHistory.length === 0 ? (
          <p className="text-sm text-slate-400">Aucune traversée enregistrée pour l’instant.</p>
        ) : (
          <div className="divide-y divide-slate-800">
            {save.voyageHistory.slice(0, 20).map((v) => (
              <div key={v.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-white">
                    {getPortById(v.originPortId).name} → {getPortById(v.destinationPortId).name}{' '}
                    <span className={v.success ? 'text-emerald-400' : 'text-rose-400'}>
                      ({v.success ? 'Réussi' : v.cause ?? 'Échec'})
                    </span>
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    {v.missionTitle ?? 'Traversée libre'} · {getBoatSpec(v.boatId).name} · {v.weatherSummary}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-right">
                  <div className="text-amber-300">+{v.earningsHTG.toLocaleString()} HTG</div>
                  <div className="text-slate-400">
                    {v.distanceNm.toFixed(1)} NM · +{v.xpGained} XP
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface SettingsSaveProps {
  save: PlayerSaveData;
  onUpdateSettings: (partial: Partial<PlayerSaveData['settings']>) => void;
  onChangeLanguage: (lang: Language) => void;
  onImportJson: (jsonText: string) => { ok: boolean; error?: string };
  onResetCareer: () => void;
}

export const SettingsAndSaveView: React.FC<SettingsSaveProps> = ({
  save,
  onUpdateSettings,
  onChangeLanguage,
  onImportJson,
  onResetCareer,
}) => {
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleDownloadJson = () => {
    const data = exportSaveJSON(save);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `totinav_${save.captainName.toLowerCase().replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Sauvegarde JSON exportée avec succès.');
  };

  const handleImport = () => {
    const res = onImportJson(importText);
    if (res.ok) {
      setFeedback('Sauvegarde restaurée avec succès.');
      setImportText('');
    } else {
      setFeedback(res.error ?? 'Importation refusée.');
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (res.ok) {
        setFeedback(`Sauvegarde « ${file.name} » restaurée avec succès.`);
        setImportText('');
      } else {
        setFeedback(res.error ?? 'Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Paramètres & Sauvegarde locale</h2>
        <p className="mt-1 text-sm text-slate-400">
          TÒTINAV sauvegarde automatiquement votre progression dans LocalStorage (propre à ce navigateur et appareil).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Audio & Controls */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-amber-400" />
            Audio, Langue & Commandes
          </h3>

          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Langue de l’interface</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onChangeLanguage('fr')}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                    save.language === 'fr' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  Français
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('ht')}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                    save.language === 'ht' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  Kreyòl Ayisyen
                </button>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Volume musique caribéenne</span>
                <span className="font-mono">{Math.round(save.settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={save.settings.musicVolume}
                onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Volume effets maritimes (vagues, moteur, alertes)</span>
                <span className="font-mono">{Math.round(save.settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={save.settings.sfxVolume}
                onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-300">Couper tout le son</span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ muted: !save.settings.muted })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  save.settings.muted ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {save.settings.muted ? 'Muet activé' : 'Son activé'}
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Mode caméra par défaut</label>
              <select
                value={save.settings.preferredCameraMode}
                onChange={(e) => onUpdateSettings({ preferredCameraMode: e.target.value as CameraMode })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="FIXED_NORTH">Mode A — Nord fixe</option>
                <option value="FOLLOW_BOAT">Mode B — Caméra suivant le bateau</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Contrôles tactiles à l’écran</label>
              <select
                value={save.settings.showTouchControls}
                onChange={(e) =>
                  onUpdateSettings({ showTouchControls: e.target.value as 'auto' | 'always' | 'off' })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="auto">Automatique (mobile & tactile)</option>
                <option value="always">Toujours affichés</option>
                <option value="off">Masqués (clavier seul)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Save Export / Import / Reset */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-400" />
            Sauvegarde & Restauration (JSON)
          </h3>

          <p className="text-xs text-slate-400 leading-relaxed">
            Exportez votre sauvegarde pour la transférer sur un autre téléphone ou conserver une copie de sécurité.
          </p>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 py-2.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Download className="w-4 h-4" />
            Exporter la sauvegarde (.json)
          </button>

          <div className="space-y-2.5">
            <label className="block w-full cursor-pointer rounded-xl border border-emerald-500/40 bg-emerald-950/30 py-2.5 px-3 text-center text-xs font-semibold text-emerald-300 hover:bg-emerald-900/40 transition-colors">
              <Upload className="inline w-4 h-4 mr-1.5 -mt-0.5" />
              Restaurer depuis un fichier .json
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileImport}
                className="sr-only"
              />
            </label>
            <label className="block text-xs text-slate-400">Ou coller une sauvegarde JSON</label>
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Collez ici le contenu JSON exporté..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200"
            />
            <button
              type="button"
              disabled={!importText.trim()}
              onClick={handleImport}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40 transition-colors"
            >
              <Upload className="w-4 h-4" />
              Restaurer depuis le texte collé
            </button>
          </div>

          {feedback && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-300">
              {feedback}
            </div>
          )}

          <div className="pt-3 border-t border-slate-800">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-rose-400 hover:text-rose-300"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Réinitialiser toute la carrière
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3">
                <span className="text-xs text-rose-200">Effacer définitivement cette carrière ?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-200"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetCareer();
                    }}
                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Confirmer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const CreditsView: React.FC<{ version?: string }> = ({ version = '2.4.0' }) => {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/95 p-6 sm:p-8 space-y-5 shadow-2xl animate-totinav-in">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <OfficialLogo size="md" />
          <div>
            <div className="text-xs font-semibold text-amber-400">Wout Lanmè Tòti a</div>
            <h2 className="mt-1 text-3xl font-bold text-white">TÒTINAV</h2>
            <p className="mt-1 text-sm text-slate-300 italic">
              « Chak vwayaj gen yon istwa, chak kapitèn gen yon misyon. »
            </p>
          </div>
        </div>
        <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs text-cyan-300">
          v{version}
        </span>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-slate-950/75 p-5 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">À propos · Créateur</div>
        <div className="text-sm text-slate-300">Un jeu développé par</div>
        <div className="text-lg font-bold text-amber-300">ING. Worvensky-Wadson PIERRE</div>
        <p className="text-sm text-slate-300 leading-relaxed">
          Simulation maritime haïtienne 2D inspirée du patrimoine maritime de l’Île de la Tortue, des voiliers et chaloupes du Nord-Ouest et du Nord d’Haïti. Conçue pour fonctionner sur ordinateur, téléphone Android et iOS, y compris hors ligne.
        </p>
      </div>

      <div className="space-y-2 text-xs text-slate-400 leading-relaxed">
        <p>
          <strong>Note géographique & culturelle :</strong> Les localités côtières représentées (Basse-Terre, Cayonne, Mahé, La Vallée, Pointe-Maçon, Aux Figuiers, Port-de-Paix, La Pointe, Saint-Louis-du-Nord, Anse-à-Foleur, Jean-Rabel et Cap-Haïtien) s’inspirent de la géographie réelle du Nord-Ouest et du Nord d’Haïti. Les personnages rencontrés sur les quais et les missions sont des reconstitutions ludiques dédiées à la culture des marins, pêcheurs et commerçantes de la région.
        </p>
      </div>
    </div>
  );
};
