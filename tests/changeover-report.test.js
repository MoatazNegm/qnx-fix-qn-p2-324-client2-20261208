// Module test: the changeover report rows on page 5 (MS-08 step 4098). Slice only.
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
function setup() {
  const app = fakeApp();
  co.register(app, { db: fakeDb([[/WHERE duration_min IS NOT NULL/, { all: () => runs.map(r => ({ ...r })) }]]), requireAuth: pass, forbidSystemAdmin: pass,
    canonLine: (s, l) => l, logAudit: () => {} });
  return app;
}

test('BUG (test 324 step 4098): page 5 renders one row per completed changeover from rep.rows', () => {
  const s = panel();
  assert.match(s, /rep\.rows/);
  assert.match(s, /data-testid="co-report-row"/);
});
test('BUG: each report row shows duration, target text and the internal/external split', () => {
  const s = panel();
  const i = s.indexOf('co-report-row'); assert.ok(i > 0);
  const near = s.slice(Math.max(0, i - 800), i + 1200);
  for (const f of ['duration_min', 'target_text', 'internal_min', 'external_min']) assert.ok(near.includes(f), 'row misses ' + f);
});
test('neighbour: the line summary table (rep.lines) is still rendered', () => {
  assert.match(panel(), /rep\.lines\.map/);
});
test('neighbour: the plant manager gets both report rows from the API with target text', async () => {
  const r = await setup().call('GET', '/api/changeover/report', { user: { username: 'pm', role: 'Plant Manager', site: 'Plant A' } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body.rows.map(x => [x.duration_min, x.target_text, x.internal_min, x.external_min]), [[25, '20 min', 17, 8], [15, 'not defined', 15, 0]]);
});
test('neighbour: the line summary is 2 changeovers, average 20, 1 of 1 over target', async () => {
  const r = await setup().call('GET', '/api/changeover/report', { user: { username: 'pm', role: 'Plant Manager', site: 'Plant A' } });
  const l = r.body.lines[0];
  assert.deepStrictEqual([l.changeovers, l.average_min, l.over_target, l.comparable], [2, 20, 1, 1]);
});
