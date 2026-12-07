# ADR 0002 · Proposed guardrail design

Status: Proposed.

Use Node's built-in test runner and rely on runner summaries for test counts. This keeps the baseline install small. Revisit dedicated property and browser runners as the verifier develops. A1 compares trailer handling with Git and exercises the CLI and static web artifact from their entry points.

Use a syntax-based lint pass over JavaScript and TypeScript in the checkout. It visits untracked files as well. In standardized assertions, put golden output in a reviewed fixture or derive it from an independent oracle. Inline literal values or local constant literals in equality expectations and inline snapshots are rejected. Structural assertions such as regex matching and invariant checks remain available. Static lint cannot validate oracle independence or determine the provenance of arbitrary computed values. Review those with the fixture changes.

Use a per-test subprocess preload to intercept common Node networking APIs, and a Linux network namespace for CI. The local preload catches accidental network use. The CI namespace isolates sockets opened by subprocesses as well.

Record one receipt per task per invocation with atomic replacement. A failing command leaves its exit status in the receipt, and subsequent checks still run. Dirty local receipts identify the base Git commit and report that the checkout differs from it. CI uploads its receipt as a workflow artifact.

Budget the complete static web build at 32 KiB gzip, measured across separately compressed assets in a fresh output directory. Revisit the ceiling when there is a measured verifier bundle. A per-entry budget would risk omitting additional delivered assets.

Use a Git-interpreted trailer block and check every commit in the PR range in CI. The local hook and CI apply the same rules from AGENTS.md. The three Codex provenance fields must have prompt-supplied values for Codex commits or all use `none` for human commits. The checker validates the declared values. Git author information alone cannot establish who produced the change.
