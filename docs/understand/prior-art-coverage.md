# XLSForm prior-art coverage and ODK replay

Measured 12 December 2026 on ten synthetic workbooks, two per defect class. The routing questions offer only `local` and `remote`. The expected behavior in the table is the author’s intent. A hidden required question counts as a defect here only when the author intended to collect it on the affected route.

## Coverage

“—” means the tool ran and gave no diagnostic for the planted defect. XFormTest was given one hand-authored assertion or answer sequence per row. A rejected scenario exposes a concrete failure in that sequence. Reachability and dead-end claims in the fixture descriptions follow from the written rules and the offered inputs. [Fixture definitions and local runner](spikes/prior-art.py)

| XLSForm | Planted defect and expected behavior | pyxform | rxeval | Enketo Validate | ODK Validate | Swiss TPH | XFormTest with an authored scenario | FormPath public example |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T01 | **Wrong visibility threshold.** Age 18 should see `adult_followup`. The form uses `age > 18`. | — | — | — | — | —¹ | Expected relevant, got false at 18 | n/a |
| T02 | **Wrong constraint threshold.** 40 hours should pass. The form requires `hours < 40`. | — | — | — | — | — | Rejected 40 on the constraint | n/a |
| U01 | **Unreachable question.** The follow-up should appear for `local`. The rule requires the unoffered code `legacy`. | — | — | — | — | — | Expected relevant, got false on `local` | Same unavailable-code shape in SurveyJS, REDCap and FHIR |
| U02 | **Unreachable question.** The follow-up should appear for `local`. Relevance reads absent `/data/route_typo`. | — | Missing path in relevance hides the question | — | — | — | Expected relevant, got false on `local` | Related missing-reference case FP–004 concerns a total. See below. |
| D01 | **Dead end.** `local` respondents must enter `slots`, but that branch requires both `> 5` and `<= 5`. `remote` accepts 1. | — | — | — | — | —¹ | Rejected 1 on `local` | n/a |
| D02 | **Dead end.** `remote` respondents must pick an office, but the filter excludes every listed office. | — | — | — | — | — | `main` was absent from the options on `remote` | n/a |
| H01 | **Hidden required question.** `local` should enter required `detail`. The rule waits for `legacy`, hiding it for every route. | — | — | — | — | — | Expected relevant, got false on `local` | REDCap sample proves the required follow-up unreachable |
| H02 | **Hidden required question.** Both routes must enter `consent_code` by policy. The form hides it on `remote`. | — | — | — | — | — | Expected relevant, got false on `remote` | n/a |
| C01 | **Contradictory constraint.** An optional temperature should accept 10, but the range `>= 10` and `< 10` accepts no value. | — | — | — | — | — | Rejected 10 on the constraint | n/a |
| C02 | **Contradictory constraint.** The optional category should accept either offered code, but the constraint requires both codes at once. | — | — | — | — | — | Rejected `local` on the constraint | n/a |

rxeval reported 1 of the 10 planted defects through `check_form`. pyxform, Enketo Validate, ODK Validate and the Swiss TPH checker each reported 0 of 10. XFormTest exposed a failure in all 10 authored scenarios.

¹ Swiss TPH warned about a missing constraint message on T01 and D01. That warning does not identify the intended boundary or the impossible branch. XFormTest printed failed relevance assertions on stderr with exit 0, so its column uses diagnostic text. Enketo's raw stderr can include Windows process cleanup errors after a successful validation. The table uses the CLI's validation result and diagnostic text.

