# Failures and limitations

| Finding | Disposition | Proof |
| --- | --- | --- |
| The sample income rule excluded eligible applicants earning exactly ₹2,50,000. | Codex flagged the strict inequality in review. The PR closed without merging. | [Review finding](https://github.com/iCaran/FormProof/pull/1#discussion_r4820884346) |
| The B3 expression oracle found seven boundary cases that XPath evaluates and FP-1 rejects. | The report records each exclusion and why it was retained. | [B3 commit](https://github.com/iCaran/FormProof/commit/21a1517cb1d6c2260a40ef8cea14c3ed19f5aa27) |
| Two workbooks manually classified as fully covered failed CLI import on the `check` choices header. | The corpus report records the import gap and flags that column for triage. | [Corpus commit](https://github.com/iCaran/FormProof/commit/cc9f9ff8d486e2deb17602f878bd0026a44a59c6) |
| The first hosted T1b mutation campaign scored 77.80%. | The survivor-test campaign subsequently reached 88.22%. | [First CI run](https://github.com/iCaran/FormProof/actions/runs/49442645195) · [Survivor-test CI run](https://github.com/iCaran/FormProof/actions/runs/49445329551) |
| The R3 full gate failed when mutation sandbox setup reported EPERM and timed out. | The historical receipt preserves the failure. The fast gate and targeted browser checks were run separately. | [R3 plan and outcome](https://github.com/iCaran/FormProof/commit/eac47076f489178728a540d18b6c85936baa82e2) · [Failed gate receipt](https://github.com/iCaran/FormProof/blob/e9f83c9bf3b77676d622af6ad09c01306a5bed32/evidence/receipts/R3.json) |
