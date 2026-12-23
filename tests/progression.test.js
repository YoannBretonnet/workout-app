import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommend, proposeExtraSet, proposeResume, plannedSets } from '../js/domain/progression.js';
import { EXERCISES } from '../js/seed/exercises.js';
import { warmupPlan } from '../js/domain/warmup.js';
import { STRETCHES_BY_ID, STRETCH_PLANS, stretchSteps } from '../js/seed/stretches.js';
import { TEMPLATES } from '../js/seed/program.js';

const ex = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
const incline = ex['incline-dumbbell-bench-press'];
const item = { exerciseId: incline.id, sets: 3, repMin: 8, repMax: 12 };

function occ(reps, { load = 28, rir = 2, date = 1, pain = false, techniqueBad = false, stageIndex = null, seconds } = {}) {
  return {
    date,
    stageIndex,
    rir,
    pain,
    techniqueBad,
    sets: reps.map((r, i) => (seconds ? { load, reps: null, seconds: seconds[i] } : { load, reps: r, seconds: null })),
  };
}

test('exemple du cahier des charges : double progression du développé incliné', () => {
  const ctx = { increment: 2 };
  const steps = [
    [[10, 9, 8], 'hold', 28, [11, 10, 9]],
    [[11, 10, 9], 'hold', 28, [12, 11, 10]],
    [[12, 11, 10], 'hold', 28, [12, 12, 11]],
    [[12, 12, 11], 'hold', 28, [12, 12, 12]],
    [[12, 12, 12], 'increase', 30, [8, 8, 8]],
  ];
  const history = [];
  steps.forEach(([reps, decision, load, targets], i) => {
    history.push(occ(reps, { date: i + 1 }));
    const r = recommend({ exercise: incline, item, history, state: { load: 28 }, context: ctx });
    assert.equal(r.decision, decision, `séance ${i + 1}`);
    assert.equal(r.load, load, `séance ${i + 1}`);
    assert.deepEqual(r.targets, targets, `séance ${i + 1}`);
    assert.ok(r.reason.length > 10);
  });
});

test('aucune augmentation sans au moins 1 RIR sur la dernière série', () => {
  const r = recommend({ exercise: incline, item, history: [occ([12, 12, 12], { rir: 0 })], state: {}, context: { increment: 2 } });
  assert.equal(r.decision, 'hold');
  assert.equal(r.load, 28);
  assert.match(r.reason, /aucune répétition en réserve/);
});

test('aucune augmentation si le RIR n’a pas été saisi', () => {
  const r = recommend({ exercise: incline, item, history: [occ([12, 12, 12], { rir: null })], state: {}, context: {} });
  assert.equal(r.decision, 'hold');
});

test('aucune augmentation en cas de technique dégradée ou de fatigue élevée', () => {
  const h = [occ([12, 12, 12], { techniqueBad: true })];
  assert.equal(recommend({ exercise: incline, item, history: h, state: {}, context: {} }).decision, 'hold');
  const h2 = [occ([12, 12, 12])];
  assert.equal(recommend({ exercise: incline, item, history: h2, state: {}, context: { fatigue: 'high' } }).decision, 'hold');
  assert.equal(recommend({ exercise: incline, item, history: h2, state: {}, context: { mode: 'moderate' } }).decision, 'hold');
});

test('douleur dans une zone sollicitée : progression suspendue', () => {
  const h = [occ([12, 12, 12])];
  const r = recommend({ exercise: incline, item, history: h, state: {}, context: { painZones: ['epaule'] } });
  assert.equal(r.decision, 'suspended');
  assert.equal(r.load, 28);
  const r2 = recommend({ exercise: incline, item, history: h, state: {}, context: { painZones: ['genou'] } });
  assert.equal(r2.decision, 'increase');
  const r3 = recommend({ exercise: incline, item, history: h, state: { suspended: true }, context: {} });
  assert.equal(r3.decision, 'suspended');
});

test('douleur signalée dès la première séance : progression suspendue', () => {
  const r = recommend({ exercise: incline, item, history: [], state: { load: 28 }, context: { painZones: ['epaule'] } });
  assert.equal(r.decision, 'suspended');
  assert.equal(r.load, 28);
});

test('nouvel exercice sans charge connue : calibration, aucune charge inventée', () => {
  const r = recommend({ exercise: ex['seated-leg-curl'], item: { sets: 3, repMin: 10, repMax: 15 }, history: [], state: {}, context: {} });
  assert.equal(r.decision, 'calibrate');
  assert.equal(r.load, null);
});

test('charge de référence utilisée à la première séance', () => {
  const r = recommend({ exercise: ex['back-squat'], item: { sets: 3, repMin: 6, repMax: 10 }, history: [], state: { load: 20 }, context: {} });
  assert.equal(r.decision, 'start');
  assert.equal(r.load, 20);
  assert.deepEqual(r.targets, [6, 6, 6]);
});

