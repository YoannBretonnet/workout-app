// Couche d'accès aux données métier, au-dessus d'IndexedDB.

import { Database, uid } from './db.js';
import { EXERCISES } from '../seed/exercises.js';
import { TEMPLATES, DEFAULT_SETTINGS, defaultIncrement } from '../seed/program.js';

function initialState(e) {
  return {
    exerciseId: e.id,
    load: e.refLoad ?? null,
    manualLoad: null,
    stageIndex: e.defaultStage ?? 0,
    suspended: false,
    suspendedAt: null,
    extraSets: 0,
    restOverride: null,
    lastDecision: null,
  };
}

export class Repo {
  constructor(db) {
    this.db = db;
    this.settings = { ...DEFAULT_SETTINGS };
    this.exercises = {};
    this.templates = [];
    this.states = {};
  }

  static async open(factory, name) {
    const db = await Database.open(factory, name);
    const repo = new Repo(db);
    await repo.init();
    return repo;
  }

  async init() {
    const seeded = await this.db.get('settings', 'seedVersion');
    if (!seeded) await this.seed();
    await this.reload();
    if ((this.settings.seedVersion ?? 1) < DEFAULT_SETTINGS.seedVersion) {
      await this.migrateSeed();
      await this.reload();
    }
  }

  // Mise à jour du contenu de départ sans toucher aux données de l'utilisateur.
  async migrateSeed() {
    const from = this.settings.seedVersion ?? 1;
    if (from < 2) {
      for (const e of EXERCISES) {
        const cur = this.exercises[e.id];
        if (!cur) {
          await this.db.put('exercises', { ...e, custom: false });
          if (!this.states[e.id]) await this.db.put('progression', initialState(e));
          continue;
        }
        const next = { ...cur, warmup: e.warmup, substitutes: e.substitutes, substituteFor: e.substituteFor };
        if (e.id === 'back-squat' || e.id === 'romanian-deadlift') next.muscles = e.muscles;
        await this.db.put('exercises', next);
      }
      for (const t of TEMPLATES) {
        const cur = this.templates.find((x) => x.id === t.id);
        if (cur && !cur.stretches) await this.db.put('templates', { ...cur, stretches: t.stretches });
      }
    }
    if (from < 3) {
      // Échauffements complétés le 23 décembre 2026.
      const current = Object.fromEntries((await this.db.getAll('exercises')).map((e) => [e.id, e]));
      for (const e of EXERCISES) {
        const cur = current[e.id];
        if (cur && cur.warmup !== e.warmup) await this.db.put('exercises', { ...cur, warmup: e.warmup });
      }
    }
    await this.setSetting('seedVersion', DEFAULT_SETTINGS.seedVersion);
  }

