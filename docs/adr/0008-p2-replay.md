# 0008 · Require FormProof replay and allow optional ODK confirmation

Accepted for FP-1. The Node spike observed the T01 threshold with `@getodk/xforms-engine` 1.2.0 on pyxform 5.0.0 output. [Spike and versions](../understand/prior-art-coverage.md)

**Decision.** Require FormProof's second evaluator for every Counterexample. A CLI host with an available ODK Web Forms adapter may request extra confirmation. For that step, produce XForm XML from safety-checked source cells through a separate conversion path that preserves source bindings, constraints, group paths and expressions. Validate conversion against independently generated pyxform fixtures.

For ODK confirmation, start a new form per applicant. Enter reachable answers in dependency order, wait for settled state, require whole-form final validation, and compare typed readbacks. Independently apply the confirmed policy to the observed antecedent and read the target's effective relevance. Bind the observations to the revision, rule, applicant and engine version. Core applies S16/S17 and reports the engines that ran.

**Consequences.** FormProof's two evaluators share an imported model, so both can agree after the same parsing or binding mistake. An optional CLI ODK replay can cross-check that model through an independent source-to-runtime path. The browser uses FormProof's second evaluator offline.

**Validation.** Exercise S16 and S17 against the second evaluator. Test the CLI adapter's conversion, final validation and readbacks before reporting ODK confirmation. Repeat X1–X4 on an ODK engine version change.
