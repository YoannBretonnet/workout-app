// Programme : séances du cycle, modifiables (exercices, séries, plages, repos, ordre).

import { h, icon, fmtRest } from '../dom.js';
import { sheet, closeSheet, confirmSheet, stepper, toast } from '../components.js';
import { estimateDuration, MAX_SESSION_MINUTES, restSecondsFor } from '../../domain/duration.js';
import { stretchSeconds, STRETCHES_BY_ID } from '../../seed/stretches.js';

function itemSummary(item, ex) {
  if (item.practice) return `${item.practice.min} à ${item.practice.max} min`;
  const sets = item.setsMax ? `${item.sets} à ${item.setsMax}` : `${item.sets}`;
  const stageHold = ex?.stages?.[0]?.metric === 'hold' || ex?.metric === 'hold';
  if (stageHold && item.repMin == null) return `${sets} maintiens`;
  return `${sets} × ${item.repMin} à ${item.repMax}`;
}

export async function renderProgram(app) {
  const repo = app.repo;
  const extra = Object.fromEntries(Object.values(repo.states).map((s) => [s.exerciseId, s.extraSets ?? 0]));
  const nextId = repo.nextTemplate()?.id;

  const sections = repo.templates.map((t, ti) => {
    const minutes = estimateDuration(t, repo.exercises, repo.settings, { extraSets: extra });
    return h(
      'section',
      { class: 'card template' },
      h(
        'div',
        { class: 'row between' },
        h('div', null, h('p', { class: 'eyebrow' }, `${t.name}${t.id === nextId ? ' · prochaine' : ''}`), h('h2', null, t.title)),
        h('button', { type: 'button', class: 'link-btn', onclick: () => editTemplate(app, t) }, 'Renommer'),
      ),
      h('p', { class: `small ${minutes > MAX_SESSION_MINUTES ? 'warn' : 'muted'}` }, `Durée estimée : ${minutes} min${minutes > MAX_SESSION_MINUTES ? ` (au-delà de ${MAX_SESSION_MINUTES} min)` : ''}${t.stretches?.length ? `, puis ${Math.round(stretchSeconds(t.stretches) / 60)} min d’étirements` : ''}`),
      h(
        'ul',
        { class: 'items' },
        t.items.map((item, i) => {
          const ex = repo.exercises[item.exerciseId];
          const rest = repo.state(item.exerciseId).restOverride ?? (ex ? restSecondsFor(ex, repo.settings, item.rest) : 0);
          return h(
            'li',
            null,
            h(
              'button',
              { type: 'button', class: 'item-btn', onclick: () => editItem(app, t, i) },
              h('span', { class: 'item-name' }, ex?.name ?? item.exerciseId),
              h('span', { class: 'muted small' }, `${itemSummary(item, ex)}${item.practice ? '' : ` · repos ${fmtRest(rest)}`}`),
            ),
          );
        }),
      ),
      t.stretches?.length
        ? h('details', { class: 'more' }, h('summary', null, `Étirements de fin de séance (${t.stretches.length})`), h('ul', null, t.stretches.map((id) => h('li', null, STRETCHES_BY_ID[id]?.name ?? id))))
        : null,
      h(
        'div',
        { class: 'row gap wrap' },
        h('button', { type: 'button', class: 'btn secondary', onclick: () => addItem(app, t) }, '+ Exercice'),
        t.id !== nextId
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn ghost',
                onclick: async () => {
                  await repo.setSetting('cycleIndex', ti);
                  toast(`Prochaine séance : ${t.name}`);
                  app.render();
                },
              },
              'En faire la prochaine séance',
            )
          : null,
      ),
    );
  });

  return h(
    'div',
    { class: 'stack' },
    h('header', { class: 'page-head' }, h('div', null, h('p', { class: 'eyebrow' }, `Cycle de ${repo.templates.length} séances`), h('h1', null, 'Programme'))),
    h('p', { class: 'muted small' }, 'Les séances s’enchaînent dans l’ordre, quels que soient les jours. Touche un exercice pour le modifier.'),
    sections,
    h(
      'div',
      { class: 'row gap wrap' },
      h('button', { type: 'button', class: 'btn secondary', onclick: () => addTemplate(app) }, '+ Séance'),
      repo.templates.length > 1
        ? h('button', { type: 'button', class: 'btn ghost', onclick: () => removeTemplate(app) }, 'Supprimer une séance')
        : null,
    ),
  );
}

function editTemplate(app, t) {
  const name = h('input', { class: 'input', value: t.name, 'aria-label': 'Nom' });
  const title = h('input', { class: 'input', value: t.title, 'aria-label': 'Titre' });
  sheet(
    'Renommer la séance',
    h(
      'div',
      { class: 'stack' },
      h('label', { class: 'label' }, 'Nom', name),
      h('label', { class: 'label' }, 'Titre', title),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block',
          onclick: async () => {
            await app.repo.saveTemplate({ ...t, name: name.value.trim() || t.name, title: title.value.trim() });
            closeSheet();
            app.render();
          },
        },
        'Enregistrer',
      ),
    ),
  );
}

