# Core mutation triage

The December 12, 2026 baseline scored **72.02%**. Stryker detected 1,452 of 2,016 mutants (1,440 killed and 12 timed out). It reported 478 survivors, 86 without coverage, and zero errors. See the [baseline receipt](../evidence/receipts/mutation/baseline.json) and the [current gate report](../evidence/receipts/mutation/core.json).

The minimum is 72.02380952380952% through December 18, 77.02380952380952% starting December 19, and 80% starting December 26. Each change takes effect at midnight in Asia/Kolkata. Mutant IDs identify the baseline receipt.

## Killed by new tests

- `1624` disables the clock stop. The replay deadline test rejects the late result.
- `1857` and `1865` weaken the independent replay agreement check. The replay test exercises an unexpected visibility result and mismatched policy evidence.
- `1898` removes the timeout classification. The replay test requires `replay_timeout` for a timeout exception.

## Equivalent

- `83–85, 87` weaken the explicit undefined checks in `partitionIntegers`. The subsequent `Number.isSafeInteger` checks still reject either undefined bound.

## Accepted for T1

The 560 IDs below include uncovered mutants as well as survivors. They remain in the score denominator.

| Core behavior | Mutant IDs | Acceptance reason |
| --- | --- | --- |
| domains.ts · Integer bounds | 18–22, 25, 28, 32–33, 60, 62, 71, 73, 75 | The finite-form oracle covers normal bound combinations. Mixed-type, off-field, and extreme-bound cases remain gaps in the mutation suite. |
| domains.ts · Integer partitions | 82, 92, 97–99, 103, 106–107, 110–113, 115–116, 118–119, 122, 127, 131 | The domain property checks representatives against enumeration on small legal domains. Partition boundaries, ordering, and malformed direct inputs remain gaps. |
| expression.ts · Tokenization | 157, 191 | The gate checks invalid syntax and size limits. Exact token spans and uncommon literal forms have narrower fixture coverage. |
| expression.ts · Parsing | 199, 204, 211, 226, 232, 236, 239, 267–268, 273, 275, 288, 299, 305 | The property suite round-trips generated supported expressions. Parser error classification, limits at their exact boundary, and uncommon spelling variants remain gaps. |
| expression.ts · Printing | 366–368, 373, 375, 384–386, 389–392, 394, 398–400 | Round-trip tests exercise semantic preservation outside the mutation suite. The exact spelling of equivalent printed expressions has lower priority. |
| expression.ts · Expression evaluation | 426, 436, 452–455, 458, 461, 477, 487, 494, 499, 505–509, 518 | The engine/oracle and primary/replay checks cover ordinary legal profiles. Unavailable operands, mixed types, and rare operator combinations need more direct checks. |
| model.ts · Workbook decode and source coordinates | 536, 539, 547, 554, 556–558, 560–561, 563, 566, 573, 575, 577, 579, 581, 589, 599–602, 606 | The CLI and browser validate real workbook imports. Sparse columns, wide source addresses, and precise diagnostics are accepted fixture gaps. |
| model.ts · Headers, choices and required flags | 608, 611–616, 621, 623, 629–630, 632, 634–635, 644, 646–648, 652–653, 664, 677–678, 680, 684–688, 696, 698–703, 705–707, 709–713, 715, 717–718, 721–722, 735, 741–742, 744–745, 747, 750–752, 757–758, 763 | Current fixtures use conventional headers and local choice lists. Malformed, empty, and boundary row inputs need broader importer fixtures. |
| model.ts · Groups, domains and dependency validation | 764–769, 771, 773, 785, 787, 791–792, 794–799, 803, 805, 807, 809, 813–815, 817, 825, 827, 837–838, 840, 844–845, 847, 854, 858, 860, 870, 880, 882, 893, 897–902 | Current fixtures cover nested groups and excluded constructs. Irregular group structure, uncommon types, and invalid reference diagnostics have limited direct coverage. |
| model.ts · Primary applicant validation | 914–915, 918, 937, 940–941, 943, 945–948, 951, 959–960, 963, 966, 968, 971, 974, 976, 989, 991 | The independent replay suite covers 2,000 generated applicants outside mutation testing. Some hidden or missing values and invalid submissions remain gaps in the core mutation suite. |
| replay.ts · Replay expression evaluation | 999, 1001–1004, 1007, 1011, 1013–1016, 1019, 1021–1022, 1025, 1029, 1041, 1043–1046, 1049, 1065, 1075, 1077, 1087, 1092–1093, 1095, 1097, 1100–1101, 1103, 1114, 1131, 1133–1137, 1139–1142 | Primary/replay differential checks cover generated legal and invalid inputs. Numeric edge cases and rare interpreter stack shapes remain unit-mutation gaps. |
| replay.ts · Replay scheduling and answer validation | 1148, 1150–1151, 1154–1155, 1158–1162, 1167–1170, 1175, 1177–1178, 1183, 1203, 1206, 1209, 1217, 1221, 1223, 1227, 1229, 1231, 1233, 1237, 1239, 1241–1242, 1244, 1247 | Nested groups and legal applicant replay are checked. Missing dependencies, unexpected supplied fields, and invalid evaluation order have limited direct fixtures. |
| replay.ts · Replay result and policy matching | 1253–1257, 1259, 1261–1262, 1265, 1282, 1284–1286, 1290 | New unit cases check disagreement and the gate checks witness validity. Exact invalid-applicant payloads, unsupported targets, and compound policy mismatches remain gaps. |
| rule.ts · Policy text parser | 1298–1299, 1302–1303, 1306, 1309, 1312, 1314, 1316, 1321, 1323, 1325, 1328, 1333, 1338, 1342, 1354, 1362–1363, 1367–1368, 1370–1373, 1376–1378, 1381, 1384, 1389, 1391, 1394, 1397 | The gate exercises English rule entry and typed comparisons. Spelling variants, whitespace, and exact malformed-input diagnostics are accepted gaps. |
| subset.ts · Rule matching and validation | 1399, 1409, 1423, 1428–1429, 1433, 1435, 1437–1442, 1445–1446, 1449–1450, 1453, 1455, 1457–1462, 1464, 1466, 1469, 1474–1476, 1479, 1481–1485, 1487–1488, 1490–1491, 1493, 1495–1496, 1498–1502 | The oracle exercises legal typed rules. Invalid operands, absent targets, and mixed-domain inputs need more negative cases in the mutation suite. |
| subset.ts · Dependency closure and completion | 1513, 1515–1519, 1532, 1538, 1578 | The full gate checks unsupported constructs and independently enumerates supported forms. Source diagnostics and uncommon joins between disconnected fields remain gaps. |
| verify.ts · Budget configuration | 1590–1593, 1595, 1598, 1603–1605, 1607–1608, 1612, 1620–1622, 1625, 1627–1629, 1632, 1642 | The gate enforces stop behavior. Invalid budget values and clock regressions have limited direct fixtures. |
| verify.ts · Candidate enumeration | 1650, 1652, 1654–1656, 1658, 1668–1669, 1673–1674, 1676–1677, 1680, 1682–1684, 1686, 1688–1689, 1691–1693, 1711, 1714–1716, 1726–1727, 1733, 1736, 1741–1745 | The brute-force differential suite checks legal witnesses and verdicts on finite forms. Blank and open-domain probe order and walk metadata remain gaps. |
| verify.ts · Evidence construction | 1755, 1758, 1769–1770, 1772, 1775–1781, 1783–1784 | The UI checks replay source links and the gate checks witness values. Constraint trace ordering and details for inactive nodes have narrower coverage. |
| verify.ts · Verification diagnostics and early stops | 1795, 1797–1803, 1811, 1813–1814, 1818–1819, 1831 | Budget and positive reachability are tested. Component-level early stops, exact source lists, and redundant traversal affect diagnostics and work counts and remain accepted gaps. |
| verify.ts · Replay agreement | 1849, 1869, 1871, 1882–1884 | Differential tests distinguish rejection and the new unit tests cover common disagreements. Supersets, multiple changed answers, and internal replay rejection remain targeted gaps. |
| verify.ts · Final proof outcome | 1907, 1911 | Property and differential suites require complete coverage and a legal match for Verified. Remaining open-domain reporting and empty-match alternatives have narrower unit-mutation coverage. |
| verify.ts · Form scan findings | 1914, 1917–1921, 1928–1930, 1932–1936, 1941, 1943–1944, 1953, 1963, 1968, 1970–1972, 1978 | Existence of the major finding kinds is checked. The exact contents of uncommon dead-end prefixes and partial scans are accepted coverage gaps. |
| verify.ts · Generated applicants | 1980, 1983, 1986–1987, 1992–1993, 2022, 2024, 2027, 2029, 2034, 2042, 2048, 2050–2051, 2054, 2056, 2058, 2060, 2062–2064, 2067 | The unit suite validates feasibility, complete outcome coverage, and each respondent’s unique contribution. Tie-breaking, incomplete metadata, and serialization inputs remain gaps. |
| verify.ts · Respondent CSV | 2071, 2077 | The normal CSV path is checked. Empty or unusual answer and field values have limited serialization fixtures. |
