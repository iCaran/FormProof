# FP-1 input and expression matrix

Compatibility target: `@getodk/xforms-engine` **1.2.0** (ODK Web Forms). This is a proposed allowlist. “Admit” means eligible for release after pinned differential tests pass. The measured runtime result is age 18 hidden and age 19 visible on T01 in Node. Browser compatibility and full validation remain open. [Measured replay](../understand/prior-art-coverage.md)

## Workbook surface

| Input | FP-1 treatment | Positive / boundary fixture |
| --- | --- | --- |
| Package and identifiers | Local XLSX with survey and local choices when referenced. Bind globally unique survey names, matched case-sensitively. Use ASCII letter or underscore followed by ASCII letters, digits or underscores. Preserve sheet and cell. | `age` binds `${age}`. A missing or ambiguous binding in a rule gives Unsupported. A malformed container fails import before rule checking. |
| Questions and groups | Admit `integer`, `select_one LIST`, balanced nested `begin group` / `end group`. Accept the spaced marker and underscore marker (`begin_group`, `end_group`). Group gates belong to the opening row. | A blank child gate inherits the outer gate (S03). An unbalanced group makes the workbook structure ambiguous and fails import. |
| Local choices | Use unique nonempty codes per list. In FP-1 codes and quoted comparison literals use the identifier alphabet above, excluding numeric-coercible strings such as Infinity. Duplicate codes, numeric-looking codes or external/filtered lists exclude that domain. Labels are display data. | With codes local/remote, comparing to 'legacy' is legal but never equal. Codes 02 and 2 exclude the list. Missing list gives Unsupported at the referring row. |
| Required | Blank and literal `no` or `false` mean optional. Literal `yes` or `true` means required. Trim surrounding ASCII whitespace and fold ASCII case for these flags. Expressions and other spellings are excluded. | Test blank, NO, false, YES, true with a visible blank answer per S05. A nonblank `${flag}` in required gives Unsupported when needed. |
| Expressions and placement | Admit the grammar below on question/group relevance and question constraints. Empty cells have the defaults in S03/S06. Group required/constraint settings have no FP-1 meaning and are excluded when needed. | Dot on a question constraint is accepted. Dot on group relevance gives Unsupported with its cell. |
| Other workbook content | Display-only literal labels, hints and translations do not constrain a domain. Inspect all columns for effects. Preserve opaque row/column provenance. Unknown behavior or dependencies require S10/S11 before any projection. | An independent optional plain text question with blank logic/defaults/appearance can be left blank as a legal extension. A rule reading its text or a field with `choice_filter` needs excluded semantics. |
| Exclusions | Repeat/multi-select, calculations, defaults, readonly logic, external data/media dependencies, dynamic settings, ordering-dependent or cyclic gates, free-text predicates, date/decimal, arbitrary XPath/functions and unknown behavioral columns are outside the matrix. | A repeat enclosing the target, a calculation feeding an ancestor, or a required out-of-cone field whose legality needs external data each gives Unsupported. |

## Expression grammar

Consume the entire cell. Names, codes and keywords are case-sensitive. ASCII space, tab, CR and LF may separate tokens. The grammar places `and` above `or` in precedence. Operators within each level associate left. `not` requires parentheses. Constraints may compare their own answer or a named question. A `${name}` self-reference to the constrained question denotes its answered value as for dot.

```ebnf
expr       = term, { "or", term } ;
term       = predicate, { "and", predicate } ;
predicate  = "(", expr, ")" | "not", "(", expr, ")" | comparison ;
comparison = source, operator, constant ;
source     = "${", name, "}" | "." ;
operator   = "=" | "!=" | "<" | "<=" | ">" | ">=" ;
constant   = integer | "'", code, "'" | '"', code, '"' ;
```

| Operands / check | Admit | Exclude or test |
| --- | --- | --- |
| Answered integer vs unquoted integer | All six operators in the grammar. Literal spelling `0` or optional minus followed by a nonzero digit and zero or more digits. For the initial compatibility profile admit literal and concrete witness magnitudes at most 999,999,999. Exhaustive integer intervals must lie inside the tested profile. | At age 18 against 18, results in grammar operator order are true, false, false, true, false, true. Reject `+2`, `02`, `-0`, `1e2`, decimals, quoted numeric operands and oversized literals. A wider legal interval cannot be truncated to certify coverage. |
| Answered select vs quoted code | Only `=` and `!=`, exact code comparison. | Code local compared to 'remote' yields false/true respectively. A relational comparison or empty string literal is excluded. |
| Composition | Both sides must pass static support checks even if one simplifies to a constant. | At 17, `${age} = 17 or ${age} = 18 and ${age} = 19` is true. Parenthesize the first two comparisons together and it is false. An excluded function on the right yields Unsupported on the cone. |
| Presence and references | Admit a named source comparison only when answered and visible whenever evaluated. FP-1 can establish this for an always-visible required source in complete applicants, for dot in an active constraint, or by a proved enclosing gate. Accept dependencies on earlier survey questions and a constraint's own answer. | A required age used in D3 passes. Optional age read there, missing field, forward/cyclic dependency, absolute path, field-to-field comparison, bare reference or trailing token yields Unsupported with source location. See X2. |
| Confirmed policy | Structured field ID, type-appropriate operator and constant, target ID (question/group) and visibility bit. Restrict a select policy constant to an offered code. Apply S09 for absent answers. | A visible blank route fails to match “route differs from local”. Changing the comparison after confirmation requires a new read-back. |

## Compatibility regression manifest

Use seed 5194827 and case numbers from the [200-case expression spike](../understand/spikes/expression.md). Preserve each original expression, XML node presence, lexical value and observed result. The spike compared two expression evaluators. A release run must also execute all 200 in the pinned field runtime and report outcomes, including rejected inputs. Translate paths to equivalent named bindings when exercising the FP-1 parser so that a rejected path alone cannot mask an unsafe coercion.

| Spike cases with disagreement | FP-1 exclusion to assert on a needed dependency |
| --- | --- |
| 18, 75, 183 | Node-to-node comparison, including a node compared with itself. |
| 31, 34, 45, 70, 71, 88, 101, 131, 193 | Relational comparison with quoted string operands, including hex, exponent or whitespace variants. |
| 33, 41, 49, 96 | Noncanonical numeric instance data, reversed operands or Boolean operands. For 33 preserve the source value `1e2` through import/replay validation. |
| 174, 185 | Numeric-looking select/code equality or inequality and reversed operands. Preserve `02` versus `2`. |

For each excluded combination also place it on an upstream group or legality dependency and expect Unsupported. Retain individual IDs even when several have the same cause. Require agreement on supported fixtures in both evaluators. A newly differing combination stays excluded until the matrix and its regression evidence are revised.