function editItem(app, t, index) {
  const repo = app.repo;
  const item = { ...t.items[index] };
  const ex = repo.exercises[item.exerciseId];
  const st = repo.state(item.exerciseId);
  let restOverride = st.restOverride ?? null;
  const defaultRest = restSecondsFor(ex, repo.settings, item.rest);
  const fields = [];
  if (item.practice) {
    fields.push(
      stepper({ label: 'Pratique minimum', unit: 'min', value: item.practice.min, min: 1, onChange: (v) => (item.practice = { ...item.practice, min: v }) }),
      stepper({ label: 'Pratique maximum', unit: 'min', value: item.practice.max, min: 1, onChange: (v) => (item.practice = { ...item.practice, max: v }) }),
    );
  } else {
    fields.push(stepper({ label: 'Séries', value: item.sets, min: 1, onChange: (v) => (item.sets = v) }));
    fields.push(stepper({ label: 'Séries maximum (introduction progressive)', value: item.setsMax ?? item.sets, min: 1, onChange: (v) => (item.setsMax = v) }));
    const holdOnly = (ex.stages?.[0]?.metric === 'hold' || ex.metric === 'hold') && item.repMin == null;
    if (!holdOnly) {
      fields.push(stepper({ label: 'Répétitions minimum', value: item.repMin, min: 1, onChange: (v) => (item.repMin = v) }));
      fields.push(stepper({ label: 'Répétitions maximum', value: item.repMax, min: 1, onChange: (v) => (item.repMax = v) }));
    } else {
      fields.push(h('p', { class: 'muted small' }, 'Les durées de maintien dépendent de l’étape (fiche de l’exercice).'));
    }
    fields.push(stepper({ label: 'Repos', unit: 's', value: restOverride ?? defaultRest, step: 15, min: 15, onChange: (v) => (restOverride = v) }));
  }

  const move = async (delta) => {
    const items = [...t.items];
    const j = index + delta;
    if (j < 0 || j >= items.length) return;
    [items[index], items[j]] = [items[j], items[index]];
    await repo.saveTemplate({ ...t, items });
    closeSheet();
    app.render();
  };

  sheet(
    ex?.name ?? item.exerciseId,
    h(
      'div',
      { class: 'stack' },
      fields,
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary block',
          onclick: async () => {
            if (!item.practice) {
              if (item.setsMax != null && item.setsMax <= item.sets) delete item.setsMax;
              if (item.repMin != null && item.repMax != null && item.repMin > item.repMax) {
                toast('Le minimum dépasse le maximum');
                return;
              }
              if (restOverride != null && restOverride !== (st.restOverride ?? defaultRest)) {
                await repo.saveState({ ...st, restOverride });
              }
            }
            const items = [...t.items];
            items[index] = item;
            await repo.saveTemplate({ ...t, items });
            closeSheet();
            app.render();
          },
        },
        'Enregistrer',
      ),
      h(
        'div',
        { class: 'row gap' },
        h('button', { type: 'button', class: 'btn ghost grow', onclick: () => move(-1), 'aria-label': 'Monter' }, icon('up'), 'Monter'),
        h('button', { type: 'button', class: 'btn ghost grow', onclick: () => move(1), 'aria-label': 'Descendre' }, icon('down'), 'Descendre'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn danger-ghost block',
          onclick: async () => {
            closeSheet();
            if (await confirmSheet('Retirer l’exercice', `Retirer ${ex?.name} de ${t.name} ? Son historique est conservé.`, { confirm: 'Retirer', danger: true })) {
              await repo.saveTemplate({ ...t, items: t.items.filter((_, i) => i !== index) });
              app.render();
            }
          },
        },
        'Retirer de la séance',
      ),
      h('p', { class: 'muted small' }, 'La durée de repos s’applique à cet exercice dans toutes les séances.'),
    ),
  );
}

function addItem(app, t) {
  const repo = app.repo;
  const present = new Set(t.items.map((i) => i.exerciseId));
  const list = repo.exerciseList().filter((e) => !present.has(e.id));
  sheet(
    `Ajouter à ${t.name}`,
    h(
      'ul',
      { class: 'pick' },
      list.map((e) =>
        h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              class: 'item-btn',
              onclick: async () => {
                const hold = e.metric === 'hold' || e.stages?.[0]?.metric === 'hold';
                const item = e.category === 'skill' && !hold ? { exerciseId: e.id, practice: { min: 5, max: 10 } } : hold ? { exerciseId: e.id, sets: 3 } : { exerciseId: e.id, sets: 3, repMin: 8, repMax: 12 };
                await repo.saveTemplate({ ...t, items: [...t.items, item] });
                closeSheet();
                app.render();
              },
            },
            h('span', { class: 'item-name' }, e.name),
            h('span', { class: 'muted small' }, (e.muscles?.primary ?? []).join(', ')),
          ),
        ),
      ),
    ),
  );
}

async function addTemplate(app) {
  const repo = app.repo;
  const n = repo.templates.length + 1;
  const id = `s${Date.now().toString(36)}`;
  await repo.saveTemplate({ id, order: Math.max(...repo.templates.map((t) => t.order)) + 1, name: `Séance ${n}`, title: 'Nouvelle séance', heavyGroups: [], items: [] });
  toast('Séance ajoutée à la fin du cycle');
  app.render();
}

function removeTemplate(app) {
  const repo = app.repo;
  sheet(
    'Supprimer une séance',
    h(
      'ul',
      { class: 'pick' },
      repo.templates.map((t) =>
        h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              class: 'item-btn',
              onclick: async () => {
                closeSheet();
                if (await confirmSheet('Supprimer la séance', `Supprimer ${t.name} (${t.title}) du cycle ? L’historique des séances déjà faites est conservé.`, { confirm: 'Supprimer', danger: true })) {
                  await repo.db.delete('templates', t.id);
                  await repo.reload();
                  const rest = repo.templates;
                  for (let i = 0; i < rest.length; i++) await repo.saveTemplate({ ...rest[i], order: i });
                  await repo.setSetting('cycleIndex', 0);
                  app.render();
                }
              },
            },
            h('span', { class: 'item-name' }, t.name),
            h('span', { class: 'muted small' }, t.title),
          ),
        ),
      ),
    ),
  );
}
