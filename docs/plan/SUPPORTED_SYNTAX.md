# Supported XLSForm and policy syntax

Use this page to check whether FormProof can read your workbook and express your visibility rule. The [scholarship tutorial](../tutorial.md) shows both kinds of syntax in the app.

## Set up the workbook

| What you want to use | What FormProof accepts |
| --- | --- |
| Workbook | A local `.xlsx` with a `survey` sheet and a local `choices` sheet when referenced. Import rejects malformed workbooks and cells containing Excel formulas. |
| Questions | `integer` and `select_one LIST`. For exhaustive integer search, supply workbook constraints that establish both bounds when the rule depends on the integer. |
| Groups | Balanced, nested `begin group` and `end group` rows. The underscore spellings `begin_group` and `end_group` also work. Put group relevance on the opening row. |
| Names and choice codes | Use an ASCII letter or underscore first, then letters, digits, or underscores. Survey names must be unique across the form. Choice codes must be unique within their list and cannot be numeric-looking or numeric-coercible, such as Infinity. Labels are display text. |
| `required` | Blank, `no`, or `false` makes a question optional. `yes` or `true` makes it required. ASCII case and surrounding ASCII whitespace are ignored. |
| `relevant` and `constraint` | Use the expressions below in question and group relevance and in question constraints. Blank relevance defaults to true. A blank constraint accepts any answer of the expected type. |

Repeats, multi-select, calculations, defaults, readonly logic, external or filtered choices, dynamic settings, date and decimal logic, free-text predicates, and general XPath functions are outside the supported subset. Unknown columns can also affect support if they change behavior. FormProof may leave an unrelated optional plain-text question blank when it can establish a legal completion. Needed excluded logic yields **Unsupported**. [Verdicts and coverage](SEMANTICS.md#coverage-replay-and-verdicts)

## Write a cell expression

| Cell | Expression | Reads as |
| --- | --- | --- |
| `constraint` | `. >= 17 and . <= 19` | This integer answer must be between 17 and 19, inclusive. |
| `relevant` | `${age} >= 18` | This question or group is relevant when age is at least 18. |
| `relevant` | `${route} = 'remote'` | This question or group is relevant when route has the choice code remote. |

Use `=`, `!=`, `<`, `<=`, `>`, and `>=` to compare an integer to an unquoted integer literal. Write zero as `0` and a negative number with a leading minus. Leading zeros, a leading plus, signed zero, decimals, exponent notation, and quoted numbers are excluded. The magnitude limit for integer literals and concrete answers in this profile is 999,999,999. An interval outside the profile cannot be truncated to establish coverage.

For a single-select answer use `=` or `!=` with a code in single or double quotes. Names, codes, and expression keywords are case-sensitive. In a workbook cell, a quoted code can be absent from the offered list and simply never match. In a visibility policy, use an offered code.

Use `=` or `!=` with `''` or `""` to check whether an integer or single-select question is blank. This also works when the source is optional or never shown.

| Source in a fresh assignment | `${name} = ''` | `${name} != ''` |
| --- | --- | --- |
| Answered, including integer zero | False | True |
| Visible and unanswered (present empty node) | True | False |
| Never shown (absent node) | False | False |

These workbook comparisons follow the tested `@getodk/xpath` 1.1.0 behavior. Answer history is outside FP-1.

Combine comparisons with `and`, `or`, and `not(...)`. The parser groups `and` more tightly than `or`. Parentheses let you choose the grouping. Both branches must use supported logic even if one alone determines the answer.

### Reading other answers

Use `${name}` to read an earlier question. Ordinary comparisons require FormProof to establish that the source is visible and answered whenever the expression runs. A required, always-visible question is the simplest way to meet that condition. A possibly blank or hidden source can make the check **Unsupported**. In a question's own constraint, dot and a reference to its own name both read its answer. Dot applies only in question constraints. Forward or cyclic dependencies, absolute paths, comparisons between two fields, and bare references are outside the grammar.

## Write a visibility policy

In **Visibility policy**, enter your condition after `When`, then supply the target name and the expected visibility after `then`. The target may be a question or group. Use question names from the **Form outline** pane. The app accepts one comparison or several comparisons joined by `and`. Each condition compares a named question with an integer or a choice code. Open the [tutorial's rule step](../tutorial.md#4-write-a-rule-3-minutes) for a complete policy you can run. Workbook expressions and policies have different grammars. In particular, policy conditions support conjunction and workbook expressions also support `or` and `not(...)`.

## Expression grammar

The FP-1 grammar consumes the entire workbook cell. ASCII space, tab, CR, and LF can separate tokens. Operators within each Boolean precedence level associate left to right.

```ebnf
expr       = term, { "or", term } ;
term       = predicate, { "and", predicate } ;
predicate  = "(", expr, ")" | "not", "(", expr, ")" | comparison ;
comparison = source, operator, constant ;
source     = "${", name, "}" | "." ;
operator   = "=" | "!=" | "<" | "<=" | ">" | ">=" ;
constant   = integer | "'", [ code ], "'" | '"', [ code ], '"' ;
```

## Compatibility regression manifest

The compatibility target is `@getodk/xforms-engine` **1.2.0**. The measured Node replay for T01 observed age 18 hidden and age 19 visible. A browser finding identifies the replay evaluator that actually ran. [Measured replay](../understand/prior-art-coverage.md)

For compatibility work, preserve seed 5194827, case IDs, expressions, XML node presence, lexical values, and results from the [200-case expression spike](../understand/spikes/expression.md). Run all cases in the pinned runtime and record rejected inputs. Translate paths into named bindings when testing FP-1 operand restrictions independently of path rejection.

| Spike cases | Exclusion to check |
| --- | --- |
| 18, 75, 183 | Node-to-node comparison, including a node compared with itself. |
| 31, 34, 45, 70, 71, 88, 101, 131, 193 | Relational comparison with quoted strings, including hex, exponent, or whitespace variants. |
| 33, 41, 49, 96 | Noncanonical numeric values, reversed operands, or Boolean operands. Preserve `1e2` in case 33. |
| 174, 185 | Numeric-looking choice codes or reversed operands. Preserve `02` versus `2`. |

Test each exclusion on a needed group or legality dependency and expect **Unsupported**. Keep new differences outside the supported subset until the matrix and regression evidence are updated. [Open compatibility experiments](SEMANTICS.md#open-compatibility-experiments)
