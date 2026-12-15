# Core mutation triage

On December 15, 2026, the property and differential suites raised the hosted score to 77.80% (1,651 of 2,122 detected). Mutation testing took 12 minutes 31 seconds. [Initial CI run](https://github.com/iCaran/FormProof/actions/runs/49442645195)

The ten survivor tests raised the score to **88.22%** (1,860 killed and 12 timed out). Mutation testing took 10 minutes 21 seconds. The floor starts at the exact score, `1872 / 2122 * 100`, on December 15 at midnight in Asia/Kolkata. It stays at this value because the starting score is above the weekly ratchet cap. [CI run with the survivor tests](https://github.com/iCaran/FormProof/actions/runs/49445329551)

The 213 IDs below each had Stryker status `Survived` in that report. Each ID was reviewed against its source and replacement. The 37 uncovered mutants contribute to the score denominator.

## [domains.ts](../packages/core/src/domains.ts)

- **Integer bounds.** `20`, `21`, `25` (changes extraction for nonnumeric comparisons mixed into an integer constraint). `22` (the remaining constant-type guard already excludes valid non-comparison nodes).
- **Integer partitions.** `82`, `83`, `84`, `85`, `87` (the safe-integer checks still reject undefined bounds). `97`, `98`, `99`, `103` (allows partitions beyond one or both FP-1 endpoints). `127` (adds a terminal class whose upper endpoint is undefined).

## [expression.ts](../packages/core/src/expression.ts)

- **Tokenization and spans.** `157` (rejects a source of exactly 8,192 characters).
- **Parsing and limits.** `199` (the parser grants dot access only for the explicit constraint context, so changing the implicit context label has the same effect). `204` (successful calls to `take` already follow a nonempty token). `211`, `226`, `236`, `288`, `299`, `305` (removes distinct parser diagnostics for delimiter, dot, reference, choice-code syntax, choice operator, or integer literal errors). `239` (admits an unknown comparison operator when the following literal is otherwise valid). `273`, `275` (the lexer already delivers each quoted token with matching opening and closing quotes).
- **Printing.** `367` (fails to print the empty predicate represented by the `true` node). `394` (adds optional spacing when earlier digits occur before a nondigit). `399` (inserts whitespace after every Boolean operator, which changes output length and spelling).
- **Typed evaluation.** `426` (makes a disjunction with two false operands true). `436`, `499` (loses the current-question label or the FP-1 type diagnostic). `452`, `453`, `454`, `455`, `458`, `461`, `487` (admits some mixed answer and constant types or an invalid choice operator, or changes which error they raise). `494` (accepts integer answers outside the FP-1 range).

## [index.mjs](../packages/core/src/index.mjs)

- **Scholarship demo proof.** `538`, `539`, `540`, `541`, `542`, `543`, `544`, `547`, `550` (removes or weakens replay guards for ages the demo's loop already excludes for a plain form record). `556`, `561`, `565`, `566` (changes comparison of ages already below the selected first-visible threshold when replay is invoked).

## [model.ts](../packages/core/src/model.ts)

- **Workbook headers and source coordinates.** `635` (miscomputes column labels when the column index reaches later letter positions). `687` (can swallow a non-syntax parser exception).
- **Choice lists.** `709` (the mandatory list-name header always produces a map entry, including for a blank cell).
- **Survey rows and required flags.** `732` (the mandatory name header always supplies a map entry, including for a blank cell). `735`, `736` (normalizes a group marker embedded in an unsupported type label and changes its diagnostic). `765` (changes the handling of unnamed columns or near-matching metadata headers, including translated labels). `798`, `799` (changes whether exact or near-matching repeat markers are classified as repeats). `835` (the explicit relevance context and an empty context both reject dot access).
- **Groups and question types.** `897` (changes the exception for unconditional optional text, including parser failures with no predicate tree). `902` (changes when the generic unsupported-type issue accompanies a more specific existing issue).
- **Reference validation.** `926` (relaxes the self-reference check from constraints to relevance, which matters for a self-reference spelled with the field name). `942`, `946`, `948` (drops the unsupported-source or operand-type diagnostic). `968`, `970` (ignores source relevance or dereferences a missing syntax tree). `985`, `986`, `987`, `988`, `990` (misidentifies enclosing groups when validating cross-group references). `981` (loses the dot label when a current-question reference triggers a diagnostic).
- **Primary applicant validation.** `1002`, `1003`, `1047`, `1048`, `1054`, `1062` (changes whether the primary evaluator stops on unsupported predicates, workbook issues, or node issues). `1025` (the subsequent `Number.isInteger` test already excludes string answers). `1028`, `1029` (allows out-of-range integer answers or excludes the exact endpoints). `1034`, `1035`, `1036`, `1039` (changes select validation for mismatched domains or nonstring answers).

## [replay.ts](../packages/core/src/replay.ts)

- **Replay comparisons.** `1087`, `1089`, `1090`, `1091`, `1095`, `1103` (weakens validation of numeric policy operands or applicant values at the FP-1 bounds). `1092`, `1104` (the retained integer check already screens nonnumeric values). `1113`, `1137` (permits mixed-type equality or ordering on choice codes in a directly supplied policy).
- **Replay expression machine.** `1163`, `1191` (adds an initial sentinel that leaves the final Boolean unchanged for a valid compiled program). `1180`, `1181`, `1183`, `1185` (removes dependency tracking that a topologically ordered workbook can mask). `1202` (fails to stop when a comparison produces a null result). `1228` (makes a disjunction with two false operands true).
- **Replay dependency schedule.** `1236`, `1238`, `1239` (changes acceptance of unlisted or nonstring select answers). `1255`, `1256`, `1257`, `1258` (ignores all or some recorded model-node errors). `1263`, `1265`, `1266` (accepts unknown dependencies that may be missed by an unanswered optional constraint). `1271` (schedules nodes before their prerequisite visibility or answers are settled).
- **Replay applicant validation.** `1291` (continues after a null visibility result from an unevaluable predicate). `1305`, `1309` (permits premature follower execution or accepts a schedule that leaves cyclic nodes unsettled). `1315`, `1317` (a supported group is optional and `acceptsValue` already rejects any supplied group answer).
- **Replay policy result.** `1344`, `1345` (changes policy flags in an illegal applicant's replay result). `1350` (the remaining comparison rejects the inactive sentinel for a hidden field). `1378` (allows a match when the target is absent from the visibility map).

## [rule.ts](../packages/core/src/rule.ts)

- **Policy text parser.** `1397`, `1400`, `1416` (changes whole-statement anchoring or allowable whitespace around the keyword, separator, target, or visibility phrase). `1426` (reads beyond the last comparison, repeats the first comparison, or admits a non-conjunction separator). `1455` (can classify an invalid numeric token ending in letters as a choice-code diagnostic). `1456` (the lexer already bounds identifier tokens before literal classification). `1464`, `1465`, `1466`, `1469` (the generated reference comparison either parses as a comparison with a bound source name or throws earlier). `1477` (changes failure for an antecedent consisting of whitespace only).

## [subset.ts](../packages/core/src/subset.ts)

- **Antecedent matching.** `1497` (drops the visibility guard for a directly constructed applicant with an answer on a hidden field).
- **Policy validation.** `1530` (varies integer operand, range, or operator checks). `1549`, `1550`, `1554` (varies select-domain, offered-code, missing-field, or operator checks).
- **Dependency closure and classes.** `1603`, `1620` (adds string choice values to the numeric constants metadata). `1666` (recomputes the same component for each member before assembling the same final groups).

## [verify.ts](../packages/core/src/verify.ts)

- **Search budget.** `1730` (lets the budget take method return success after setting the stop flag, which can start extra work).
- **Answer choices and probes.** `1738`, `1740` (enumerates a supported group through the blank-answer path instead of the inactive path, without adding a group answer). `1743`, `1746` (visits extra blank or fixed-blank options and can spend more of the budget on invalid candidates). `1756`, `1757` (uses open-domain probes for finite classes, changing candidate order or work counts). `1764`, `1780` (can change which open-domain witness is encountered first by removing or altering sorting). `1765`, `1768`, `1770`, `1771`, `1774`, `1776`, `1777`, `1779` (changes inclusive probe clipping, affecting witness availability or search work).
- **Applicant traversal.** `1799` (continues after the initial budget take fails). `1802` (removes the empty-scope path). `1814`, `1815` (retains popped answers or visibility, which requires checking exact prefix state in diagnostics). `1821`, `1824` (writes an internal group sentinel that witness serialization already excludes). `1829`, `1832` (changes whether the scan treats accepted answers or blank and inactive sentinels as answered).
- **Witness and trace.** `1846` (includes unvisited fields in partial-prefix traces). `1868` (changes when or how constraint-success trace entries are emitted, including whitespace-only constraints).
- **Completion and diagnostics.** `1883`, `1885`, `1886`, `1887`, `1888`, `1889`, `1890`, `1891` (changes the set, contents, or normalization of source coordinates in an inconclusive result). `1901`, `1902` (changes when a completion budget stop is reported or drops its reason).
- **Witness selection.** `1919` (can retain the last satisfying applicant instead of the first).
- **Replay agreement and verdict.** `1957`, `1959` (changes whether a replay with extra answers or a mixture of matching and changed answers is rejected). `1970` (can publish a candidate after local replay rejects it). `1995` (drops the reason for incomplete coverage after the policy walk).
- **Form scan.** `2008` (the walk tests callback truthiness, so `false` and `undefined` keep it walking). `2059` (changes partial findings, required or contradictory findings, or the open-field list). `2009` (ends the diagnostic walk at the first legal applicant and can miss later prefixes).
- **Respondent coverage.** `2115` (changes profile-key uniqueness or selection of the first equivalent profile). `2122`, `2130`, `2136`, `2138`, `2139`, `2142`, `2144`, `2146`, `2148` (changes tie-breaking or removal of redundant respondent profiles).
- **Respondent CSV.** `2160`, `2162`, `2163`, `2164`, `2165`, `2166`, `2167`, `2168`, `2170` (changes neutralization of formula-like strings or treats numeric values as strings for neutralization). `2177`, `2183` (drops cell separators or the final line ending).
