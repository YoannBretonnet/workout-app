// Règles de progression : double progression en musculation, répétitions, lest et
// étapes en calisthenics. Fonctions pures : aucune dépendance à l'interface ni à la base.
//
// history : occurrences passées de l'exercice, de la plus ancienne à la plus récente :
//   { date, workoutId, stageIndex, sets: [{ load, reps, seconds }], rir, techniqueBad, pain }
// state : { load, manualLoad: { value, date }, stageIndex, suspended, suspendedAt, extraSets }
// context : { mode: 'normal'|'moderate'|'light'|'deload', painZones: [], fatigue, increment }

import { fmtKg, formatLoad } from './loads.js';

export const MODE_LABELS = {
  normal: 'normale',
  moderate: 'modérée',
  light: 'allégée',
  deload: 'période allégée',
};

const ZONE_LABELS = {
  epaule: 'épaule',
  coude: 'coude',
  poignet: 'poignet',
  genou: 'genou',
  dos: 'dos',
  autre: 'autre zone',
};

export function zoneLabel(z) {
  return ZONE_LABELS[z] ?? z;
}

export function currentStage(exercise, state) {
  if (!exercise.stages?.length) return null;
  const i = Math.min(Math.max(state?.stageIndex ?? exercise.defaultStage ?? 0, 0), exercise.stages.length - 1);
  return { index: i, ...exercise.stages[i] };
}

export function metricOf(exercise, stage) {
  return stage?.metric ?? exercise.metric ?? 'reps';
}

export function rangeOf(exercise, item, stage) {
  const metric = metricOf(exercise, stage);
  if (metric === 'hold') {
    return { min: stage?.holdMin ?? item.holdMin ?? 10, max: stage?.holdMax ?? item.holdMax ?? 20 };
  }
  return { min: stage?.repMin ?? item.repMin ?? 8, max: stage?.repMax ?? item.repMax ?? 12 };
}

export function usesLoad(exercise, stage) {
  if (exercise.loadMode === 'none') return false;
  if (exercise.progression === 'stage') return Boolean(stage?.loadable);
  return true;
}

// Nombre de séries prévu, ajusté selon le type de séance.
export function plannedSets(item, state, mode = 'normal') {
  if (item.practice) return null;
  let sets = item.sets + (item.setsMax ? Math.min(state?.extraSets ?? 0, item.setsMax - item.sets) : 0);
  if (mode === 'light') sets = Math.max(1, Math.round((sets * 2) / 3));
  if (mode === 'deload') sets = Math.max(1, Math.round(sets * 0.6));
  return sets;
}

export function rirText(exercise, mode = 'normal') {
  if (exercise.category === 'skill') return 'Loin de l’échec : la qualité avant tout';
  if (mode === 'light' || mode === 'deload') return '3 répétitions en réserve ou plus';
  const iso = exercise.category === 'isolation';
  if (mode === 'moderate') return iso ? '2 à 3 répétitions en réserve' : '2 à 4 répétitions en réserve';
  return iso ? '1 à 2 répétitions en réserve' : '1 à 3 répétitions en réserve';
}

function valueOf(set, metric) {
  return metric === 'hold' ? set.seconds ?? 0 : set.reps ?? 0;
}

function lastComparable(history, stage) {
  for (let i = history.length - 1; i >= 0; i--) {
    const occ = history[i];
    if (!occ.sets?.length) continue;
    if (stage && (occ.stageIndex ?? 0) !== stage.index) return null;
    return occ;
  }
  return null;
}

function maxLoad(occ) {
  const loads = occ.sets.map((s) => s.load).filter((l) => l != null);
  return loads.length ? Math.max(...loads) : null;
}

function unitWord(metric) {
  return metric === 'hold' ? 's' : '';
}

function listValues(occ, metric) {
  return occ.sets.map((s) => `${valueOf(s, metric)}${unitWord(metric)}`).join(', ');
}

