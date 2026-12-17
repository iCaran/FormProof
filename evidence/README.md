# FormProof evidence

- [Gate receipts](receipts/) record the revision, command results, and test counts.
- [Browser screenshots](screens/) show the scholarship finding and repair receipt.
- [Corpus results](../docs/results/corpus-run.md) describe the sampled forms, coverage, and findings.

## Project clock

| Milestone | Date (Asia/Kolkata) |
| --- | --- |
| Day 0 | 2026-12-07 |
| Day 27 | 2027-01-03 |
| Day 30 | 2027-01-06 |

## Day 0: setup and baselines

**2026-12-07.** The public repository opened with a single MIT license file. By the end of setup, `main` contained two tracked files, `LICENSE` and `.github/workflows/ci.yml`. [Initial commit](https://github.com/iCaran/FormProof/commit/1400aa38352fcd870ea9f5b3d2544accf86a8d38) · [Baseline tree](https://github.com/iCaran/FormProof/tree/9f58acbb9d03812740149566dac92038dd433bf0)

- **Codex review.** A test PR used `income < 250000` for a policy that included SC applicants earning exactly ₹2,50,000. Codex identified the excluded applicant and suggested `<= 250000`. The PR was closed without merging. [Review finding](https://github.com/iCaran/FormProof/pull/1#discussion_r4820884346)
- **Continuous integration.** PR #2 passed the `FormProof CI` job and merged with a merge commit. The job checked the MIT license heading. [CI run](https://github.com/iCaran/FormProof/actions/runs/47752096153/job/146407049668) · [Merged PR](https://github.com/iCaran/FormProof/pull/2)
- **Branch protection.** On Day 0, GitHub required a pull request and a passing `FormProof CI` check for `main`. The repository allowed merge commits and rebase merges and disabled squash merging. [Rules for main](https://github.com/iCaran/FormProof/rules?ref=refs%2Fheads%2Fmain)
- **Verifier baseline.** The baseline tree contained zero engine tests and zero form fixtures. Verifier accuracy, branch coverage, and runtime were unmeasured. [Baseline tree](https://github.com/iCaran/FormProof/tree/9f58acbb9d03812740149566dac92038dd433bf0)
