// Progression et historique : graphiques par exercice, records, figures, corps, volume.

import { h, fmtNum, fmtDate, parseNum } from '../dom.js';
import { segmented, lineChart, barList, emptyState, sheet, closeSheet, toast } from '../components.js';
import { formatLoadShort, effectiveLoad } from '../../domain/loads.js';
import { muscleVolume } from '../../domain/volume.js';

const DAY = 86400000;

export async function renderProgress(app, params) {
  const tab = params.tab ?? 'exercises';
  const content = h('div', { class: 'stack' });
  const tabs = segmented(
    [
      { value: 'exercises', label: 'Exercices' },
      { value: 'records', label: 'Records' },
      { value: 'body', label: 'Régularité' },
      { value: 'volume', label: 'Volume' },
    ],
    tab,
    (v) => app.go(`#/progress?tab=${v}`),
    { cls: 'tabs' },
  );
  const views = { exercises: exercisesView, records: recordsView, body: bodyView, volume: volumeView };
  content.append(await views[tab](app, params));
  return h(
    'div',
    { class: 'stack' },
    h(
      'header',
      { class: 'page-head' },
      h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, 'Historique'), h('h1', null, 'Progrès')),
      h('a', { class: 'btn ghost', href: '#/review' }, 'Bilan'),
    ),
    tabs,
    content,
  );
}

async function exercisesView(app, params) {
  const repo = app.repo;
  const histories = await repo.allHistories();
  const ids = Object.keys(histories).filter((id) => repo.exercises[id]);
  if (!ids.length) return emptyState('Les graphiques apparaîtront après ta première séance.');
  ids.sort((a, b) => repo.exercises[a].name.localeCompare(repo.exercises[b].name));
  const selected = params.ex && histories[params.ex] ? params.ex : ids[0];
  const ex = repo.exercises[selected];
  const hist = histories[selected];
  const select = h(
    'select',
    { class: 'input', 'aria-label': 'Exercice', onchange: (e) => app.go(`#/progress?tab=exercises&ex=${e.target.value}`) },
    ids.map((id) => h('option', { value: id, selected: id === selected }, repo.exercises[id].name)),
  );
  const isHold = hist.some((o) => o.sets.some((s) => s.seconds != null));
  const loadPts = hist.filter((o) => o.sets.some((s) => s.load != null)).map((o) => ({ x: o.date, y: Math.max(...o.sets.map((s) => s.load ?? -Infinity)) }));
  const repPts = hist.map((o) => ({ x: o.date, y: isHold ? Math.max(...o.sets.map((s) => s.seconds ?? 0)) : o.sets.reduce((a, s) => a + (s.reps ?? 0), 0) }));
  const unit = ex.loadMode === 'barbell_side' ? 'kg par côté' : ex.loadMode === 'dumbbell_each' ? 'kg par haltère' : ex.loadMode === 'bodyweight' ? 'kg de lest' : 'kg';
  return h(
    'div',
    { class: 'stack' },
    select,
    ex.loadMode !== 'none' && loadPts.length
      ? h('section', { class: 'card' }, h('h2', null, `Charge (${unit})`), lineChart(loadPts, { label: `Charge ${ex.name}` }))
      : null,
    h('section', { class: 'card' }, h('h2', null, isHold ? 'Meilleur maintien (s)' : 'Répétitions totales par séance'), lineChart(repPts, { label: `${isHold ? 'Maintien' : 'Répétitions'} ${ex.name}` })),
    h('a', { class: 'link-btn', href: `#/library/${ex.id}` }, 'Voir la fiche et l’historique détaillé'),
  );
}

async function recordsView(app) {
  const repo = app.repo;
  const histories = await repo.allHistories();
  const bw = await repo.latestBodyweight();
  const rows = [];
  for (const [id, hist] of Object.entries(histories)) {
    const ex = repo.exercises[id];
    if (!ex) continue;
    let best = null;
    for (const o of hist) {
      for (const s of o.sets) {
        if (s.seconds != null) {
          if (!best || s.seconds > best.score) best = { score: s.seconds, text: `${s.seconds} s`, date: o.date };
        } else if (s.reps != null) {
          const score = ex.loadMode === 'none' ? s.reps : effectiveLoad(ex.loadMode, s.load, { barWeight: repo.settings.barWeight, bodyweight: bw }) * (1 + s.reps / 30);
          if (!best || score > best.score) best = { score, text: `${ex.loadMode !== 'none' ? `${formatLoadShort(ex.loadMode, s.load)} × ` : ''}${s.reps} rép.`, date: o.date };
        }
      }
    }
    if (best) rows.push({ ex, best });
  }
  rows.sort((a, b) => a.ex.name.localeCompare(b.ex.name));

  const milestones = await repo.milestones();
  const skills = Object.values(repo.exercises).filter((e) => e.stages?.length);

  return h(
    'div',
    { class: 'stack' },
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Records personnels'),
      h('p', { class: 'muted small' }, 'Meilleure série estimée (charge et répétitions) ou meilleur maintien.'),
      rows.length
        ? h(
            'ul',
            { class: 'history' },
            rows.map((r) => h('li', null, h('span', null, r.ex.name), h('strong', null, r.best.text), h('span', { class: 'muted small' }, fmtDate(r.best.date)))),
          )
        : emptyState('Pas encore de record.'),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Calisthenics : étapes actuelles'),
      h(
        'ul',
        { class: 'history' },
        skills.map((e) => {
          const i = repo.state(e.id).stageIndex ?? e.defaultStage ?? 0;
          return h('li', null, h('span', null, e.name), h('span', { class: 'small' }, `${i + 1}/${e.stages.length} · ${e.stages[i]?.name ?? ''}`));
        }),
      ),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Étapes franchies'),
      milestones.length
        ? h(
            'ul',
            { class: 'history' },
            [...milestones].reverse().map((m) => h('li', null, h('span', { class: 'muted small' }, fmtDate(m.date)), h('span', null, `${repo.exercises[m.exerciseId]?.name ?? m.exerciseId} : ${m.stageName}`))),
          )
        : emptyState('Aucune étape franchie pour l’instant.'),
    ),
  );
}

