// Bilan toutes les 15 semaines : indicateurs chiffrés et constats explicites, calculés
// localement. Les propositions sont des pistes ; toute modification structurelle reste
// une décision de l'utilisateur.

import { performance } from './deload.js';
import { muscleVolume } from './volume.js';
import { zoneLabel } from './progression.js';

const DAY = 86400000;

export function reviewStatus({ firstWorkoutAt, lastReviewAt, now = Date.now(), weeks = 15 }) {
  if (firstWorkoutAt == null) return { due: false, nextAt: null };
  const from = lastReviewAt ?? firstWorkoutAt;
  const nextAt = from + weeks * 7 * DAY;
  return { due: now >= nextAt, nextAt };
}

function pct(a, b) {
  if (!a || b == null) return null;
  return Math.round(((b - a) / a) * 100);
}

const SLEEP_SCORE = { good: 2, ok: 1, bad: 0 };
const FATIGUE_SCORE = { low: 2, mid: 1, high: 0 };

function avg(xs) {
  const v = xs.filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function buildReview({
  since,
  now = Date.now(),
  workouts = [],
  historiesByExercise = {},
  exercisesById = {},
  sets = [],
  milestones = [],
  bodyweights = [],
  opts = {},
}) {
  const inPeriod = (t) => t >= since && t <= now;
  const done = workouts.filter((w) => w.status === 'done' && inPeriod(w.startedAt)).sort((a, b) => a.startedAt - b.startedAt);
  const weeks = Math.max(1, (now - since) / (7 * DAY));

  // Performances par exercice.
  const exercises = [];
  for (const [id, hist] of Object.entries(historiesByExercise)) {
    const ex = exercisesById[id];
    if (!ex) continue;
    const occ = hist.filter((o) => inPeriod(o.date));
    if (!occ.length) continue;
    const lastStage = occ[occ.length - 1].stageIndex ?? null;
    const comparable = occ.filter((o) => (o.stageIndex ?? null) === lastStage);
    const perfs = comparable.map((o) => performance(o, ex, opts));
    const first = perfs.find((p) => p != null) ?? null;
    const last = [...perfs].reverse().find((p) => p != null) ?? null;
    let stagnant = false;
    if (perfs.length >= 6) {
      const recentBest = Math.max(...perfs.slice(-6).filter((p) => p != null));
      const earlierBest = Math.max(...perfs.slice(0, -6).filter((p) => p != null), 0);
      stagnant = earlierBest > 0 && recentBest <= earlierBest;
    }
    exercises.push({ id, name: ex.name, sessions: occ.length, changePct: pct(first, last), stagnant });
  }
  exercises.sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999));
  const stagnations = exercises.filter((e) => e.stagnant);

  // Figures.
  const skills = milestones
    .filter((m) => inPeriod(m.date))
    .sort((a, b) => a.date - b.date)
    .map((m) => ({ exercise: exercisesById[m.exerciseId]?.name ?? m.exerciseId, stage: m.stageName, date: m.date }));

  // Récupération : moyenne de la première et de la seconde moitié de la période.
  const half = Math.floor(done.length / 2);
  const score = (w) => (w.readiness ? (SLEEP_SCORE[w.readiness.sleep] ?? 1) + (FATIGUE_SCORE[w.readiness.fatigue] ?? 1) : null);
  const recovery = {
    sessions: done.length,
    perWeek: Math.round((done.length / weeks) * 10) / 10,
    firstHalf: avg(done.slice(0, half).map(score)),
    secondHalf: avg(done.slice(half).map(score)),
    badSleep: done.filter((w) => w.readiness?.sleep === 'bad').length,
    highFatigue: done.filter((w) => w.readiness?.fatigue === 'high').length,
  };

  // Douleurs signalées, par zone.
  const pains = {};
  for (const w of done) {
    for (const z of w.readiness?.painZones ?? []) pains[z] = (pains[z] ?? 0) + 1;
  }

  // Poids corporel.
  const bw = bodyweights.filter((b) => inPeriod(b.date)).sort((a, b) => a.date - b.date);
  const bodyweight = bw.length ? { first: bw[0].kg, last: bw[bw.length - 1].kg } : null;

  // Volume hebdomadaire par muscle.
  const doneIds = new Set(done.map((w) => w.id));
  const vol = muscleVolume(sets.filter((s) => doneIds.has(s.workoutId)), exercisesById);
  const volume = Object.fromEntries(
    Object.entries(vol).map(([m, v]) => [m, { direct: Math.round((v.direct / weeks) * 10) / 10, indirect: Math.round((v.indirect / weeks) * 10) / 10 }]),
  );

  // Constats.
  const findings = [];
  if (stagnations.length) {
    findings.push(
      `${stagnations.length} exercice(s) sans nouveau record sur les 6 dernières séances : ${stagnations.map((s) => s.name).join(', ')}. Pistes possibles : changer de variante, de plage de répétitions ou d’exercice.`,
    );
  }
  const painZones = Object.entries(pains).filter(([, n]) => n >= 3);
  if (painZones.length) {
    findings.push(`Douleurs récurrentes signalées : ${painZones.map(([z, n]) => `${zoneLabel(z)} (${n} fois)`).join(', ')}. Les exercices concernés méritent d’être réexaminés.`);
  }
  if (recovery.firstHalf != null && recovery.secondHalf != null && recovery.secondHalf < recovery.firstHalf - 0.5) {
    findings.push('La récupération déclarée (sommeil et fatigue) se dégrade sur la seconde moitié de la période.');
  }
  const progressing = exercises.filter((e) => (e.changePct ?? 0) > 0).length;
  const enough = done.length >= 8;
  const keep = enough && !stagnations.length && !painZones.length;
  const verdict = !enough
    ? `Pas encore assez de séances sur la période (${done.length}) pour conclure. Les indicateurs ci-dessous restent indicatifs.`
    : keep
    ? `Le programme fonctionne : ${progressing} exercice(s) en progression, aucune stagnation ni douleur récurrente. Le conserver tel quel est une option cohérente.`
    : 'Certains points méritent une décision. Le programme peut être conservé ou ajusté : toute modification structurelle reste ta décision.';

  return { since, until: now, exercises, stagnations, skills, recovery, pains, bodyweight, volume, findings, verdict, keep };
}

