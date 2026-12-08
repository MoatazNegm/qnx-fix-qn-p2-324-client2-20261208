// Runnable checks behind sheets CO324-01..05 (client 2 validator, own checks; not the coder's tests).
// Run: NODE_PATH=<dir holding typescript> node --test sheets/checks/*.test.js   (render parts skip without TypeScript)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = require('./tsxrender');
const { fakeApp, fakeDb, pass } = require('../../tests/harness');
const PANEL = path.join(R.root, 'features/changeover/ui/ChangeoverPanel.tsx');
const OPS = require.resolve(path.join(R.root, 'server/msOps.js'));

const RUNS = [
  { id: 1, co_id: 'CO-C1', site: 'Plant A', line: 'Line 1', from_product: 'SKU-01', to_product: 'SKU-02', status: 'Completed', started_by: 'operator.1',
    started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T08:25:00Z', duration_min: 25, internal_min: 17, external_min: 8, target_min: 20 },
  { id: 2, co_id: 'CO-C2', site: 'Plant A', line: 'Line 1', from_product: 'SKU-02', to_product: 'SKU-03', status: 'Completed', started_by: 'operator.1',
    started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T10:15:00Z', duration_min: 15, internal_min: 15, external_min: 0, target_min: null },
  { id: 3, co_id: 'CO-B1', site: 'Plant B', line: 'Line 7', from_product: 'SKU-70', to_product: 'SKU-71', status: 'Awaiting first-piece approval', started_by: 'operator.7',
    started_at: '2026-12-02T09:00:00Z', ended_at: '2026-12-02T09:12:30Z', duration_min: 12.5, internal_min: 10, external_min: 2.5, target_min: 12.5 },
];
// API through the real route; covers() decides the plant manager's scope (Plant B is out of scope for plant.manager.a)
function api(user, runs = RUNS, query = {}) {
  delete require.cache[require.resolve(path.join(R.root, 'features/changeover/server/msChangeover.js'))];
  require.cache[OPS] = { id: OPS, filename: OPS, loaded: true, exports: { userRow: () => null, covers: (u, site) => u.username !== 'plant.manager.a' || site === 'Plant A' } };
  const co = require(path.join(R.root, 'features/changeover/server/msChangeover.js'));
  const app = fakeApp();
  co.register(app, { db: fakeDb([[/WHERE duration_min IS NOT NULL/, { all: () => runs.map(r => ({ ...r })) }]]), requireAuth: pass, forbidSystemAdmin: pass,
    canonLine: (s, l) => l, logAudit: () => {} });
  const res = app.call('GET', '/api/changeover/report', { user, query });
  delete require.cache[OPS];
  return res;
}
const PM = { username: 'plant.manager.a', role: 'Plant Manager' };
const ADMIN = { username: 'admin', role: 'Admin' };
// render ChangeoverPanel with the given open list and report (useState order: rows, rep, f, ends, msg)
function render(role, rep, open = []) {
  const React = R.fakeReact({ 0: open, 1: rep });
  const mod = R.loadTsx(PANEL, { react: React, '@shared/BusyButton': { __esModule: true, default: p => ({ type: 'BusyButton', props: p }) },
    '@shared/netHealth': { useDataTick: () => 0 },
    '@shared/panelKit': { API: '/api', card: {}, errText: () => '', inp: {}, jsonInit: () => ({}), td: { k: 'td' }, th: { k: 'th' } } });
  if (!mod) return null;
  return mod.ChangeoverPanel({ authFetch: async () => ({ ok: false }), role });
}
const rowsOf = tree => R.byTestId(tree, 'co-report-row').map(tr => tr.props.children.filter(c => c && c.type === 'td').map(R.text));
const skip = !R.ts && 'TypeScript not found (set NODE_PATH or QNX_TS): render checks need it';

test('CO324-01 normal: page 5 shows one row per completed changeover, 8 cells equal to the API', { skip }, async () => {
  const r = await api(PM);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.rows.length, 2, 'plant manager of Plant A gets C1 and C2');
  const tree = render('Plant Manager', r.body);
  const rows = rowsOf(tree);
  assert.deepStrictEqual(rows, [
    ['Line 1', 'SKU-01 -> SKU-02', '25', '20 min', 'target 20 min, +5 min (125.00 %)', '17', '8', 'Completed'],
    ['Line 1', 'SKU-02 -> SKU-03', '15', 'not defined', 'no SMED target defined', '15', '0', 'Completed'],
  ]);
  const head = R.byTestId(tree, 'co-report-rows')[0];
  assert.ok(head, 'table co-report-rows present');
  assert.deepStrictEqual(R.find(head, n => n.type === 'th').map(R.text),
    ['Line', 'Changeover', 'Duration min', 'Target', 'SMED comparison', 'Internal min', 'External min', 'Status']);
  // the line summary stays and comes first
  const tables = R.find(tree, n => n.type === 'table');
  assert.strictEqual(tables.length, 2);
  assert.deepStrictEqual(R.find(tables[0], n => n.type === 'td').map(R.text), ['Line 1', '2', '20', '1 of 1']);
  assert.strictEqual(tables[1].props['data-testid'], 'co-report-rows');
});

test('CO324-02 edge: no rows -> no row table; one exact-target row; legacy "Awaiting first-piece approval" shown as Completed; decimals kept', { skip }, async () => {
  const empty = await api(ADMIN, []);
  assert.deepStrictEqual(empty.body, { rows: [], lines: [] });
  const t0 = render('Plant Manager', empty.body);
  assert.strictEqual(R.byTestId(t0, 'co-report-rows').length, 0);
  assert.strictEqual(R.find(t0, n => n.type === 'table').length, 0);
  assert.strictEqual(R.byTestId(render('Plant Manager', null), 'co-report-rows').length, 0, 'report not loaded -> no table');
  assert.strictEqual(R.byTestId(render('Plant Manager', { lines: [] }), 'co-report-rows').length, 0, 'rows missing -> no table, no crash');
  const one = await api(ADMIN, [RUNS[2]]);
  assert.deepStrictEqual(rowsOf(render('Admin', one.body)),
    [['Line 7', 'SKU-70 -> SKU-71', '12.5', '12.5 min', 'target 12.5 min, +0 min (100.00 %)', '10', '2.5', 'Completed']]);
});

test('CO324-03 refusal: the row table is read-only and an out-of-scope line is never shown to the plant manager', { skip }, async () => {
  const all = await api(ADMIN);
  const tree = render('Plant Manager', all.body);
  const table = R.byTestId(tree, 'co-report-rows')[0];
  const active = R.find(table, n => ['button', 'input', 'select', 'textarea', 'form', 'BusyButton'].includes(n.type)
    || Object.keys(n.props || {}).some(k => /^on[A-Z]/.test(k)));
  assert.deepStrictEqual(active, [], 'no button, input or handler in the report rows');
  const pm = await api(PM);
  assert.ok(!pm.body.rows.some(r => r.site === 'Plant B'), 'API hides Plant B from plant.manager.a');
  assert.ok(!rowsOf(render('Plant Manager', pm.body)).some(r => r[0] === 'Line 7'), 'UI shows no Line 7 row');
  const src = fs.readFileSync(PANEL, 'utf8');
  const block = src.slice(src.indexOf('data-testid="co-report-rows"'), src.indexOf('</table>', src.indexOf('data-testid="co-report-rows"')));
  assert.ok(block.length > 0 && !/post\(|authFetch\(|onClick/.test(block), 'no write call inside the row block');
});

test('CO324-04 neighbour regression: floor list line 14, open changeover controls, line summary and the API are unchanged', { skip }, async () => {
  const lines = fs.readFileSync(PANEL, 'utf8').split('\n');
  assert.strictEqual(lines[13].trim(), "const floor = ['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(role);");
  const open = [{ co_id: 'CO-OPEN', site: 'Plant A', line: 'Line 2', from_product: 'SKU-05', to_product: 'SKU-06', status: 'InProgress', tasks: [] }];
  const rep = (await api(PM)).body;
  const op = render('Machine Operator', rep, open);
  assert.ok(R.byTestId(op, 'co-end').length >= 1, 'the operator can still end an open changeover');
  assert.strictEqual(rowsOf(op).length, 2, 'and still sees the 2 completed rows');
  assert.ok(!rowsOf(op).some(r => r[1] === 'SKU-05 -> SKU-06'), 'an open changeover is not a report row');
  const r = await api(PM);
  assert.deepStrictEqual(r.body.lines.map(l => [l.line, l.changeovers, l.average_min, l.over_target, l.comparable]), [['Line 1', 2, 20, 1, 1]]);
  for (const k of ['summary', 'duration_min', 'target_text', 'smed_comparison', 'internal_min', 'external_min', 'status', 'co_id', 'line'])
    assert.ok(k in r.body.rows[0], 'API row keeps ' + k);
});

test('CO324-05 role variant: every role that opens page 5 sees the same rows (no role gate); admin sees all plants', { skip }, async () => {
  const rep = (await api(PM)).body;
  const ref = rowsOf(render('Plant Manager', rep));
  for (const role of ['Machine Operator', 'Maintenance Technician', 'Supervisor', 'Continuous Improvement Lead', 'Admin', 'System Administrator', ''])
    assert.deepStrictEqual(rowsOf(render(role, rep)), ref, 'role ' + JSON.stringify(role));
  const adm = await api(ADMIN);
  assert.strictEqual(adm.body.rows.length, 3, 'admin is not scope-filtered');
  assert.strictEqual(rowsOf(render('Admin', adm.body)).length, 3);
  const sa = await api({ username: 'sysadmin', role: 'System Administrator' });
  assert.strictEqual(sa.body.rows.length, 3);
});
