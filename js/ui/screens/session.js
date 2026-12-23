// Avant la séance, séance en cours et écran d'exercice.

import { h, icon, fmtNum, fmtRest, fmtDate, fmtClock } from '../dom.js';
import { segmented, chips, stepper, sheet, closeSheet, confirmSheet, toast, photoSlots } from '../components.js';
import { assessReadiness, LEVEL_TEXT, readinessExplanation } from '../../domain/readiness.js';
import { deloadAssessment } from '../../domain/deload.js';
import { recommend, proposeExtraSet, proposeResume, zoneLabel, usesLoad, currentStage, MODE_LABELS } from '../../domain/progression.js';
import { formatLoad, formatLoadShort } from '../../domain/loads.js';
import { restSecondsFor, estimateDuration } from '../../domain/duration.js';
import { startRest, adjustRest, stopRest } from '../timer.js';
import { warmupPlan } from '../../domain/warmup.js';

const ZONES = ['epaule', 'coude', 'poignet', 'genou', 'dos', 'autre'].map((z) => ({ value: z, label: zoneLabel(z).replace(/^./, (c) => c.toUpperCase()) }));

const MODE_OPTIONS = {
  normal: 'Normale',
  moderate: 'Modérée',
  light: 'Allégée',
  deload: 'Période allégée',
  rest: 'Repos',
};

// ---------------------------------------------------------------- Avant la séance

