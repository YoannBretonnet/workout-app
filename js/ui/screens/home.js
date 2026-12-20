import { h, icon, daysAgo, fmtNum, fmtClock, fmtDate } from '../dom.js';
import { toast } from '../components.js';
import { estimateDuration, MAX_SESSION_MINUTES } from '../../domain/duration.js';
import { deloadAssessment, DELOAD_SESSIONS } from '../../domain/deload.js';
import { reviewStatus } from '../../domain/review.js';
import { stretchSeconds } from '../../seed/stretches.js';

export async function renderHome(app) {
  const repo = app.repo;
  const current = await repo.currentWorkout();
  const done = await repo.doneWorkouts();
  const next = repo.nextTemplate();
  const extra = Object.fromEntries(Object.values(repo.states).map((s) => [s.exerciseId, s.extraSets ?? 0]));
  const minutes = estimateDuration(next, repo.exercises, repo.settings, { extraSets: extra });
  const stretchMin = Math.round(stretchSeconds(next.stretches) / 60);
  const bw = await repo.latestBodyweight();

  const cards = [];

  if (current) {
    const t = repo.templates.find((x) => x.id === current.templateId);
    cards.push(
      h(
        'section',
        { class: 'card hero' },
        h('p', { class: 'eyebrow' }, 'Séance en cours'),
        h('h2', null, `${t?.name ?? ''} · ${t?.title ?? ''}`),
        h('p', { class: 'muted' }, `Commencée il y a ${fmtClock(Date.now() - current.startedAt)}`),
        h('a', { class: 'btn primary block big', href: '#/session' }, 'Reprendre la séance'),
      ),
    );
  } else {
    let other = null;
    cards.push(
      h(
        'section',
        { class: 'card hero' },
        h('p', { class: 'eyebrow' }, 'Prochaine séance du cycle'),
        h('h2', null, next.name),
        h('p', { class: 'lead' }, next.title),
        h('p', { class: `muted small${minutes > MAX_SESSION_MINUTES ? ' warn' : ''}` }, `Environ ${minutes} min${stretchMin ? ` + ${stretchMin} min d’étirements` : ''} · ${next.items.length} exercices`),
        h(
          'ul',
          { class: 'compact' },
          next.items.map((i) => h('li', null, repo.exercises[i.exerciseId]?.name ?? i.exerciseId)),
        ),
        h('a', { class: 'btn primary block big', href: `#/start?t=${next.id}` }, 'Commencer'),
        (other = h(
          'details',
          { class: 'more' },
          h('summary', null, 'Faire une autre séance'),
          h(
            'div',
            { class: 'row wrap gap' },
            repo.templates.filter((t) => t.id !== next.id).map((t) => h('a', { class: 'chip', href: `#/start?t=${t.id}` }, `${t.name}`)),
          ),
        )),
      ),
    );
  }

  // Période allégée.
  const deload = repo.settings.deload;
  if (deload?.active) {
    cards.push(
      h(
        'section',
        { class: 'card banner' },
        h('p', null, `Période allégée en cours : ${deload.remaining} séance(s) restante(s).`),
        h(
          'button',
          {
            type: 'button',
            class: 'link-btn',
            onclick: async () => {
              await repo.setSetting('deload', null);
              app.render();
            },
          },
          'Arrêter la période allégée',
        ),
      ),
    );
  } else if (done.length >= 5) {
    const histories = await repo.allHistories();
    const a = deloadAssessment({ historiesByExercise: histories, exercisesById: repo.exercises, recentWorkouts: done, opts: { barWeight: repo.settings.barWeight, bodyweight: bw } });
    const dismissed = repo.settings.deloadDismissedAt && Date.now() - repo.settings.deloadDismissedAt < 7 * 86400000;
    if (a.propose && !dismissed) {
      cards.push(
        h(
          'section',
          { class: 'card banner warn-banner' },
          h('p', { class: 'eyebrow' }, 'Signaux de fatigue accumulée'),
          h('p', null, `Baisse sur ${a.declining.length} exercices (${a.declining.map((id) => repo.exercises[id]?.name).join(', ')}) et récupération dégradée sur ${a.poorRecovery} des 4 dernières séances.`),
          h('p', { class: 'small' }, `Proposition : période allégée de ${DELOAD_SESSIONS} séances, 40 % de séries en moins, 3 répétitions en réserve ou plus.`),
          h(
            'div',
            { class: 'row gap' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn primary grow',
                onclick: async () => {
                  await repo.setSetting('deload', { active: true, remaining: DELOAD_SESSIONS, startedAt: Date.now() });
                  toast('Période allégée lancée');
                  app.render();
                },
              },
              'Lancer',
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn secondary grow',
                onclick: async () => {
                  await repo.setSetting('deloadDismissedAt', Date.now());
                  app.render();
                },
              },
              'Plus tard',
            ),
          ),
        ),
      );
    }
  }

  // Bilan.
  const first = done.length ? done[done.length - 1].startedAt : null;
  const rs = reviewStatus({ firstWorkoutAt: first, lastReviewAt: repo.settings.lastReviewAt, weeks: repo.settings.reviewWeeks });
  if (rs.due) {
    cards.push(h('a', { class: 'card banner link-card', href: '#/review' }, h('p', null, `Le bilan des ${repo.settings.reviewWeeks} semaines est disponible.`), h('span', { class: 'link-btn' }, 'Voir le bilan')));
  }

  const lastDone = done[0];
  const stats = h(
    'section',
    { class: 'stats' },
    stat('Dernière séance', lastDone ? daysAgo(lastDone.startedAt) : 'aucune'),
    stat('Séances', String(done.length)),
    stat('Poids', bw ? `${fmtNum(bw)} kg` : '·', `objectif ${fmtNum(repo.settings.targetWeight)} kg`),
  );

  return h(
    'div',
    { class: 'stack' },
    h(
      'header',
      { class: 'page-head' },
      h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, fmtDate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', null, 'Entraînement')),
      h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': 'Paramètres' }, icon('settings')),
    ),
    cards,
    stats,
  );
}

function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('span', { class: 'muted small' }, label), h('strong', null, value), sub ? h('span', { class: 'muted small' }, sub) : null);
}
