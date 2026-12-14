# B3 expression oracle disagreements

Run from a fresh checkout with Node 24.17.0 and npm 11.13.0. Root `npm ci` prunes local spike installations.

    npm ci
    node docs/understand/spikes/setup-expression.mjs
    node --import ./scripts/offline.mjs bench/expression-oracle.mjs

Seed 5194827 generated 5,000 typed expression and answer pairs with fast-check 4.11.0. Core and `@getodk/xpath` 1.1.0 agreed on all 5,000. The XPath runner uses jsdom 31.2.0 and checks the original Boolean operators against concrete XML nodes, including the context node for dot. The campaign exits unsuccessfully on any disagreement among admitted pairs.

The seven deliberate boundary probes below produced a Boolean in XPath and a rejection in core. Offsets are zero-based.

| # | XLSForm expression | XML instance values | XPath | Core | Decision |
| --- | --- | --- | --- | --- | --- |
| 1 | `${age} != 0` | Present, empty `age` | true | Empty answer | Keep numeric comparisons unsupported when presence is unproved. |
| 2 | `not(${age} = 0)` | Absent `age` | true | Inactive answer | Keep the comparison unsupported. Negation cannot establish presence. |
| 3 | `${route} != 'yes'` | Present, empty `route` | true | Empty answer | Require an answered select source for both equality operators. |
| 4 | `${route} = '2'` | `route` contains `02` | true | Invalid choice code at 11 | Reject numeric-looking codes to preserve exact code identity. |
| 5 | `${age} = 100` | `age` contains `1e2` | true | Wrong answer type | Require a typed integer. The import and replay boundaries must enforce canonical spelling. |
| 6 | `${age} < '0x10'` | `age` contains `2` | true | Invalid choice code at 9 | Reject quoted numeric coercions and relational operators on choice codes. |
| 7 | `${age} = ${score}` | Both nodes contain `2` | true | Invalid constant at 9 | Require a literal right operand. Field-to-field comparisons stay outside FP-1. |

These decisions apply to the FP-1 parser and evaluator. Browser field validation and visibility experiments remain covered by X1–X4 in [SEMANTICS.md](SEMANTICS.md).
