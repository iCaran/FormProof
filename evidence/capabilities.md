# Capability matrix

| Capability | Recorded evidence | Proof |
| --- | --- | --- |
| Codex desktop | The hook implementation declares the `app` surface in its commit trailer. | [Commit](https://github.com/iCaran/FormProof/commit/6ade9558819eb691a7562ed5fecc1591362555de) |
| Codex PR review | The sample scholarship review identified the excluded ₹2,50,000 boundary applicant. | [Review finding](https://github.com/iCaran/FormProof/pull/1#discussion_r4820884346) |
| Codex hooks | The stop and locked-path hooks have unit coverage. | [Commit](https://github.com/iCaran/FormProof/commit/6ade9558819eb691a7562ed5fecc1591362555de) |
| ExecPlans and repository instructions | Five plans were checked in; the locked-path approval check enforces a repository rule in CI. | [ExecPlans](https://github.com/iCaran/FormProof/commit/64d43a0217413836b1d96c0053c8eb3ab03532d5) · [Approval check](https://github.com/iCaran/FormProof/commit/9ef6e9d34efd54e6607f745043632dfda69f4269) |
| Local CLI and reports | The CLI implements workbook checking, rule verification and evidence reports. | [Commit](https://github.com/iCaran/FormProof/commit/5a3f5c6634c172d8e75fb2f7352a058f16cb5ec9) |
| Browser replay and repair | The scholarship walkthrough shows the age-18 failure, replay and a verified repair. | [Walkthrough PR](https://github.com/iCaran/FormProof/pull/35) |
| Mutation testing | Hosted CI recorded the survivor-test campaign. | [CI run](https://github.com/iCaran/FormProof/actions/runs/49445329551) |

## Not used

- **Model calls in the FormProof verifier.** The verifier implements deterministic policy search in TypeScript. [Search commit](https://github.com/iCaran/FormProof/commit/70198605883f5cf72a541598003ffe7826cc4bfa)
- **Hosted workbook processing in the demo.** The web demo loads workbook data in the browser and runs the analysis there. [Web implementation](https://github.com/iCaran/FormProof/commit/9a4610c33c11e6b7ee83d1f39fba42b3a4a36de1)

Use of other Codex capabilities is unknown where there is no source.
