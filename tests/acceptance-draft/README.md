# Draft acceptance tests

The cases use [PRD](../../docs/plan/PRD.md), [SEMANTICS](../../docs/plan/SEMANTICS.md) and [SUPPORTED_SYNTAX](../../docs/plan/SUPPORTED_SYNTAX.md) as the behavior contract. The 20 defect workbooks live in `fixtures.mjs`. `core.test.mjs` adds passing controls, replay checks and the scholarship revision sequence.

`packages/core/src/api.d.ts` was absent in this checkout. Once it is available, bind the tests to the public stubs through a test adapter in this directory. The adapter should translate the workbook grids, confirmed rules and public results. Keep all validation, search and verdict decisions in the system under test.

The test adapter exports two functions.

- `check(form, rule, options)` runs a fresh rule check. It exposes the verdict, source locations and reason, plus coverage and a matching applicant for Verified. For Counterexample it exposes the applicant, expected and observed visibility, expression, engine version and workbook fingerprint where the assertions use them. For `incomplete_domain` it exposes the affected field and missing bound.
- `replay(form, rule, answers)` runs an applicant against the pinned independent runtime. It exposes legality, antecedent match, effective target visibility, read-back answers and the workbook fingerprint where the assertions use them.

`options.maxNodes` represents a deterministic work cap. The draft uses zero to exercise a stop before any search work and 1,000 to allow the small bounded controls to finish. `options.replay` injects an independent-runtime response for the replay failure cases. Read `core.test.mjs` for the result fields the tests consume.

From the repository root, set `FORMPROOF_ACCEPTANCE_ADAPTER` to the adapter path and run `node --test tests/acceptance-draft/core.test.mjs`. A setup error means the suite has no adapter binding. A meaningful red run reaches each test's behavior assertions against the supplied stubs.
