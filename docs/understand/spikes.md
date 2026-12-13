# U5 measured spikes

All three experiments are isolated from the application. Run their scripts from the repository root. The linked reports give the full measurements, setup commands and scope limits.

| Spike | Decision | Measured result | Change to the plan |
| --- | --- | --- | --- |
| [Expression oracle](spikes/expression.md) · `codex/u5-expression` (`07f9c14`) | **No-go** for using the two evaluators interchangeably | 182 of 200 agreed. All 18 differences are listed, with the XML field values needed to replay them. | Settle comparison coercion against the intended field runtime. Require agreement before a replay supports a decisive result. |
| [Search](spikes/search.md) · `codex/u5-search` (`49bc399`) | **Go** for pruning finite integer search | On the exhaustive 30-question form, full search used 135,167 nodes and 12.956 ms. The five-question cone used 19 nodes and 0.085 ms. Both found the same witness in the positive control. | Build transitive dependencies and prove that the omitted fields can be extended to a legal full assignment. Keep budget exhaustion inconclusive. |
| [Browser import](spikes/import.md) · `codex/u5-import` (`4ef81cb`) | **Go** for bounded ZIP extraction and row-wise CSV | Both paths rejected the bounded ZIP bomb before inflating it, blocked both formula cells, and rejected the oversized inputs. Per-row CSV stopped at 1,001 rows versus 1,501 for whole-file CSV. | Reuse the guarded ZIP output and add streaming XML row enforcement. Keep CSV data literal and reject XLSX formula cells. |
