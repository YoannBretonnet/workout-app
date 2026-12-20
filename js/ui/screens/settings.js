// Paramètres : charges, repos, chronomètre, apparence, poids, données.

import { h, fmtDate, daysAgo } from '../dom.js';
import { segmented, stepper, toast, confirmSheet } from '../components.js';
import { exportAll, importAll, validateBackup, summarize } from '../../data/backup.js';
import { backButton } from './session.js';

export async function renderSettings(app) {
  const repo = app.repo;
  const s = repo.settings;
  const num = (key, label, opts = {}) =>
    stepper({
      label,
      value: s[key],
      step: opts.step ?? 1,
      min: opts.min ?? 0,
      unit: opts.unit ?? '',
      onChange: (v) => v != null && repo.setSetting(key, v),
    });
  const sw = (key, label) => {
    const input = h('input', { type: 'checkbox', checked: Boolean(s[key]), onchange: (e) => repo.setSetting(key, e.target.checked) });
    return h('label', { class: 'switch' }, h('span', null, label), input);
  };

  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  const lastExport = s.lastExportAt ? `${fmtDate(s.lastExportAt, { day: 'numeric', month: 'long', year: 'numeric' })} (${daysAgo(s.lastExportAt)})` : 'jamais';

  const exportData = async () => {
    const data = await exportAll(repo.db);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `workout-app-sauvegarde-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    await repo.setSetting('lastExportAt', Date.now());
    toast('Sauvegarde exportée');
    app.render();
  };

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', 'aria-label': 'Choisir une sauvegarde' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let obj;
    try {
      obj = JSON.parse(await file.text());
    } catch {
      toast('Fichier illisible');
      return;
    }
    const v = validateBackup(obj);
    if (!v.ok) {
      toast(v.errors[0]);
      return;
    }
    const sum = summarize(obj);
    const ok = await confirmSheet(
      'Restaurer la sauvegarde',
      `Sauvegarde du ${fmtDate(sum.exportedAt, { day: 'numeric', month: 'long', year: 'numeric' })} : ${sum.workouts} séances, ${sum.sets} séries, ${sum.photos} photos. Toutes les données actuelles seront remplacées.`,
      { confirm: 'Remplacer mes données', danger: true },
    );
    if (!ok) return;
    try {
      await importAll(repo.db, obj);
      await repo.reload();
      app.activeWorkout = await repo.currentWorkout();
      toast('Données restaurées');
      app.go('#/');
    } catch (e) {
      toast(`Restauration impossible : ${e.message}`);
    }
  });

  return h(
    'div',
    { class: 'stack' },
    h('header', { class: 'page-head' }, backButton(app, '#/', 'Accueil'), h('h1', null, 'Paramètres')),

    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Données'),
      h('p', { class: 'small' }, `Dernier export : ${lastExport}.`),
      h('p', { class: 'muted small' }, 'Tes données restent sur ce téléphone. Désinstaller l’application ou effacer les données du site les supprime : exporte régulièrement et garde le fichier ailleurs.'),
      persisted === false ? h('p', { class: 'warn small' }, 'Stockage non protégé : Android peut l’effacer en cas de manque d’espace. Installer l’application sur l’écran d’accueil aide à le protéger.') : null,
      persisted === true ? h('p', { class: 'muted small' }, 'Stockage protégé contre l’effacement automatique.') : null,
      h('button', { type: 'button', class: 'btn primary block', onclick: exportData }, 'Exporter toutes les données'),
      h('label', { class: 'btn secondary block' }, fileInput, 'Restaurer une sauvegarde'),
    ),

    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Charges'),
      num('barWeight', 'Poids de la barre', { step: 2.5, unit: 'kg' }),
      h('p', { class: 'label' }, 'Incréments par défaut'),
      num('incBarbellSide', 'Barre, par côté', { step: 0.25, unit: 'kg' }),
      num('incDumbbell', 'Haltères, par main', { step: 0.5, unit: 'kg' }),
      num('incMachine', 'Machines', { step: 0.5, unit: 'kg' }),
      num('incCable', 'Poulies', { step: 0.25, unit: 'kg' }),
      num('incBodyweight', 'Lest', { step: 0.5, unit: 'kg' }),
      h('p', { class: 'muted small' }, 'Chaque exercice peut avoir son propre incrément (fiche de l’exercice).'),
    ),

    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Repos par défaut'),
      num('restHeavy', 'Squat, RDL, développés, tractions, dips', { step: 15, unit: 's', min: 15 }),
      num('restCompound', 'Autres polyarticulaires', { step: 15, unit: 's', min: 15 }),
      num('restIsolation', 'Isolation', { step: 15, unit: 's', min: 15 }),
      num('restSkill', 'Figures techniques', { step: 15, unit: 's', min: 15 }),
      num('restBetweenExercises', 'Entre deux exercices (démarre seul)', { step: 15, unit: 's', min: 15 }),
    ),

    h('section', { class: 'card' }, h('h2', null, 'Chronomètre'), sw('timerSound', 'Signal sonore'), sw('timerVibrate', 'Vibration'), sw('wakeLock', 'Garder l’écran allumé pendant la séance'), h('p', { class: 'muted small' }, 'Écran verrouillé, Android peut bloquer le signal. Le temps affiché reste juste au retour.')),

    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Apparence'),
      segmented(
        [
          { value: 'auto', label: 'Auto' },
          { value: 'light', label: 'Clair' },
          { value: 'dark', label: 'Sombre' },
        ],
        s.theme,
        async (v) => {
          await repo.setSetting('theme', v);
          app.applyTheme();
        },
      ),
    ),

    h('section', { class: 'card' }, h('h2', null, 'Poids corporel'), num('startWeight', 'Poids de départ', { step: 0.5, unit: 'kg' }), num('targetWeight', 'Objectif', { step: 0.5, unit: 'kg' })),

    h('section', { class: 'card' }, h('h2', null, 'Bilan'), num('reviewWeeks', 'Intervalle entre deux bilans', { step: 1, unit: 'semaines', min: 4 })),

    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Période allégée'),
      s.deload?.active
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn secondary block',
              onclick: async () => {
                await repo.setSetting('deload', null);
                app.render();
              },
            },
            `Arrêter (${s.deload.remaining} séance(s) restante(s))`,
          )
        : h(
            'button',
            {
              type: 'button',
              class: 'btn secondary block',
              onclick: async () => {
                await repo.setSetting('deload', { active: true, remaining: 4, startedAt: Date.now() });
                toast('Période allégée lancée pour 4 séances');
                app.render();
              },
            },
            'Lancer une période allégée (4 séances)',
          ),
      h('p', { class: 'muted small' }, '40 % de séries en moins, 3 répétitions en réserve ou plus.'),
    ),
    h('p', { class: 'muted small center' }, `Version ${app.version}`),
  );
}
