// Export et restauration de l'intégralité des données. Les photos sont converties en
// texte (data URL) pour tenir dans un seul fichier JSON.

import { STORES, DB_VERSION } from './db.js';

export const BACKUP_APP = 'workout-app';

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${bytesToBase64(buf)}`;
}

export function dataUrlToBlob(url) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new Error('Image invalide dans la sauvegarde');
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
}

export async function exportAll(db, now = Date.now()) {
  const stores = {};
  for (const name of Object.keys(STORES)) {
    const rows = await db.getAll(name);
    if (name === 'media') {
      stores[name] = await Promise.all(rows.map(async (r) => ({ ...r, blob: undefined, dataUrl: await blobToDataUrl(r.blob) })));
    } else {
      stores[name] = rows;
    }
  }
  return { app: BACKUP_APP, schemaVersion: DB_VERSION, exportedAt: now, stores };
}

export function validateBackup(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object') return { ok: false, errors: ['Fichier illisible'] };
  if (obj.app !== BACKUP_APP) errors.push('Ce fichier ne vient pas de cette application');
  if (typeof obj.schemaVersion !== 'number') errors.push('Version du schéma absente');
  else if (obj.schemaVersion > DB_VERSION) errors.push('Sauvegarde créée par une version plus récente de l’application');
  if (!obj.stores || typeof obj.stores !== 'object') errors.push('Données absentes');
  else {
    for (const [name, def] of Object.entries(STORES)) {
      const rows = obj.stores[name];
      if (rows === undefined) continue;
      if (!Array.isArray(rows)) {
        errors.push(`Magasin « ${name} » invalide`);
        continue;
      }
      if (rows.some((r) => !r || r[def.keyPath] === undefined)) errors.push(`Entrée sans identifiant dans « ${name} »`);
    }
    for (const name of Object.keys(obj.stores)) {
      if (!STORES[name]) errors.push(`Magasin inconnu : ${name}`);
    }
    if (!obj.stores.exercises?.length || !obj.stores.templates?.length) errors.push('Programme ou exercices manquants');
  }
  return { ok: errors.length === 0, errors };
}

export async function importAll(db, obj) {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.errors.join(' ; '));
  const data = {};
  for (const name of Object.keys(STORES)) {
    const rows = obj.stores[name] ?? [];
    data[name] =
      name === 'media'
        ? rows.map((r) => {
            const { dataUrl, ...rest } = r;
            return { ...rest, blob: dataUrlToBlob(dataUrl) };
          })
        : rows;
  }
  await db.replaceAll(data);
  return summarize(obj);
}

export function summarize(obj) {
  const s = obj.stores ?? {};
  return {
    workouts: (s.workouts ?? []).length,
    sets: (s.sets ?? []).length,
    photos: (s.media ?? []).length,
    exportedAt: obj.exportedAt,
  };
}
