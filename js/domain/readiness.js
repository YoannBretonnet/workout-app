// Autorégulation avant séance. Règles validées le 9 décembre 2026 :
// - modérée : sommeil mauvais, ou fatigue élevée, ou séance lourde du même groupe il y a moins de 48 h ;
// - allégée : sommeil mauvais et fatigue élevée ensemble, ou baisse persistante détectée ;
// - repos supplémentaire : situation « allégée » avec, en plus, une douleur signalée.

export const LEVELS = ['normal', 'moderate', 'light', 'rest'];

export const LEVEL_TEXT = {
  normal: { title: 'Séance normale', detail: 'Séries et objectifs prévus.' },
  moderate: { title: 'Séance modérée', detail: 'Mêmes séries, 1 répétition en réserve de plus, aucune augmentation de charge.' },
  light: { title: 'Séance allégée', detail: 'Un tiers des séries en moins, au moins 3 répétitions en réserve.' },
  rest: { title: 'Repos supplémentaire', detail: 'Mieux vaut récupérer aujourd’hui.' },
};

const HOURS_48 = 48 * 3600 * 1000;

export function assessReadiness(answers, { nextTemplate = null, recentWorkouts = [], templatesById = {}, now = Date.now(), persistentDecline = false } = {}) {
  const reasons = [];
  const sleepBad = answers.sleep === 'bad';
  const fatigueHigh = answers.fatigue === 'high';
  const pain = Boolean(answers.pain);

  let close = null;
  if (nextTemplate?.heavyGroups?.length) {
    for (const w of recentWorkouts) {
      if (w.status !== 'done' || !w.endedAt) continue;
      if (now - w.endedAt >= HOURS_48) continue;
      const t = templatesById[w.templateId];
      const shared = (t?.heavyGroups ?? []).filter((g) => nextTemplate.heavyGroups.includes(g));
      if (shared.length) {
        close = { workout: w, groups: shared };
        break;
      }
    }
  }

  let level = 'normal';
  if (sleepBad) reasons.push('sommeil mauvais');
  if (fatigueHigh) reasons.push('fatigue élevée');
  if (close) {
    const hours = Math.round((now - close.workout.endedAt) / 3600000);
    reasons.push(`séance lourde du même groupe il y a ${hours} h`);
  }
  if (persistentDecline) reasons.push('baisse persistante des performances');

  if (sleepBad || fatigueHigh || close) level = 'moderate';
  if ((sleepBad && fatigueHigh) || persistentDecline) level = 'light';
  if (level === 'light' && pain) {
    level = 'rest';
    reasons.push('douleur signalée');
  }

  return { level, reasons };
}

export function readinessExplanation(result) {
  if (!result.reasons.length) return 'Aucun signal de fatigue : séance normale.';
  const r = result.reasons.join(', ');
  return `${r.charAt(0).toUpperCase()}${r.slice(1)}.`;
}
