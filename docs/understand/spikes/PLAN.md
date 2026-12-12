# Measure three FormProof implementation risks

This ExecPlan follows `.agent/PLANS.md`. Keep Progress, Surprises & Discoveries, Decision Log, and Outcomes & Retrospective current.

## Purpose / Big Picture

FormProof needs to settle which comparison semantics to trust, whether it can search finite forms efficiently, and how to bound browser import work. Three isolated spike branches provide executable measurements and one-page results. The index is `docs/understand/spikes.md`.

## Progress

- [x] (2026-12-11 18:08Z) Created and attached the three spike checkouts.
- [x] (2026-12-11 18:16Z) Ran the XPath, integer search and Chrome workbook experiments and wrote their reports.
- [x] (2026-12-11 18:21Z) Reproduced each experiment from its isolated checkout, ran the full gate in all four checkouts, and committed the three spike branches.

## Surprises & Discoveries

The ODK release's bundled evaluator includes its unpublished common package and runs once jsdom and two parser startup globals are provided. Eighteen comparison cases diverged. Both XLSX paths allocated all rows of the oversized worksheet before the row check, even with the archive expansion guard in place.

## Decision Log

On 2026-12-11, Codex chose seeded XML instances, with present empty and absent elements tracked separately. The reference implements XPath 1.0 comparisons directly so an ODK-specific coercion difference stays visible. The search experiment includes an exhaustive case and a witness control because early success can mask the cost of irrelevant variables. The browser fixture tests use small limits so the expansion and row caps can be exercised with bounded synthetic data.

## Outcomes & Retrospective

The results index records the three commits. All experiments reproduced from their branch checkouts, and the full gate passed. The unresolved implementation questions are the target-runtime coercion contract, projection soundness for disconnected constraints, and incremental worksheet XML parsing across real XLSForms.

## Context and Orientation

The scripts under `docs/understand/spikes/` are lab code. No application code imports them. Each `codex/u5-*` branch tracks only its own script and result, plus its dependency ADR where applicable. The main checkout collects the reports alongside the index for local review. A cone of influence is the subset of fields reachable from the target rule by following dependencies.

## Plan of Work

The expression milestone builds random expression trees, renders them to XPath and compares the tiny evaluator's Boolean output with ODK over XML. Acceptance is a completed 200-case run that emits every discrepancy. The search milestone compares unpruned and projected depth-first search after the same domain reduction. Acceptance is matching outcomes against enumeration, plus node and time measurements. The import milestone runs two guarded XLSX/CSV paths on the same generated browser files. Acceptance includes clean controls, formula detection and size-limit diagnostics.

## Concrete Steps

From the repository root, run the following. The browser report supplies the pinned install command and requires Chrome.

    node docs/understand/spikes/setup-expression.mjs
    node docs/understand/spikes/expression.mjs
    node docs/understand/spikes/search.mjs
    node docs/understand/spikes/import.mjs
    npm run gate -- --task U5

## Validation and Acceptance

The expression run should account for all cases and print every divergent expression and XML instance. The search modes should agree with the independent enumerator. The browser run should print six fixture outcomes for each path and fail a fixture assertion if the observed result changes. The gate should end with `PASS evidence/receipts/U5.json`.

## Idempotence and Recovery

The scripts recreate their fixtures per run. Optional npm installs live under dedicated prefixes in the root `node_modules`. A regular root `npm ci` can remove those prefixes. Repeat the corresponding report's setup command if that happens. Run each spike before collecting its results.

## Artifacts and Notes

The reports `expression.md`, `search.md` and `import.md` record the commands and measurements. Timing is host-dependent. The gate generates the receipt under `evidence/receipts`.

## Interfaces and Dependencies

The expression experiment consumes ODK XPath with jsdom and prints JSON lines. The search experiment needs only Node and prints JSON lines. The browser harness uses Playwright to pass byte fixtures to offline Chrome. Dependency versions and alternatives are listed in the U5 ADRs.

Updated after verification to record the isolated clean installs, the commits and the full-gate results.