async function bodyView(app) {
  const repo = app.repo;
  const weights = await repo.bodyweights();
  const done = await repo.doneWorkouts();

  // Régularité : séances par semaine sur 12 semaines.
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weeks = [];
  for (let i = 11; i >= 0; i--) {
    const start = monday.getTime() - i * 7 * DAY;
    const count = done.filter((w) => w.startedAt >= start && w.startedAt < start + 7 * DAY).length;
    weeks.push({ label: fmtDate(start), value: count, text: String(count) });
  }

  // Récupération déclarée : 0 (mauvaise) à 4 (bonne).
  const S = { good: 2, ok: 1, bad: 0 };
  const F = { low: 2, mid: 1, high: 0 };
  const rec = [...done]
    .reverse()
    .filter((w) => w.readiness?.sleep)
    .slice(-30)
    .map((w) => ({ x: w.startedAt, y: (S[w.readiness.sleep] ?? 1) + (F[w.readiness.fatigue] ?? 1) }));

  const addWeight = () => {
    const input = h('input', { class: 'input', inputmode: 'decimal', placeholder: 'kg', 'aria-label': 'Poids' });
    sheet(
      'Nouvelle pesée',
      h(
        'div',
        { class: 'stack' },
        input,
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary block',
            onclick: async () => {
              const v = parseNum(input.value);
              if (!v || v < 30 || v > 200) {
                toast('Poids invalide');
                return;
              }
              await repo.addBodyweight(v);
              closeSheet();
              app.render();
            },
          },
          'Enregistrer',
        ),
      ),
    );
  };

  return h(
    'div',
    { class: 'stack' },
    h('section', { class: 'card' }, h('h2', null, 'Séances par semaine'), barList(weeks, { max: Math.max(4, ...weeks.map((w) => w.value)) })),
    h(
      'section',
      { class: 'card' },
      h('div', { class: 'row between' }, h('h2', null, 'Poids corporel'), h('button', { type: 'button', class: 'link-btn', onclick: addWeight }, '+ Pesée')),
      h('p', { class: 'muted small' }, `Départ ${fmtNum(repo.settings.startWeight)} kg · objectif ${fmtNum(repo.settings.targetWeight)} kg${weights.length ? ` · actuel ${fmtNum(weights[weights.length - 1].kg)} kg` : ''}`),
      lineChart(
        weights.map((w) => ({ x: w.date, y: w.kg })),
        { target: repo.settings.targetWeight, label: 'Poids corporel' },
      ),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Récupération déclarée'),
      h('p', { class: 'muted small' }, 'Sommeil + fatigue avant chaque séance, de 0 (mauvaise) à 4 (bonne).'),
      lineChart(rec, { label: 'Récupération', yFormat: (v) => fmtNum(v, 0) }),
    ),
  );
}

async function volumeView(app, params) {
  const repo = app.repo;
  const period = params.period ?? '7';
  const days = Number(period);
  const done = await repo.doneWorkouts();
  const since = Date.now() - days * DAY;
  const ids = new Set(done.filter((w) => w.startedAt >= since).map((w) => w.id));
  const sets = (await repo.allSets()).filter((s) => ids.has(s.workoutId));
  const vol = muscleVolume(sets, repo.exercises);
  const factor = days === 7 ? 1 : 7 / days;
  const items = Object.entries(vol)
    .map(([m, v]) => ({ label: m, value: v.direct * factor, value2: v.indirect * factor, text: v.direct ? `${fmtNum(v.direct * factor)} / ${fmtNum(v.indirect * factor)}` : `indirect ${fmtNum(v.indirect * factor)}` }))
    .sort((a, b) => b.value + b.value2 - (a.value + a.value2));
  return h(
    'div',
    { class: 'stack' },
    segmented(
      [
        { value: '7', label: '7 derniers jours' },
        { value: '28', label: 'Moyenne sur 4 semaines' },
      ],
      period,
      (v) => app.go(`#/progress?tab=volume&period=${v}`),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Séries par muscle'),
      h('p', { class: 'legend small' }, h('span', { class: 'sw a' }), 'Direct (muscle principal, 1 par série)', h('span', { class: 'sw b' }), 'Indirect (secondaire, 0,5)'),
      items.length ? barList(items) : emptyState('Aucune série sur la période.'),
      h('p', { class: 'muted small' }, 'Les séries d’échauffement ne sont pas comptées. « indirect » : aucun exercice ne cible ce muscle en priorité, il travaille en soutien.'),
    ),
  );
}
