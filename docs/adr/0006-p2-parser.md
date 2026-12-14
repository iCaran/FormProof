# 0006 · Parse the bounded expression language directly

Status: proposed for FP-1. The input contains two distinct languages. XLSX formula records cause import rejection. XLSForm expressions are literal cell text to parse under the [syntax matrix](../plan/SUPPORTED_SYNTAX.md).

**Decision.** Tokenize the complete expression with bounded source spans. Use recursive descent by precedence level, checking token and depth limits before recursion. Bind a deliberately small typed syntax tree to survey IDs and group paths. Preserve the cell, original expression and failing span for unsupported syntax, operand types and unresolved references. Unknown expressions have unknown dependency reach unless a separate structural check establishes their scope.

**Alternatives.** A general XPath parser would accept a much larger language and still need a type and support checker. Pattern matching per cell makes nested Boolean expressions, precedence and complete consumption difficult to audit. Delegating search expressions to the ODK evaluator would share the implementation meant to check search independently.

**Consequences.** Each language extension needs a matrix entry, positive and negative fixtures and an independent differential result. The parser can explain `${age} > 18` at survey!D3 and reject the same prefix followed by extra tokens. Deterministic structural limits can exclude otherwise valid expressions. No new runtime dependency is selected.
