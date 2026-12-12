# 0008 · Require independent ODK Web Forms replay

Status: proposed for FP-1. The Node spike observed the T01 threshold with `@getodk/xforms-engine` 1.2.0 on pyxform 5.0.0 output. It did not establish browser conversion or final validation. [Spike and versions](../understand/prior-art-coverage.md)

**Decision.** Target that exact engine in a disposable offline host. Produce XForm XML from safety-checked source cells through a separate conversion path that preserves source bindings, constraints, group paths and expressions. Use a structured XML writer. Never regenerate reference logic by pretty-printing the search tree or by dropping an unknown affecting feature. Validate the proposed browser subset converter against independently generated pyxform fixtures, including deliberately changing only the search comparison in a mutation test. If faithful conversion requires unsupported semantics, return Unsupported at the source cell.

Start a new form per applicant. Enter reachable answers in dependency order, wait for settled state, require whole-form final validation, and compare typed readbacks. Independently apply the confirmed policy to the observed antecedent and read the target's effective relevance. Return observations bound to revision, rule, applicant and engine version. Core applies S16/S17. A host failure to initialize or validate yields Inconclusive. No production dependency is added by this record.

**Alternatives.** A second interpreter over the search tree would share binding and parsing mistakes. The standalone XPath spike cannot establish full-form legality. JavaRosa and Enketo are valuable comparators but target different runtimes. Remote replay conflicts with the local workbook workflow.

**Consequences and experiment.** Browser bundle size, conversion fidelity, final-validation APIs and cancellable isolation are open. In offline Playwright compare browser and pyxform-reference XForms on S03–S06 and S16, then force every S17 outcome. Record bytes, validation details, readbacks, visibility and termination on deadline. Block browser release until the checks pass. Repeat X1–X4 on an engine version change.
