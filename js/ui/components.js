import { h, clear, fmtNum, parseNum, icon } from './dom.js';
import { BUNDLED_PHOTOS } from '../seed/photos.js';

// Choix unique en boutons.
export function segmented(options, value, onChange, { cls = '' } = {}) {
  const wrap = h('div', { class: `seg ${cls}`, role: 'radiogroup' });
  const render = (v) => {
    clear(wrap);
    for (const o of options) {
      wrap.append(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn${o.value === v ? ' on' : ''}${o.recommended ? ' rec' : ''}`,
            role: 'radio',
            'aria-checked': o.value === v ? 'true' : 'false',
            onclick: () => {
              render(o.value);
              onChange(o.value);
            },
          },
          o.label,
        ),
      );
    }
  };
  render(value);
  return wrap;
}

// Choix multiple en pastilles.
export function chips(options, values, onChange) {
  const set = new Set(values);
  const wrap = h('div', { class: 'chips' });
  for (const o of options) {
    const b = h('button', { type: 'button', class: `chip${set.has(o.value) ? ' on' : ''}` }, o.label);
    b.addEventListener('click', () => {
      if (set.has(o.value)) set.delete(o.value);
      else set.add(o.value);
      b.classList.toggle('on');
      onChange([...set]);
    });
    wrap.append(b);
  }
  return wrap;
}

// Saisie numérique avec grands boutons − et +.
export function stepper({ label, value, step = 1, min = null, unit = '', allowEmpty = false, onChange }) {
  let current = value;
  const input = h('input', {
    class: 'stepper-input',
    type: 'text',
    inputmode: 'decimal',
    value: current == null ? '' : fmtNum(current, 2),
    placeholder: allowEmpty ? '?' : '0',
    'aria-label': label,
  });
  const set = (v) => {
    if (v != null && min != null && v < min) v = min;
    current = v == null ? null : Math.round(v * 100) / 100;
    input.value = current == null ? '' : fmtNum(current, 2);
    onChange(current);
  };
  input.addEventListener('focus', () => input.select());
  input.addEventListener('change', () => set(parseNum(input.value)));
  return h(
    'div',
    { class: 'stepper' },
    h('div', { class: 'stepper-label' }, label, unit ? h('span', { class: 'muted' }, ` (${unit})`) : null),
    h(
      'div',
      { class: 'stepper-row' },
      h('button', { type: 'button', class: 'step-btn', 'aria-label': `${label} moins`, onclick: () => set((current ?? 0) - step) }, '−'),
      input,
      h('button', { type: 'button', class: 'step-btn', 'aria-label': `${label} plus`, onclick: () => set((current ?? 0) + step) }, '+'),
    ),
  );
}

// Panneau bas (feuille modale).
let openSheet = null;
export function sheet(title, content, { onClose } = {}) {
  closeSheet();
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => closeSheet() });
  const panel = h(
    'div',
    { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Fermer', onclick: () => closeSheet() }, icon('close'))),
    h('div', { class: 'sheet-body' }, content),
  );
  const root = h('div', { class: 'sheet-root' }, backdrop, panel);
  document.body.append(root);
  openSheet = { root, onClose };
  return panel;
}

export function closeSheet() {
  if (!openSheet) return;
  const { root, onClose } = openSheet;
  openSheet = null;
  root.remove();
  onClose?.();
}

export function confirmSheet(title, text, { confirm = 'Confirmer', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const done = (v) => {
      answered = true;
      closeSheet();
      resolve(v);
    };
    sheet(
      title,
      h(
        'div',
        null,
        h('p', null, text),
        h(
          'div',
          { class: 'row gap' },
          h('button', { type: 'button', class: 'btn secondary grow', onclick: () => done(false) }, 'Annuler'),
          h('button', { type: 'button', class: `btn ${danger ? 'danger' : 'primary'} grow`, onclick: () => done(true) }, confirm),
        ),
      ),
      { onClose: () => !answered && resolve(false) },
    );
  });
}

export function toast(message) {
  const t = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, 2600);
}

// Photos : deux emplacements (départ et fin), remplaçables depuis l'appareil photo.
const SLOT_LABELS = {
  start: ['Départ', 'Mise en place'],
  end: ['Fin', 'Maintien'],
};

// Photos intégrées au site (dossier photos/), remplaçables depuis le téléphone.
export function bundledPhoto(exercise, slot) {
  return BUNDLED_PHOTOS[exercise.id]?.includes(slot) ? `photos/${exercise.id}/${slot}.jpg` : null;
}

export function photoSlots(app, exercise, { editable = true } = {}) {
  const isHold = exercise.metric === 'hold' || exercise.category === 'skill';
  const wrap = h('div', { class: 'photos' });
  for (const slot of ['start', 'end']) {
    const label = SLOT_LABELS[slot][isHold ? 1 : 0];
    const fig = h('figure', { class: 'photo' });
    wrap.append(fig);
    const draw = async () => {
      clear(fig);
      const blob = await app.repo.photo(exercise.id, slot);
      const bundled = bundledPhoto(exercise, slot);
      const alt = `${exercise.name} : ${label.toLowerCase()}`;
      if (blob) {
        const url = URL.createObjectURL(blob);
        const img = h('img', { src: url, alt, loading: 'lazy' });
        img.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
        img.addEventListener('click', () => viewPhoto({ blob }, `${exercise.name} · ${label}`));
        fig.append(img);
      } else if (bundled) {
        const img = h('img', { src: bundled, alt, loading: 'lazy' });
        img.addEventListener('click', () => viewPhoto({ src: bundled }, `${exercise.name} · ${label}`));
        fig.append(img);
      } else {
        fig.append(h('div', { class: 'photo-empty' }, icon('camera'), h('span', null, `Photo : ${label.toLowerCase()}`)));
      }
      fig.append(h('figcaption', null, label));
      if (editable) {
        const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'sr-only', 'aria-label': `Choisir la photo ${label}` });
        input.addEventListener('change', async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            const resized = await resizeImage(file, 1200);
            await app.repo.setPhoto(exercise.id, slot, resized);
            draw();
          } catch {
            toast('Image illisible');
          }
        });
        const actions = h(
          'div',
          { class: 'photo-actions' },
          h('label', { class: 'link-btn' }, input, blob || bundled ? 'Remplacer' : 'Ajouter'),
          blob
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'link-btn muted',
                  onclick: async () => {
                    const text = bundled ? `Revenir à la photo d’origine pour « ${label} » de ${exercise.name} ?` : `Supprimer la photo « ${label} » de ${exercise.name} ?`;
                    if (await confirmSheet(bundled ? 'Photo d’origine' : 'Supprimer la photo', text, { confirm: bundled ? 'Revenir à l’origine' : 'Supprimer', danger: !bundled })) {
                      await app.repo.deletePhoto(exercise.id, slot);
                      draw();
                    }
                  },
                },
                bundled ? 'Photo d’origine' : 'Supprimer',
              )
            : null,
        );
        fig.append(actions);
      }
    };
    draw();
  }
  return wrap;
}

function viewPhoto({ blob, src }, title) {
  const url = blob ? URL.createObjectURL(blob) : src;
  sheet(title, h('img', { src: url, alt: title, class: 'photo-full' }), { onClose: () => blob && URL.revokeObjectURL(url) });
}

export async function resizeImage(file, max) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const hgt = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hgt;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, hgt);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('conversion'))), 'image/jpeg', 0.82));
}

// Graphique en ligne simple. points : [{ x: date, y }]
export function lineChart(points, { height = 160, target = null, yFormat = (v) => fmtNum(v), label = '' } = {}) {
  if (points.length < 2) return h('p', { class: 'muted small' }, points.length ? 'Une seule valeur pour l’instant.' : 'Pas encore de données.');
  const W = 320;
  const H = height;
  const pad = { l: 36, r: 8, t: 10, b: 22 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y).concat(target != null ? [target] : []);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  if (y0 === y1) {
    y0 -= 1;
    y1 += 1;
  }
  const span = y1 - y0;
  y0 -= span * 0.08;
  y1 += span * 0.08;
  const sx = (x) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const sy = (y) => pad.t + (1 - (y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const el = (name, attrs, text) => {
    const e = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    svg.append(e);
    return e;
  };
  for (const v of [y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1]) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: sy(v), y2: sy(v), class: 'grid' });
    el('text', { x: pad.l - 4, y: sy(v) + 3, class: 'axis', 'text-anchor': 'end' }, yFormat(v));
  }
  if (target != null) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: sy(target), y2: sy(target), class: 'target' });
    el('text', { x: W - pad.r, y: sy(target) - 4, class: 'axis', 'text-anchor': 'end' }, `objectif ${yFormat(target)}`);
  }
  el('path', { d: path, class: 'line' });
  for (const p of points) el('circle', { cx: sx(p.x), cy: sy(p.y), r: 2.6, class: 'dot' });
  const d = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  el('text', { x: pad.l, y: H - 5, class: 'axis' }, d(x0));
  el('text', { x: W - pad.r, y: H - 5, class: 'axis', 'text-anchor': 'end' }, d(x1));
  return svg;
}

// Barres horizontales : items [{ label, value, value2, text }]
export function barList(items, { max = null, legend = null } = {}) {
  const m = max ?? Math.max(1, ...items.map((i) => (i.value ?? 0) + (i.value2 ?? 0)));
  return h(
    'div',
    { class: 'bars' },
    legend,
    items.map((i) =>
      h(
        'div',
        { class: 'bar-row' },
        h('span', { class: 'bar-label' }, i.label),
        h(
          'span',
          { class: 'bar-track' },
          h('span', { class: 'bar a', style: { width: `${((i.value ?? 0) / m) * 100}%` } }),
          i.value2 ? h('span', { class: 'bar b', style: { width: `${(i.value2 / m) * 100}%` } }) : null,
        ),
        h('span', { class: 'bar-value' }, i.text ?? fmtNum(i.value)),
      ),
    ),
  );
}

export function emptyState(text) {
  return h('p', { class: 'empty' }, text);
}
