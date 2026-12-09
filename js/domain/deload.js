// Détection d'une baisse persistante et proposition de période allégée.
// Règles validées le 9 décembre 2026 :
// - baisse sur un exercice : 2 séances consécutives sous 95 % de la moyenne des 3 précédentes ;
// - baisse persistante : au moins 3 exercices en baisse ;
// - période allégée proposée : baisse persistante et au moins 2 des 4 dernières séances
//   avec fatigue élevée ou sommeil mauvais. 40 % de séries en moins, 3 RIR ou plus, un cycle.

import { effectiveLoad } from './loads.js';

export const DELOAD_SET_FACTOR = 0.6;
export const DELOAD_SESSIONS = 4;

// Performance d'une occurrence : meilleure estimation de force (formule d'Epley) pour les
// exercices chargés, meilleur maintien pour les figures statiques, total de répétitions sinon.
export function performance(occ, exercise, opts = {}) {
  if (!occ?.sets?.length) return null;
  const holds = occ.sets.filter((s) => s.seconds != null && s.reps == null);
  if (holds.length) return Math.max(...holds.map((s) => s.seconds));
  if (exercise.loadMode === 'none') return occ.sets.reduce((a, s) => a + (s.reps ?? 0), 0);
  let best = 0;
  for (const s of occ.sets) {
    if (s.reps == null) continue;
    const load = effectiveLoad(exercise.loadMode, s.load, opts);
    const e1rm = load * (1 + s.reps / 30);
    if (e1rm > best) best = e1rm;
  }
  return best || null;
}

export function isDeclining(perfs) {
  const p = perfs.filter((x) => x != null);
  if (p.length < 5) return false;
  const lastTwo = p.slice(-2);
  const before = p.slice(-5, -2);
  const mean = before.reduce((a, b) => a + b, 0) / before.length;
  return lastTwo.every((x) => x < 0.95 * mean);
}

// historiesByExercise : { exerciseId: [occurrences] } ; exercisesById pour le mode de charge.
export function decliningExercises(historiesByExercise, exercisesById, opts = {}) {
  const out = [];
  for (const [id, hist] of Object.entries(historiesByExercise)) {
    const ex = exercisesById[id];
    if (!ex) continue;
    // Une baisse ne se compare qu'à étape égale.
    const lastStage = hist.length ? hist[hist.length - 1].stageIndex ?? null : null;
    const same = hist.filter((o) => (o.stageIndex ?? null) === lastStage);
    const perfs = same.map((o) => performance(o, ex, opts));
    if (isDeclining(perfs)) out.push(id);
  }
  return out;
}

export function poorRecoveryCount(recentWorkouts) {
  return recentWorkouts
    .slice(0, 4)
    .filter((w) => w.readiness && (w.readiness.fatigue === 'high' || w.readiness.sleep === 'bad')).length;
}

// recentWorkouts : séances terminées, de la plus récente à la plus ancienne.
export function deloadAssessment({ historiesByExercise, exercisesById, recentWorkouts, opts = {} }) {
  const declining = decliningExercises(historiesByExercise, exercisesById, opts);
  const persistentDecline = declining.length >= 3;
  const poor = poorRecoveryCount(recentWorkouts);
  const propose = persistentDecline && poor >= 2;
  return { declining, persistentDecline, poorRecovery: poor, propose };
}
