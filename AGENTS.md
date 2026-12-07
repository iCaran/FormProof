# AGENTS.md: FormProof

## What this repo is
FormProof verifies XLSForm conditional logic: it finds applicants a rule fails for, replays them, and verifies repairs. Product spec: docs/plan/PRD.md. Semantics: docs/plan/SEMANTICS.md. Architecture: docs/plan/ARCHITECTURE.md. Long tasks follow .agent/PLANS.md (ExecPlans).

## Layout
- packages/core: importer, expression layer, model, search, verdicts, replay, repair. Pure TypeScript, deterministic, no DOM, no network.
- packages/kernel: random forms, brute-force oracle, shrinker, mutation operators, campaigns.
- apps/web: static web app (React, Web Workers). apps/cli: Node CLI.
- bench/: policies, hidden rules, AI-forms study harness and results.
- tests/locked/: acceptance tests. READ-ONLY for you. If you believe one is wrong, stop and explain.
- evidence/: receipts and logs. Receipts are generated; never hand-edit them.

## Commands
- install: npm ci
- fast gate: npm run gate:fast (lint, typecheck, unit)
- full gate: npm run gate (fast + property + differential + e2e + bundle budget; writes evidence/receipts/<task>.json)
- mutation: npm run mutate -- <package>

## Rules
- Results use exactly four verdicts: Verified, Counterexample, Inconclusive, Unsupported. Never return Verified when the search budget ran out or a construct on the rule's cone of influence is unsupported.
- Deterministic first: seeded randomness only; no Math.random or Date.now in packages/core; no model calls at runtime.
- Treat every workbook as hostile: size limits, never evaluate formulas, no eval or new Function.
- Never weaken, skip or delete a test to make it pass. Never hard-code expected outputs.
- No new dependency without a line in docs/adr/ (name, version, why, alternative) and a version check.
- Keep diffs under 400 lines; one concern per PR.

## Definition of done
A task is done only when npm run gate passes and you have pasted its summary line. Add or adjust tests for every behaviour change. UI changes need a Playwright check and a screenshot.

## Final message format (required)
1. What changed (three bullets).
2. Evidence: exact commands run and their results.
3. Not verified, blocked or assumed: list anything you could not run, access or confirm. Write none only if true.
4. Follow-ups.

## Commit trailers (required)
Stage, Task, Codex-Model, Codex-Effort, Codex-Surface, and Codex-Session when known.

For Codex-authored commits, take Codex-Model, Codex-Effort, and Codex-Surface from `model=`, `effort=`, and `surface=` on the first line of the prompt. If any is missing, ask before committing. Never write `Unknown` or guess.

For human-authored commits, use `none` for all three.

## Code Review Rules
### Soundness
- Flag any path that can return Verified after a budget stop, or with an unsupported construct on the cone of influence, as P0.
- Flag any counterexample shown without replay by the second evaluator as P0.
### Tests
- Flag a weakened, skipped or deleted test, or any change under tests/locked/, as P0.
- Flag changed behaviour without a test as P1.
### Safety
- Flag eval, new Function, formula evaluation or unescaped form text in reports as P0.
- Flag nondeterminism (Math.random, Date.now, unordered iteration affecting output) in packages/core as P1.
