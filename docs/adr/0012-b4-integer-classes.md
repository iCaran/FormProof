# ADR 0012 · Partition bounded integer answers

## Decision Log

Accepted 2026-12-12 for B4. Intersect top-level conjunctive self-bounds. Equality supplies both inclusive endpoints, `> c` starts at `c + 1`, and `< c` ends at `c - 1`. Keep disjunction, negation, and cross-field checks as predicates. A contradictory interval has zero answered classes. Missing endpoints or a nonempty interval outside the tested magnitude of 999,999,999 leave coverage incomplete. Keep Empty and Inactive as separate branches.

For every integer constant `c` read by workbook logic or the confirmed rule, cut the interval at `c` and `c + 1` if `c` lies inside it. This isolates equality and makes all six comparisons constant inside each class. Deduplicate cuts, include the lower endpoint and the cut immediately after the upper endpoint, and choose each class's least integer. This also keeps singleton intervals and constants at either endpoint intact.

## Progress

- [x] (2026-12-12) Implemented model binding, applicant checks, the rule dependency closure and integer classes.
- [x] (2026-12-12) Recorded `PASS evidence/receipts/B4.json`.

## Surprises & Discoveries

The checkout has no production workbook importer. `buildModel` in `packages/core/src/model.ts` accepts the validated literal `survey` and `choices` grids used by the fixtures. `analyzeRule` in `packages/core/src/subset.ts` preserves disconnected nodes for completion checks and reports source cells for excluded behavior. An Unsupported result may have incomplete dependency information.

## Outcomes & Retrospective

From the repo root, run `npm run gate -- --task B4` under the [execution plan rules](../../.agent/PLANS.md). The property test compares each bounded assignment and its representative with an independent oracle for legality, antecedent match and visibility. The gate writes the receipt and can be rerun without altering the source.
