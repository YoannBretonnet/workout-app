// Bibliothèque d'exercices : fiches, photos, réglages de progression, historique.

import { h, fmtDate, fmtRest, parseNum } from '../dom.js';
import { sheet, closeSheet, stepper, toast, photoSlots, chips, emptyState } from '../components.js';
import { formatLoad, formatLoadShort, LOAD_MODES } from '../../domain/loads.js';
import { restSecondsFor } from '../../domain/duration.js';
import { currentStage, zoneLabel } from '../../domain/progression.js';
import { MUSCLES } from '../../domain/volume.js';
import { backButton } from './session.js';

const CATEGORY = {
  heavy: 'Polyarticulaire lourd',
  compound: 'Polyarticulaire',
  isolation: 'Isolation',
  skill: 'Figure technique',
};

export async function renderLibrary(app) {
  const repo = app.repo;
  const list = h('ul', { class: 'lib-list' });
  const inProgram = new Set(repo.templates.flatMap((t) => t.items.map((i) => i.exerciseId)));
  const draw = (q = '') => {
    list.replaceChildren();
    const term = q.trim().toLowerCase();
    const items = repo.exerciseList().filter((e) => !term || e.name.toLowerCase().includes(term) || (e.muscles?.primary ?? []).some((m) => m.toLowerCase().includes(term)));
    if (!items.length) list.append(h('li', null, emptyState('Aucun exercice trouvé.')));
    for (const e of items) {
      list.append(
        h(
          'li',
          null,
          h(
            'a',
            { class: 'item-btn', href: `#/library/${e.id}` },
            h('span', { class: 'item-name' }, e.name),
            h('span', { class: 'muted small' }, `${(e.muscles?.primary ?? []).join(', ')}${inProgram.has(e.id) ? '' : e.substituteFor ? ' · remplaçant' : ' · hors programme'}`),
          ),
        ),
      );
    }
  };
  draw();
  return h(
    'div',
    { class: 'stack' },
    h('header', { class: 'page-head' }, h('div', null, h('p', { class: 'eyebrow' }, `${Object.keys(repo.exercises).length} exercices`), h('h1', null, 'Exercices'))),
    h('input', { class: 'input', type: 'search', placeholder: 'Rechercher un exercice ou un muscle', 'aria-label': 'Rechercher', oninput: (e) => draw(e.target.value) }),
    list,
    h('button', { type: 'button', class: 'btn secondary block', onclick: () => newExercise(app) }, '+ Nouvel exercice'),
  );
}

