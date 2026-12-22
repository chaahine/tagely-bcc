// Tests — proposition automatique de line-ups (index.html, proposeLineups)
// Exécution : node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const s = '// ── TEST-EXTRACT-START: proposeLineups ──', e = '// ── TEST-EXTRACT-END: proposeLineups ──';
const ctx = {};
vm.createContext(ctx);
vm.runInContext(html.slice(html.indexOf(s) + s.length, html.indexOf(e)), ctx);
const propose = ctx.proposeLineups;

const C = [
  { id: 'mc', name: 'Max', prio: 'regular', presence: 90, gender: 'm' },
  { id: 'head', name: 'Hugo', prio: 'headliner', presence: 95, gender: 'm' },
  { id: 'lea', name: 'Léa', prio: 'new', presence: 80, gender: 'f' },
  { id: 'reg', name: 'Rémi', prio: 'regular', presence: 99, gender: 'm' },
  { id: 'off', name: 'Off', prio: 'headliner', presence: 100, gender: 'm', active: false },
];
const K1 = '2026-12-22-20H15', K2 = '2026-12-22-21H30';
const all = (keys, extra = {}) => Object.fromEntries(C.map(c => [c.id, Object.fromEntries(keys.map(k => [k, { dispo: true, mc: c.id === 'mc', ...extra }]))]));

test('créneau vide : MC déclaré en tête, headliner en dernier, une femme incluse', () => {
  const r = propose({ slotKeys: [K1], comedians: C, dispos: all([K1]), assignments: {}, max: 4, cancelled: {} });
  const ids = r[K1].added;
  assert.equal(ids[0], 'mc');
  assert.equal(ids[ids.length - 1], 'head');
  assert.ok(ids.includes('lea'));
  assert.ok(!ids.includes('off'), 'humoriste inactif jamais proposé');
  assert.equal(ids.length, 4);
});

test('garde le line-up existant et complète seulement', () => {
  const r = propose({ slotKeys: [K1], comedians: C, dispos: all([K1]), assignments: { [K1]: ['reg', 'head'] }, max: 3, cancelled: {} });
  assert.deepEqual([...r[K1].existing], ['reg', 'head']);
  assert.equal(r[K1].added.length, 1);
  assert.ok(!r[K1].added.includes('reg') && !r[K1].added.includes('head'));
});

test('ignore séances annulées, complètes, et les non-dispos', () => {
  const d = all([K1]);
  const r = propose({ slotKeys: [K1, K2], comedians: C, dispos: d, assignments: {}, max: 4, cancelled: { [K1]: true } });
  assert.equal(r[K1], undefined);
  assert.equal(r[K2], undefined, 'personne dispo sur K2');
  const full = propose({ slotKeys: [K1], comedians: C, dispos: d, assignments: { [K1]: ['mc', 'head', 'lea', 'reg'] }, max: 4, cancelled: {} });
  assert.equal(full[K1], undefined);
});

test('fait tourner : évite de remettre les mêmes sur la 2e séance du soir', () => {
  const many = [...C, { id: 'a', name: 'A', prio: 'new', presence: 70, gender: 'm' }, { id: 'b', name: 'B', prio: 'new', presence: 70, gender: 'f' }];
  const d = Object.fromEntries(many.map(c => [c.id, { [K1]: { dispo: true }, [K2]: { dispo: true } }]));
  const r = propose({ slotKeys: [K1, K2], comedians: many, dispos: d, assignments: {}, max: 3, cancelled: {} });
  const overlap = r[K1].added.filter(id => r[K2].added.includes(id));
  assert.equal(overlap.length, 0);
});