export async function renderStart(app, params) {
  const repo = app.repo;
  const existing = await repo.currentWorkout();
  if (existing) {
    app.go('#/session');
    return h('div');
  }
  const template = repo.templates.find((t) => t.id === params.t) ?? repo.nextTemplate();
  const answers = { sleep: null, fatigue: null, pain: null, painZones: [], bodyweight: null };
  const body = h('div', { class: 'stack' });
  const result = h('div');

  const refresh = async () => {
    result.replaceChildren();
    const ready = answers.sleep && answers.fatigue && answers.pain != null && (!answers.pain || answers.painZones.length);
    if (!ready) return;
    const [histories, recent] = await Promise.all([repo.allHistories(), repo.doneWorkouts()]);
    const opts = { barWeight: repo.settings.barWeight, bodyweight: await repo.latestBodyweight() };
    const deload = deloadAssessment({ historiesByExercise: histories, exercisesById: repo.exercises, recentWorkouts: recent, opts });
    const templatesById = Object.fromEntries(repo.templates.map((t) => [t.id, t]));
    const r = assessReadiness(answers, { nextTemplate: template, recentWorkouts: recent, templatesById, persistentDecline: deload.persistentDecline });
    let recommended = r.level;
    const deloadActive = repo.settings.deload?.active;
    if (deloadActive && r.level !== 'rest') recommended = 'deload';
    let chosen = recommended;
    const modes = ['normal', 'moderate', 'light', ...(deloadActive ? ['deload'] : []), 'rest'];
    const startBtn = h('button', { type: 'button', class: 'btn primary block big' }, 'Commencer la séance');
    const updateBtn = () => {
      startBtn.textContent = chosen === 'rest' ? 'Noter le repos et revenir' : 'Commencer la séance';
    };
    startBtn.addEventListener('click', async () => {
      if (chosen === 'rest') {
        toast('Repos noté. La même séance t’attendra.');
        app.go('#/');
        return;
      }
      const w = await repo.startWorkout({
        templateId: template.id,
        readiness: { ...answers, painZones: answers.pain ? answers.painZones : [] },
        recommended,
        mode: chosen,
      });
      app.activeWorkout = w;
      app.go('#/session');
    });
    result.append(
      h(
        'section',
        { class: 'card reco' },
        h('p', { class: 'eyebrow' }, 'Recommandation'),
        h('h2', null, deloadActive && recommended === 'deload' ? 'Période allégée en cours' : LEVEL_TEXT[r.level].title),
        h('p', null, readinessExplanation(r)),
        h('p', { class: 'muted small' }, deloadActive && recommended === 'deload' ? `40 % de séries en moins, 3 répétitions en réserve ou plus. ${repo.settings.deload.remaining} séance(s) restante(s).` : LEVEL_TEXT[r.level].detail),
        answers.pain ? h('p', { class: 'warn small' }, `Douleur signalée (${answers.painZones.map(zoneLabel).join(', ')}) : la progression des exercices qui sollicitent cette zone est suspendue aujourd’hui. Évite ceux qui sont douloureux.`) : null,
        h('p', { class: 'label' }, 'Type de séance (modifiable)'),
        segmented(
          modes.map((m) => ({ value: m, label: MODE_OPTIONS[m], recommended: m === recommended })),
          chosen,
          (v) => {
            chosen = v;
            updateBtn();
          },
          { cls: 'wrap' },
        ),
      ),
      startBtn,
    );
    updateBtn();
    startBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const q = (label, opts, key) =>
    h(
      'div',
      { class: 'question' },
      h('p', { class: 'label' }, label),
      segmented(opts, answers[key], (v) => {
        answers[key] = v;
        if (key === 'pain') zonesWrap.hidden = !v;
        refresh();
      }),
    );

  const zonesWrap = h(
    'div',
    { class: 'question', hidden: true },
    h('p', { class: 'label' }, 'Où ?'),
    chips(ZONES, [], (v) => {
      answers.painZones = v;
      refresh();
    }),
  );

  body.append(
    h('header', { class: 'page-head' }, backButton(app, '#/'), h('div', null, h('p', { class: 'eyebrow' }, template.name), h('h1', null, 'Avant la séance'))),
    h('p', { class: 'muted' }, template.title),
    q('Qualité du sommeil', [{ value: 'good', label: 'Bonne' }, { value: 'ok', label: 'Moyenne' }, { value: 'bad', label: 'Mauvaise' }], 'sleep'),
    q('Niveau de fatigue', [{ value: 'low', label: 'Faible' }, { value: 'mid', label: 'Moyen' }, { value: 'high', label: 'Élevé' }], 'fatigue'),
    q('Douleurs', [{ value: false, label: 'Aucune' }, { value: true, label: 'Oui' }], 'pain'),
    zonesWrap,
    h(
      'div',
      { class: 'question inline' },
      h('label', { class: 'label', for: 'bw' }, 'Poids du jour (facultatif)'),
      h('input', {
        id: 'bw',
        class: 'input small-input',
        type: 'text',
        inputmode: 'decimal',
        placeholder: 'kg',
        onchange: (e) => {
          const v = Number(String(e.target.value).replace(',', '.'));
          answers.bodyweight = Number.isFinite(v) && v > 30 && v < 200 ? v : null;
        },
      }),
    ),
    result,
  );
  return body;
}

// ---------------------------------------------------------------- Séance en cours

async function loadContext(app) {
  const repo = app.repo;
  const w = await repo.currentWorkout();
  if (!w) return null;
  app.activeWorkout = w;
  const template = repo.templates.find((t) => t.id === w.templateId) ?? repo.templates[0];
  const sets = await repo.setsFor(w.id);
  return { w, template, sets };
}

// Exercice réellement fait pour un emplacement du programme (remplaçant éventuel).
function actualId(w, item) {
  return w.substitutions?.[item.exerciseId] ?? item.exerciseId;
}

function itemFor(template, exerciseId, w) {
  const item = template.items.find((i) => i.exerciseId === exerciseId || actualId(w, i) === exerciseId);
  if (!item) return { exerciseId, sets: 3, repMin: 8, repMax: 12 };
  return { ...item, exerciseId, originalId: item.exerciseId };
}

function recFor(app, w, item, history) {
  const repo = app.repo;
  const ex = repo.exercises[item.exerciseId];
  return recommend({
    exercise: ex,
    item,
    history,
    state: repo.state(ex.id),
    context: { mode: w.mode, painZones: w.readiness?.painZones ?? [], fatigue: w.readiness?.fatigue, increment: repo.increment(ex) },
  });
}

function targetSummary(rec, item) {
  if (item.practice) return `${item.practice.min} à ${item.practice.max} min de pratique`;
  const u = rec.metric === 'hold' ? ' s' : '';
  const same = rec.targets.every((t) => t === rec.targets[0]);
  return same ? `${rec.sets} × ${rec.targets[0]}${u}` : `${rec.sets} séries : ${rec.targets.map((t) => `${t}${u}`).join(' · ')}`;
}

export async function renderSession(app) {
  const ctx = await loadContext(app);
  if (!ctx) {
    app.go('#/');
    return h('div');
  }
  const { w, template, sets } = ctx;
  const repo = app.repo;
  const histories = await repo.allHistories({ excludeWorkoutId: w.id });
  const results = await Promise.all(template.items.map((i) => repo.result(w.id, actualId(w, i))));

  const cards = template.items.map((slot, idx) => {
    const item = itemFor(template, actualId(w, slot), w);
    const ex = repo.exercises[item.exerciseId];
    if (!ex) return null;
    const replaced = item.exerciseId !== slot.exerciseId ? repo.exercises[slot.exerciseId] : null;
    const rec = recFor(app, w, item, histories[ex.id] ?? []);
    const done = sets.filter((s) => s.exerciseId === ex.id && !s.warmup).length;
    const finished = results[idx]?.completed;
    const planned = rec.sets;
    const loadText = rec.loadMode !== 'none' ? formatLoad(rec.loadMode, rec.load, repo.settings) : null;
    const painToday = (w.readiness?.painZones ?? []).some((z) => (ex.joints ?? []).includes(z));
    return h(
      'a',
      { class: `ex-card${finished ? ' finished' : ''}`, href: `#/session/ex/${ex.id}` },
      h(
        'div',
        { class: 'ex-card-main' },
        h('p', { class: 'ex-name' }, ex.name),
        replaced ? h('p', { class: 'small ok' }, `Remplace ${replaced.name}`) : null,
        h('p', { class: 'muted small' }, [targetSummary(rec, item), loadText, rec.stageName].filter(Boolean).join(' · ')),
        painToday || rec.decision === 'suspended' ? h('p', { class: 'badge warn' }, 'Progression suspendue') : null,
        rec.decision === 'increase' ? h('p', { class: 'badge ok' }, 'Charge en hausse') : null,
        rec.decision === 'stage_ready' ? h('p', { class: 'badge ok' }, 'Étape suivante possible') : null,
      ),
      h('div', { class: 'ex-card-side' }, finished ? icon('check', 'icon ok') : h('span', { class: 'count' }, planned ? `${done}/${planned}` : `${done}`)),
    );
  });

  const finish = async () => {
    const all = await repo.setsFor(w.id);
    const work = all.filter((s) => !s.warmup);
    const exDone = new Set(work.map((s) => s.exerciseId)).size;
    const panel = h(
      'div',
      { class: 'stack' },
      h(
        'dl',
        { class: 'facts' },
        h('dt', null, 'Durée'),
        h('dd', null, fmtClock(Date.now() - w.startedAt)),
        h('dt', null, 'Exercices'),
        h('dd', null, `${exDone} sur ${template.items.length}`),
        h('dt', null, 'Séries de travail'),
        h('dd', null, String(work.length)),
      ),
      work.length
        ? null
        : h('p', { class: 'muted small' }, 'Aucune série enregistrée : la séance ne sera pas comptée et le cycle n’avancera pas.'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block big',
          onclick: async () => {
            closeSheet();
            const r = await repo.finishWorkout(w);
            app.activeWorkout = null;
            toast(r.counted ? 'Séance enregistrée' : 'Séance vide supprimée');
            app.go(r.counted && template.stretches?.length ? `#/stretch?t=${template.id}` : '#/');
          },
        },
        'Terminer la séance',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn danger-ghost block',
          onclick: async () => {
            closeSheet();
            if (await confirmSheet('Abandonner la séance', 'Toutes les séries de cette séance seront supprimées. Le cycle n’avancera pas.', { confirm: 'Abandonner', danger: true })) {
              await repo.deleteWorkout(w.id);
              app.activeWorkout = null;
              app.go('#/');
            }
          },
        },
        'Abandonner et tout supprimer',
      ),
    );
    sheet('Fin de séance', panel);
  };

  return h(
    'div',
    { class: 'stack session' },
    h(
      'header',
      { class: 'page-head session-head' },
      h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, `${template.name} · séance ${MODE_LABELS[w.mode] ?? w.mode}`), h('h1', null, template.title)),
      h('div', { class: 'elapsed' }, h('span', { class: 'muted small' }, 'Temps'), h('strong', { 'data-elapsed': '' }, fmtClock(Date.now() - w.startedAt))),
    ),
    h('p', { class: 'muted small' }, 'Choisis les exercices dans l’ordre que tu veux.'),
    h('div', { class: 'list' }, cards),
    h('button', { type: 'button', class: 'btn secondary block', onclick: finish }, 'Terminer la séance'),
    timerBar(app, w),
  );
}

