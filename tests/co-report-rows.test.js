// QN-P2-324 fix tests (client 2): the changeover report rows on page 5.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { fakeApp, fakeDb, pass } = require('./harness');
const co = require('../features/changeover/server/msChangeover');
const panel = () => fs.readFileSync(path.join(__dirname, '..', 'features/changeover/ui/ChangeoverPanel.tsx'), 'utf8');
const runs = [
  { id: 1, co_id: 'CO-C1', site: 'Plant A', line: 'Line 1', from_product: 'SKU-01', to_product: 'SKU-02', status: 'Completed', started_by: 'operator.1',
    started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T08:25:00Z', duration_min: 25, internal_min: 17, external_min: 8, target_min: 20 },
  { id: 2, co_id: 'CO-C2', site: 'Plant A', line: 'Line 1', from_product: 'SKU-02', to_product: 'SKU-03', status: 'Completed', started_by: 'operator.1',
    started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T10:15:00Z', duration_min: 15, internal_min: 15, external_min: 0, target_min: null },
];
function setup(list = runs) {
  const app = fakeApp();
  co.register(app, { db: fakeDb([[/WHERE duration_min IS NOT NULL/, { all: () => list.map(r => ({ ...r })) }]]), requireAuth: pass, forbidSystemAdmin: pass,
    canonLine: (s, l) => l, logAudit: () => {} });
  return app;
}
// the JSX block of the rows table: from its comment to the closing of the conditional
function block() {
  const s = panel();
  const i = s.indexOf('data-testid="co-report-rows"'); assert.ok(i > 0, 'rows table present');
  const start = s.lastIndexOf('{rep &&', i), end = s.indexOf(')}', s.indexOf('</table>', i));
  return s.slice(start, end + 2);
}

test('normal: one row per rep.rows entry with the 8 columns in order, keyed by co_id', () => {
  const b = block();
  assert.match(b, /rep\.rows\.map\(\(x: any\) => <tr key=\{x\.co_id\} data-testid="co-report-row">/);
  const cells = [...b.matchAll(/<td style=\{td\}>\{([^}]+)\}<\/td>/g)].map(m => m[1]);
  assert.deepStrictEqual(cells, ['x.line', 'x.summary', 'x.duration_min', 'x.target_text', 'x.smed_comparison', 'x.internal_min', 'x.external_min', "CO_STATUS_LABEL[x.status] || x.status"]);
  const heads = [...b.matchAll(/<th style=\{th\}>([^<]+)<\/th>/g)].map(m => m[1]);
  assert.deepStrictEqual(heads, ['Line', 'Changeover', 'Duration min', 'Target', 'SMED comparison', 'Internal min', 'External min', 'Status']);
});

test('normal: the API gives the values the rows show (C1 over target, C2 no target)', async () => {
  const r = await setup().call('GET', '/api/changeover/report', { user: { username: 'pm', role: 'Plant Manager', site: 'Plant A' } });
  assert.strictEqual(r.status, 200);
  const [a, b] = r.body.rows;
  assert.deepStrictEqual([a.line, a.summary, a.duration_min, a.target_text, a.smed_comparison, a.internal_min, a.external_min, a.status],
    ['Line 1', 'SKU-01 -> SKU-02', 25, '20 min', 'target 20 min, +5 min (125.00 %)', 17, 8, 'Completed']);
  assert.deepStrictEqual([b.summary, b.target_text, b.smed_comparison, b.internal_min, b.external_min], ['SKU-02 -> SKU-03', 'not defined', 'no SMED target defined', 15, 0]);
});

test('edge: no row table when there are no rows (guard), and the API then gives rows [] and lines []', async () => {
  assert.match(block(), /^\{rep && Array\.isArray\(rep\.rows\) && rep\.rows\.length > 0 && \(/);
  const r = await setup([]).call('GET', '/api/changeover/report', { user: { username: 'pm', role: 'Plant Manager', site: 'Plant A' } });
  assert.deepStrictEqual([r.body.rows, r.body.lines], [[], []]);
});

test('refusal: the rows table is read-only (no button, input, onClick or post)', () => {
  const b = block();
  for (const bad of ['<BusyButton', '<button', '<input', '<select', 'onClick', 'onChange', 'post(']) assert.ok(!b.includes(bad), 'rows table has ' + bad);
});

test('role variant: the rows are not role-gated in the UI; operator, supervisor, CI lead and admin get them from the API', () => {
  const b = block();
  assert.ok(!/\bfloor\b|\brole\b/.test(b), 'no role condition on the rows table');
  return Promise.all(['Machine Operator', 'Supervisor', 'Continuous Improvement Lead', 'Admin'].map(async role => {
    const r = await setup().call('GET', '/api/changeover/report', { user: { username: 'u', role, site: 'Plant A' } });
    assert.strictEqual(r.status, 200, role); assert.strictEqual(r.body.rows.length, 2, role);
  }));
});

test('neighbour regression: floor list (line 14) and the line summary table are unchanged, rows come after the summary', () => {
  const s = panel();
  assert.strictEqual(s.split('\n')[13], "  const floor = ['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(role);");
  assert.match(s, /<tbody>\{rep\.lines\.map\(\(l: any\) => <tr key=\{l\.site \+ l\.line\}><td style=\{td\}>\{l\.line\}<\/td><td style=\{td\}>\{l\.changeovers\}<\/td><td style=\{td\}>\{l\.average_min\}<\/td><td style=\{td\}>\{l\.over_target\} of \{l\.comparable\}<\/td><\/tr>\)\}<\/tbody><\/table>/);
  assert.ok(s.indexOf('rep.lines.map') < s.indexOf('rep.rows.map'));
  assert.match(s, /export function SmedTargetAdmin\b/);
});

test('edge: a legacy finished status is shown as Completed in the rows', async () => {
  const r = await setup([{ ...runs[0], status: 'Approved' }]).call('GET', '/api/changeover/report', { user: { username: 'pm', role: 'Plant Manager', site: 'Plant A' } });
  assert.strictEqual(r.body.rows[0].status, 'Completed');
  assert.match(panel(), /CO_STATUS_LABEL: Record<string, string> = \{ InProgress: 'In progress', Completed: 'Completed' \}/);
});
