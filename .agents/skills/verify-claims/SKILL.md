---
name: verify-claims
description: Rerun commands cited in a FormProof final message and compare their output. Use for "verify the final message", "rerun the evidence", or "check the claimed test results".
---

# Verify final-message claims

1. Retrieve the original final message and identify its commit from the session, receipt, or PR head. Use an isolated checkout of that revision. When a claim compares before and after, also identify the baseline and reproduce the original test setup there.
2. Pair every cited command with the claim it supports. Read the command and its repo entry point before running it. For state-changing commands or unavailable prerequisites, record what prevents a safe rerun and inspect read-only evidence if available.
3. Rerun the commands with the cited toolchain and relevant environment. Capture exit codes and the summary lines or values that bear on each claim. Compare those values directly. Treat hosted CI results as historical evidence unless you reran the hosted check.
4. Log the source message, revisions, exact commands, output excerpts, and whether each claim matched, differed, or could not be verified. Timestamp observations of mutable PR state.