function timerBar(app, w) {
  const bar = h(
    'div',
    { class: `timer-bar${w.timer ? '' : ' idle'}` },
    h('div', { class: 'timer-progress' }),
    h(
      'div',
      { class: 'timer-row' },
      h('button', { type: 'button', class: 'timer-btn', 'aria-label': 'Moins 15 secondes', onclick: () => adjustRest(app, w, -15) }, '−15'),
      h('div', { class: 'timer-center' }, h('span', { class: 'muted small' }, w.timer?.kind === 'transition' ? 'Avant l’exercice suivant' : 'Repos'), h('strong', { 'data-timer': '' }, w.timer ? (w.timer.endAt > Date.now() ? fmtClock(w.timer.endAt - Date.now() + 999) : 'Repos terminé') : '')),
      h('button', { type: 'button', class: 'timer-btn', 'aria-label': 'Plus 15 secondes', onclick: () => adjustRest(app, w, 15) }, '+15'),
      h(
        'button',
        {
          type: 'button',
          class: 'timer-btn stop',
          'aria-label': 'Arrêter le chrono',
          onclick: async () => {
            await stopRest(app, w);
            bar.classList.add('idle');
          },
        },
        icon('close'),
      ),
    ),
  );
  app.timerBarEl = bar;
  return bar;
}

