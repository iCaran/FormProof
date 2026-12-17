# FormProof

Check which applicants your XLSForm shows or hides a question for.\
Get a concrete counterexample and replay the answers against the original form logic.\
Try a repair and rerun the same policy before publishing.

[Open FormProof live](https://icaran.github.io/FormProof/) · [Evidence pack](evidence/README.md) · [Gate receipts](evidence/receipts/)

## Try it in 60 seconds

1. Open the [live demo](https://icaran.github.io/FormProof/) and click **Run scholarship demo**. The finding shows **Counterexample**, `age = 18`, and **Expected visible · observed hidden**.
2. Click **Open replay →**, then **Fill next answer**. Under **Why**, look for `${age} > 18 → false` at `survey!D3`.
3. Click **View repair**, then **Apply to demo copy & re-verify**. The repair changes `>` to `>=`. The dialog shows **Re-verification Verified** and **The previous applicant now meets the policy.**

![Scholarship demo showing the age-18 finding, its replay, and the verified repair](docs/assets/scholarship-demo.gif)

[10-minute scholarship tutorial](docs/tutorial.md) · [What verdicts mean](docs/plan/SEMANTICS.md) · [Supported syntax](docs/plan/SUPPORTED_SYNTAX.md)

## Run locally in three commands

Use the Node.js version in [`.node-version`](.node-version) and npm 11. In the root of a fresh clone, run these in order. The fast gate runs lint, type checking, and unit tests. CI also runs the full gate, including browser and mutation tests.

```sh testable setup
npm ci
```

```sh testable
npm run gate:fast
```

```sh testable preview
node scripts/preview.mjs
```

The fast gate prints `PASS evidence/receipts/A1.json` on success. When the preview prints its address, open [http://127.0.0.1:4173/](http://127.0.0.1:4173/) and follow the same scholarship steps. Press **Ctrl+C** to stop the server.

## Supported subset and known limits

- Use a local `.xlsx` with a `survey` sheet and a local `choices` sheet for `select_one` fields. FormProof checks bounded `integer` questions, local `select_one` questions, and nested groups. Supported logic includes literal required flags and comparisons joined with `and`, `or`, or `not(...)` in relevance and constraints.
- Policies check whether a question or group must be visible or hidden for matching applicants. Repeats, multi-selects, calculations, external choices, and general XPath are outside the supported subset. Excel formula cells cause import to fail. See the [syntax matrix](docs/plan/SUPPORTED_SYNTAX.md) for operand and reference restrictions.
- **Verified** covers the confirmed policy and its supported applicant space. **Counterexample** includes an independently replayed applicant. **Inconclusive** covers incomplete analysis such as a search budget stop. **Unsupported** identifies logic outside the verifier's coverage.

## Architecture

```mermaid
flowchart LR
    Browser["Browser UI"] --> Worker["Local Web Worker"]
    Worker --> Import["Bounded XLSX import"]
    CLI["Node CLI"] --> Import
    Import --> Model["Core: typed form and policy"]
    Model --> Search["Deterministic search"]
    Search -->|Candidate| Replay["Independent replay"]
    Replay --> Verdict["Verdict and evidence"]
    Search -->|Coverage or limit| Verdict
    Worker --> Repair["Repair search and re-check"]
    Repair --> Model
    Verdict --> Browser
    Verdict --> CLI
```
