# Public XLSForm corpus audit

**Manual subset estimate:** 3 of 13 workbooks are covered end to end (23.1%), four are partially covered, and six have no independently covered input. Including partial coverage, the planned subset covers at least one input in 7 of 13 workbooks (53.8%). These percentages describe this sample.

**Observed CLI check rate:** the current CLI returned `Verified` for 1 of 13 U3 workbooks (7.7%) and `Unsupported` for 12 of 13 (92.3%). This is a whole-workbook `check` result; it does not measure partial field-level coverage. See the [U3 corpus CLI run](../results/corpus-run.md) for inputs, reasons and timings.

## Scope and method

The sample includes six compiler fixtures, six teaching examples, and one published course intake instrument. It spans baseline inputs, validation, skip logic, cascading choices, repeats, and external data. The audited materials were blank form definitions. The repository stores source links only. The published intake instrument was for a cohort whose scheduled graduation was in December 2025. An active deployment of the audited version could not be confirmed. [Cohort schedule](https://ds4owd-002.github.io/website/#course-calendar)

Coverage uses §3.4 of the original FormProof project brief, “Version 1 supported subset.” V1 models local `select_one` and `integer` inputs, `and`/`or`/`not`, comparisons against constants, literal `required` flags, `relevant` and `constraint` on supported questions, and relevance inherited from groups. Plain `text` and `note` rows can remain opaque where their behavior does not affect a rule. The audit recognizes the upstream aliases `select one from` and `true`/`false` for `select_one` and yes/no flags. It treats the legacy `phone number` type as out of scope because it introduces an implicit regex constraint. [Compiler aliases](https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/pyxform/aliases.py) · [Compiler question types](https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/pyxform/question_type_dictionary.py)

Read the `survey` and any `choices` and `settings` sheets as stored cells. `—` means the construct is absent. Logic columns show Excel row numbers for populated cells. `Calculate` counts the `calculation` column, including calculations on ordinary question types. Group and repeat markers appear in the type list. Presentation, translations, submission naming/versioning, and metadata outside a rule’s dependencies are outside the logic score. Appearances that change the answer domain, such as `search()`, count as logic. Workbook formulas were left unevaluated. The short Git blob IDs identify the audited bytes where the source link points to a branch.

- **Full** means all audited fields and logic fit v1, allowing independent opaque rows.
- **Partial** means at least one input is covered, including its domain, inherited conditions, and other dependencies, and another part is out of scope.
- **None** means every input depends on an out-of-scope construct or is itself out of scope. An integer or single-select inside a repeat depends on the repeat. A single-select with a choice filter depends on the filter for its domain.

## Workbooks

| Workbook | License | Survey types | `relevant` | `constraint` | `required` | Calculate | Repeats | `choice_filter` | v1 coverage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Cascading selects][cascade] | [BSD-2-Clause][bsd] | `select_one` | — | — | — | — | — | 3–4 | **Partial**. The first select is covered. Subsequent domains depend on filters. |
| [Legacy list loop][loop] | [BSD-2-Clause][bsd] | `select_multiple … or specify other` (legacy), `integer`, loop markers | — | — | — | — | Legacy list loop at 3–5 | — | **None**. Multi-select is deferred and the integer depends on legacy loop expansion. |
| [Text and integer][text-integer] | [BSD-2-Clause][bsd] | `text`, `integer` | — | — | — | — | — | — | **Full**. The integer is covered and the text is opaque. |
| [Yes/no question][yes-no] | [BSD-2-Clause][bsd] | `select one from` (legacy `select_one`) | — | — | — | — | — | — | **Full**. The local list has two choices. |
| [Grouped single-select][field-list] | [BSD-2-Clause][bsd] | `select_one`, group markers | — | — | — | — | — | — | **Full**. The group and local select are covered. |
| [Grouped contact details][group] | [BSD-2-Clause][bsd] | `text`, `phone number`, `integer`, group markers | — | Implicit regex at 4 | — | — | — | — | **Partial**. The integer is covered. The phone type’s implicit validation is deferred. |
| [Data confirmation][data-confirm] `76a530d6b578` | [MIT][mit] | `select_one`, `select_multiple`, `calculate`, `date`, `integer`, `decimal`, `note`, group markers | — | — | — | 4–8, 11–15 | — | — | **None**. The first two select domains use external `search()` appearances at rows 2–3. The other inputs use `once()` on external `pulldata()` values. |
| [Exclude already selected choices][exclude-selected] `5cf6f802b636` | [MIT][mit] | `select_multiple`, repeat markers | — | — | — | — | 2–5, manual | 4 | **None**. The repeat, multi-selects, external `search()` appearances at rows 3–4, and choice filter are deferred. |
| [Join selections and free text][join-lists] `ea3c77341b3a` | [MIT][mit] | `select_multiple`, `select_one`, `integer`, `calculate`, `text`, `note`, `start`, `today`, `end`, repeat markers | 9, 18, 23–24 | — | — | 8, 10, 15–17, 19–22 | 9–14 and 18–25, calculated counts | — | **None**. The controlling input is a multi-select. The other inputs depend on repeats and derived values. |
| [Repeat until stopped][repeat-until] `79145638ef75` | [MIT][mit] | `text`, `select_one`, `integer`, `calculate`, `start`, `today`, `end`, repeat markers | — | — | — | 5 | 6–11, calculated count | — | **None**. Every answerable input is in a dynamic repeat. |
| [Filter one multi-select with another][filter-multi] `3859613df29c` | [MIT][mit] | `select_multiple`, `start`, `end`, `today`, `deviceid`, `subscriberid`, `imei`, `phonenumber` | — | — | — | — | — | 10 | **None**. Both inputs are multi-selects and the dependent domain uses a filter. |
| [Options from a household roster][roster] `b355918c8bdc` | [MIT][mit] | `integer`, `text`, `calculate`, `note`, `select_multiple`, `start`, `end`, `today`, `deviceid`, `subscriberid`, `imei`, `phonenumber`, repeat markers | — | 9 | — | 11, 14–15, 17–36 | 10–13, count from an earlier field (`count` alias) | 37 | **Partial**. The integer bound is covered. The roster and generated options depend on repeats, calculations, multi-select and a choice filter. |
| [Course intake][intake] `48d6cdba6822` | [CC BY 4.0][cc] | `note`, `text`, `select_one`, `select_multiple`, group markers | 10, 13, 19–20, 44, 57, 60 | 5–6, 35, 40, 43 | 4–14, 17–20, 24–29, 32–43, 45–53, 55–60, 63–65, 67, 69–70 | — | — | — | **Partial**. Local single-selects, literal flags on them and the constant comparisons at row 20 fit v1. The regexes, text validation, multi-select cardinality checks and inherited multi-select gate at row 44 are deferred. |

