// Modes de charge et formatage. Une charge est toujours stockée telle que saisie,
// avec son mode ; le total n'est calculé que pour les graphiques et les records.

export const LOAD_MODES = {
  barbell_side: { label: 'Barre, charge par côté', short: 'par côté' },
  barbell_total: { label: 'Barre, charge totale', short: 'total' },
  dumbbell_each: { label: 'Haltères, charge par haltère', short: 'par haltère' },
  single: { label: 'Un haltère ou un disque', short: 'haltère ou disque' },
  machine: { label: 'Machine', short: 'machine' },
  cable: { label: 'Poulie', short: 'poulie' },
  bodyweight: { label: 'Poids du corps (lest ou assistance)', short: 'poids du corps' },
  none: { label: 'Sans charge', short: '' },
};

export function fmtKg(value) {
  if (value == null || Number.isNaN(value)) return '';
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace('.', ',');
}

// Texte complet d'une charge, par exemple « 20 kg par côté (60 kg au total) ».
export function formatLoad(mode, value, { barWeight = 20 } = {}) {
  if (mode === 'none') return 'Sans charge';
  if (value == null) return 'À calibrer';
  switch (mode) {
    case 'barbell_side':
      return `${fmtKg(value)} kg par côté (${fmtKg(barWeight + 2 * value)} kg au total)`;
    case 'barbell_total':
      return `${fmtKg(value)} kg au total`;
    case 'dumbbell_each':
      return `${fmtKg(value)} kg par haltère`;
    case 'single':
      return `${fmtKg(value)} kg (haltère ou disque)`;
    case 'machine':
      return `${fmtKg(value)} kg (machine)`;
    case 'cable':
      return `${fmtKg(value)} kg (poulie)`;
    case 'bodyweight':
      if (value > 0) return `Lest +${fmtKg(value)} kg`;
      if (value < 0) return `Assistance ${fmtKg(-value)} kg`;
      return 'Poids du corps';
    default:
      return `${fmtKg(value)} kg`;
  }
}

// Version courte pour les lignes de série.
export function formatLoadShort(mode, value) {
  if (mode === 'none') return '';
  if (value == null) return '?';
  if (mode === 'bodyweight') {
    if (value > 0) return `+${fmtKg(value)} kg`;
    if (value < 0) return `−${fmtKg(-value)} kg`;
    return 'PDC';
  }
  return `${fmtKg(value)} kg`;
}

// Charge réellement déplacée, utilisée pour estimer la performance.
export function effectiveLoad(mode, value, { barWeight = 20, bodyweight = null } = {}) {
  const v = value ?? 0;
  switch (mode) {
    case 'barbell_side':
      return barWeight + 2 * v;
    case 'bodyweight':
      return (bodyweight ?? 70) + v;
    case 'none':
      return bodyweight ?? 70;
    default:
      return v;
  }
}
