import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test('hors connexion : chaque fichier de l’application est mis en cache', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const files = [...walk(join(root, 'js')), ...walk(join(root, 'css')), ...walk(join(root, 'icons'))].map((p) => `./${relative(root, p)}`);
  for (const f of files) assert.ok(sw.includes(`'${f}'`), `${f} absent du service worker`);
  const listed = [...sw.matchAll(/'(\.\/[^']+)'/g)].map((m) => m[1]).filter((p) => p !== './');
  for (const p of listed) assert.ok(existsSync(join(root, p)), `${p} listé mais introuvable`);
});

test('aucun tiret cadratin dans les textes de l’application', () => {
  const files = [...walk(join(root, 'js')), join(root, 'index.html'), join(root, 'manifest.webmanifest')];
  for (const f of files) assert.ok(!readFileSync(f, 'utf8').includes('\u2014'), `tiret cadratin dans ${relative(root, f)}`);
});

test('photos intégrées : chaque fichier est déclaré à l’application et mis en cache', async () => {
  const { BUNDLED_PHOTOS } = await import('../js/seed/photos.js');
  const swPhotos = readFileSync(join(root, 'sw-photos.js'), 'utf8');
  const dir = join(root, 'photos');
  const files = existsSync(dir) ? walk(dir).map((p) => `./${relative(root, p)}`) : [];
  for (const f of files) {
    assert.ok(swPhotos.includes(`'${f}'`) || swPhotos.includes(`"${f}"`), `${f} absent du cache`);
    const [, , id, name] = f.split('/');
    assert.ok(BUNDLED_PHOTOS[id]?.includes(name.replace('.jpg', '')), `${f} non déclaré`);
  }
  for (const [id, slots] of Object.entries(BUNDLED_PHOTOS)) {
    for (const slot of slots) assert.ok(existsSync(join(dir, id, `${slot}.jpg`)), `photos/${id}/${slot}.jpg manquant`);
  }
});
