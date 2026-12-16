# FormProof v1 — the XLSForm author's release decision

**Decision.** “Does this form implement my written eligibility policy correctly enough to publish?” In one browser tab, an author checks explicit visibility rules against a local XLSX workbook, investigates a reproducible applicant, edits a copy externally, and checks the revision. The author makes the publication decision.

## Personas and evidence

- **Primary — scholarship form author.** Knows the written eligibility policy and owns the workbook. Needs to find an excluded applicant, locate the faulty cell, and establish whether a revision satisfies each stated rule.
- **Secondary — independent reviewer.** Can examine the same applicant and evidence with the author. Dedicated report delivery and reviewer workflows await evidence of demand.

These are working personas. The research report contains zero completed sessions. Of 13 audited workbooks, the manual subset estimate covers 3 fully (23.1%) and at least one input in 7 (53.8%). The observed CLI `check` rate is 1 of 13 `Verified` (7.7%) at whole-workbook level; the command does not measure partial field coverage. The four confirmed corpus defects involved filters, free-text tokenization or regex validation. The scholarship case demonstrates a supported defect class. The audit supplies no population-wide coverage estimate. [Research protocol](../understand/user-research.md) · [Corpus audit](../understand/corpus-audit.md) · [CLI corpus run](../results/corpus-run.md)

## Supported scope and non-goals

The author specifies one field, comparison and constant per antecedent. The consequent requires a question or group to be visible or hidden. The workbook defines permitted answers. The initial analysis subset covers local single-selects, integers, supported constant comparisons and Boolean combinations, literal required flags, constraints and inherited group relevance. The versioned semantics matrix identifies supported combinations, exclusions and the exact ODK Web Forms runtime. Opaque content can be ignored only when independence and legal completion are established.

Defer policy prose extraction (including AI suggestions), author-defined ranges, whole-workbook certification, repeats, multi-selects, calculations, external data, choice filters and general XPath support. Defer patch suggestions, automatic repairs, in-app editing, CSV input, user-facing CLI, persistent projects, accounts, cloud storage and dedicated reviewer handoff. Compatibility claims cover only the pinned ODK Web Forms engine. Automated command-line checks remain in scope.

## Five user stories and acceptance criteria

The journeys below specify observable release tests. Command references name the intended regression suite. The product features and their tests are future implementation work.

Acceptance IDs used by the implementation plans map to the checks below.

- **AC-1.1** local session. **AC-1.2** bounded import and formula rejection.
- **AC-2.1** rule entry. **AC-2.2** direction and scope.
- **AC-3.1** per-rule outcomes in the fixture table. **AC-3.2** pruned versus full enumeration. **AC-3.3** release summary.
- **AC-4.1** scholarship diagnosis. **AC-4.2** independent replay and failure handling.
- **AC-5.1** repair regression. **AC-5.2** revision integrity.

### 1. Open a workbook privately

As the author, I can start a local session and see whether my workbook is safe to read.

- **Playwright — local session.** Load the app, block network access, select a valid local XLSX and complete rule creation, verification, FormProof replay and revision reload. Assert that no workbook or applicant data leaves the browser. Show the loss-on-refresh-or-close notice before rule entry. Refresh after verification and confirm the session's rules and evidence are gone.
- **Command — `npm test`.** Load the clean, formula, oversized and bounded ZIP fixtures. Accept the clean workbook. Reject XLSX formula cells with or without cached results, without evaluating them. Using the spike's 1,000-row limit, stop reading an oversized worksheet at row 1,001. Reject its ZIP bomb with zero bytes inflated. Surface the import failure without creating current verdicts.

### 2. Confirm my independent expectation

As the author, I can translate a written eligibility clause into a rule whose meaning I can check.

