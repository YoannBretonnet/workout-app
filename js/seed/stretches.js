// Étirements de fin de séance (validés le 20 décembre 2026).
// 30 s par étirement, par côté s'il est unilatéral.

export const STRETCH_SECONDS = 30;
export const STRETCH_PREP_SECONDS = 5;

export const STRETCHES = [
  {
    id: 'stretch-quad-standing',
    name: 'Quadriceps debout',
    unilateral: true,
    instruction: 'Debout, attrape la cheville derrière toi, genoux serrés, bassin légèrement rentré. Appuie-toi au mur si besoin.',
  },
  {
    id: 'stretch-hip-flexor-lunge',
    name: 'Fléchisseurs de hanche en fente basse',
    unilateral: true,
    instruction: 'Genou arrière au sol, bassin rentré, avance doucement le bassin jusqu’à sentir l’étirement à l’avant de la hanche arrière.',
  },
  {
    id: 'stretch-hamstring-seated',
    name: 'Ischios assis',
    unilateral: true,
    instruction: 'Assis, une jambe tendue, l’autre pliée. Penche-toi en avant depuis les hanches, dos long, sans forcer.',
  },
  {
    id: 'stretch-glute-figure4',
    name: 'Fessiers en figure 4',
    unilateral: true,
    instruction: 'Sur le dos, cheville posée sur le genou opposé. Tire doucement la cuisse du dessous vers la poitrine.',
  },
  {
    id: 'stretch-calf-wall',
    name: 'Mollets au mur',
    unilateral: true,
    instruction: 'Mains au mur, jambe arrière tendue, talon au sol. Avance le bassin jusqu’à sentir l’étirement du mollet.',
  },
  {
    id: 'stretch-chest-doorway',
    name: 'Pectoraux à l’encadrement de porte',
    unilateral: false,
    instruction: 'Avant-bras posés sur l’encadrement, coudes à hauteur d’épaules. Avance doucement le buste. Recule si l’avant de l’épaule devient douloureux.',
  },
  {
    id: 'stretch-lats-child',
    name: 'Dorsaux bras tendus, posture de l’enfant',
    unilateral: false,
    instruction: 'À genoux, fesses vers les talons, bras tendus devant toi, poitrine vers le sol. Décale les mains d’un côté puis de l’autre pour accentuer.',
  },
  {
    id: 'stretch-triceps-overhead',
    name: 'Triceps au-dessus de la tête',
    unilateral: true,
    instruction: 'Coude levé au-dessus de la tête, main dans le dos. L’autre main tire doucement le coude vers l’arrière.',
  },
  {
    id: 'stretch-biceps-wall',
    name: 'Biceps contre le mur',
    unilateral: true,
    instruction: 'Paume contre le mur à hauteur d’épaule, bras tendu derrière toi. Tourne doucement le buste du côté opposé.',
  },
  {
    id: 'stretch-wrists',
    name: 'Poignets, fléchisseurs et extenseurs',
    unilateral: true,
    instruction: 'Bras tendu devant toi : tire les doigts vers toi paume vers l’avant pendant 15 s, puis le dos de la main vers toi pendant 15 s.',
  },
  {
    id: 'stretch-rear-shoulder',
    name: 'Épaule arrière, bras croisé',
    unilateral: true,
    instruction: 'Bras tendu devant la poitrine. L’autre main le ramène vers toi au-dessus du coude, épaule basse.',
  },
  {
    id: 'stretch-knees-chest',
    name: 'Genoux à la poitrine',
    unilateral: false,
    instruction: 'Sur le dos, ramène les deux genoux vers la poitrine et relâche le bas du dos.',
  },
];

export const STRETCH_PLANS = {
  s1: ['stretch-quad-standing', 'stretch-hip-flexor-lunge', 'stretch-hamstring-seated', 'stretch-glute-figure4', 'stretch-calf-wall', 'stretch-chest-doorway'],
  s2: ['stretch-lats-child', 'stretch-chest-doorway', 'stretch-triceps-overhead', 'stretch-biceps-wall', 'stretch-wrists'],
  s3: ['stretch-hamstring-seated', 'stretch-glute-figure4', 'stretch-hip-flexor-lunge', 'stretch-quad-standing', 'stretch-calf-wall', 'stretch-knees-chest'],
  s4: ['stretch-lats-child', 'stretch-rear-shoulder', 'stretch-triceps-overhead', 'stretch-biceps-wall', 'stretch-wrists', 'stretch-hip-flexor-lunge'],
};

export const STRETCHES_BY_ID = Object.fromEntries(STRETCHES.map((s) => [s.id, s]));

// Étapes de la routine : un étirement unilatéral donne deux étapes (gauche, droite).
export function stretchSteps(ids) {
  const steps = [];
  for (const id of ids ?? []) {
    const s = STRETCHES_BY_ID[id];
    if (!s) continue;
    if (s.unilateral) {
      steps.push({ stretch: s, side: 'Côté gauche' });
      steps.push({ stretch: s, side: 'Côté droit' });
    } else {
      steps.push({ stretch: s, side: null });
    }
  }
  return steps;
}

export function stretchSeconds(ids) {
  return stretchSteps(ids).length * (STRETCH_SECONDS + STRETCH_PREP_SECONDS);
}
