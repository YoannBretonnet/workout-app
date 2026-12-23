// Estimation de la durée d'une séance. Hypothèses : échauffement général 7,5 min ;
// séries d'échauffement de 30 s à 4 min selon le schéma (voir WARMUP_MINUTES) ;
// une série dure 45 s (1 min 30 en unilatéral, 30 s pour un maintien) ; repos prévu entre
// les séries, puis repos entre exercices après la dernière ; un bloc de pratique dure le
// milieu de sa plage. Les étirements de fin de séance sont comptés à part.

const WARMUP_MINUTES = { full: 4, short: 2, single: 1, light: 1, bodyweight: 1, pushups: 0.5, wrists: 1.5, scapulae: 1.5 };

export const MAX_SESSION_MINUTES = 75;

export function restSecondsFor(exercise, settings, override) {
  if (override != null) return override;
  if (exercise.rest != null) return exercise.rest;
  const map = {
    heavy: settings.restHeavy ?? 150,
    compound: settings.restCompound ?? 120,
    isolation: settings.restIsolation ?? 90,
    skill: settings.restSkill ?? 120,
  };
  return map[exercise.category] ?? 120;
}

export function estimateDuration(template, exercisesById, settings, { extraSets = {} } = {}) {
  let minutes = 7.5;
  const transition = (settings.restBetweenExercises ?? 150) / 60;
  for (const item of template.items) {
    const ex = exercisesById[item.exerciseId];
    if (!ex) continue;
    if (item.practice) {
      minutes += (item.practice.min + item.practice.max) / 2 + transition;
      continue;
    }
    minutes += WARMUP_MINUTES[ex.warmup] ?? 0;
    const sets = item.sets + Math.min(extraSets[item.exerciseId] ?? 0, (item.setsMax ?? item.sets) - item.sets);
    const work = ex.metric === 'hold' || ex.stages?.[0]?.metric === 'hold' ? 0.5 : ex.unilateral ? 1.5 : 0.75;
    const rest = restSecondsFor(ex, settings, item.rest) / 60;
    minutes += sets * work + Math.max(0, sets - 1) * rest + transition;
  }
  return Math.round(minutes);
}
