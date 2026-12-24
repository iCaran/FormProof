---
name: add-fixture
description: Add a FormProof defect fixture with its expected verdict and a minimal reproduction. Use for "add a defect fixture", "shrink a failing workbook", or "turn this issue into a fixture".
---

# Add a defect fixture

1. Read the issue, the relevant rule in `docs/plan/SEMANTICS.md`, and neighboring fixtures. Identify the verdict and the specific observation that distinguishes the defect from a passing control.
2. Reduce the workbook and confirmed rule while rerunning the verifier. Remove rows, choices, and expression terms that the observation does not require. Keep at least one nearby control that changes the outcome and explain why the remaining workbook elements are necessary.
3. Reuse the fixture builders and a test entry point that consumes the fixture. Check whether a shared fixture list also defines a fixed benchmark cohort. Keep `tests/locked/` untouched. Record the specified expectation in the draft fixture when the diagnosis is still broken. Keep the green suite checking the supported behavior while the draft expectation captures the open defect.
4. Log the issue, fixture path, shrink, expected and actual verdict and diagnosis, exact commands, and any mismatch. For Counterexample, require agreement from the second evaluator.