export async function renderExerciseDetail(app, params) {
  const repo = app.repo;
  const ex = repo.exercises[params.id];
  if (!ex) {
    app.go('#/library');
    return h('div');
  }
  const st = repo.state(ex.id);
  const history = await repo.history(ex.id);
  const stage = currentStage(ex, st);
  const rest = st.restOverride ?? restSecondsFor(ex, repo.settings);
  const loadable = ex.loadMode !== 'none';

  const settings = h(
    'section',
    { class: 'card' },
    h('h2', null, 'Réglages de progression'),
    h(
      'dl',
      { class: 'facts' },
      h('dt', null, 'Mode de charge'),
      h('dd', null, LOAD_MODES[ex.loadMode]?.label ?? ex.loadMode),
      loadable ? [h('dt', null, 'Incrément'), h('dd', null, `${String(repo.increment(ex)).replace('.', ',')} kg`)] : null,
      h('dt', null, 'Repos'),
      h('dd', null, fmtRest(rest)),
      loadable ? [h('dt', null, 'Charge de référence'), h('dd', null, formatLoad(ex.loadMode, st.manualLoad?.value ?? st.load, repo.settings))] : null,
      st.suspended ? [h('dt', null, 'Progression'), h('dd', { class: 'warn' }, 'Suspendue (douleur)')] : null,
    ),
    h('button', { type: 'button', class: 'btn secondary block', onclick: () => editSettings(app, ex) }, 'Modifier'),
  );

  const stages = ex.stages?.length
    ? h(
        'section',
        { class: 'card' },
        h('h2', null, 'Étapes de progression'),
        h(
          'ol',
          { class: 'stages' },
          ex.stages.map((s, i) =>
            h(
              'li',
              { class: i === stage.index ? 'current' : i < stage.index ? 'past' : '' },
              s.name,
              s.metric === 'hold' ? h('span', { class: 'muted small' }, ` · ${s.holdMin} à ${s.holdMax} s`) : s.repMin ? h('span', { class: 'muted small' }, ` · ${s.repMin} à ${s.repMax} rép.`) : null,
            ),
          ),
        ),
        h('p', { class: 'muted small' }, 'L’étape suivante est proposée quand l’objectif est atteint. Le passage reste ta décision.'),
      )
    : null;

  const hist = history.slice(-12).reverse();
  const histSection = h(
    'section',
    { class: 'card' },
    h('div', { class: 'row between' }, h('h2', null, 'Historique'), history.length ? h('a', { class: 'link-btn', href: `#/progress?ex=${ex.id}` }, 'Graphiques') : null),
    hist.length
      ? h(
          'ul',
          { class: 'history' },
          hist.map((o) =>
            h(
              'li',
              null,
              h('span', { class: 'muted small' }, fmtDate(o.date)),
              h('span', null, `${loadable && o.sets[0]?.load != null ? `${formatLoadShort(ex.loadMode, o.sets[0].load)} · ` : ''}${o.sets.map((s) => (s.seconds != null ? `${s.seconds} s` : s.reps)).join(', ')}`),
              h('span', { class: 'muted small' }, [o.rir != null ? `RIR ${o.rir === 4 ? '4+' : o.rir}` : null, o.pain ? 'douleur' : null, o.techniqueBad ? 'technique' : null, o.stageIndex != null && ex.stages ? `étape ${o.stageIndex + 1}` : null].filter(Boolean).join(' · ')),
            ),
          ),
        )
      : emptyState('Pas encore de performance enregistrée.'),
  );

  return h(
    'div',
    { class: 'stack' },
    h('header', { class: 'page-head' }, backButton(app, '#/library', 'Exercices')),
    h('h1', { class: 'ex-title' }, ex.name),
    h('p', { class: 'muted small' }, CATEGORY[ex.category] ?? ''),
    photoSlots(app, ex),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Muscles sollicités'),
      h('p', null, h('strong', null, 'Principaux : '), (ex.muscles?.primary ?? []).join(', ') || '·'),
      ex.muscles?.secondary?.length ? h('p', null, h('strong', null, 'Secondaires : '), ex.muscles.secondary.join(', ')) : null,
      ex.joints?.length ? h('p', { class: 'muted small' }, `Zones articulaires sollicitées : ${ex.joints.map(zoneLabel).join(', ')}`) : null,
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Exécution'),
      h('p', null, ex.execution || '·'),
      ex.errors?.length ? [h('h3', null, 'Erreurs courantes'), h('ul', null, ex.errors.map((e) => h('li', null, e)))] : null,
      ex.safety?.length ? [h('h3', null, 'Sécurité'), h('ul', null, ex.safety.map((e) => h('li', null, e)))] : null,
      ex.variants?.length ? [h('h3', null, 'Variantes'), h('ul', null, ex.variants.map((e) => h('li', null, e)))] : null,
      h('button', { type: 'button', class: 'link-btn', onclick: () => editTexts(app, ex) }, 'Modifier la fiche'),
    ),
    substitutesSection(repo, ex),
    stages,
    settings,
    histSection,
  );
}

function substitutesSection(repo, ex) {
  const subs = (ex.substitutes ?? []).map((id) => repo.exercises[id]).filter(Boolean);
  const of = (ex.substituteFor ?? []).map((id) => repo.exercises[id]).filter(Boolean);
  if (!subs.length && !of.length) return null;
  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Poste occupé'),
    subs.length ? h('p', null, 'Remplaçant : ', subs.map((s, i) => [i ? ', ' : '', h('a', { href: `#/library/${s.id}` }, s.name)])) : null,
    of.length ? h('p', null, 'Remplace : ', of.map((s, i) => [i ? ', ' : '', h('a', { href: `#/library/${s.id}` }, s.name)])) : null,
  );
}

function editSettings(app, ex) {
  const repo = app.repo;
  const st = { ...repo.state(ex.id) };
  const loadable = ex.loadMode !== 'none';
  let increment = repo.increment(ex);
  let rest = st.restOverride ?? restSecondsFor(ex, repo.settings);
  let manual = st.manualLoad?.value ?? null;
  sheet(
    `Réglages · ${ex.name}`,
    h(
      'div',
      { class: 'stack' },
      loadable ? stepper({ label: 'Incrément', unit: 'kg', value: increment, step: 0.25, min: 0, onChange: (v) => (increment = v) }) : null,
      stepper({ label: 'Repos', unit: 's', value: rest, step: 15, min: 15, onChange: (v) => (rest = v) }),
      loadable
        ? [
            stepper({
              label: 'Charge pour la prochaine séance',
              unit: ex.loadMode === 'barbell_side' ? 'kg par côté' : ex.loadMode === 'dumbbell_each' ? 'kg par haltère' : 'kg',
              value: manual,
              step: increment || 1,
              allowEmpty: true,
              onChange: (v) => (manual = v),
            }),
            h('p', { class: 'muted small' }, 'Corrige la recommandation automatique. Laisse vide pour la conserver.'),
          ]
        : null,
      st.suspended
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn ghost block',
              onclick: async () => {
                await repo.saveState({ ...st, suspended: false, suspendedAt: null });
                closeSheet();
                app.render();
              },
            },
            'Lever la suspension (plus de douleur)',
          )
        : null,
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block',
          onclick: async () => {
            const next = { ...st, increment, restOverride: rest };
            if (manual != null && manual !== (st.manualLoad?.value ?? null)) next.manualLoad = { value: manual, date: Date.now() };
            if (manual == null) next.manualLoad = null;
            await repo.saveState(next);
            closeSheet();
            toast('Réglages enregistrés');
            app.render();
          },
        },
        'Enregistrer',
      ),
    ),
  );
}

