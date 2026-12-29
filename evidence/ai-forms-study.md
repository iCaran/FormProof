# First-draft XLSForm study

On 28 December 2026, **28 of 30 forms passed every visibility rule**. FormProof returned Verified for 160 of 171 checks and Unsupported for 11. It returned no Counterexample or Inconclusive verdicts. A separate choice-list check found a missing option in a draft whose six visibility rules all passed.

## Results by setting

| Setting | Parsed | All visibility rules Verified | Forms with Counterexample | Forms with Unsupported | Verified checks | Unsupported checks | Generation time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Luna High | 10/10 | 10/10 | 0/10 | 0/10 | 57/57 | 0/57 | 100.6 s |
| GPT-6.2 Sol Medium | 10/10 | 9/10 | 0/10 | 1/10 | 51/57 | 6/57 | 103.7 s |
| GPT-6.2 Sol High | 10/10 | 9/10 | 0/10 | 1/10 | 52/57 | 5/57 | 126.3 s |

All 30 drafts stayed in the denominator. Each CSV set converted to one workbook and the importer read all three sheets. The observed counterexample rate was 0% per setting, with zero counterexamples per form. There were no study witnesses to hand-check or classify. This pilot used one response per policy and setting, without revisions or repairs. It cannot support a model ranking or a general defect rate.

## What the proofs missed or could not decide

- [Luna High, hostel night-out](../bench/results/luna-high/p10-hostel-night-out/response.json) put a leading space before `destination` in `choices!A8`. The model links only `home` and `relative` to the question. The missing `other` option does not affect the six visibility implications. The raw CSV and workbook preserve that space.
- [Sol Medium, merit scholarship](../bench/results/sol-medium/p01-merit-scholarship/proof-1.json) compared family income with the empty string in `survey!D5`. The parser rejected the empty literal and all six checks were Unsupported.
- [Sol High, library renewal](../bench/results/sol-high/p08-library-renewal/proof-1.json) used the same empty-string guard on membership in `survey!D5`. All five checks were Unsupported. These eleven checks remain unresolved.

The numbered policies did not specify whether conditional questions were mandatory when shown. The drafts varied on this point. The score tests visibility. It does not certify answer requirements, option completeness or compatibility with a field client.

## Protocol and audit trail

Codex checked each of the [57 formal rules](../bench/policies/) against its numbered English counterpart, including equality boundaries, choice complements, nested sections and reverse exclusions. Commit `08490a7cfcb8d35e56903746b32894d1e3cb03a1` froze those files and the [output contract](../bench/output-contract.md) before generation. The authors supplied the rules and reported success on reference forms. Those reference workbooks were absent from the archive.

Each generation used a new non-interactive Codex session with only the policy and contract as user input. A JSON schema carried the three CSV strings. The first three Luna drafts were retained when collection resumed. The [runner](../bench/README.md) saved one local `prove` report per rule with the default 100,000-node limit. CLI SHA-256 was `e271c4a5f3dc09841c5c2567882a9f01e7facf17f04a4f1cb182ca3a809c8f8b`. The checkout differed from the local tracking ref for main. No engine code was adjusted.

The [ordered results](../bench/results/results.json) include timestamps, per-draft generation durations, token counts and before/after account usage. The 30 Codex calls took 330.628 seconds in total. Account usage rose from 14% to 34% of the five-hour window and from 2% to 5% of the weekly window. These rounded readings include concurrent activity. Each [draft folder](../bench/results/) contains the raw response, workbook, input hashes and individual CLI reports. The [desktop](screens/study-1280.png) and [mobile](screens/study-390.png) views use the same results.

## Independent checks and prior evidence

The [five holdouts](../docs/results/corpus-run.md#holdout-forms) were **Claude-drafted and checked by Codex**. Claude drafted the workbooks and expected verdicts after reading the engine code. Codex checked them by hand before execution. All 26 expectations matched. They remain outside the repository and outside the study denominator. The two reported scope issues were reproduced on separate controls.

The [full gate](receipts/Z1.json) passed 103 tests at `c230592`. The verification copy retained pre-existing local test work and excluded the unrelated nested checkout that blocks linting. Stryker reused all 2,122 cached mutation results and reported 88.22%.

The [earlier public corpus](../docs/results/corpus-run.md) recorded one Verified and twelve Unsupported whole-workbook checks. The [research notes](../docs/understand/user-research.md) track interview evidence separately.

## After the parser fix

FormProof re-proved the 30 saved drafts and 171 visibility rules offline. Each workbook matched its first-pass hash. All six merit scholarship checks for Sol Medium and all five library renewal checks for Sol High moved from Unsupported to Verified.

| Setting | Forms with all checks Verified | Verified checks | Counterexample | Inconclusive | Unsupported |
| --- | --- | --- | --- | --- | --- |
| Luna High | 10 / 10 | 57 / 57 | 0 | 0 | 0 |
| Sol Medium | 10 / 10 | 57 / 57 | 0 | 0 | 0 |
| Sol High | 10 / 10 | 57 / 57 | 0 | 0 | 0 |
| Total | 30 / 30 | 171 / 171 | 0 | 0 | 0 |

The [re-proof results](../bench/results/after-parser-fix.json) list the verdicts in the original rule order. The separate choice-list finding still applies.
