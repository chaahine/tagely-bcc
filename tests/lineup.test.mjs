// node --test tests/lineup.test.mjs — écran line-up du bar (api/lineup.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_SERVICE_KEY = 'test-service-key';
const { default: handler, buildDay, parisDay } = await import('../api/lineup.js');
const CLUB = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

function mockRes() { const r = { code: 0, body: null, headers: {} }; return Object.assign(r, { setHeader: (k, v) => { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, end() { return r; } }); }

test('buildDay : grille + date manuelle + annulation, MC en tête, noms seulement', () => {
  const day = { ymd: '2026-11-27', wd: 5, label: 'Vendredi 27 novembre' };
  const out = buildDay(day, {
    templates: [{ weekday: 5, time: '20:15' }, { weekday: 5, time: '21:30' }, { weekday: 6, time: '19:00' }],
    events: [{ slot_key: '2026-11-27-23H00', label: 'Spécial', cancelled: false }, { slot_key: '2026-11-27-21H30', cancelled: true }],
    assignments: [{ slot_key: '2026-11-27-20H15', comedian_id: 'b' }, { slot_key: '2026-11-27-20H15', comedian_id: 'a' }, { slot_key: '2026-11-28-19H00', comedian_id: 'a' }],
    names: { a: 'Alice', b: 'Bob' }, rooms: {},
  });
  assert.deepEqual(out.shows.map(s => s.time), ['20:15', '23:00']);
  assert.deepEqual(out.shows[0].lineup, ['Bob', 'Alice']);
  assert.equal(out.shows[1].label, 'Spécial');
  assert.deepEqual(out.shows[1].lineup, []);
});

test('parisDay : demain = jour suivant', () => {
  const now = new Date('2026-11-26T23:30:00Z'); // 00:30 le 27 à Paris
  assert.equal(parisDay(0, now).ymd, '2026-11-27');
  assert.equal(parisDay(1, now).ymd, '2026-11-28');
});

test('handler : sans code → 401, code inconnu → 403, club scopé côté serveur, aucun email', async () => {
  const calls = []; const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    let body = [];
    if (u.includes('/clubs?')) body = u.includes('portal_code=eq.BON') ? [{ id: CLUB, status: 'active', name: 'Club Test' }] : [];
    if (u.includes('/assignments?')) body = [{ slot_key: parisDay(0).ymd + '-20H15', comedian_id: 'x' }];
    if (u.includes('/comedians?')) body = [{ id: 'x', name: 'Xavier' }];
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  };
  try {
    let r = mockRes(); await handler({ method: 'GET', query: {} }, r); assert.equal(r.code, 401);
    r = mockRes(); await handler({ method: 'GET', query: { code: 'FAUX' } }, r); assert.equal(r.code, 403);
    r = mockRes(); calls.length = 0; await handler({ method: 'GET', query: { code: 'bon', club_id: 'autre' } }, r);
    assert.equal(r.code, 200);
    assert.equal(r.body.club, 'Club Test');
    assert.deepEqual(r.body.days[0].shows.find(s => s.time === '20:15').lineup, ['Xavier']);
    for (const u of calls.filter(u => !u.includes('/clubs?'))) assert.ok(u.includes(`club_id=eq.${CLUB}`), u);
    const cu = calls.find(u => u.includes('/comedians?')); assert.ok(cu.includes('select=id,name') && !cu.includes('email'));
  } finally { globalThis.fetch = orig; }
});
