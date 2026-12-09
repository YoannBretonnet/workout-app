// Volume par groupe musculaire. Une série de travail compte 1 pour un muscle principal
// (travail direct) et 0,5 pour un muscle secondaire (travail indirect). Échauffement exclu.

export const MUSCLES = [
  'Quadriceps',
  'Fessiers',
  'Ischios',
  'Adducteurs',
  'Mollets',
  'Pectoraux',
  'Dorsaux',
  'Haut du dos',
  'Deltoïdes antérieurs',
  'Deltoïdes latéraux',
  'Deltoïdes postérieurs',
  'Biceps',
  'Triceps',
  'Avant-bras',
  'Abdominaux',
  'Lombaires',
  'Fléchisseurs de hanche',
];

export function muscleVolume(sets, exercisesById) {
  const vol = {};
  for (const s of sets) {
    if (s.warmup) continue;
    const ex = exercisesById[s.exerciseId];
    if (!ex?.muscles) continue;
    for (const m of ex.muscles.primary ?? []) {
      vol[m] ??= { direct: 0, indirect: 0 };
      vol[m].direct += 1;
    }
    for (const m of ex.muscles.secondary ?? []) {
      vol[m] ??= { direct: 0, indirect: 0 };
      vol[m].indirect += 0.5;
    }
  }
  return vol;
}