function editTexts(app, ex) {
  const area = (label, value) => h('label', { class: 'label' }, label, h('textarea', { class: 'input', rows: 4 }, value));
  const exec = area('Exécution', ex.execution ?? '');
  const errors = area('Erreurs courantes (une par ligne)', (ex.errors ?? []).join('\n'));
  const safety = area('Sécurité (une par ligne)', (ex.safety ?? []).join('\n'));
  const variants = area('Variantes (une par ligne)', (ex.variants ?? []).join('\n'));
  const lines = (el) =>
    el
      .querySelector('textarea')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  sheet(
    `Fiche · ${ex.name}`,
    h(
      'div',
      { class: 'stack' },
      exec,
      errors,
      safety,
      variants,
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block',
          onclick: async () => {
            await app.repo.saveExercise({ ...ex, execution: exec.querySelector('textarea').value.trim(), errors: lines(errors), safety: lines(safety), variants: lines(variants) });
            closeSheet();
            app.render();
          },
        },
        'Enregistrer',
      ),
    ),
  );
}

function newExercise(app) {
  const data = { name: '', category: 'isolation', loadMode: 'machine', primary: [], secondary: [], joints: [], unilateral: false };
  const name = h('input', { class: 'input', placeholder: 'Nom en anglais, ex. Leg Press', 'aria-label': 'Nom' });
  const select = (options, value, key) =>
    h(
      'select',
      { class: 'input', onchange: (e) => (data[key] = e.target.value) },
      Object.entries(options).map(([v, l]) => h('option', { value: v, selected: v === value }, typeof l === 'string' ? l : l.label)),
    );
  const muscleOpts = MUSCLES.map((m) => ({ value: m, label: m }));
  sheet(
    'Nouvel exercice',
    h(
      'div',
      { class: 'stack' },
      h('label', { class: 'label' }, 'Nom', name),
      h('label', { class: 'label' }, 'Type', select(CATEGORY, data.category, 'category')),
      h('label', { class: 'label' }, 'Charge', select(Object.fromEntries(Object.entries(LOAD_MODES).filter(([k]) => k !== 'barbell_total')), data.loadMode, 'loadMode')),
      h('p', { class: 'label' }, 'Muscles principaux'),
      chips(muscleOpts, [], (v) => (data.primary = v)),
      h('p', { class: 'label' }, 'Muscles secondaires'),
      chips(muscleOpts, [], (v) => (data.secondary = v)),
      h('p', { class: 'label' }, 'Zones articulaires sollicitées'),
      chips(['epaule', 'coude', 'poignet', 'genou', 'dos'].map((z) => ({ value: z, label: zoneLabel(z) })), [], (v) => (data.joints = v)),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => (data.unilateral = e.target.checked) }), 'Unilatéral (un côté puis l’autre)'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block',
          onclick: async () => {
            const n = name.value.trim();
            if (!n) {
              toast('Indique un nom');
              return;
            }
            let id = n
              .toLowerCase()
              .normalize('NFD')
              .replace(/[̀-ͯ]/g, '')
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '');
            if (app.repo.exercises[id]) id = `${id}-${Date.now().toString(36)}`;
            await app.repo.saveExercise({
              id,
              name: n,
              category: data.category,
              progression: 'load',
              loadMode: data.loadMode,
              metric: data.category === 'skill' ? 'hold' : 'reps',
              unilateral: data.unilateral,
              muscles: { primary: data.primary, secondary: data.secondary },
              joints: data.joints,
              execution: '',
              errors: [],
              safety: [],
              variants: [],
              custom: true,
            });
            closeSheet();
            app.go(`#/library/${id}`);
          },
        },
        'Créer',
      ),
    ),
  );
}

export { parseNum };
