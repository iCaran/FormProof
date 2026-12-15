# Measure core mutation coverage with the engine's seeded tests

Maintain this ExecPlan under `.agent/PLANS.md`.

## Purpose / Big Picture

The mutation gate should measure the tests that verify engine behavior, including the independent applicant replay and exhaustive oracle. A mutation is a deliberate change to core source. A survivor is a change that ran against the tests without a detected failure.

## Progress

- [x] (2026-12-15) Added both test directories and a 32-case cap for seeded engine tests in mutation workers.
- [x] (2026-12-15) Opened draft PR #22. The first expanded-suite run detected 1,651 of 2,122 mutants and passed the full gate.
- [x] (2026-12-15) Ranked the 391 survivors by behavior within each file and added tests for the ten largest groups.
- [x] (2026-12-15) CI detected 1,872 of 2,122 mutants. Matched every remaining survivor to its source and replacement and recorded the exact score as the final floor.

## Surprises & Discoveries

The previous hosted mutation step processed 2,122 mutants in 6 minutes 22 seconds. The existing full gate runs the complete property and differential suites before Stryker starts.

## Decision Log

- Decision (2026-12-15, Codex). Set `FORMPROOF_MUTATION=1` on each mutation test worker. Keep the seeds and cap the generated examples at 32 in this mode. Skip failure artifact generation in the mutation workers because Stryker records the individual result.

## Outcomes & Retrospective

The first expanded run printed `PASS evidence/receipts/A1.json` and spent 12 minutes 31 seconds on mutation testing. The ten targeted groups are workbook headers and source coordinates, survey rows and required flags, groups and question types, policy validation, policy text parsing, the search budget, answer choices and probes, witness and trace construction, form scans, and respondent coverage.

The follow-up CI run printed `PASS evidence/receipts/A1.json` and spent 10 minutes 21 seconds on mutation testing. It detected 180 of the original survivors and brought 43 previously uncovered mutants under coverage, including two that survived. The updated triage records 213 survivors.

## Context and Orientation

`stryker.config.mjs` selects the suites and computes the weekly floor. `scripts/mutation-runner.mjs` executes them in isolated Node test workers. The `CI` workflow uploads the gate receipt and `mutation/core.json` as `formproof-gate-receipt`.

## Plan of Work

Use the hosted report's `Survived` entries to rank behavior groups within each source file by count. For each of the ten largest groups, trace the relevant code and add a focused assertion for an observable behavior. On the updated report, retain only survivor entries reviewed against their exact source change. Include the CI run and the detected and valid mutant counts so the floor can be reproduced at full precision.

## Concrete Steps

From the repository root run `npm run gate:fast -- --task T1b-fast`, `npm run test:property`, and `npm run test:differential`. Repeat the last two with `FORMPROOF_MUTATION=1`. Use the draft PR's `CI` workflow for the full gate and all Stryker runs.

## Validation and Acceptance

Require `PASS evidence/receipts/A1.json` from CI. Check the mutation runtime against 15 minutes, record the measured score and the local reset date in `stryker.config.mjs`, and link the run in `tests/MUTANTS.md`.

## Idempotence and Recovery

If a run fails before it uploads a complete report, correct the failing step and use a new hosted run. Compare reports by source path and mutation location rather than assuming IDs persist when core source changes.

## Artifacts and Notes

The gate receipts are generated. Keep the PR within 400 changed lines and leave the locked acceptance tests as-is.

## Interfaces and Dependencies

`tests/fixtures/mutation-sample.mjs` gives the seeded tests their full count by default and applies the cap when `FORMPROOF_MUTATION` equals `1`. The workflow uses the existing Stryker packages and publishes the existing report format.

Updated after the second CI run to record the final measured floor and survivor decisions.