- **Playwright — rule entry.** Load a workbook that uses `age > 18`. Select age, “at least”, 18, the scholarship follow-up and “must be visible”. Require explicit confirmation of “When age is at least 18, the scholarship follow-up must be visible” before checking it. No expectation is prefilled from workbook logic. Editing any rule element requires fresh confirmation.
- **Playwright — direction and scope.** On a bounded fixture where the follow-up appears at all ages, verify the above rule alone. Confirm it passes. Add a separate rule requiring the follow-up to be hidden below 18 and observe a replayed failure for that rule. Repeat using a target group and a nested question whose visibility depends on its parent.

### 3. Decide whether to publish, fix or investigate

As the author, I can see what each rule establishes and which decision follows for this revision.

| Fixture and action | Required per-rule outcome under `npm run test:differential` |
| --- | --- |
| Bounded age, at least one permitted match, exhaustive agreement | **Verified**. Record evidence of a legal match and complete coverage of permitted matches. |
| Workbook caps age at 17, rule starts at 18 | **Inconclusive** (`no_matching_applicant`). Identify the conflicting constraint and cell. |
| Exhaust a deterministic search budget before completing the check | **Inconclusive** (`budget_exhausted`). Explain incomplete analysis. |
| Remove the relevant upper age bound and find no failure or complete proof | **Inconclusive** (`incomplete_domain`). Name age and its missing bound. |
| Introduce an excluded construct that can affect the rule or applicant legality through constraints, calculations or upstream relevance | **Unsupported**. Identify the feature and current cell. An independent rule remains verifiable when its assignments have legal completions. |
| Produce a legal matching applicant whose mismatch FormProof's second evaluator reproduces | **Counterexample**. Apply all replay checks in story 4. |

- **Command — `npm run test:property`.** Compare pruned results with full enumeration on small finite workbooks, including disconnected constraints with no legal completion. Require equivalent reachability and violation results. Include an unrelated unbounded field with a demonstrably legal value. Its presence must preserve the independent rule's Verified result.
- **Playwright — release summary.** With zero confirmed rules show **Add and confirm a policy rule**. During a run show **Checking rules** and withhold readiness. A confirmed Counterexample takes precedence (**Fix**). Otherwise any Inconclusive, Unsupported or outstanding confirmation needs **Investigate**. For mixed outcomes show all verdicts and counts. Show **Ready to publish for the checked rules** only when at least one rule is confirmed and all rules are Verified for the current revision. Display every confirmed read-back and explain that unstated requirements remain unchecked. Edit a rule or load a revision and assert readiness disappears immediately.

### 4. Diagnose a reproducible failure

As the author, I can inspect the applicant and the workbook cell that caused the failure.

- Every Counterexample must pass replay by FormProof's second evaluator. When an ODK Web Forms adapter is available, a CLI host can optionally confirm the same applicant with that engine. Claim ODK confirmation only when an actual ODK replay agrees.
- Label each verdict in the UI and JSON and HTML reports with the engines that ran. Use an empty list in JSON and show “None” in the UI and HTML when no replay ran.
- **Playwright — scholarship diagnosis.** For a bounded age field and the erroneous threshold, open the failure. Show age 18, the confirmed condition, expected visible, observed hidden, the failing expression and its sheet/cell. Associate evidence with applicant answers, workbook fingerprint and the FormProof replay engine version.
- **Command — `npm run test:differential`.** Require the second evaluator to accept the full applicant under workbook constraints, confirm the applicant matches the antecedent, and reproduce the visibility mismatch before displaying Counterexample. Exercise rejected applicant, disagreement (including a nonmatching applicant), timeout and runtime error. Each yields Inconclusive with its own explanation. Required unsupported semantics yield Unsupported. A candidate alone never appears as a confirmed failure.

### 5. Verify my externally edited revision

As the author, I can see both what happened to the original applicant and whether the entire rule now holds.

