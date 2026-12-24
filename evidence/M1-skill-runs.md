# M1 skill runs

## add-fixture on issue #14

[Issue #14](https://github.com/iCaran/FormProof/issues/14), semantics S14, base `63851c7`.

D21 in `tests/acceptance-draft/integer-bounds.mjs` adds the missing case where neither integer bound is declared. The shrink has two survey rows and no choices. The required `age` drives the policy and the always-visible `followup` supplies its target. Its singleton constraint `. = 0` isolates the open domain to `age`. Removing that constraint makes the verifier include `followup` in the diagnosis as well.

`node --test tests/unit/integer-bounds.test.mjs` exited 0 with 1 test passed. A separate in-process check called `verifyRule(buildModel(form), rule)` and rendered each result with `renderReport(result, 'html')`.

| Age constraint | Observed verdict | Reason | Observed fields and sources |
| --- | --- | --- | --- |
| Blank | Inconclusive | `incomplete_domain` | `["age"]`, `[]` |
| `. >= 17` | Inconclusive | `incomplete_domain` | `["age"]`, `["survey!F2"]` |
| `. <= 19` | Inconclusive | `incomplete_domain` | `["age"]`, `["survey!F2"]` |
| `. >= 17 and . <= 19` | Verified | — | Complete, match `{"age":18}` |

The missing-bound expectation is `both` for D21. The structured results and HTML for all three open domains omit the missing side. The draft fixture records that expectation and the unit test checks the verdict, reason, affected field and bounded control. Issue #14 remains open.

The first CI run found that adding D21 to the shared fixture array changed the existing repair benchmark from 16/20 to 16/21. The draft acceptance suite now includes D21 separately and the focused unit test uses the same fixture. The repair benchmark still runs the original 20 cases.

## verify-claims on PR #39

Source: the [original Codex final message](codex://threads/01a296df-5417-7a82-9826-4119e7430b33) for [PR #39](https://github.com/iCaran/FormProof/pull/39). Checked Windows with Node 24.17.0, npm 11.13.0, and Playwright Chromium build 1259. The post-fix checkout was `e4d654a`. The pre-fix checkout was `547ac75` with the head's `tests/unit/verify.test.mjs` copied into it.

| Cited command or claim | Observed output and comparison |
| --- | --- |
| `node --test tests/unit/verify.test.mjs`, before the fix | Exit 1. The injected-clock regression failed with `AssertionError [ERR_ASSERTION]: replay_timeout`. Matches. |
| `node --test tests/unit/verify.test.mjs`, after the fix | Exit 0. `tests 15`, `pass 15`, `fail 0`. Matches. |
| `npm run test:e2e` | Exit 0. `FORMPROOF_TEST_COUNTS {"tests":28,"failed":0,"passed":28,"cancelled":0,"skipped":0,"todo":0,"topLevel":21,"suites":0}`. Matches. |
| `npm run gate -- --task FIX29` | Windows rerun started at `e4d654a` with Chromium. The archived local receipt confirms `ETIMEDOUT` at 1,800,030 ms in mutation and also records a separate e2e failure, 19 of 28 passing, absent from the original final message. The standalone e2e rerun passed. |
| Three hosted checks and gate summary | The [CI run](https://github.com/iCaran/FormProof/actions/runs/50729319766) and [two CLI jobs](https://github.com/iCaran/FormProof/actions/runs/50729319744) succeeded. The CI log records an 87.97% mutation score against 85% and `PASS evidence/receipts/A1.json`. Matches historical output. |
| 75 changed lines, draft and unmerged | `git diff --numstat 547ac75 e4d654a` totals 56 additions and 19 deletions, with no locked files. GitHub reported merged on December 23, 2026. The draft statement describes the earlier state. |

Browser commands used `FORMPROOF_BROWSER_CHANNEL=chromium` and the installed Playwright browser cache. No live external replay engine was exercised.
