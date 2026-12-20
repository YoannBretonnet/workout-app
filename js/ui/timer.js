// Temps écoulé de la séance et chronomètre de récupération.
// Le chrono est calculé sur son heure de fin : il reste juste même si Android met la page en pause.

import { fmtClock } from './dom.js';

let audioCtx = null;
let wakeLock = null;

export function primeAudio() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {
    audioCtx = null;
  }
}

function beep() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  for (let i = 0; i < 3; i++) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t0 + i * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.3, t0 + i * 0.35 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.35 + 0.22);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0 + i * 0.35);
    osc.stop(t0 + i * 0.35 + 0.25);
  }
}

// Signal court (changement d'étirement).
export function chime(settings) {
  if (settings.timerVibrate && navigator.vibrate) navigator.vibrate(150);
  if (settings.timerSound && audioCtx) {
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.32);
  }
}

export function signal(settings) {
  if (settings.timerVibrate && navigator.vibrate) navigator.vibrate([300, 150, 300]);
  if (settings.timerSound) beep();
}

export function startTicker(app) {
  setInterval(() => tick(app), 250);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick(app);
      if (app.wantWakeLock) requestWakeLock();
    }
  });
}

function tick(app) {
  const w = app.activeWorkout;
  const now = Date.now();
  for (const el of document.querySelectorAll('[data-elapsed]')) {
    el.textContent = w ? fmtClock(now - w.startedAt) : '';
  }
  const timer = w?.timer;
  for (const el of document.querySelectorAll('[data-timer]')) {
    if (!timer) {
      el.textContent = '';
      continue;
    }
    const remaining = timer.endAt - now;
    el.textContent = remaining > 0 ? fmtClock(remaining + 999) : 'Repos terminé';
    el.closest('.timer-bar')?.classList.toggle('done', remaining <= 0);
    const bar = el.closest('.timer-bar')?.querySelector('.timer-progress');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, (remaining / (timer.total * 1000)) * 100))}%`;
  }
  if (timer && !timer.signaled && timer.endAt <= now) {
    timer.signaled = true;
    signal(app.repo.settings);
    app.repo.saveWorkout(w);
  }
}

export async function startRest(app, w, seconds, exerciseId, kind = 'sets') {
  primeAudio();
  w.timer = { endAt: Date.now() + seconds * 1000, total: seconds, exerciseId, kind, signaled: false };
  await app.repo.saveWorkout(w);
  tick(app);
}

export async function adjustRest(app, w, delta) {
  if (!w.timer) return;
  w.timer.endAt += delta * 1000;
  w.timer.total = Math.max(1, w.timer.total + delta);
  if (w.timer.endAt > Date.now()) w.timer.signaled = false;
  await app.repo.saveWorkout(w);
  tick(app);
}

export async function stopRest(app, w) {
  w.timer = null;
  await app.repo.saveWorkout(w);
  tick(app);
}

export async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    }
  } catch {
    wakeLock = null;
  }
}

export async function releaseWakeLock() {
  try {
    await wakeLock?.release();
  } catch {
    /* rien */
  }
  wakeLock = null;
}