- **Playwright — repair regression.** Open an external revision changing `age > 18` to `age = 18` on the bounded fixture. Retain confirmed rules with compatible references. Show original age-18 replay passing separately from the new full-rule Counterexample at age 19 (fixture ages 17–19). Open the `age >= 18` revision. Replay the prior applicants and rerun every confirmed rule, including reachability. Show readiness only after all checks finish.
- **Playwright — revision integrity.** Move the expression to another cell, remove or incompatibly change a referenced field, and make a previous applicant illegal in separate revisions. Resolve locations anew, require reconfirmation of each broken reference, and label the illegal applicant explicitly. Keep old evidence under its old fingerprint. Neither an illegal applicant nor stale evidence counts as a passing current replay.

## Success metrics and release gates

| Measure | Evidence and release decision |
| --- | --- |
| Semantic agreement | The expression spike found 182/200 agreements. Account for all 18 disagreements by case ID. Run all 200 against the pinned ODK Web Forms version. Require agreement for every supported case and a regression returning Unsupported for each excluded combination, including indirect dependencies. Publish the versioned matrix. The suite is one regression gate alongside differential and pruning checks. [Expression spike](../understand/spikes/expression.md) |
| Search | On the exhaustive 30-question fixture, the five-question dependency set reduced 135,167 nodes to 19 (12.956 to 0.085 ms median). Reproduce the same exhaustive outcome and positive-control witness as full search, and track nodes against 19 on that fixture. Compare against the independent 576-assignment enumeration. Timings are baseline observations on one host. [Search spike](../understand/spikes/search.md) |
| Import | Preserve the clean 7,696-byte XLSX, reject both formula cells and reject the 8,205-byte ZIP fixture before inflation. Improve XLSX oversized-input handling from 1,501 materialized rows to stopping at row 1,001 under the same test cap. The spike achieved early stopping on CSV only. [Import spike](../understand/spikes/import.md) |
| Independent replay | 100% of reported counterexamples must pass replay by FormProof's second evaluator. The prior-art spike reproduced the age-18 failure on ODK Web Forms engine 1.2.0 in Node. [ODK replay](../understand/prior-art-coverage.md) |
| Usability | At least 4/5 first-time XLSForm authors must complete all three decisions uncoached, with 0/5 declaring a known failing or unresolved revision ready. No time cutoff. Record completion times, help requests, incorrect decisions and explanations. Coaching makes that journey unsuccessful. Report actual counts and limitations. If either threshold fails, address observed problems and retest with five fresh participants. |

**Usability journey.** Give participants the written scholarship policy and three local revisions without revealing expected decisions. On the original, require **Fix** and identification of the excluded 18-year-old and visibility mismatch. On the partial repair, fix the threshold but remove the upper age bound. Require **Investigate** and an explanation that the age-18 replay passes while coverage remains incomplete. On the final repair, restore the policy-appropriate workbook bound. Require **Ready to publish for the checked rules** and an explanation that visibility for eligible applicants was checked while the opposite direction was unspecified. The separate `age = 18` regression in story 5 must still produce **Fix**.

## 90-second demo

| Time | Presenter action and words |
| --- | --- |
| 0–12 s | “An 18-year-old applies for a scholarship. The written policy says applicants aged 18 and over must see the scholarship follow-up. This workbook hides it on their eighteenth birthday.” Open the local sample with permitted ages 17–19. |
| 12–27 s | Select age, at least 18, scholarship follow-up, must be visible. Read the sentence aloud and confirm it. “We supplied the policy. The workbook supplies the behavior.” |
| 27–43 s | Run the check. Open **Fix**, then the Counterexample. Point to age 18, the FormProof replay showing hidden, and the cell containing `age > 18`. |
| 43–60 s | Open a prepared external revision using `age = 18`. Show age 18 passing replay. Open the new age-19 failure. “We fixed one applicant. Another eligible applicant still misses the question.” |
| 60–78 s | Open the corrected copy using `age >= 18`. Show **Checking rules**, prior applicants passing, and the completed full check over the permitted ages. |
| 78–90 s | Read **Ready to publish for the checked rules** beside the confirmed sentence. “Every permitted applicant aged at least 18 sees the follow-up. We didn't specify what a younger applicant should see.” |

## Author sign-off

Pending the author's written approval of this draft.
