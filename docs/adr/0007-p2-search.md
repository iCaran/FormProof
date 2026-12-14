# 0007 · Enumerate finite domains with certified projection

Status: proposed for FP-1. A passing search needs both a reachable policy case and complete coverage of the relevant legal applicants.

**Decision.** Build the transitive dependency closure in S10, adding validation dependencies in both directions where legality couples fields. Extract bounds only from constraints that must hold on the branch being explored. Start with concrete conjunctions of self-bounds. Intersect inclusive bounds and adjust strict integer bounds by one using exact arithmetic. Treat disjunctions and conditional constraints as predicates unless bounds are separately proved. Preserve permitted Empty/inactive branches.

Use depth-first search in stable survey order, ascending integers, choice-sheet order, blank first where permitted. Count the root and every attempted assignment, including rejected attempts and completion searches, against the shared node cap. Enumerate intervals lazily. Prune only on a fully determined failing predicate, an impossible domain or a certified extension as in S11. Store a legal full example for reachability. A partial search of an open integer domain may try 0 and the rule/constraint boundary constants and their immediate neighbors in ascending order, subject to legality and the same cap.

**Alternatives.** Unpruned enumeration supplies the small-form oracle but scales poorly. Seeded sampling can find candidates and cannot establish coverage. An SMT backend would need a separately validated encoding of absence, conditional legality and backend result handling. The measured finite-search spike supports starting with simpler enumeration. [Search measurements](../understand/spikes/search.md)

**Consequences.** Report bounds, visited work, omitted components and their extension evidence. Unbounded projected inputs without a confirmed violation normally yield Inconclusive. Deterministic work exhaustion always interrupts a proof. For a regression, combine `. >= 17 or . <= 19` with the corrected age fixture in place of F2. It supplies neither a lower nor an upper bound. Check S10–S15 and compare pruned and full outcomes on small generated forms.
