// Programme initial : cycle de quatre séances (cahier des charges, section 2).
// Pull Ups, Chin Ups et Dips en 6 à 12 répétitions (décision du 9 décembre 2026).
// stretches : étirements de fin de séance (validés le 20 décembre 2026).
// heavyGroups sert à repérer deux séances lourdes du même groupe à moins de 48 h.

import { STRETCH_PLANS } from './stretches.js';

export const TEMPLATES = [
  {
    id: 's1',
    order: 0,
    name: 'Séance 1',
    title: 'Musculation, dominante quadriceps',
    heavyGroups: ['jambes'],
    stretches: STRETCH_PLANS.s1,
    items: [
      { exerciseId: 'back-squat', sets: 3, repMin: 6, repMax: 10 },
      { exerciseId: 'bulgarian-split-squat', sets: 3, repMin: 8, repMax: 12 },
      { exerciseId: 'seated-leg-curl', sets: 3, repMin: 10, repMax: 15 },
      { exerciseId: 'incline-dumbbell-bench-press', sets: 3, repMin: 8, repMax: 12 },
      { exerciseId: 'cable-lateral-raise', sets: 3, setsMax: 4, repMin: 12, repMax: 20 },
      { exerciseId: 'calf-press', sets: 3, repMin: 10, repMax: 15 },
    ],
  },
  {
    id: 's2',
    order: 1,
    name: 'Séance 2',
    title: 'Calisthenics, force et équilibre',
    heavyGroups: ['tirage', 'poussée'],
    stretches: STRETCH_PLANS.s2,
    items: [
      { exerciseId: 'handstand', practice: { min: 5, max: 10 } },
      { exerciseId: 'pull-ups', sets: 3, repMin: 6, repMax: 12 },
      { exerciseId: 'dips', sets: 3, repMin: 6, repMax: 12 },
      { exerciseId: 'australian-pull-ups', sets: 3, repMin: 8, repMax: 15 },
      { exerciseId: 'pike-push-ups', sets: 3, repMin: 6, repMax: 12 },
      { exerciseId: 'tuck-l-sit', sets: 3 },
      { exerciseId: 'incline-dumbbell-curl', sets: 2, repMin: 10, repMax: 15 },
      { exerciseId: 'face-pull', sets: 2, repMin: 12, repMax: 20 },
    ],
  },
  {
    id: 's3',
    order: 2,
    name: 'Séance 3',
    title: 'Musculation, chaîne postérieure',
    heavyGroups: ['jambes'],
    stretches: STRETCH_PLANS.s3,
    items: [
      { exerciseId: 'romanian-deadlift', sets: 3, repMin: 8, repMax: 12 },
      { exerciseId: 'barbell-hip-thrust', sets: 3, repMin: 8, repMax: 12 },
      { exerciseId: 'leg-extension', sets: 3, repMin: 10, repMax: 15 },
      { exerciseId: 'seated-leg-curl', sets: 3, repMin: 10, repMax: 15 },
      { exerciseId: 'cable-lateral-raise', sets: 3, setsMax: 4, repMin: 12, repMax: 20 },
      { exerciseId: 'standing-calf-raise', sets: 3, repMin: 10, repMax: 15 },
      { exerciseId: 'cable-crunch', sets: 3, repMin: 10, repMax: 15 },
    ],
  },
  {
    id: 's4',
    order: 3,
    name: 'Séance 4',
    title: 'Calisthenics, hypertrophie et maîtrise corporelle',
    heavyGroups: ['tirage', 'poussée'],
    stretches: STRETCH_PLANS.s4,
    items: [
      { exerciseId: 'front-lever', practice: { min: 5, max: 10 } },
      { exerciseId: 'chin-ups', sets: 3, repMin: 6, repMax: 12 },
      { exerciseId: 'deficit-push-ups', sets: 3, repMin: 8, repMax: 15 },
      { exerciseId: 'ring-rows', sets: 3, repMin: 8, repMax: 15 },
      { exerciseId: 'ring-triceps-extension', sets: 3, repMin: 10, repMax: 15 },
      { exerciseId: 'hanging-leg-raises', sets: 3, repMin: 8, repMax: 15 },
      { exerciseId: 'hammer-curl', sets: 2, repMin: 10, repMax: 15 },
      { exerciseId: 'reverse-pec-deck', sets: 2, repMin: 12, repMax: 20 },
    ],
  },
];

// Réglages par défaut (règles validées le 9 décembre 2026, toutes modifiables).
export const DEFAULT_SETTINGS = {
  barWeight: 20,
  restHeavy: 150,
  restCompound: 120,
  restIsolation: 90,
  restSkill: 120,
  restBetweenExercises: 150,
  incBarbellSide: 1.25,
  incBarbellTotal: 2.5,
  incDumbbell: 2,
  incMachine: 2.5,
  incCable: 2.5,
  incBodyweight: 2.5,
  cycleIndex: 0,
  timerSound: true,
  timerVibrate: true,
  wakeLock: true,
  theme: 'auto',
  lastExportAt: null,
  deload: null,
  startWeight: 69,
  targetWeight: 75,
  reviewWeeks: 15,
  lastReviewAt: null,
  seedVersion: 3,
};

export function defaultIncrement(exercise, settings) {
  if (exercise.increment != null) return exercise.increment;
  switch (exercise.loadMode) {
    case 'barbell_side':
      return settings.incBarbellSide;
    case 'barbell_total':
      return settings.incBarbellTotal;
    case 'dumbbell_each':
    case 'single':
      return settings.incDumbbell;
    case 'machine':
      return settings.incMachine;
    case 'cable':
      return settings.incCable;
    case 'bodyweight':
      return settings.incBodyweight;
    default:
      return 0;
  }
}