  async seed() {
    await this.db.putMany('exercises', EXERCISES.map((e) => ({ ...e, custom: false })));
    await this.db.putMany('templates', TEMPLATES);
    await this.db.putMany('progression', EXERCISES.map(initialState));
    await this.db.putMany(
      'settings',
      Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })),
    );
  }

  async reload() {
    const rows = await this.db.getAll('settings');
    this.settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
    this.exercises = Object.fromEntries((await this.db.getAll('exercises')).map((e) => [e.id, e]));
    this.templates = (await this.db.getAll('templates')).sort((a, b) => a.order - b.order);
    this.states = Object.fromEntries((await this.db.getAll('progression')).map((s) => [s.exerciseId, s]));
  }

  // Réglages
  async setSetting(key, value) {
    this.settings[key] = value;
    await this.db.put('settings', { key, value });
  }

  // Exercices et programme
  exerciseList() {
    return Object.values(this.exercises).sort((a, b) => a.name.localeCompare(b.name));
  }

  async saveExercise(ex) {
    this.exercises[ex.id] = ex;
    await this.db.put('exercises', ex);
    if (!this.states[ex.id]) {
      await this.saveState({ exerciseId: ex.id, load: ex.refLoad ?? null, stageIndex: 0, suspended: false, extraSets: 0 });
    }
  }

  async saveTemplate(t) {
    await this.db.put('templates', t);
    this.templates = (await this.db.getAll('templates')).sort((a, b) => a.order - b.order);
  }

  increment(exercise) {
    const st = this.states[exercise.id];
    return st?.increment ?? defaultIncrement(exercise, this.settings);
  }

  state(exerciseId) {
    return this.states[exerciseId] ?? { exerciseId, load: null, stageIndex: 0, suspended: false, extraSets: 0 };
  }

  async saveState(st) {
    this.states[st.exerciseId] = st;
    await this.db.put('progression', st);
  }

  nextTemplate() {
    const i = (this.settings.cycleIndex ?? 0) % this.templates.length;
    return this.templates[i];
  }

  async advanceCycle(templateId) {
    const i = this.templates.findIndex((t) => t.id === templateId);
    const next = ((i >= 0 ? i : this.settings.cycleIndex) + 1) % this.templates.length;
    await this.setSetting('cycleIndex', next);
  }

  // Séances
  async workouts() {
    return (await this.db.getAll('workouts')).sort((a, b) => b.startedAt - a.startedAt);
  }

  async doneWorkouts() {
    return (await this.workouts()).filter((w) => w.status === 'done');
  }

  async currentWorkout() {
    const rows = await this.db.getAllBy('workouts', 'status', 'in_progress');
    return rows.sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
  }

  async startWorkout({ templateId, readiness, recommended, mode, now = Date.now() }) {
    const w = {
      id: uid(),
      templateId,
      startedAt: now,
      endedAt: null,
      status: 'in_progress',
      readiness,
      recommended,
      mode,
      order: [],
      timer: null,
    };
    await this.db.put('workouts', w);
    if (readiness?.bodyweight) await this.addBodyweight(readiness.bodyweight, now);
    return w;
  }

  async saveWorkout(w) {
    await this.db.put('workouts', w);
  }

  async finishWorkout(w, now = Date.now()) {
    const sets = await this.setsFor(w.id);
    const work = sets.filter((s) => !s.warmup);
    if (!work.length) {
      await this.deleteWorkout(w.id);
      return { counted: false };
    }
    w.status = 'done';
    w.endedAt = now;
    w.timer = null;
    await this.db.put('workouts', w);
    await this.advanceCycle(w.templateId);
    const deload = this.settings.deload;
    if (deload?.active) {
      const remaining = (deload.remaining ?? 1) - 1;
      await this.setSetting('deload', remaining > 0 ? { ...deload, remaining } : null);
    }
    return { counted: true };
  }

  async deleteWorkout(id) {
    for (const s of await this.setsFor(id)) await this.db.delete('sets', s.id);
    for (const r of await this.db.getAllBy('results', 'workoutId', id)) await this.db.delete('results', r.id);
    await this.db.delete('workouts', id);
  }

  // Séries
  async setsFor(workoutId) {
    return (await this.db.getAllBy('sets', 'workoutId', workoutId)).sort((a, b) => a.at - b.at);
  }

  async addSet(set) {
    // Horodatage strictement croissant : l'ordre des séries reste exact même à la milliseconde près.
    this.lastAt = Math.max(Date.now(), (this.lastAt ?? 0) + 1);
    const s = { id: uid(), at: this.lastAt, warmup: false, ...set };
    await this.db.put('sets', s);
    return s;
  }

  async deleteSet(id) {
    await this.db.delete('sets', id);
  }

  async result(workoutId, exerciseId) {
    return (await this.db.get('results', `${workoutId}:${exerciseId}`)) ?? null;
  }

  async saveResult(r) {
    const row = { id: `${r.workoutId}:${r.exerciseId}`, ...r };
    await this.db.put('results', row);
    return row;
  }

  // Historique d'un exercice, de la plus ancienne à la plus récente occurrence.
  async history(exerciseId, { excludeWorkoutId = null } = {}) {
    const [sets, results, workouts] = await Promise.all([
      this.db.getAllBy('sets', 'exerciseId', exerciseId),
      this.db.getAllBy('results', 'exerciseId', exerciseId),
      this.db.getAll('workouts'),
    ]);
    return buildOccurrences(sets, results, workouts, excludeWorkoutId)[exerciseId] ?? [];
  }

  async allHistories({ excludeWorkoutId = null } = {}) {
    const [sets, results, workouts] = await Promise.all([this.db.getAll('sets'), this.db.getAll('results'), this.db.getAll('workouts')]);
    return buildOccurrences(sets, results, workouts, excludeWorkoutId);
  }

  async allSets() {
    return this.db.getAll('sets');
  }

  // Photos
  async photo(exerciseId, slot) {
    return (await this.db.get('media', `${exerciseId}:${slot}`))?.blob ?? null;
  }

  async setPhoto(exerciseId, slot, blob) {
    await this.db.put('media', { id: `${exerciseId}:${slot}`, exerciseId, slot, blob, at: Date.now() });
  }

  async deletePhoto(exerciseId, slot) {
    await this.db.delete('media', `${exerciseId}:${slot}`);
  }

  // Poids corporel, étapes, bilans
  async addBodyweight(kg, date = Date.now()) {
    await this.db.put('bodyweight', { id: uid(), date, kg });
  }

  async bodyweights() {
    return (await this.db.getAll('bodyweight')).sort((a, b) => a.date - b.date);
  }

  async latestBodyweight() {
    const all = await this.bodyweights();
    return all.length ? all[all.length - 1].kg : null;
  }

  async addMilestone(exerciseId, stageIndex, stageName, date = Date.now()) {
    await this.db.put('milestones', { id: uid(), exerciseId, stageIndex, stageName, date });
  }

  async milestones() {
    return (await this.db.getAll('milestones')).sort((a, b) => a.date - b.date);
  }

  async reviews() {
    return (await this.db.getAll('reviews')).sort((a, b) => b.date - a.date);
  }

  async saveReview(r) {
    await this.db.put('reviews', { id: uid(), ...r });
    await this.setSetting('lastReviewAt', r.date);
  }
}

// Regroupe séries et résultats en occurrences par exercice.
export function buildOccurrences(sets, results, workouts, excludeWorkoutId = null) {
  const wById = Object.fromEntries(workouts.map((w) => [w.id, w]));
  const rById = Object.fromEntries(results.map((r) => [`${r.workoutId}:${r.exerciseId}`, r]));
  const groups = {};
  for (const s of sets) {
    if (s.warmup || s.workoutId === excludeWorkoutId) continue;
    const w = wById[s.workoutId];
    if (!w) continue;
    const key = `${s.workoutId}:${s.exerciseId}`;
    groups[key] ??= { exerciseId: s.exerciseId, workoutId: s.workoutId, date: w.startedAt, sets: [] };
    groups[key].sets.push(s);
  }
  const out = {};
  for (const [key, g] of Object.entries(groups)) {
    g.sets.sort((a, b) => a.at - b.at);
    const r = rById[key];
    const occ = {
      workoutId: g.workoutId,
      date: g.date,
      stageIndex: g.sets[0].stageIndex ?? null,
      sets: g.sets.map((s) => ({ load: s.load ?? null, reps: s.reps ?? null, seconds: s.seconds ?? null })),
      rir: r?.rir ?? null,
      techniqueBad: Boolean(r?.techniqueBad),
      pain: Boolean(r?.pain),
    };
    (out[g.exerciseId] ??= []).push(occ);
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.date - b.date);
  return out;
}