function fmtDate(t) {
  return new Date(t).toLocaleDateString('fr-FR');
}

export function reviewToText(r) {
  const lines = [];
  lines.push(`Bilan d’entraînement du ${fmtDate(r.since)} au ${fmtDate(r.until)}`);
  lines.push('');
  lines.push(`Séances : ${r.recovery.sessions} (${String(r.recovery.perWeek).replace('.', ',')} par semaine)`);
  lines.push('');
  lines.push('Évolution des performances (estimation de force ou meilleur maintien) :');
  for (const e of r.exercises) {
    const c = e.changePct == null ? 'n.d.' : `${e.changePct > 0 ? '+' : ''}${e.changePct} %`;
    lines.push(`- ${e.name} : ${c} sur ${e.sessions} séances${e.stagnant ? ' (stagnation)' : ''}`);
  }
  lines.push('');
  lines.push('Figures de calisthenics :');
  if (!r.skills.length) lines.push('- Aucune étape franchie sur la période');
  for (const s of r.skills) lines.push(`- ${s.exercise} : ${s.stage} (${fmtDate(s.date)})`);
  lines.push('');
  lines.push(`Récupération : sommeil mauvais ${r.recovery.badSleep} fois, fatigue élevée ${r.recovery.highFatigue} fois.`);
  const p = Object.entries(r.pains);
  lines.push(`Douleurs signalées : ${p.length ? p.map(([z, n]) => `${zoneLabel(z)} ${n} fois`).join(', ') : 'aucune'}.`);
  if (r.bodyweight) lines.push(`Poids corporel : ${String(r.bodyweight.first).replace('.', ',')} kg → ${String(r.bodyweight.last).replace('.', ',')} kg.`);
  lines.push('');
  lines.push('Séries par semaine et par muscle (direct / indirect) :');
  for (const [m, v] of Object.entries(r.volume).sort((a, b) => b[1].direct - a[1].direct)) {
    lines.push(v.direct ? `- ${m} : ${String(v.direct).replace('.', ',')} / ${String(v.indirect).replace('.', ',')}` : `- ${m} : travail indirect seulement (${String(v.indirect).replace('.', ',')})`);
  }
  lines.push('');
  lines.push('Constats :');
  if (!r.findings.length) lines.push('- Aucun point d’alerte');
  for (const f of r.findings) lines.push(`- ${f}`);
  lines.push('');
  lines.push(`Conclusion : ${r.verdict}`);
  return lines.join('\n');
}
