# FormProof

FormProof is a browser-based verifier for XLSForm conditional logic. A1 is the workspace and verification baseline.

Open the [live scholarship demo](https://icaran.github.io/FormProof/) to run the built-in check. GitHub Actions deploys from main and runs Playwright against the published URL after each deploy.

Use Node from `.node-version` and npm 11.

```text
npm ci
npm run hooks:install
npm run gate:fast -- --task A1
npm run gate -- --task A1
```

Gates write `evidence/receipts/<task>.json`. Use a different task ID for each receipt you want to keep. The default is `A1`. Receipts include Git provenance, dirty-worktree status, command timings, and test counts. Generated receipts stay local, and CI uploads its receipt.

See the [A1 plan](docs/plan/A1.md) and [stack proposals](docs/adr/0001-stack.md).