// ---------------------------------------------------------------- Écran d'exercice

export async function renderExercise(app, params) {
  const ctx = await loadContext(app);
  if (!ctx) {
    app.go('#/');
    return h('div');
  }
  const { w, template, sets: allSets } = ctx;
  const repo = app.repo;
  const ex = repo.exercises[params.id];
  if (!ex) {
    app.go('#/session');
    return h('div');
  }
  const item = itemFor(template, ex.id, w);
  const original = item.originalId && item.originalId !== ex.id ? repo.exercises[item.originalId] : null;
  const st = repo.state(ex.id);
  const history = await repo.history(ex.id, { excludeWorkoutId: w.id });
  const rec = recFor(app, w, item, history);
  const sets = allSets.filter((s) => s.exerciseId === ex.id);
  const work = sets.filter((s) => !s.warmup);
  const warm = sets.filter((s) => s.warmup);
  const result = (await repo.result(w.id, ex.id)) ?? { workoutId: w.id, exerciseId: ex.id, rir: null, techniqueBad: false, pain: false, completed: false };
  const loadable = rec.loadMode !== 'none';
  const metric = rec.metric;
  const unit = metric === 'hold' ? 's' : 'rép.';
  const rest = st.restOverride ?? restSecondsFor(ex, repo.settings, item.rest);
  const stage = currentStage(ex, st);
  const last = history[history.length - 1];
  const rerender = () => app.render();

  // Valeurs préremplies.
  const lastWork = work[work.length - 1];
  const draft = {
    load: loadable ? (lastWork?.load ?? rec.load) : null,
    value: rec.targets[work.length] ?? rec.targets[rec.targets.length - 1] ?? rec.range.min,
  };
  if (lastWork && metric === 'reps' && rec.targets[work.length] == null) draft.value = lastWork.reps;

  const planned = rec.sets;
  const finishedSets = planned != null && work.length >= planned;

  // Bandeaux de décision.
  const banners = [];
  if (rec.decision === 'stage_ready') {
    banners.push(
      h(
        'div',
        { class: 'banner ok' },
        h('p', null, `Objectif atteint. Étape suivante : ${rec.nextStage.name}.`),
        h('p', { class: 'small' }, 'Confirme seulement si la technique est maîtrisée et sans douleur.'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            onclick: async () => {
              await repo.saveState({ ...st, stageIndex: rec.nextStage.index });
              await repo.addMilestone(ex.id, rec.nextStage.index, rec.nextStage.name);
              toast(`Étape franchie : ${rec.nextStage.name}`);
              rerender();
            },
          },
          'Je confirme, passer à l’étape suivante',
        ),
      ),
    );
  }
  if (proposeExtraSet(item, history, st)) {
    banners.push(
      h(
        'div',
        { class: 'banner' },
        h('p', null, `${item.sets + 1}e série possible : 4 séances sans douleur ni technique dégradée, avec au moins 1 répétition en réserve.`),
        h(
          'button',
          {
            type: 'button',
            class: 'btn secondary',
            onclick: async () => {
              await repo.saveState({ ...st, extraSets: (st.extraSets ?? 0) + 1 });
              rerender();
            },
          },
          'Ajouter la série',
        ),
      ),
    );
  }
  if (proposeResume(history, st)) {
    banners.push(
      h(
        'div',
        { class: 'banner' },
        h('p', null, 'Deux séances sans douleur sur cet exercice. Reprendre la progression ?'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn secondary',
            onclick: async () => {
              await repo.saveState({ ...st, suspended: false, suspendedAt: null });
              rerender();
            },
          },
          'Reprendre la progression',
        ),
      ),
    );
  }

  // Lignes de séries.
  const setRow = (s, i, isWarm) =>
    h(
      'li',
      { class: `set-row${isWarm ? ' warm' : ''}` },
      h('span', { class: 'set-n' }, isWarm ? 'É' : String(i + 1)),
      h('span', { class: 'set-load' }, loadable ? formatLoadShort(ex.loadMode, s.load) : ''),
      h('span', { class: 'set-val' }, s.seconds != null ? `${s.seconds} s` : `${s.reps} rép.`),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn small',
          'aria-label': 'Supprimer la série',
          onclick: async () => {
            if (await confirmSheet('Supprimer la série', 'Cette série sera retirée de la séance.', { confirm: 'Supprimer', danger: true })) {
              await repo.deleteSet(s.id);
              rerender();
            }
          },
        },
        icon('close'),
      ),
    );

  const addSet = async (warmup = false) => {
    if (loadable && draft.load == null) {
      toast('Indique la charge');
      return;
    }
    if (!draft.value || draft.value <= 0) {
      toast(metric === 'hold' ? 'Indique la durée du maintien' : 'Indique le nombre de répétitions');
      return;
    }
    await repo.addSet({
      workoutId: w.id,
      exerciseId: ex.id,
      load: loadable ? draft.load : null,
      reps: metric === 'reps' ? draft.value : null,
      seconds: metric === 'hold' ? draft.value : null,
      stageIndex: stage?.index ?? null,
      warmup,
    });
    // Repos lancé automatiquement après chaque série de travail, sauf la dernière prévue :
    // le repos entre exercices démarre ensuite au geste « Exercice terminé ».
    const isLast = planned != null && work.length + 1 >= planned;
    if (!warmup && !isLast) await startRest(app, w, rest, ex.id, 'sets');
    else if (!warmup && w.timer?.kind === 'sets') await stopRest(app, w);
    rerender();
  };

  const inputCard = h(
    'section',
    { class: 'card input-card' },
    h('p', { class: 'label' }, planned ? `Série ${Math.min(work.length + 1, planned)} sur ${planned}` : `Maintien ${work.length + 1}`),
    h(
      'div',
      { class: 'steppers' },
      loadable
        ? stepper({
            label: ex.loadMode === 'bodyweight' ? 'Lest (−assistance)' : 'Charge',
            unit: ex.loadMode === 'barbell_side' ? 'kg par côté' : ex.loadMode === 'dumbbell_each' ? 'kg par haltère' : 'kg',
            value: draft.load,
            step: repo.increment(ex) || 1,
            allowEmpty: true,
            onChange: (v) => {
              draft.load = v;
            },
          })
        : null,
      stepper({
        label: metric === 'hold' ? 'Durée' : 'Répétitions',
        unit: metric === 'hold' ? 's' : '',
        value: draft.value,
        step: 1,
        min: 0,
        onChange: (v) => {
          draft.value = v;
        },
      }),
    ),
    h('button', { type: 'button', class: 'btn primary block big', onclick: () => addSet(false) }, planned ? `Valider la série ${work.length + 1}` : 'Valider le maintien'),
  );

  // Fin d'exercice : RIR et signaux.
  const saveResult = async (patch) => {
    Object.assign(result, patch);
    await repo.saveResult(result);
  };
  const endPanel =
    work.length && (finishedSets || item.practice)
      ? h(
          'section',
          { class: 'card end-card' },
          ex.category !== 'skill'
            ? [
                h('p', { class: 'label' }, 'Répétitions en réserve sur la dernière série (RIR)'),
                segmented(
                  [0, 1, 2, 3, 4].map((v) => ({ value: v, label: v === 4 ? '4+' : String(v) })),
                  result.rir,
                  (v) => saveResult({ rir: v }),
                  { cls: 'rir' },
                ),
              ]
            : null,
          h(
            'div',
            { class: 'toggles' },
            toggle('Technique dégradée', result.techniqueBad, (v) => saveResult({ techniqueBad: v })),
            toggle('Douleur', result.pain, (v) => saveResult({ pain: v })),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary block',
              onclick: async () => {
                if (ex.category !== 'skill' && result.rir == null) {
                  toast('Indique le RIR de la dernière série');
                  return;
                }
                await saveResult({ completed: true });
                if (result.pain && !st.suspended) await repo.saveState({ ...st, suspended: true, suspendedAt: w.startedAt });
                await startRest(app, w, repo.settings.restBetweenExercises ?? 150, null, 'transition');
                app.go('#/session');
              },
            },
            'Exercice terminé',
          ),
        )
      : null;

  const extraToggle = finishedSets
    ? h('details', { class: 'more' }, h('summary', null, 'Ajouter une série supplémentaire'), inputCard)
    : inputCard;

  return h(
    'div',
    { class: 'stack exercise' },
    h(
      'header',
      { class: 'page-head' },
      backButton(app, '#/session', 'Séance'),
      h('div', { class: 'grow' }),
      h('div', { class: 'elapsed' }, h('span', { class: 'muted small' }, 'Temps'), h('strong', { 'data-elapsed': '' }, fmtClock(Date.now() - w.startedAt))),
    ),
    h('h1', { class: 'ex-title' }, ex.name),
    original ? h('p', { class: 'small ok' }, `Remplace ${original.name} (poste occupé)`) : null,
    substituteLink(app, w, ex, item, original, work.length + warm.length),
    stage ? stageLine(app, ex, st, stage) : null,
    h(
      'section',
      { class: `card reco decision-${rec.decision}` },
      loadable ? h('p', { class: 'big-load' }, formatLoad(rec.loadMode, rec.load, repo.settings)) : null,
      h('p', { class: 'objective' }, targetSummary(rec, item)),
      h('p', { class: 'muted small' }, `${rec.rirText} · repos ${fmtRest(rest)}`),
      h('p', { class: 'reason' }, rec.reason),
    ),
    banners,
    last ? h('p', { class: 'muted small last' }, lastText(ex, last, repo)) : h('p', { class: 'muted small last' }, 'Première fois.'),
    warmupCard(app, w, ex, rec, warm, stage, rerender),
    work.length ? h('ul', { class: 'sets' }, work.map((s, i) => setRow(s, i, false))) : null,
    endPanel ? [endPanel, extraToggle] : inputCard,
    photoSlots(app, ex),
    instructions(ex),
    timerBar(app, w),
  );
}

