// Séries d'échauffement (validées le 20 décembre 2026), calculées à partir de la charge
// de travail du jour et arrondies à l'incrément inférieur. Non comptées dans le volume.
//   full       : barre seule × 10, 50 % × 6, 70 % × 4, 85 % × 2
//   short      : 50 % × 8, 75 % × 4
//   bodyweight : 1 série facile de 4 répétitions, sans lest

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
};

function floorTo(x, step) {
  if (!step) return Math.round(x * 100) / 100;
  return Math.max(0, Math.round(Math.floor(x / step + 1e-9) * step * 100) / 100);
}

// Retourne [{ load, reps, label }] dans le mode de charge de l'exercice.
export function warmupPlan(exercise, workLoad, { barWeight = 20, increment = 2.5 } = {}) {
  const kind = exercise.warmup;
  if (!kind) return [];
  if (kind === 'bodyweight') return [{ load: 0, reps: 4, label: 'Série facile, sans lest' }];
  const scheme = SCHEMES[kind];
  if (!scheme) return [];
  const mode = exercise.loadMode;
  const out = [];

  if (mode === 'barbell_side') {
    if (workLoad == null) return [{ load: 0, reps: 10, label: 'Barre seule' }];
    const total = barWeight + 2 * workLoad;
    for (const step of scheme) {
      const side = step.pct === 0 ? 0 : floorTo((step.pct * total - barWeight) / 2, increment);
      if (side >= workLoad && workLoad > 0) continue;
      if (out.length && side <= out[out.length - 1].load) continue;
      out.push({ load: side, reps: step.reps, label: side === 0 ? 'Barre seule' : `${Math.round(step.pct * 100)} %` });
    }
    return out;
  }

  if (workLoad == null || workLoad <= 0) return [];
  for (const step of scheme) {
    if (step.pct === 0) continue;
    const load = floorTo(step.pct * workLoad, increment);
    if (load <= 0 || load >= workLoad) continue;
    if (out.length && load <= out[out.length - 1].load) continue;
    out.push({ load, reps: step.reps, label: `${Math.round(step.pct * 100)} %` });
  }
  return out;
}
