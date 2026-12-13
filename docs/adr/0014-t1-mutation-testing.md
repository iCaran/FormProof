# ADR 0014 · Use StrykerJS for the core mutation gate

| Dependency | Version | Why | Alternative |
| --- | --- | --- | --- |
| `@stryker-mutator/core` | 10.1.1 | Generate source mutations, isolate them from worktree files, and enforce the score | Maintain a custom mutator and report format |
| `@stryker-mutator/api` | 10.1.1 | Connect Stryker to Node's test runner with an isolated worker for each mutant | Run the existing tests through a new shell per mutant, which stalled or timed out many otherwise quick tests on Windows |

`npm view @stryker-mutator/core version engines --fetch-retries=0` confirmed core 10.1.1 and Node >=22, compatible with the Node 24 pin. The API version was verified against the installed manifest and the version resolved by StrykerJS core.