// Séries d'échauffement prévues : chacune se valide d'un geste, non comptée dans le volume.
function warmupCard(app, w, ex, rec, warm, stage, rerender) {
  const repo = app.repo;
  const plan = warmupPlan(ex, rec.load, { barWeight: repo.settings.barWeight, increment: repo.increment(ex) });
  if (!plan.length && !warm.length) return null;
  const rows = [];
  const n = Math.max(plan.length, warm.length);
  for (let i = 0; i < n; i++) {
    const done = warm[i];
    const p = plan[i];
    const load = done ? done.load : p.load;
    const reps = done ? done.reps : p.reps;
    const text = done?.note ?? p?.text;
    const loadText = text
      ? text
      : load == null
        ? p?.label ?? ''
        : ex.loadMode === 'bodyweight' && !load
          ? 'PDC'
          : formatLoadShort(ex.loadMode, load);
    rows.push(
      h(
        'li',
        { class: `set-row warm${done ? ' done' : ''}${text ? ' drill' : ''}` },
        h('span', { class: 'set-n' }, 'É'),
        h('span', { class: 'set-load' }, loadText),
        h('span', { class: 'set-val' }, text && reps === 1 ? '' : `${reps} rép.${p && !done && !text && load != null ? ` · ${p.label}` : ''}`),
        done
          ? h(
              'button',
              {
                type: 'button',
                class: 'icon-btn small',
                'aria-label': 'Retirer cet échauffement',
                onclick: async () => {
                  if (await confirmSheet('Retirer l’échauffement', 'Cette série d’échauffement sera retirée de la séance.', { confirm: 'Retirer', danger: true })) {
                    await repo.deleteSet(done.id);
                    rerender();
                  }
                },
              },
              h('span', { class: 'icon ok', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' }),
            )
          : h(
              'button',
              {
                type: 'button',
                class: 'icon-btn small check-btn',
                'aria-label': `Valider l’échauffement ${i + 1}`,
                onclick: async () => {
                  await repo.addSet({ workoutId: w.id, exerciseId: ex.id, load: ex.loadMode === 'none' ? null : p.load, reps: p.reps, seconds: null, stageIndex: stage?.index ?? null, warmup: true, note: p.text ?? null });
                  rerender();
                },
              },
              h('span', { class: 'icon', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' }),
            ),
      ),
    );
  }
  return h(
    'section',
    { class: 'warmup' },
    h('p', { class: 'label' }, plan.some((p) => p.text) ? 'Préparation, non comptée' : rec.load == null && rec.loadMode !== 'none' && ex.loadMode !== 'bodyweight' ? 'Échauffement, non compté (charge de travail encore inconnue)' : 'Échauffement, non compté'),
    h('ul', { class: 'sets' }, rows),
  );
}

// Poste occupé : choix d'un remplaçant pour cette séance.
function substituteLink(app, w, ex, item, original, setsLogged) {
  const repo = app.repo;
  const base = original ?? ex;
  const options = (base.substitutes ?? []).map((id) => repo.exercises[id]).filter(Boolean);
  if (original && !setsLogged) {
    return h(
      'button',
      {
        type: 'button',
        class: 'link-btn',
        onclick: async () => {
          w.substitutions = { ...(w.substitutions ?? {}) };
          delete w.substitutions[original.id];
          await repo.saveWorkout(w);
          app.go(`#/session/ex/${original.id}`);
        },
      },
      `Revenir à ${original.name}`,
    );
  }
  if (original || !options.length || setsLogged) return null;
  return h(
    'button',
    {
      type: 'button',
      class: 'link-btn',
      onclick: () =>
        sheet(
          'Poste occupé',
          h(
            'div',
            { class: 'stack' },
            h('p', { class: 'muted small' }, `Remplacer ${ex.name} pour cette séance. Le remplaçant a son propre historique ; ${ex.name} n’est pas pénalisé.`),
            options.map((o) =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn secondary block',
                  onclick: async () => {
                    w.substitutions = { ...(w.substitutions ?? {}), [ex.id]: o.id };
                    await repo.saveWorkout(w);
                    closeSheet();
                    app.go(`#/session/ex/${o.id}`);
                  },
                },
                o.name,
              ),
            ),
          ),
        ),
    },
    'Poste occupé ? Remplacer l’exercice',
  );
}

function stageLine(app, ex, st, stage) {
  const select = h(
    'select',
    {
      class: 'input',
      'aria-label': 'Étape',
      onchange: async (e) => {
        const idx = Number(e.target.value);
        if (idx > stage.index && !(await confirmSheet('Changer d’étape', `Passer à « ${ex.stages[idx].name} » ? Fais-le seulement si la technique est maîtrisée et sans douleur.`))) {
          e.target.value = String(stage.index);
          return;
        }
        await app.repo.saveState({ ...st, stageIndex: idx });
        if (idx > stage.index) await app.repo.addMilestone(ex.id, idx, ex.stages[idx].name);
        app.render();
      },
    },
    ex.stages.map((s, i) => h('option', { value: String(i), selected: i === stage.index }, `${i + 1}. ${s.name}`)),
  );
  return h('div', { class: 'stage-line' }, h('span', { class: 'label' }, 'Étape'), select);
}

function instructions(ex) {
  return h(
    'details',
    { class: 'card details' },
    h('summary', null, 'Consignes techniques'),
    h('p', null, ex.execution),
    ex.errors?.length ? [h('p', { class: 'label' }, 'Erreurs courantes'), h('ul', null, ex.errors.map((e) => h('li', null, e)))] : null,
    ex.safety?.length ? [h('p', { class: 'label' }, 'Sécurité'), h('ul', null, ex.safety.map((e) => h('li', null, e)))] : null,
  );
}

function lastText(ex, occ, repo) {
  const values = occ.sets.map((s) => (s.seconds != null ? `${s.seconds} s` : `${s.reps}`)).join(', ');
  const load = ex.loadMode !== 'none' && occ.sets[0]?.load != null ? `${formatLoadShort(ex.loadMode, occ.sets[0].load)} · ` : '';
  const rir = occ.rir != null ? ` · RIR ${occ.rir === 4 ? '4+' : occ.rir}` : '';
  return `Dernière fois (${fmtDate(occ.date)}) : ${load}${values}${rir}`;
}

function toggle(label, value, onChange) {
  const b = h('button', { type: 'button', class: `toggle${value ? ' on' : ''}`, 'aria-pressed': value ? 'true' : 'false' }, label);
  b.addEventListener('click', () => {
    const v = !b.classList.contains('on');
    b.classList.toggle('on', v);
    b.setAttribute('aria-pressed', v ? 'true' : 'false');
    onChange(v);
  });
  return b;
}

export function backButton(app, href, label = 'Retour') {
  return h('a', { class: 'back', href, 'aria-label': label }, icon('back'), h('span', null, label));
}

export { estimateDuration };