The live FormPath analyzer reported one finite proof each for **Unreachable follow-up**, **Unavailable REDCap code**, **FHIR answer mismatch**, and **Literal instead of answer**. The **Reachable flow** control reported zero proven defects. The interface reported `survey-core/2.5.35`, using SurveyJS checks for SurveyJS and translated models for REDCap and FHIR. The REDCap sample marks the unreachable field required. FP–004 is a published missing-reference example on a SurveyJS calculation. I reviewed its case page. The public analyzer accepts SurveyJS JSON, FHIR Questionnaire JSON and REDCap CSV. The browser script prints the input hash and report for each live sample. [Public analyzer](https://form-path.com/check) · [Published case files](https://form-path.com/evidence) · [FormPath runner](spikes/prior-art-formpath.mjs)

## Native ODK replay

**T01 reproduced.** The policy requires `adult_followup` for applicants aged 18 or older. I converted T01 with pyxform 5.0.0, loaded the resulting XML using `@getodk/xforms-engine` 1.2.0 in Node 24.17.0, and entered the hand-written witness with `age.setValue(18)`. The engine stored 18 and returned `relevant: false` for the follow-up. Changing the answer to 19 returned `relevant: true`. This measured the form model that ODK Web Forms uses to determine visibility.

The replay took about three minutes to wire up and verify after installing the engine. The Node script reused the previous spike’s jsdom approach and supplied two startup globals for the distributed parser. Measured wall time was 17.99 ms for one pyxform conversion, 2,416 ms for Node imports and DOM setup, 84 ms for form initialization, and 2 ms to enter and check both answers. [ODK engine package](https://www.npmjs.com/package/@getodk/xforms-engine) · [Native replay script](spikes/prior-art-engine.mjs)

## Reproduce

From the repository root on Windows x64, use PowerShell 7, Python 3.14, Node 24 with npm 11, Chrome, a current Java runtime for ODK Validate, and Visual Studio C++ Build Tools with a Windows SDK. The setup installs isolated Node 20 and Java 8 runtimes for the older validators. Set `U5B_JAVA` to the Java executable if needed and point Puppeteer to Chrome. Enketo Validate launches Chrome as a child process, which needs normal browser process access.

```powershell
pwsh -NoProfile -File docs/understand/spikes/setup-prior-art.ps1
$env:PUPPETEER_EXECUTABLE_PATH = "$env:ProgramFiles/Google/Chrome/Application/chrome.exe"
$env:U5B_JAVA = 'C:/Program Files/Java/jdk-25.0.2/bin/java.exe' # Use your installed Java path.
python docs/understand/spikes/prior-art.py T01 U02
python docs/understand/spikes/prior-art.py
python docs/understand/spikes/prior-art.py T01 --convert-only
node docs/understand/spikes/prior-art-engine.mjs
node docs/understand/spikes/prior-art-formpath.mjs "Unavailable REDCap code"
node docs/understand/spikes/prior-art-formpath.mjs
```

The first Python command is the two-row review. It prints one JSON object per fixture with converter warnings, rxeval findings, and each CLI’s stdout, stderr and exit status. T01 and U02 reproduced the diagnostics from the full run. The two copies under `node_modules/u5b/fixtures` and `node_modules/u5b/scenarios` differ by XFormTest's documented assertion column. The native replay script loads the plain T01 XForm. [Versions and dependencies](../adr/0005-u5b-prior-art.md)

## Limits

The native replay covers the ODK Web Forms engine and one witness. ODK Collect’s UI and Enketo’s interview UI were outside the run. The Swiss TPH measurement covers its local checker. FormPath coverage comes from the public examples listed above. Direct XLSForm input is unavailable there, and the published FP–004 case was reviewed without a live rerun. Hosted authoring and routing interfaces, including KoboToolbox, SurveyCTO, Survey Solutions, Colectica, QuestionPro and SurveyTester, were outside the local XLSForm comparison. The research comparators in the landscape use other questionnaire models. FormPath’s public website can change, so the runner records source hashes and the report identifies the evaluator version.

## Positioning

XFormTest was the strongest XLSForm comparator once given an authored scenario. It exposed a failing interview in each fixture, including the age-18 boundary that the validators accepted. FormPath already shows that finite reachability proofs and replay are possible in adjacent form ecosystems. FormProof’s proposed contribution is to take an XLSForm and an explicit policy or invariant, search its declared input domain for a failing respondent, and replay that generated witness against a named ODK runtime. After a repair it would replay the original witness and recheck the property across the supported domain, making unsupported rules and budget limits visible. The experiment establishes that the age-18 replay step works in the ODK Web Forms engine.