| Observed construct or result | Workbooks |
| --- | ---: |
| Total | 13 |
| `relevant` cells | 2 |
| `constraint` cells | 2 |
| Implicit type constraint | 1 |
| `required` cells, including explicit false flags | 1 |
| `calculation` cells | 4 |
| Repeat groups | 4 |
| Legacy list loop | 1 |
| `choice_filter` cells | 4 |
| External data in form logic | 2 |
| Manual full coverage | 3 (23.1%) |
| Partial coverage | 4 (30.8%) |
| No coverage | 6 (46.2%) |

For two spot checks, open **Grouped single-select** and compare `survey` rows 2–4 with the local list in `choices`. Then open **Repeat until stopped** and trace `survey` rows 5–11. The integer and two single-selects are inside the repeat, whose count depends on the preceding iteration’s answer.

## Confirmed logic defects

Four defects were confirmed by tracing concrete inputs against the workbook’s own prompts or choice lists. Each count is one affected rule or workflow per workbook. The checks included comparing referenced choice keys and tracing range boundaries, group conditions, filters, and calculations where the workbook supplied enough context to establish the expected outcome.

- **1 cross-branch choice leak.** Two parents in different branches store the same key. The child filter compares only that key, so either parent can expose choices from both branches.
- **2 workflows split a single free-text answer into multiple choices or rows.** Enter one two-word value. Each workbook joins the values with spaces and then reads the result as space-delimited tokens, so the first and second words are treated as separate items. [ODK `selected-at()` semantics](https://docs.getodk.org/form-operators-functions/#selected-at)
- **1 email validation gap.** The field requests a valid email address, but its regex allows a domain with two consecutive dots. A hand trace with `a@b..com` satisfies the rule despite the empty domain label.

[bsd]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/LICENSE
[mit]: https://github.com/stats4sd/xlsform_examples/blob/master/LICENSE
[cc]: https://github.com/ds4owd-dev/pre-course-survey/blob/main/README.md#license
[cascade]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/choice_filter_test.xlsx
[loop]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/loop.xlsx
[text-integer]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/text_and_integer.xlsx
[yes-no]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/yes_or_no_question.xlsx
[field-list]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/field-list.xlsx
[group]: https://github.com/XLSForm/pyxform/blob/cd8aa0e58896d84ee1fa6d58fe0b826a85af8b4d/tests/fixtures/example_forms/group.xlsx
[data-confirm]: https://github.com/stats4sd/xlsform_examples/blob/master/Data%20Confirmation%20Example/Data%20Confirm%20Example.xlsx
[exclude-selected]: https://github.com/stats4sd/xlsform_examples/blob/master/Multiple%20select%20choice%20filter%20example.xlsx
[join-lists]: https://github.com/stats4sd/xlsform_examples/blob/master/Join%20two%20lists%20of%20answers%20together%20and%20repeat%20over%20them%20example.xlsx
[repeat-until]: https://github.com/stats4sd/xlsform_examples/blob/master/Repeat%20until%20condition%20is%20met%20example.xlsx
[filter-multi]: https://github.com/stats4sd/xlsform_examples/blob/master/filter_select_multiple_using_another.xlsx
[roster]: https://github.com/stats4sd/xlsform_examples/blob/master/select_from_previous_list_eg.xlsx
[intake]: https://github.com/ds4owd-dev/pre-course-survey/blob/main/forms/ds4owd-precourse-survey.xlsx
