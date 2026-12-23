import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Repo } from '../js/data/repo.js';
import { exportAll, importAll, validateBackup } from '../js/data/backup.js';

let n = 0;
const fresh = () => Repo.open(indexedDB, `test-${n++}`);

test('premier lancement : programme, exercices et charges de référence installés', async () => {
  const repo = await fresh();
  assert.equal(repo.templates.length, 4);
  assert.equal(Object.keys(repo.exercises).length, 37);
  assert.equal(repo.templates[0].stretches.length, 6);
  assert.equal(repo.state('back-squat').load, 20);
  assert.equal(repo.state('incline-dumbbell-bench-press').load, 28);
  assert.equal(repo.state('seated-leg-curl').load, null);
  assert.equal(repo.nextTemplate().id, 's1');
});

test('sauvegarde automatique : une série enregistrée est relue après réouverture', async () => {
  const name = `test-${n++}`;
  const repo = await Repo.open(indexedDB, name);
  const w = await repo.startWorkout({ templateId: 's1', readiness: { sleep: 'good', fatigue: 'low' }, mode: 'normal' });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 8 });
  repo.db.close();
  const again = await Repo.open(indexedDB, name);
  const current = await again.currentWorkout();
  assert.equal(current.id, w.id);
  const sets = await again.setsFor(w.id);
  assert.equal(sets.length, 1);
  assert.equal(sets[0].reps, 8);
});

test('fin de séance : le cycle avance ; séance vide non comptée', async () => {
  const repo = await fresh();
  const empty = await repo.startWorkout({ templateId: 's1', mode: 'normal' });
  assert.equal((await repo.finishWorkout(empty)).counted, false);
  assert.equal(repo.nextTemplate().id, 's1');
  const w = await repo.startWorkout({ templateId: 's1', mode: 'normal' });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 8 });
  await repo.finishWorkout(w);
  assert.equal(repo.nextTemplate().id, 's2');
});

test('historique : séries d’échauffement exclues, RIR rattaché', async () => {
  const repo = await fresh();
  const w = await repo.startWorkout({ templateId: 's1', mode: 'normal' });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 10, reps: 5, warmup: true });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 10 });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 9 });
  await repo.saveResult({ workoutId: w.id, exerciseId: 'back-squat', rir: 2, techniqueBad: false, pain: false });
  const h = await repo.history('back-squat');
  assert.equal(h.length, 1);
  assert.deepEqual(h[0].sets.map((s) => s.reps), [10, 9]);
  assert.equal(h[0].rir, 2);
  assert.equal((await repo.history('back-squat', { excludeWorkoutId: w.id })).length, 0);
});

test('export puis restauration : toutes les données et les photos reviennent à l’identique', async () => {
  const repo = await fresh();
  const w = await repo.startWorkout({ templateId: 's1', readiness: { sleep: 'ok', fatigue: 'mid', bodyweight: 69.4 }, mode: 'normal' });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 8 });
  await repo.finishWorkout(w);
  await repo.setPhoto('back-squat', 'start', new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' }));
  await repo.setSetting('barWeight', 15);

  const dump = JSON.parse(JSON.stringify(await exportAll(repo.db)));
  assert.equal(validateBackup(dump).ok, true);

  const target = await fresh();
  const summary = await importAll(target.db, dump);
  await target.reload();
  assert.equal(summary.workouts, 1);
  assert.equal(target.settings.barWeight, 15);
  assert.equal(target.nextTemplate().id, 's2');
  assert.equal((await target.history('back-squat'))[0].sets[0].reps, 8);
  assert.equal(await target.latestBodyweight(), 69.4);
  const blob = await target.photo('back-squat', 'start');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3, 250]);
  assert.equal(blob.type, 'image/jpeg');
});

test('restauration refusée pour un fichier étranger ou incomplet, sans rien effacer', async () => {
  const repo = await fresh();
  assert.equal(validateBackup({ app: 'autre' }).ok, false);
  assert.equal(validateBackup({ app: 'workout-app', schemaVersion: 1, stores: { sets: 'x' } }).ok, false);
  assert.equal(validateBackup({ app: 'workout-app', schemaVersion: 99, stores: {} }).ok, false);
  await assert.rejects(importAll(repo.db, { app: 'autre' }));
  assert.equal((await repo.db.getAll('exercises')).length, 37);
});

test('mise à jour du contenu : une base de la version 1 reçoit remplaçants, échauffements et étirements sans perdre ses données', async () => {
  const name = `test-${n++}`;
  const repo = await Repo.open(indexedDB, name);
  // Simule une installation faite avec la première version.
  const squat = { ...repo.exercises['back-squat'], execution: 'Mon texte', muscles: { primary: ['Quadriceps', 'Fessiers'], secondary: ['Adducteurs'] } };
  delete squat.warmup;
  delete squat.substitutes;
  await repo.db.put('exercises', squat);
  await repo.db.delete('exercises', 'leg-press');
  const s1 = { ...repo.templates[0] };
  delete s1.stretches;
  s1.items = s1.items.slice(0, 2);
  await repo.db.put('templates', s1);
  await repo.setSetting('seedVersion', 1);
  const w = await repo.startWorkout({ templateId: 's1', mode: 'normal' });
  await repo.addSet({ workoutId: w.id, exerciseId: 'back-squat', load: 20, reps: 8 });
  repo.db.close();

  const up = await Repo.open(indexedDB, name);
  assert.equal(up.settings.seedVersion, 3);
  assert.equal(up.exercises['leg-extension'].warmup, 'light');
  assert.equal(up.exercises['back-squat'].execution, 'Mon texte');
  assert.equal(up.exercises['back-squat'].warmup, 'full');
  assert.deepEqual(up.exercises['back-squat'].substitutes, ['leg-press']);
  assert.ok(up.exercises['back-squat'].muscles.primary.includes('Adducteurs'));
  assert.ok(up.exercises['leg-press']);
  assert.equal(up.templates[0].items.length, 2, 'programme modifié conservé');
  assert.equal(up.templates[0].stretches.length, 6);
  assert.equal((await up.setsFor(w.id)).length, 1);
});