test('notes sur 5 : ta note > note Stagely > priorité ; meilleur MC noté en tête ; le mieux noté ferme', () => {
  const N = [
    { id: 'a', name: 'A', prio: 'new', level: 5, presence: 90, gender: 'm' },
    { id: 'b', name: 'B', prio: 'headliner', level: 2, presence: 90, gender: 'm' },
    { id: 'c', name: 'C', prio: 'new', level_auto: 4, presence: 90, gender: 'f' },
    { id: 'm1', name: 'M1', prio: 'regular', mc_level: 2, presence: 90, gender: 'm' },
    { id: 'm2', name: 'M2', prio: 'regular', mc_level: 5, presence: 90, gender: 'm' },
  ];
  const d = Object.fromEntries(N.map(c => [c.id, { [K1]: { dispo: true, mc: c.id.startsWith('m') } }]));
  const r = propose({ slotKeys: [K1], comedians: N, dispos: d, assignments: {}, max: 4, cancelled: {} });
  const ids = r[K1].added;
  assert.equal(ids[0], 'm2', 'meilleur MC');
  assert.equal(ids[ids.length - 1], 'a', 'le 5/5 ferme');
  assert.ok(ids.includes('c'), 'la femme notée 4 par Stagely est prise');
  assert.ok(!ids.includes('b'), 'headliner noté 2/5 passe après les mieux notés');
});

test('équité : sur une semaine, les passages sont répartis à peu près également', () => {
  const people = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, prio: 'regular', presence: 90, gender: i === 0 ? 'f' : 'm', level: i < 2 ? 5 : 3 }));
  const keys = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map(d => d + '-20H15');
  const dispos = Object.fromEntries(people.map(c => [c.id, Object.fromEntries(keys.map(k => [k, { dispo: true }]))]));
  const r = propose({ slotKeys: keys, comedians: people, dispos, assignments: {}, max: 4, cancelled: {} });
  const cnt = {};
  Object.values(r).forEach(p => p.added.forEach(id => { cnt[id] = (cnt[id] || 0) + 1; }));
  const vals = people.map(c => cnt[c.id] || 0);
  assert.ok(Math.max(...vals) - Math.min(...vals) <= 3, 'écart de passages ≤ 3 (seulement 2 forts dispos, garantis sur chaque plateau) : ' + vals.join(','));
});

test('autre proposition (seed) : line-up différent mais toujours valide', () => {
  const people = Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i, name: 'Q' + i, prio: 'regular', presence: 90, gender: i < 2 ? 'f' : 'm', level: 3 + (i % 3) }));
  const keys = ['2026-12-22-20H15', '2026-12-23-20H15', '2026-12-24-20H15'];
  const dispos = Object.fromEntries(people.map(c => [c.id, Object.fromEntries(keys.map(k => [k, { dispo: true }]))]));
  const base = propose({ slotKeys: keys, comedians: people, dispos, assignments: {}, max: 4, cancelled: {}, seed: 0 });
  let differs = false;
  for (let seed = 1; seed <= 5; seed++) {
    const r = propose({ slotKeys: keys, comedians: people, dispos, assignments: {}, max: 4, cancelled: {}, seed });
    keys.forEach(k => {
      assert.equal(r[k].added.length, 4);
      assert.ok(r[k].added.some(id => people.find(c => c.id === id).gender === 'f'), 'une femme par plateau');
      if (JSON.stringify([...r[k].added].sort()) !== JSON.stringify([...base[k].added].sort())) differs = true;
    });
  }
  assert.ok(differs, 'au moins une proposition différente');
});

test('deux forts (4-5 étoiles) par plateau quand il y en a assez', () => {
  const people = Array.from({ length: 12 }, (_, i) => ({ id: 's' + i, name: 'S' + i, prio: 'regular', presence: 90, gender: i % 4 === 0 ? 'f' : 'm', level: i < 4 ? 5 : 2 }));
  const keys = ['2026-12-22-20H15', '2026-12-23-20H15'];
  const dispos = Object.fromEntries(people.map(c => [c.id, Object.fromEntries(keys.map(k => [k, { dispo: true }]))]));
  for (let seed = 0; seed < 4; seed++) {
    const r = propose({ slotKeys: keys, comedians: people, dispos, assignments: {}, max: 4, cancelled: {}, seed });
    keys.forEach(k => assert.equal(r[k].added.filter(id => people.find(c => c.id === id).level >= 4).length >= 2, true, 'seed ' + seed + ' ' + k));
  }
});