// Recommandation pour la prochaine occurrence de l'exercice.
export function recommend({ exercise, item, history = [], state = {}, context = {} }) {
  const mode = context.mode ?? 'normal';
  const stage = currentStage(exercise, state);
  const metric = metricOf(exercise, stage);
  const range = rangeOf(exercise, item, stage);
  const sets = plannedSets(item, state, mode);
  const loadable = usesLoad(exercise, stage);
  const increment = context.increment ?? exercise.increment ?? 2.5;
  const last = lastComparable(history, stage);
  const unit = metric === 'hold' ? ' s' : ' répétitions';

  const base = {
    metric,
    range,
    sets,
    stageIndex: stage?.index ?? null,
    stageName: stage?.name ?? null,
    rirText: rirText(exercise, mode),
    loadMode: loadable ? exercise.loadMode : 'none',
  };

  // Charge de départ : dernière charge utilisée, sinon correction manuelle, sinon référence.
  let load = null;
  if (loadable) {
    const lastLoad = last ? maxLoad(last) : null;
    const manual = state.manualLoad;
    const lastDate = last?.date ?? 0;
    if (manual && manual.value != null && manual.date >= lastDate) load = manual.value;
    else if (lastLoad != null) load = lastLoad;
    else if (state.load != null) load = state.load;
    else if (exercise.loadMode === 'bodyweight') load = 0;
  }

  if (loadable && load == null) {
    return {
      ...base,
      load: null,
      targets: fill(sets, range.min),
      decision: 'calibrate',
      reason:
        'Pas encore de charge connue : choisis une charge qui laisse 1 à 3 répétitions en réserve en bas de plage. Elle deviendra la référence.',
    };
  }

  const manualActive = state.manualLoad && state.manualLoad.date >= (last?.date ?? 0) && loadable;

  // Signaux de douleur : ils suspendent la progression, même à la première séance.
  const painToday = (context.painZones ?? []).filter((z) => (exercise.joints ?? []).includes(z));
  const painReasons = [];
  if (state.suspended) painReasons.push('douleur signalée sur cet exercice');
  if (painToday.length) painReasons.push(`douleur signalée aujourd’hui (${painToday.map(zoneLabel).join(', ')})`);
  const painText = painReasons.length ? `Progression suspendue : ${painReasons.join(', ')}. Évite l’exercice s’il est douloureux.` : '';

  if (!last) {
    if (painReasons.length) {
      return { ...base, load, targets: fill(sets, range.min), decision: 'suspended', reason: `${painText} Objectif : bas de plage.` };
    }
    return {
      ...base,
      load,
      targets: fill(sets, range.min),
      decision: 'start',
      reason: manualActive
        ? 'Charge corrigée manuellement. Objectif : bas de plage.'
        : stage && history.length
          ? `Nouvelle étape : ${stage.name}. Objectif : ${range.min}${unit} par série.`
          : loadable && exercise.loadMode === 'bodyweight' && !load
            ? `Poids du corps. Objectif : ${range.min}${unit} par série, puis une répétition de plus à chaque séance.`
            : loadable
            ? `Charge de référence. Objectif : ${range.min}${unit} par série.`
            : `Première séance. Objectif : ${range.min}${unit} par série.`,
    };
  }

  // Signaux qui empêchent toute augmentation.
  const blockers = [];
  if (last.pain) blockers.push('douleur signalée la dernière fois');
  if (last.techniqueBad) blockers.push('technique signalée comme dégradée');
  if (exercise.category !== 'skill') {
    if (last.rir == null) blockers.push('RIR non renseigné la dernière fois');
    else if (last.rir < 1) blockers.push('aucune répétition en réserve sur la dernière série');
  }
  if (context.fatigue === 'high') blockers.push('fatigue élevée aujourd’hui');
  if (mode !== 'normal') blockers.push(`séance ${MODE_LABELS[mode]}`);

  const values = last.sets.map((s) => valueOf(s, metric));
  let topReached;
  if (item.practice) {
    topReached = values.filter((v) => v >= range.max).length >= 3;
  } else {
    const expected = plannedSets(item, state, 'normal');
    topReached = values.length >= expected && values.slice(0, expected).every((v) => v >= range.max);
  }

  const lastText = `${listValues(last, metric)} la dernière fois`;

  if (painReasons.length) {
    return {
      ...base,
      load,
      targets: fill(sets, range.min),
      decision: 'suspended',
      reason: `${painText} Charge et objectif maintenus.`,
    };
  }

  const hasNextStage = stage && stage.index < exercise.stages.length - 1;
  const loadNow = loadable && (exercise.progression !== 'stage' || stage?.loadable);

  if (topReached && !blockers.length) {
    if (exercise.progression === 'stage' && hasNextStage && !stage.loadable) {
      const next = exercise.stages[stage.index + 1];
      return {
        ...base,
        load,
        targets: fill(sets, range.max),
        decision: 'stage_ready',
        nextStage: { index: stage.index + 1, name: next.name },
        reason: `Objectif atteint (${lastText}). Étape suivante possible : ${next.name}. À confirmer seulement si la technique est maîtrisée et sans douleur.`,
      };
    }
    if (loadNow) {
      const newLoad = round2(load + increment);
      return {
        ...base,
        load: newLoad,
        targets: fill(sets, range.min),
        decision: 'increase',
        reason: `Toutes les séries au maximum (${lastText}) avec au moins 1 répétition en réserve : charge +${fmtKg(increment)} kg. Objectif : repartir à ${range.min}${unit}.`,
      };
    }
    return {
      ...base,
      load,
      targets: fill(sets, range.max),
      decision: 'hold',
      reason: `Objectif maximal atteint (${lastText}) à la dernière étape : continue à consolider la qualité.`,
    };
  }

  if (topReached && blockers.length) {
    return {
      ...base,
      load,
      targets: fill(sets, range.max),
      decision: 'hold',
      reason: `Haut de plage atteint (${lastText}), mais ${blockers.join(', ')} : ${loadable ? 'charge maintenue' : 'étape maintenue'}.`,
    };
  }

  // Pas encore au maximum : on garde la charge et on vise une répétition de plus par série.
  const step = metric === 'hold' ? 2 : 1;
  const targets = [];
  const n = sets ?? Math.max(values.length, 1);
  for (let i = 0; i < n; i++) {
    const prev = values[i] ?? values[values.length - 1] ?? range.min;
    targets.push(Math.min(range.max, Math.max(range.min, prev + step)));
  }
  return {
    ...base,
    load,
    targets,
    decision: 'hold',
    reason: manualActive
      ? `Charge corrigée manuellement (${lastText}).`
      : `${loadable ? 'Charge maintenue' : 'Étape maintenue'} : ${lastText}, objectif ${range.max}${unit} sur chaque série.${blockers.length ? ` Pas d’augmentation possible aujourd’hui : ${blockers.join(', ')}.` : ''}`,
  };
}

function fill(n, v) {
  return Array.from({ length: n ?? 3 }, () => v);
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

// Proposition d'ajouter une série (élévations latérales : 3 puis 4 séries).
export function proposeExtraSet(item, history, state) {
  if (!item.setsMax || item.setsMax <= item.sets) return false;
  if ((state?.extraSets ?? 0) >= item.setsMax - item.sets) return false;
  const recent = history.slice(-4);
  if (recent.length < 4) return false;
  return recent.every((o) => !o.pain && !o.techniqueBad && o.rir != null && o.rir >= 1);
}

// Proposition de reprendre la progression après une douleur.
export function proposeResume(history, state) {
  if (!state?.suspended) return false;
  const after = history.filter((o) => o.date > (state.suspendedAt ?? 0));
  if (after.length < 2) return false;
  return after.slice(-2).every((o) => !o.pain);
}

// Texte de la décision, avec la charge, pour l'historique.
export function describeRecommendation(rec, exercise, settings) {
  const parts = [];
  if (rec.loadMode !== 'none') parts.push(formatLoad(rec.loadMode, rec.load, settings));
  if (rec.stageName) parts.push(rec.stageName);
  return parts.join(' · ');
}
