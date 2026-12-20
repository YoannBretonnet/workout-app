// Étirements guidés de fin de séance : minuteur par étirement, passage automatique.

import { h, fmtClock } from '../dom.js';
import { photoSlots, toast } from '../components.js';
import { stretchSteps, STRETCH_SECONDS, STRETCH_PREP_SECONDS } from '../../seed/stretches.js';
import { chime, primeAudio } from '../timer.js';

export async function renderStretch(app, params) {
  const repo = app.repo;
  const template = repo.templates.find((t) => t.id === params.t);
  const steps = stretchSteps(template?.stretches);
  if (!steps.length) {
    app.go('#/');
    return h('div');
  }
  primeAudio();

  const state = { index: 0, phase: 'prep', endAt: Date.now() + STRETCH_PREP_SECONDS * 1000, pausedLeft: null, done: false };
  const root = h('div', { class: 'stack stretch' });
  const clock = h('strong', { class: 'stretch-clock' });
  const phaseLabel = h('p', { class: 'eyebrow' });
  const progress = h('div', { class: 'stretch-progress' }, h('span'));
  const body = h('div', { class: 'stack' });
  const pauseBtn = h('button', { type: 'button', class: 'btn secondary grow' }, 'Pause');

  const finish = () => {
    state.done = true;
    clearInterval(timer);
    root.replaceChildren(
      h('header', { class: 'page-head' }, h('div', null, h('p', { class: 'eyebrow' }, template.name), h('h1', null, 'Étirements terminés'))),
      h('p', null, 'Séance terminée et enregistrée.'),
      h('a', { class: 'btn primary block big', href: '#/' }, 'Retour à l’accueil'),
    );
  };

  const show = () => {
    const step = steps[state.index];
    const next = steps[state.index + 1];
    body.replaceChildren(
      h('h1', { class: 'ex-title' }, step.stretch.name),
      step.side ? h('p', { class: 'lead ok' }, step.side) : null,
      h('p', null, step.stretch.instruction),
      photoSlots(app, { id: step.stretch.id, name: step.stretch.name, category: 'skill' }),
      next ? h('p', { class: 'muted small' }, `Ensuite : ${next.stretch.name}${next.side ? ` (${next.side.toLowerCase()})` : ''}`) : h('p', { class: 'muted small' }, 'Dernier étirement.'),
    );
  };

  const go = (index) => {
    if (index >= steps.length) return finish();
    state.index = index;
    state.phase = 'prep';
    state.endAt = Date.now() + STRETCH_PREP_SECONDS * 1000;
    state.pausedLeft = null;
    pauseBtn.textContent = 'Pause';
    show();
    tick();
  };

  const tick = () => {
    if (state.done) return;
    if (!root.isConnected && root.dataset.mounted) {
      clearInterval(timer);
      return;
    }
    if (root.isConnected) root.dataset.mounted = '1';
    const left = state.pausedLeft ?? state.endAt - Date.now();
    if (state.pausedLeft == null && left <= 0) {
      if (state.phase === 'prep') {
        state.phase = 'hold';
        state.endAt = Date.now() + STRETCH_SECONDS * 1000;
        chime(repo.settings);
      } else {
        chime(repo.settings);
        go(state.index + 1);
        return;
      }
    }
    const remaining = state.pausedLeft ?? state.endAt - Date.now();
    const total = (state.phase === 'prep' ? STRETCH_PREP_SECONDS : STRETCH_SECONDS) * 1000;
    clock.textContent = fmtClock(Math.max(0, remaining) + 999);
    phaseLabel.textContent = `${state.phase === 'prep' ? 'Mets-toi en place' : 'Tiens la position'} · ${state.index + 1}/${steps.length}`;
    progress.firstChild.style.width = `${Math.min(100, Math.max(0, (1 - remaining / total) * 100))}%`;
    root.classList.toggle('holding', state.phase === 'hold');
  };

  pauseBtn.addEventListener('click', () => {
    if (state.pausedLeft == null) {
      state.pausedLeft = Math.max(0, state.endAt - Date.now());
      pauseBtn.textContent = 'Reprendre';
    } else {
      state.endAt = Date.now() + state.pausedLeft;
      state.pausedLeft = null;
      pauseBtn.textContent = 'Pause';
    }
    tick();
  });

  root.append(
    h('header', { class: 'page-head' }, h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, `${template.name} · étirements`), h('p', { class: 'muted small' }, `${steps.length} étapes, ${STRETCH_SECONDS} s chacune`))),
    h('section', { class: 'card stretch-timer' }, phaseLabel, clock, progress),
    body,
    h(
      'div',
      { class: 'row gap' },
      pauseBtn,
      h('button', { type: 'button', class: 'btn secondary grow', onclick: () => go(state.index + 1) }, 'Passer'),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn ghost block',
        onclick: () => {
          finish();
          toast('Étirements arrêtés');
          app.go('#/');
        },
      },
      'Arrêter les étirements',
    ),
  );
  const timer = setInterval(tick, 200);
  go(0);
  return root;
}
