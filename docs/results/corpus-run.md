# U3 corpus CLI run

## Result

The CLI `check` command returned `Verified` for 1 of 13 workbooks (7.7%) and `Unsupported` for 12 of 13 (92.3%). For this run, the supported-subset metric is the **whole-workbook CLI check rate**: share of the U3 workbooks that the current importer and scanner accepted without an unsupported construct. The command does not report partial field coverage, so this rate is not a replacement for the audit's manual estimate that at least one input is covered in 7 of 13 workbooks (53.8%).

## Method

- Built the CLI with `npm run build:cli`.
- Ran one process per workbook with `node apps/cli/dist/formproof.mjs check <workbook.xlsx>`; the default `--max-nodes` value of 100,000 was used.
- Node.js was `v24.17.0` on Windows. The build completed successfully in 3.03 seconds.
- The source workbook links and manual classifications are in the [U3 corpus audit](../understand/corpus-audit.md). Six `stats4sd/xlsform_examples` inputs matched the short Git blob IDs recorded there; the six `XLSForm/pyxform` inputs use the pinned commit from the audit. The intake workbook was fetched from the audit's `main` branch link. The CLI's SHA-256 for each exact input is listed below.
- Timings use a PowerShell stopwatch around each CLI process, including Node startup, workbook import and checking. They are wall-clock measurements, rounded to 0.01 ms; the CLI does not emit a per-workbook duration for `check`.
- The checkout was already dirty at start (HEAD `458992c350ca7d5b673fa5bfb403d37f2614701b`). The CLI therefore reflects the current working tree, including pre-existing uncommitted source changes. No engine code was changed for this task.

## Results

| U3 workbook | Verdict | Unsupported reason(s) | Wall time (ms) | Exit |
| --- | --- | --- | ---: | ---: |
| Cascading selects | Unsupported | `allow_choice_duplicates` at settings row 2, column 3; `choice_filter` at `survey!D3` and `survey!D4`; invalid/duplicate choice code at `choices!B6` | 158.07 | 2 |
| Legacy list loop | Unsupported | Invalid choices headers: `check` | 115.40 | 2 |
| Text and integer | Unsupported | Invalid choices headers: `check` | 138.52 | 2 |
| Yes/no question | Unsupported | Invalid choices headers: `check` | 133.05 | 2 |
| Grouped single-select | Verified | — | 134.12 | 0 |
| Grouped contact details | Unsupported | Localized `label:English (en)` column at `survey!C2:C5` | 116.46 | 2 |
| Data confirmation | Unsupported | Invalid choices headers: `check` | 171.92 | 2 |
| Exclude already selected choices | Unsupported | Spreadsheet formulas are unsupported | 186.87 | 2 |
| Join selections and free text | Unsupported | Spreadsheet formulas are unsupported | 166.25 | 2 |
| Repeat until stopped | Unsupported | Spreadsheet formulas are unsupported | 142.17 | 2 |
| Filter one multi-select with another | Unsupported | Invalid choices headers: `check` | 132.28 | 2 |
| Options from a household roster | Unsupported | Invalid choices headers: `check` | 149.96 | 2 |
| Course intake | Unsupported | `id_string` at settings row 2, column 1; unsupported `note` at `survey!A2` and `A23`; unsupported `text` at `survey!A4`, `A7`, `A8`, `A10`, `A13`, `A19`, `A57`, `A60`, `A63`; `constraint_message` at `G5`, `G6`, `G35`, `G40`, `G43`; unsupported expression grammar (`regex` at `F5`/`F6`, `if` at `F35`/`F40`, `selected` at `H44`); possibly empty/inactive sources `gender` at `H10` and `accessibility_needs` at `H13`; invalid/duplicate choice codes at `choices!B358:B363`; unsupported appearances at `I14` and `I45:I53` | 141.48 | 2 |

Timing summary: median 141.48 ms; mean 145.12 ms; range 115.40–186.87 ms. One result was `Verified`; there were no `Counterexample` or `Inconclusive` results.

### Input SHA-256

| U3 workbook | SHA-256 |
| --- | --- |
| Cascading selects | `2a4131ed91b11a39723b42e7cf1ac391bbc22737330b9dc2095da1bbfb487bad` |
| Legacy list loop | `dbfb2c636a2f134b58813b328166ae374b173665d88288a845d14d5f3d319d77` |
| Text and integer | `67204896ac7db8224d6dbdc67b64a5f486bd38176a422ed6a86ccffbee971f6f` |
| Yes/no question | `37267349c8ff6127f02c69d3c71ea57e7fbe5c3d0313b2960795d1e5ffabe6e0` |
| Grouped single-select | `4f71cc2c3e5bbcc50439bc5775d030e3e3d195e66335aea9bae8a7f62b95bd19` |
| Grouped contact details | `0c253207aa9ba9912e2f7462af17bb789686cd9cbc59f363ab89aab03660f7ec` |
| Data confirmation | `cc589df745f22d98f420c8ac0f96ff6a55f9175dc5512ef71b27d6fd02b1ffbf` |
| Exclude already selected choices | `0f9641ace720c0dc55b4d5645f0eeb1c31bffedbd87994321fe71fd5261be8f0` |
| Join selections and free text | `6c469579580ffe3542cb692bebb76c4f03ba2d0fb8b5cc33b835ff9040b7d5d8` |
| Repeat until stopped | `00b1716d1f02aad060bff52dad551627be19a04465f09304df3a4dd9d2c737ef` |
| Filter one multi-select with another | `2cd426177068e22f6aa2d9905f7b55b4679217cff87da927c3730fdf33548b80` |
| Options from a household roster | `47b599f7de31099406b583c0a2d65e1d60641d9553805e32e42eeb52faa61a0e` |
| Course intake | `0c1b24bd15d65fb6a70e8a1415b03bbdd06ce36f2e6dd6749012c1b6c2125d20` |

## Findings and triage

- **Text and integer; Yes/no question — disagreement with the manual `Full` classifications in U3.** The CLI stops at workbook import with `Invalid choices headers: check`, before it reaches the integer or local yes/no model. Triage: determine whether this column changes choice legality or is non-semantic source metadata; keep these workbooks unsupported until that behavior is established. This is an import/generalisation gap, not a rule-verdict disagreement, and no test was changed.
- **Partially covered workbooks — metric boundary.** The U3 audit's partial classifications are field-level judgments. The CLI `check` command returns one verdict for the whole workbook, so an `Unsupported` result does not disprove support for an independent field. The measured 7.7% rate is deliberately reported as whole-workbook acceptance.

## Holdout forms

Pending the user's holdout workbooks and expected verdicts. No holdout run or comparison is included yet. Add each observed/expected pair here and give every mismatch a triage note; keep disagreements as findings and do not edit tests to match expectations.

## Not run

No test suite or full gate was run; this task requested a CLI corpus measurement, and repository instructions say not to add or run tests unless requested.
