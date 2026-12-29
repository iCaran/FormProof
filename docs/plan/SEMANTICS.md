# What a FormProof verdict means

FormProof checks **one visibility rule on one workbook revision**. The scholarship rule asks whether applicants aged 18 or older see the follow-up. Here, “visible” means the question or group is relevant after the form's logic settles. Screen layout, pagination, and which screens an applicant visits are outside the check.

[Try the 10-minute scholarship tutorial](../tutorial.md) · [Supported syntax](SUPPORTED_SYNTAX.md)

## Read the verdict

| Verdict | What FormProof established |
| --- | --- |
| **Verified** | At least one complete applicant matched the rule, and the search covered every supported possibility that could change the outcome. Every matching applicant met the visibility expectation. |
| **Counterexample** | A complete applicant matched the rule, and a second evaluator confirmed that the workbook did the opposite of what the rule expects. Open the replay to see the answers and the source cell. |
| **Inconclusive** | The check could not establish either result. Read the reason for details about reachability, missing bounds, the search budget, or replay. |
| **Unsupported** | The check needs workbook or rule logic outside the supported subset. Use the reported location to find the dependency. |

A workbook that fails import and a policy that has yet to be confirmed produce no verdict. The visibility check is limited to the confirmed direction. Checking visibility at age 18 and above leaves the under-18 behavior to a separate rule. Applying a repair reruns the original policy on the revised copy. The previous applicant's replay is a separate observation.

## Answers and legal completion

FormProof searches for complete applicants. Each one starts with a fresh form and must satisfy the types, required flags, and constraints of all relevant questions. A visible optional question may be blank. A hidden question receives no answer and its required flag and constraint do not apply. A blank relevant cell defaults to true, and a question inside groups is visible only when its own relevance and every enclosing group's relevance are true.

The rule's condition matches visible, answered fields. A blank age never matches a policy comparison, including inequality. Workbook expressions have their own restrictions on reading blank or hidden answers. [Supported syntax](SUPPORTED_SYNTAX.md#reading-other-answers)

## Coverage, replay and verdicts

The search includes the questions and group conditions that control the rule, plus any constraints that can change whether an applicant can complete the form. An unrelated part of the form can be left out of enumeration only when the search can establish that each candidate can be extended to a legal applicant.

For exhaustive coverage, the workbook must establish both bounds of any integer domain that needs enumeration. Search probes and input limits do not supply missing bounds. An incomplete search can still produce a **Counterexample** if replay confirms the failure. With no confirmed failure, an open domain or a budget stop yields **Inconclusive**. The same verdict applies if all candidates are ruled out or if replay fails to confirm a candidate.

### See all four verdicts on the small scholarship fixture

These examples check the age-18-and-up visibility policy. Each row starts with a fresh workbook. The age constraint limits the answers for the required `age` question, and the relevance expression controls `followup`.

| Age constraint | Follow-up relevance | Verdict |
| --- | --- | --- |
| `. >= 17 and . <= 19` | `${age} > 18` | Counterexample |
| `. >= 17 and . <= 19` | `${age} >= 18` | Verified |
| `. >= 17` | `${age} >= 18` | Inconclusive |
| `. >= 17 and . <= 19` | `${ag} >= 18` | Unsupported |

The first row fails at age 18. The third is missing an upper bound. In the fourth, the workbook refers to a field named `ag`.

From a repository checkout, execute the examples against FormProof with the same command the docs check runs.

```sh testable
node --test scripts/test-doc-examples.mjs
```

## FP-1 reference

The IDs below identify the behavior covered by the [architecture](ARCHITECTURE.md) and acceptance fixtures. The reference fixture uses `survey!F2` for the required integer age constraint and `survey!D3` for follow-up relevance. Its optional `select_one yn` follow-up offers the codes `yes` and `no`. The inclusive edit is `${age} >= 18`.

| ID | Behavior to check |
| --- | --- |
| S01 | Blank, hidden, and unassigned refer to distinct states. Zero is a supplied answer. An unresolved named reference is a binding error. |
| S02 | Integer answers are whole numbers. Single-select answers store exactly one offered code with case-sensitive matching. |
| S03 | The node and all ancestor groups must be relevant. A group can itself be a visibility target. |
| S04 | Hidden questions carry no answers and impose no required or constraint obligation. |
| S05 | A true literal required flag rejects a visible blank. A false or omitted flag allows it. |
| S06 | A constraint applies only to a visible, answered question. Dot denotes its value. A blank constraint accepts every type-correct answer. |
| S07 | Answered integers use integer comparisons. Choice codes use exact equality and inequality. Boolean operators follow the [expression grammar](SUPPORTED_SYNTAX.md#expression-grammar). |
| S08 | All active questions must admit a complete legal assignment. A separate required `seats` field with `. > 0 and . <= 0` rules out every applicant. |
| S09 | Each policy specifies one direction. Every comparison in its condition must match a visible, answered field. |
| S10 | Check support across the condition, target, ancestors, value sources, domains, and legality dependencies. Report needed unsupported logic with its source location. |
| S11 | Exclude a component from enumeration only when independence and full legal extension are established. An opaque dependency with unknown reach prevents that conclusion. |
| S12 | Cover every feasible case, including permitted blank and inactive branches. Pruning requires proof of impossibility or irrelevance. |
| S13 | Zero legal matches after complete search yields `no_matching_applicant`. Report blocking constraints and cells where known. |
| S14 | Missing workbook bounds or an unfinished domain proof yields `incomplete_domain` when probes find no replayed violation. |
| S15 | Stopping at the work limit yields `budget_exhausted` while coverage or completion is pending. |
| S16 | Replay validates the whole applicant, reads back the answers, checks rule membership, and compares actual and expected visibility. Report the answers, source, expression, workbook identity, and replay engine for an agreed mismatch. |
| S17 | Rejected, disagreeing, timed-out, or errored replay yields Inconclusive with its own diagnostic. Needed unsupported semantics follow S10. |
| S18 | A new revision requires a fresh search. Changing D3 to `${age} = 18` makes the follow-up visible in the age-18 replay, and age 19 still gives a counterexample. |

## Open compatibility experiments

These checks concern the pinned ODK Web Forms engine 1.2.0. Expanding compatibility requires reproducible agreement and an updated [syntax matrix](SUPPORTED_SYNTAX.md). Record the source cells, XForm, entered and stored answers, relevance, and validation for each fresh run.

| ID | What to compare |
| --- | --- |
| X1 | Run the seeded 200 expression cases, preserving empty versus absent nodes and original lexical values. Record results or errors per case. |
| X2 | Exercise all six integer comparisons with optional age blank, zero, and negative one. Exercise both select equality operators with a blank choice. Toggle a parent off and on and inspect stored and submitted values. The syntax matrix covers comparisons to the empty string. Other comparisons on possibly blank or hidden sources stay excluded unless presence is proved. Answer history is outside FP-1. |
| X3 | Compare hidden, visible blank, visible invalid, and visible valid states on a nested required constrained question. Include an optional blank constrained control. |
| X4 | Compare integer acceptance, readback, and adjacent literals around signed 32-bit and JavaScript exact-integer limits. Include leading zeros and signed zero. Use the conservative bounds in the syntax matrix. |
