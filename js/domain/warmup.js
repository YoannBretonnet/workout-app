// Séries d'échauffement, calculées à partir de la charge de travail du jour et arrondies
// à l'incrément inférieur. Non comptées dans le volume.
// Validées le 20 décembre 2026 (full, short, bodyweight) et le 23 décembre 2026 (le reste).
//   full       : barre seule × 10 (30 % × 10 hors barre), 50 % × 6, 70 % × 4, 85 % × 2
//   short      : 50 % × 8, 75 % × 4
//   single     : 50 % × 8
//   light      : 50 % × 10 (isolation qui ouvre le travail d'un muscle)
//   bodyweight : 1 série facile de 4 répétitions, sans lest
//   pushups    : 1 série de 5 pompes classiques
//   wrists     : préparation des poignets et des épaules (figures en appui)
//   scapulae   : préparation des omoplates (Front Lever)
// Sans charge de travail connue, l'échauffement est décrit (charge légère, moyenne).

const SCHEMES = {
  full: [
    { pct: 0, reps: 10 },
    { pct: 0.5, reps: 6 },
    { pct: 0.7, reps: 4 },
    { pct: 0.85, reps: 2 },
  ],
  short: [
    { pct: 0.5, reps: 8 },
    { pct: 0.75, reps: 4 },
  ],
  single: [{ pct: 0.5, reps: 8 }],
  light: [{ pct: 0.5, reps: 10 }],
};

const DRILLS = {
  bodyweight: [{ load: 0, reps: 4, label: 'Série facile, sans lest' }],
  pushups: [{ load: null, reps: 5, text: 'Pompes classiques' }],
  wrists: [
    { load: null, reps: 10, text: 'Cercles de poignets' },
    { load: null, reps: 10, text: 'Appuis en bascule sur les paumes' },
    { load: null, reps: 10, text: 'Rotations d’épaules, bras tendus' },
  ],
  scapulae: [
    { load: null, reps: 10, text: 'Tractions scapulaires faciles' },
    { load: null, reps: 1, text: 'Suspension active, 20 s' },
  ],
};

const UNKNOWN_LABELS = { 0.5: 'charge légère', 0.7: 'charge moyenne', 0.75: 'charge moyenne', 0.85: 'charge proche du travail' };

function floorTo(x, step) {
  if (!step) return Math.round(x * 100) / 100;
  return Math.max(0, Math.round(Math.floor(x / step + 1e-9) * step * 100) / 100);
}

// Retourne [{ load, reps, label, text? }] dans le mode de charge de l'exercice.
// text : exercice de préparation décrit en toutes lettres (pas de charge).
export function warmupPlan(exercise, workLoad, { barWeight = 20, increment = 2.5 } = {}) {
  const kind = exercise.warmup;
  if (!kind) return [];
  if (DRILLS[kind]) return DRILLS[kind].map((d) => ({ ...d }));
  const scheme = SCHEMES[kind];
  if (!scheme) return [];
  const mode = exercise.loadMode;
  const out = [];

  if (mode === 'barbell_side') {
    if (workLoad == null) {
      return scheme.map((s) => (s.pct === 0 ? { load: 0, reps: s.reps, label: 'Barre seule' } : { load: null, reps: s.reps, label: UNKNOWN_LABELS[s.pct] ?? 'charge légère' }));
    }
    const total = barWeight + 2 * workLoad;
    for (const step of scheme) {
      const side = step.pct === 0 ? 0 : floorTo((step.pct * total - barWeight) / 2, increment);
      if (side >= workLoad && workLoad > 0) continue;
      if (out.length && side <= out[out.length - 1].load) continue;
      out.push({ load: side, reps: step.reps, label: side === 0 ? 'Barre seule' : `${Math.round(step.pct * 100)} %` });
    }
    return out;
  }

  // Hors barre, la première étape « barre seule » devient 30 % de la charge de travail.
  const steps = scheme.map((s) => (s.pct === 0 ? { ...s, pct: 0.3 } : s));
  if (workLoad == null) {
    return steps.map((s) => ({ load: null, reps: s.reps, label: s.pct <= 0.5 ? 'charge légère' : UNKNOWN_LABELS[s.pct] ?? 'charge moyenne' }));
  }
  if (workLoad <= 0) return [];
  for (const step of steps) {
    const load = floorTo(step.pct * workLoad, increment);
    if (load <= 0 || load >= workLoad) continue;
    if (out.length && load <= out[out.length - 1].load) continue;
    out.push({ load, reps: step.reps, label: `${Math.round(step.pct * 100)} %` });
  }
  return out;
}