test('correction manuelle prioritaire sur la dernière charge', () => {
  const r = recommend({ exercise: incline, item, history: [occ([10, 9, 8], { date: 5 })], state: { manualLoad: { value: 26, date: 10 } }, context: {} });
  assert.equal(r.load, 26);
});

test('tractions : lest ajouté à 3 × 12 avec au moins 1 RIR', () => {
  const pull = ex['pull-ups'];
  const it = { sets: 3, repMin: 6, repMax: 12 };
  const r1 = recommend({ exercise: pull, item: it, history: [occ([12, 11, 10], { load: 0 })], state: { load: 0 }, context: { increment: 2.5 } });
  assert.equal(r1.decision, 'hold');
  assert.equal(r1.load, 0);
  const r2 = recommend({ exercise: pull, item: it, history: [occ([12, 12, 12], { load: 0 })], state: { load: 0 }, context: { increment: 2.5 } });
  assert.equal(r2.decision, 'increase');
  assert.equal(r2.load, 2.5);
  assert.deepEqual(r2.targets, [6, 6, 6]);
});

test('étapes : objectif atteint → étape suivante proposée, jamais imposée', () => {
  const rows = ex['australian-pull-ups'];
  const it = { sets: 3, repMin: 8, repMax: 15 };
  const r = recommend({ exercise: rows, item: it, history: [occ([15, 15, 15], { load: null, stageIndex: 0 })], state: { stageIndex: 0 }, context: {} });
  assert.equal(r.decision, 'stage_ready');
  assert.equal(r.nextStage.index, 1);
  assert.equal(r.stageIndex, 0);
});

test('figure statique : maintiens en secondes et étape suivante à confirmer', () => {
  const lsit = ex['tuck-l-sit'];
  const it = { sets: 3 };
  const h = [occ([null, null, null], { load: null, stageIndex: 0, seconds: [30, 31, 30] })];
  const r = recommend({ exercise: lsit, item: it, history: h, state: { stageIndex: 0 }, context: {} });
  assert.equal(r.metric, 'hold');
  assert.equal(r.decision, 'stage_ready');
  const h2 = [occ([null, null, null], { load: null, stageIndex: 0, seconds: [20, 18, 15] })];
  const r2 = recommend({ exercise: lsit, item: it, history: h2, state: { stageIndex: 0 }, context: {} });
  assert.equal(r2.decision, 'hold');
  assert.deepEqual(r2.targets, [22, 20, 17]);
});

test('changement d’étape : l’historique de l’étape précédente ne sert pas de référence', () => {
  const rows = ex['australian-pull-ups'];
  const r = recommend({ exercise: rows, item: { sets: 3, repMin: 8, repMax: 15 }, history: [occ([15, 15, 15], { stageIndex: 0 })], state: { stageIndex: 1 }, context: {} });
  assert.equal(r.decision, 'start');
  assert.deepEqual(r.targets, [8, 8, 8]);
});

test('pompes profondes : étape lestée puis augmentation du lest', () => {
  const dp = ex['deficit-push-ups'];
  const it = { sets: 3, repMin: 8, repMax: 15 };
  const r = recommend({ exercise: dp, item: it, history: [occ([15, 15, 15], { load: 0, stageIndex: 2 })], state: { stageIndex: 2 }, context: { increment: 2.5 } });
  assert.equal(r.decision, 'increase');
  assert.equal(r.load, 2.5);
});

test('séance allégée : un tiers des séries en moins ; période allégée : 40 %', () => {
  assert.equal(plannedSets({ sets: 3 }, {}, 'light'), 2);
  assert.equal(plannedSets({ sets: 3 }, {}, 'deload'), 2);
  assert.equal(plannedSets({ sets: 2 }, {}, 'deload'), 1);
  assert.equal(plannedSets({ sets: 3, setsMax: 4 }, { extraSets: 1 }, 'normal'), 4);
});

test('élévations latérales : 4e série proposée après 4 séances propres', () => {
  const it = { sets: 3, setsMax: 4 };
  const good = [1, 2, 3, 4].map((d) => occ([15, 15, 15], { date: d, rir: 1 }));
  assert.equal(proposeExtraSet(it, good, {}), true);
  assert.equal(proposeExtraSet(it, good.slice(1), {}), false);
  const withPain = [...good.slice(0, 3), occ([15, 15, 15], { date: 5, pain: true })];
  assert.equal(proposeExtraSet(it, withPain, {}), false);
  assert.equal(proposeExtraSet(it, good, { extraSets: 1 }), false);
});

test('reprise après douleur proposée après 2 séances sans douleur', () => {
  const st = { suspended: true, suspendedAt: 5 };
  assert.equal(proposeResume([occ([10], { date: 6 })], st), false);
  assert.equal(proposeResume([occ([10], { date: 6 }), occ([10], { date: 7 })], st), true);
  assert.equal(proposeResume([occ([10], { date: 6 }), occ([10], { date: 7, pain: true })], st), false);
});

