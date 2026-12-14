# Expression oracle

**No-go for treating ODK XPath as an interchangeable evaluator.** The seeded run agreed on 182 of 200 cases. It exercised 31 cases referencing present empty elements and 29 referencing missing elements. Those groups can overlap. The generator covered all six comparisons plus `and`, `or` and `not`. It compared an XPath 1.0 reference implementation of that slice with ODK's XForms evaluator over jsdom XML. [XPath 1.0 comparison and conversion rules](https://www.w3.org/TR/1999/REC-xpath-19991116/#booleans) · [ODK XPath release](https://www.npmjs.com/package/@getodk/xpath/v/1.1.0)

Fifteen disagreements include a numeric relation on lexical forms such as `1e2`, `0x10`, `+2` or a nonbreaking space. The other three show ODK treating differently written numeric-looking values as equal in comparisons involving nodes.

**Plan change.** Turn these cases into a compatibility corpus and replay them against the intended field runtime before fixing the coercion contract. Keep a replay disagreement from producing a verified result or a displayed counterexample. The spike covers scalar literals and single-element or absent paths. Richer XPath constructs and JavaRosa parity still need checks.

**Reproduce.** From the repository root, run `node docs/understand/spikes/setup-expression.mjs` and `node docs/understand/spikes/expression.mjs`. The run used Node 24.17.0, jsdom 31.2.0, ODK XPath 1.1.0 and seed 5194827. npm returned 404 for the declared `@getodk/common@1.1.1`. Setup checks the hash of the official npm tarball and extracts the unchanged bundle, which already embeds that code. Its parser also needs CommonJS startup globals alongside jsdom's DOM globals.

## All 18 disagreements

Values are `[a,b,c]`. JSON `null` means the node is absent, `""` means present and empty, and `\u00a0` denotes a nonbreaking space in values and expressions.

| Case | XPath | Values | Tiny, ODK |
| ---: | --- | --- | --- |
| 18 | `(/form/b = /form/a)` | `["2.","\u00a02","2"]` | false, true |
| 31 | `not((/form/c <= '1e2'))` | `["+2","0","\u00a02"]` | true, false |
| 33 | `(/form/a > 16)` | `["1e2","\u00a02",null]` | false, true |
| 34 | `not(('2.' < '0x10'))` | `["2.","0x10","02"]` | true, false |
| 41 | `(-2 <= /form/b)` | `["yes","1e2","02"]` | false, true |
| 45 | `('1e2' >= '.5')` | `["2.",null,"0x10"]` | false, true |
| 49 | `((false() <= /form/c) or (/form/c < 16))` | `["2","0","1e2"]` | false, true |
| 70 | `(/form/b >= '2.')` | `["02","+2","\u00a02"]` | false, true |
| 71 | `(/form/a <= '\u00a02')` | `["02"," ",null]` | false, true |
| 75 | `(/form/a >= /form/a)` | `["0x10","+2","0"]` | false, true |
| 88 | `(/form/b >= '02')` | `["+2","+2","\u00a02"]` | false, true |
| 96 | `(true() <= /form/a)` | `["\u00a02"," ","\u00a02"]` | false, true |
| 101 | `(/form/a <= '1e2')` | `["2.","0x10","-2"]` | false, true |
| 131 | `(/form/c >= '.5')` | `["","+2","1e2"]` | false, true |
| 174 | `(/form/c != '2')` | `[null,"2","02"]` | true, false |
| 183 | `(/form/a >= /form/b)` | `["1e2","1e2","1e2"]` | false, true |
| 185 | `('+2' != /form/b)` | `["02","02","1e2"]` | true, false |
| 193 | `((/form/c >= ' ') or ('\u00a02' = 100))` | `["0",".5","\u00a02"]` | false, true |
