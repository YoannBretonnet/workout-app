// Démarrage, navigation et thème.

import { Repo } from './data/repo.js';
import { h, clear, icon } from './ui/dom.js';
import { closeSheet } from './ui/components.js';
import { startTicker, requestWakeLock, releaseWakeLock } from './ui/timer.js';
import { renderHome } from './ui/screens/home.js';
import { renderStart, renderSession, renderExercise } from './ui/screens/session.js';
import { renderProgram } from './ui/screens/program.js';
import { renderLibrary, renderExerciseDetail } from './ui/screens/library.js';
import { renderProgress } from './ui/screens/progress.js';
import { renderReview } from './ui/screens/review.js';
import { renderSettings } from './ui/screens/settings.js';
import { renderStretch } from './ui/screens/stretch.js';

const VERSION = '1.2.0';

const ROUTES = [
  { re: /^#\/?$/, view: renderHome, tab: 'home' },
  { re: /^#\/start$/, view: renderStart, session: true },
  { re: /^#\/session$/, view: renderSession, session: true },
  { re: /^#\/session\/ex\/([\w-]+)$/, view: renderExercise, keys: ['id'], session: true },
  { re: /^#\/stretch$/, view: renderStretch, session: true, stretch: true },
  { re: /^#\/program$/, view: renderProgram, tab: 'program' },
  { re: /^#\/library$/, view: renderLibrary, tab: 'library' },
  { re: /^#\/library\/([\w-]+)$/, view: renderExerciseDetail, keys: ['id'], tab: 'library' },
  { re: /^#\/progress$/, view: renderProgress, tab: 'progress' },
  { re: /^#\/review$/, view: renderReview, tab: 'progress' },
  { re: /^#\/settings$/, view: renderSettings, tab: 'home' },
];

const TABS = [
  { id: 'home', label: 'Accueil', href: '#/', icon: 'home' },
  { id: 'program', label: 'Programme', href: '#/program', icon: 'program' },
  { id: 'library', label: 'Exercices', href: '#/library', icon: 'library' },
  { id: 'progress', label: 'Progrès', href: '#/progress', icon: 'progress' },
];

function parseHash() {
  const raw = location.hash || '#/';
  const [path, query = ''] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (m) {
      (r.keys ?? []).forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { route: r, params };
    }
  }
  return { route: ROUTES[0], params };
}

async function main() {
  const root = document.getElementById('app');
  let repo;
  try {
    repo = await Repo.open(indexedDB);
  } catch (e) {
    root.replaceChildren(h('div', { class: 'stack pad' }, h('h1', null, 'Stockage indisponible'), h('p', null, `L’application ne peut pas ouvrir sa base de données sur ce navigateur (${e?.message ?? e}).`)));
    return;
  }

  const main = h('main', { class: 'view' });
  const nav = h('nav', { class: 'tabbar', 'aria-label': 'Navigation principale' });
  root.replaceChildren(main, nav);

  const app = {
    repo,
    version: VERSION,
    activeWorkout: await repo.currentWorkout(),
    pendingRest: null,
    wantWakeLock: false,
    go(hash) {
      if (location.hash === hash) app.render();
      else location.hash = hash;
    },
    async render() {
      const { route, params } = parseHash();
      const scroll = window.scrollY;
      const sameRoute = app.lastHash === location.hash;
      app.lastHash = location.hash;
      let view;
      try {
        view = await route.view(app, params);
      } catch (e) {
        console.error(e);
        view = h('div', { class: 'stack' }, h('h1', null, 'Erreur'), h('p', null, String(e?.message ?? e)), h('a', { class: 'btn secondary', href: '#/' }, 'Retour à l’accueil'));
      }
      clear(main).append(view);
      document.body.classList.toggle('in-session', Boolean(route.session));
      renderNav(route.tab);
      window.scrollTo(0, sameRoute ? scroll : 0);
      app.wantWakeLock = Boolean(route.session && repo.settings.wakeLock && (app.activeWorkout || route.stretch));
      if (app.wantWakeLock) requestWakeLock();
      else releaseWakeLock();
    },
    applyTheme() {
      const t = repo.settings.theme;
      const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121826' : '#1f2a44');
    },
  };
  window.__app = app;

  function renderNav(active) {
    clear(nav);
    for (const t of TABS) {
      nav.append(h('a', { href: t.href, class: `tab${t.id === active ? ' on' : ''}`, 'aria-current': t.id === active ? 'page' : null }, icon(t.icon), h('span', null, t.label)));
    }
  }

  app.applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => app.applyTheme());
  window.addEventListener('hashchange', () => {
    closeSheet();
    app.render();
  });
  startTicker(app);

  // Séance en cours : on y revient directement au lancement.
  if (app.activeWorkout && (!location.hash || location.hash === '#/')) location.hash = '#/session';
  await app.render();

  // Stockage persistant (évite l'effacement automatique par le navigateur).
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* sans effet */
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

main();