test('échauffement complet du squat : barre seule, 50, 70 et 85 % arrondis par côté', () => {
  // 20 kg par côté : 60 kg au total. 50 % = 30 kg → 5 kg par côté ; 70 % = 42 → 10 (11 arrondi à 1,25 inférieur) ; 85 % = 51 → 15.
  const plan = warmupPlan(ex['back-squat'], 20, { barWeight: 20, increment: 1.25 });
  assert.deepEqual(plan.map((p) => [p.load, p.reps]), [[0, 10], [5, 6], [10, 4], [15, 2]]);
});

test('échauffement court aux haltères : 50 % puis 75 %, arrondis à l’haltère inférieur', () => {
  const plan = warmupPlan(ex['incline-dumbbell-bench-press'], 28, { increment: 2 });
  assert.deepEqual(plan.map((p) => [p.load, p.reps]), [[14, 8], [20, 4]]);
});

test('échauffement au poids du corps et exercices sans échauffement', () => {
  assert.deepEqual(warmupPlan(ex['pull-ups'], 5).map((p) => [p.load, p.reps]), [[0, 4]]);
  assert.deepEqual(warmupPlan(ex['face-pull'], 20), []);
  assert.deepEqual(warmupPlan(ex['hammer-curl'], 12), []);
});

test('échauffements complétés (23 décembre) : isolation, split squat, presse, pompes, figures', () => {
  assert.deepEqual(warmupPlan(ex['leg-extension'], 45, { increment: 2.5 }).map((p) => [p.load, p.reps]), [[22.5, 10]]);
  assert.deepEqual(warmupPlan(ex['bulgarian-split-squat'], 16, { increment: 2 }).map((p) => [p.load, p.reps]), [[8, 8]]);
  assert.deepEqual(warmupPlan(ex['leg-press'], 100, { increment: 2.5 }).map((p) => [p.load, p.reps]), [[30, 10], [50, 6], [70, 4], [85, 2]]);
  assert.deepEqual(warmupPlan(ex['deficit-push-ups'], 0).map((p) => [p.text, p.reps]), [['Pompes classiques', 5]]);
  assert.equal(warmupPlan(ex['handstand'], null).length, 3);
  assert.equal(warmupPlan(ex['front-lever'], null).length, 2);
  for (const id of ['seated-leg-curl', 'cable-lateral-raise', 'calf-press', 'standing-calf-raise', 'cable-crunch', 'tuck-l-sit']) assert.ok(warmupPlan(ex[id], 20).length, id);
});

test('échauffement sans charge connue : décrit au lieu d’être absent', () => {
  const inc = warmupPlan(ex['incline-dumbbell-bench-press'], null);
  assert.deepEqual(inc.map((p) => [p.load, p.reps, p.label]), [[null, 8, 'charge légère'], [null, 4, 'charge moyenne']]);
  assert.deepEqual(warmupPlan(ex['back-squat'], null, { barWeight: 20 }).map((p) => p.load), [0, null, null, null]);
  assert.equal(warmupPlan(ex['seated-leg-curl'], null)[0].label, 'charge légère');
});

test('échauffement : aucune série égale ou supérieure à la charge de travail', () => {
  const plan = warmupPlan(ex['romanian-deadlift'], 2.5, { barWeight: 20, increment: 1.25 });
  assert.ok(plan.every((p) => p.load < 2.5));
});

test('remplaçants : chaque machine a un remplaçant existant, réciproquement déclaré', () => {
  for (const e of EXERCISES) {
    for (const s of e.substitutes ?? []) {
      assert.ok(ex[s], `${s} introuvable`);
      assert.ok(ex[s].substituteFor?.includes(e.id) || ex[s].substitutes?.includes(e.id), `${s} ne déclare pas ${e.id}`);
    }
  }
  for (const id of ['seated-leg-curl', 'leg-extension', 'calf-press', 'standing-calf-raise', 'cable-lateral-raise', 'face-pull', 'reverse-pec-deck', 'cable-crunch', 'back-squat', 'barbell-hip-thrust']) {
    assert.ok(ex[id].substitutes?.length, `${id} sans remplaçant`);
  }
});

test('étirements : chaque séance a sa routine, unilatéraux en deux côtés', () => {
  for (const t of TEMPLATES) assert.deepEqual(t.stretches, STRETCH_PLANS[t.id]);
  for (const ids of Object.values(STRETCH_PLANS)) for (const id of ids) assert.ok(STRETCHES_BY_ID[id], id);
  const steps = stretchSteps(['stretch-quad-standing', 'stretch-knees-chest']);
  assert.deepEqual(steps.map((s) => s.side), ['Côté gauche', 'Côté droit', null]);
});

test('reclassement : lombaires et adducteurs travaillés en direct', () => {
  assert.ok(ex['romanian-deadlift'].muscles.primary.includes('Lombaires'));
  assert.ok(ex['back-squat'].muscles.primary.includes('Adducteurs'));
});
