import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessReadiness } from '../js/domain/readiness.js';
import { isDeclining, deloadAssessment, performance } from '../js/domain/deload.js';
import { muscleVolume } from '../js/domain/volume.js';
import { estimateDuration, MAX_SESSION_MINUTES } from '../js/domain/duration.js';
import { reviewStatus, buildReview, reviewToText } from '../js/domain/review.js';
import { TEMPLATES, DEFAULT_SETTINGS } from '../js/seed/program.js';
import { EXERCISES } from '../js/seed/exercises.js';

const exById = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
const tById = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
const H = 3600000;

test('autorégulation : séance normale sans signal', () => {
  const r = assessReadiness({ sleep: 'good', fatigue: 'low', pain: false }, {});
  assert.equal(r.level, 'normal');
});

test('autorégulation : sommeil mauvais ou fatigue élevée → modérée', () => {
  assert.equal(assessReadiness({ sleep: 'bad', fatigue: 'mid' }, {}).level, 'moderate');
  assert.equal(assessReadiness({ sleep: 'ok', fatigue: 'high' }, {}).level, 'moderate');
});

test('autorégulation : les deux ensemble → allégée ; avec douleur → repos', () => {
  assert.equal(assessReadiness({ sleep: 'bad', fatigue: 'high' }, {}).level, 'light');
  assert.equal(assessReadiness({ sleep: 'bad', fatigue: 'high', pain: true, painZones: ['epaule'] }, {}).level, 'rest');
});

test('autorégulation : une douleur seule ne déclenche pas de repos', () => {
  assert.equal(assessReadiness({ sleep: 'good', fatigue: 'low', pain: true, painZones: ['coude'] }, {}).level, 'normal');
});

test('autorégulation : séance lourde du même groupe à moins de 48 h → modérée', () => {
  const now = 100 * H;
  const recent = [{ status: 'done', templateId: 's1', endedAt: now - 20 * H }];
  const r = assessReadiness({ sleep: 'good', fatigue: 'low' }, { nextTemplate: tById.s3, recentWorkouts: recent, templatesById: tById, now });
  assert.equal(r.level, 'moderate');
  assert.match(r.reasons.join(), /20 h/);
  const r2 = assessReadiness({ sleep: 'good', fatigue: 'low' }, { nextTemplate: tById.s2, recentWorkouts: recent, templatesById: tById, now });
  assert.equal(r2.level, 'normal');
  const old = [{ status: 'done', templateId: 's1', endedAt: now - 50 * H }];
  assert.equal(assessReadiness({ sleep: 'good', fatigue: 'low' }, { nextTemplate: tById.s3, recentWorkouts: old, templatesById: tById, now }).level, 'normal');
});

test('autorégulation : baisse persistante → allégée', () => {
  assert.equal(assessReadiness({ sleep: 'good', fatigue: 'low' }, { persistentDecline: true }).level, 'light');
});

test('baisse : 2 séances sous 95 % de la moyenne des 3 précédentes', () => {
  assert.equal(isDeclining([100, 100, 100, 94, 94]), true);
  assert.equal(isDeclining([100, 100, 100, 94, 96]), false);
  assert.equal(isDeclining([100, 100, 94, 94]), false);
});

function hist(perfLoads) {
  return perfLoads.map((load, i) => ({ date: i, sets: [{ load, reps: 10 }], rir: 2 }));
}

test('période allégée proposée seulement avec baisse sur 3 exercices et mauvaise récupération', () => {
  const declining = hist([30, 30, 30, 25, 25]);
  const stable = hist([30, 30, 30, 30, 30]);
  const histories = { 'incline-dumbbell-bench-press': declining, 'hammer-curl': declining, 'cable-lateral-raise': declining, 'face-pull': stable };
  const poor = [{ readiness: { fatigue: 'high' } }, { readiness: { sleep: 'bad' } }, {}, {}];
  const good = [{}, {}, {}, {}];
  const a = deloadAssessment({ historiesByExercise: histories, exercisesById: exById, recentWorkouts: poor });
  assert.equal(a.declining.length, 3);
  assert.equal(a.propose, true);
  assert.equal(deloadAssessment({ historiesByExercise: histories, exercisesById: exById, recentWorkouts: good }).propose, false);
  const two = { 'incline-dumbbell-bench-press': declining, 'hammer-curl': declining };
  assert.equal(deloadAssessment({ historiesByExercise: two, exercisesById: exById, recentWorkouts: poor }).propose, false);
});

test('performance : barre par côté convertie en charge totale', () => {
  const p = performance({ sets: [{ load: 20, reps: 10 }] }, exById['back-squat'], { barWeight: 20 });
  assert.equal(Math.round(p), 80);
});

test('volume : 1 par muscle principal, 0,5 par muscle secondaire, échauffement exclu', () => {
  const sets = [
    { exerciseId: 'back-squat', reps: 8 },
    { exerciseId: 'back-squat', reps: 8 },
    { exerciseId: 'back-squat', reps: 5, warmup: true },
  ];
  const v = muscleVolume(sets, exById);
  assert.deepEqual(v.Quadriceps, { direct: 2, indirect: 0 });
  assert.deepEqual(v.Ischios, { direct: 0, indirect: 1 });
});

test('durée : estimation cohérente et sensible aux réglages de repos', () => {
  for (const t of TEMPLATES) {
    const m = estimateDuration(t, exById, DEFAULT_SETTINGS);
    assert.ok(m >= 45 && m <= 90, `${t.name} : ${m} min`);
    const shorter = estimateDuration(t, exById, { ...DEFAULT_SETTINGS, restBetweenExercises: 90 });
    assert.ok(shorter < m, `${t.name} : le repos entre exercices compte`);
  }
  assert.ok(MAX_SESSION_MINUTES === 75);
});

test('bilan : dû après 15 semaines, conclut au maintien sans stagnation ni douleur', () => {
  const D = 86400000;
  assert.equal(reviewStatus({ firstWorkoutAt: 0, lastReviewAt: null, now: 104 * D }).due, false);
  assert.equal(reviewStatus({ firstWorkoutAt: 0, lastReviewAt: null, now: 105 * D }).due, true);
  const histories = { 'back-squat': [20, 21.25, 22.5, 23.75].map((l, i) => ({ date: i * D, sets: [{ load: l, reps: 8 }] })) };
  const workouts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: `w${i}`, status: 'done', startedAt: i * D, readiness: { sleep: 'good', fatigue: 'low' } }));
  const r = buildReview({ since: 0, now: 105 * D, workouts, historiesByExercise: histories, exercisesById: exById, opts: { barWeight: 20 } });
  assert.equal(r.keep, true);
  const few = buildReview({ since: 0, now: 105 * D, workouts: workouts.slice(0, 3), historiesByExercise: histories, exercisesById: exById });
  assert.equal(few.keep, false);
  assert.match(few.verdict, /Pas encore assez/);
  assert.ok(r.exercises[0].changePct > 0);
  assert.match(reviewToText(r), /Le programme fonctionne/);
});
