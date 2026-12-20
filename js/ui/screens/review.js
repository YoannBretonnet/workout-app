// Bilan des 15 semaines : indicateurs, constats, décision (conserver ou modifier).

import { h, fmtDate, fmtNum } from '../dom.js';
import { toast, emptyState, barList } from '../components.js';
import { buildReview, reviewToText, reviewStatus } from '../../domain/review.js';
import { zoneLabel } from '../../domain/progression.js';

export async function renderReview(app) {
  const repo = app.repo;
  const done = await repo.doneWorkouts();
  const weeks = repo.settings.reviewWeeks;
  const head = h('header', { class: 'page-head' }, h('div', null, h('p', { class: 'eyebrow' }, `Toutes les ${weeks} semaines`), h('h1', null, 'Bilan')));
  if (!done.length) return h('div', { class: 'stack' }, head, emptyState('Le bilan sera possible après tes premières séances.'));

  const first = done[done.length - 1].startedAt;
  const status = reviewStatus({ firstWorkoutAt: first, lastReviewAt: repo.settings.lastReviewAt, weeks });
  const since = repo.settings.lastReviewAt ?? first;
  const [histories, sets, milestones, bodyweights] = await Promise.all([repo.allHistories(), repo.allSets(), repo.milestones(), repo.bodyweights()]);
  const r = buildReview({
    since,
    workouts: done,
    historiesByExercise: histories,
    exercisesById: repo.exercises,
    sets,
    milestones,
    bodyweights,
    opts: { barWeight: repo.settings.barWeight, bodyweight: bodyweights.at(-1)?.kg ?? null },
  });
  const past = await repo.reviews();

  const decide = async (decision) => {
    await repo.saveReview({ date: Date.now(), since, decision, text: reviewToText(r) });
    toast(decision === 'keep' ? 'Programme conservé, bilan enregistré' : 'Bilan enregistré');
    app.go(decision === 'keep' ? '#/' : '#/program');
  };

  return h(
    'div',
    { class: 'stack' },
    head,
    h('p', { class: 'muted small' }, `Période du ${fmtDate(since, { day: 'numeric', month: 'long', year: 'numeric' })} à aujourd’hui. ${status.due ? 'Bilan dû.' : `Prochain bilan prévu le ${fmtDate(status.nextAt, { day: 'numeric', month: 'long' })} ; tu peux le consulter dès maintenant.`}`),
    h('section', { class: 'card reco' }, h('h2', null, 'Conclusion'), h('p', null, r.verdict), r.findings.length ? h('ul', null, r.findings.map((f) => h('li', null, f))) : null),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Performances'),
      h('p', { class: 'muted small' }, 'Évolution de la force estimée ou du meilleur maintien, à étape égale.'),
      h(
        'ul',
        { class: 'history' },
        r.exercises.map((e) =>
          h(
            'li',
            null,
            h('span', null, e.name),
            h('strong', { class: e.changePct > 0 ? 'ok' : e.changePct < 0 ? 'warn' : '' }, e.changePct == null ? 'n.d.' : `${e.changePct > 0 ? '+' : ''}${e.changePct} %`),
            h('span', { class: 'muted small' }, `${e.sessions} séance${e.sessions > 1 ? 's' : ''}${e.stagnant ? ' · stagnation' : ''}`),
          ),
        ),
      ),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Figures'),
      r.skills.length ? h('ul', null, r.skills.map((s) => h('li', null, `${s.exercise} : ${s.stage} (${fmtDate(s.date)})`))) : emptyState('Aucune étape franchie sur la période.'),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Récupération et douleurs'),
      h('p', null, `${r.recovery.sessions} séance${r.recovery.sessions > 1 ? 's' : ''}, ${fmtNum(r.recovery.perWeek)} par semaine. Sommeil mauvais ${r.recovery.badSleep} fois, fatigue élevée ${r.recovery.highFatigue} fois.`),
      h('p', null, `Douleurs : ${Object.keys(r.pains).length ? Object.entries(r.pains).map(([z, n]) => `${zoneLabel(z)} ${n} fois`).join(', ') : 'aucune signalée'}.`),
      r.bodyweight ? h('p', null, `Poids corporel : ${fmtNum(r.bodyweight.first)} kg → ${fmtNum(r.bodyweight.last)} kg (objectif ${fmtNum(repo.settings.targetWeight)} kg).`) : null,
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Équilibre du programme'),
      h('p', { class: 'muted small' }, 'Séries par semaine et par muscle : direct / indirect. « indirect » seul : le muscle travaille en soutien, sans exercice dédié.'),
      barList(
        Object.entries(r.volume)
          .sort((a, b) => b[1].direct - a[1].direct)
          .map(([m, v]) => ({ label: m, value: v.direct, value2: v.indirect, text: v.direct ? `${fmtNum(v.direct)} / ${fmtNum(v.indirect)}` : `indirect ${fmtNum(v.indirect)}` })),
      ),
    ),
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Décision'),
      h('p', { class: 'muted small' }, 'Toute modification structurelle se fait ensuite dans Programme, par toi.'),
      h('button', { type: 'button', class: 'btn primary block', onclick: () => decide('keep') }, 'Conserver le programme'),
      h('button', { type: 'button', class: 'btn secondary block', onclick: () => decide('change') }, 'Modifier le programme'),
      h(
        'button',
        {
          type: 'button',
          class: 'link-btn',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(reviewToText(r));
              toast('Bilan copié');
            } catch {
              toast('Copie impossible sur cet appareil');
            }
          },
        },
        'Copier le bilan en texte',
      ),
    ),
    past.length
      ? h(
          'section',
          { class: 'card' },
          h('h2', null, 'Bilans précédents'),
          h(
            'ul',
            { class: 'history' },
            past.map((p) => h('li', null, h('span', null, fmtDate(p.date, { day: 'numeric', month: 'long', year: 'numeric' })), h('span', { class: 'muted small' }, p.decision === 'keep' ? 'programme conservé' : 'modifications décidées'))),
          ),
        )
      : null,
  );
}
