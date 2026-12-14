# Finite integer search

**Go for domain reduction followed by depth-first search with cone-of-influence pruning.** The 30-question form has five connected integer rules. Four supporting rules chain count agreement across declarations, interviews, receipts, reviews and decisions. The fifth tests end-to-end agreement. The witness control replaces only the fifth rule with a sum bound. The other 25 questions include 12 binary domains and 13 singleton domains, and appear before the rule-relevant questions in form order.

Both modes repeatedly remove domain values without a supporting value on the other side of a rule. Then they visit candidate assignments in depth-first form order, rejecting a branch as soon as a fully bound rule fails. The pruned mode keeps the target's dependencies and follows connected rules to closure. A node is the root or one attempted assignment, including assignments rejected immediately.

| Scenario | Search mode | Questions | Domain values before → after | Nodes | Median ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Exhaustive | Full | 30 | 55 → 47 | 135,167 | 12.956 |
| Exhaustive | Cone | 5 | 18 → 10 | 19 | 0.085 |
| Witness | Full | 30 | 55 → 42 | 31 | 0.118 |
| Witness | Cone | 5 | 18 → 5 | 6 | 0.049 |

An independent unpruned enumeration of 576 assignments to the five rule-relevant questions found zero violations for end-to-end agreement and one for the sum bound. Both modes returned the same full witness for the latter and all supporting predicates accepted it. Each time is the median of nine runs after one warm-up per mode, with call order alternating. Timing includes cone computation, reduction and search. Node 24.17.0 ran on an Intel Core i7-9750H.

**Plan change.** Implement a transitive dependency graph for finite integer rules first. Require a proof that omitted fields can extend a projected assignment when separate constraint components, relevancy or calculations can affect feasibility. Apply the search budget to the projected problem and add a budget-stop test. Treat the measured node counts as specific to this form and variable order.

**Reproduce.** From the repository root run `node docs/understand/spikes/search.mjs`. The command prints the exhaustive comparison, the witness and the independent enumeration counts. Wall time depends on the host.
