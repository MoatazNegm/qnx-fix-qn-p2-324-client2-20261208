# Fix task QN-P2-324: changeover report rows missing on page 5 (plant manager)

## Bug
QN Lean MS-08 (SMED changeover), platform test 324 step 4098: the plant manager reads the changeover REPORT ROWS on screen
(one row per completed changeover: C1 SKU-01 -> SKU-02 25 min, target 20 min, +5, internal 17 / external 8; C2 SKU-02 -> SKU-03
15 min, target 'not defined', internal 15 / external 0). Page 5 shows only the line summary (Line 1 | 2 | 20 | 1 of 1).

## Evidence
Judge (opus high): `GET /api/changeover/report` returns `rows` with all the right values (`summary`, `duration_min`,
`target_text`, `smed_comparison`, `internal_min`, `external_min`), but `ChangeoverPanel.tsx` (lines 59-62) renders only
`rep.lines`, never `rep.rows`; completed runs also leave the open list, so they are nowhere on screen.

## Expected behaviour
Under the existing line summary (keep it as it is), page 5 shows a table of `rep.rows`, one `<tr data-testid="co-report-row">`
per completed changeover with: line, from -> to (`summary`), duration min, target (`target_text`), SMED comparison
(`smed_comparison`, e.g. "target 20 min, +5 min (125.00 %)"), internal min, external min, status. Every role that sees page 5 sees
it (read-only, no buttons). No row table when there are no rows. Use the existing `th`/`td` styles.

## Boundary (change ONLY this file)
- `features/changeover/ui/ChangeoverPanel.tsx` (the report block at the end of `ChangeoverPanel`, lines ~59-62)

`features/changeover/server/msChangeover.js` is in the slice READ-ONLY (it already returns the rows). Everything else is a STUB or
test support (`server/msOps.js`, `client/src/shared/*`, `tests/harness.js`): do not change them; the master drops them. Another
task changes the `floor` list (line 14) of the same file: do not touch line 14.

## Module test
`node --test tests/*.test.js` (Node 20+, no install). TSX is checked statically (no build). Before the fix the two BUG tests
fail; after it all pass. Add at least 5 test cases of your own in `tests/` (normal, edge, refusal, neighbour regression, role variant).

## Return
Publish your fixed slice as a NEW public repo and send its name back as the result of this task.
