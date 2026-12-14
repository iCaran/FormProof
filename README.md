# FormProof

FormProof verifies XLSForm conditional logic in the browser and at the command line.

Open the [live scholarship demo](https://icaran.github.io/FormProof/) to run the built-in check. GitHub Actions deploys from main and runs Playwright against the published URL after each deploy.

Use Node from `.node-version` and npm 11.

```text
npm ci
npm run hooks:install
npm run gate:fast -- --task A1
npm run gate -- --task A1
```

Gates write `evidence/receipts/<task>.json`. Use a different task ID for each receipt you want to keep. The default is `A1`. Receipts include Git provenance, dirty-worktree status, command timings, and test counts. Generated receipts stay local, and CI uploads its receipt.

The full gate runs the seeded property and oracle suites, five Playwright journeys with axe checks, the bundle budget, and core mutation testing. It uses installed Chrome by default. Set `FORMPROOF_BROWSER_CHANNEL` to select another installed Chromium channel. Browser traces, axe results, and a screenshot are written to `evidence/receipts/browser/`.

Run `npm run mutate -- core` to run just the mutation gate. The JSON report is written to `evidence/receipts/mutation/core.json`. The baseline, weekly minimum, and survivor dispositions are documented in [tests/MUTANTS.md](tests/MUTANTS.md).
Local runs can reuse Stryker results when the code, tests, dependencies, and runner settings have identical fingerprints. CI reruns the mutations.

Run `npm run evidence:build` to regenerate the evidence pack from HEAD's history, local gate receipts, and available GitHub metadata. The reports go to `evidence/sessions.csv`, lowercase stage pages in `evidence/by-stage/`, and `evidence/models.md`. Publish `evidence-site/` as the GitHub Pages artifact root to serve the report at `/evidence/` under the site's base URL.

Git identifies the commit and records the trailer text. Trailer claims and counts derived from them are Builder-reported. A supported local receipt for HEAD is Command-observed and displays its dirty-worktree flag. Receipts with a different full SHA are Stale. PRs, reviews, and CI results fetched with `gh` are Linked. Missing or unusable fields show as `unknown`.

See the [A1 plan](docs/plan/A1.md) and [stack proposals](docs/adr/0001-stack.md).

## CLI and reports

Download and unzip the `formproof-cli` artifact from a **FormProof CLI** workflow run. The workflow also runs when a GitHub release is published. To build the same file locally, run `npm ci` and `npm run build:cli`, then copy `apps/cli/dist/formproof.mjs`. Run it with Node.js 24 in any directory.

```sh
node formproof.mjs check scholarship.xlsx
node formproof.mjs prove scholarship.xlsx --rule 'When age >= 18 then followup must be visible'
node formproof.mjs prove scholarship.xlsx --rule 'When age >= 18 then followup must be visible' --format html > report.html
node formproof.mjs bench --seed 716807 --count 100
```

`check` scans for unreachable questions, required questions never shown, contradictory constraints, and blocked interview paths. `prove` checks one visibility policy and independently replays any counterexample. `bench` compares a range of seeded cases with the brute-force oracle and reports the first disagreement or the time for the completed run. `check` and `prove` accept `--max-nodes N` (default 100,000).

JSON is the default. HTML opens offline. Verdict reports go to stdout even on a nonzero exit and include the workbook filename and SHA-256 when its bytes are available.
Exit `0` means Verified, `1` means Counterexample, and `2` means Inconclusive, Unsupported, or a command error.

## GitHub Action

In a `pull_request` workflow, check out the repository with read-only contents permission and add this step. Pin `COMMIT_SHA` to a FormProof revision with the Action. Make the job a required status check to block merging on a nonzero CLI exit.

```yaml
- uses: iCaran/FormProof@COMMIT_SHA
  with:
    workbook: forms/scholarship.xlsx
    rule: When age >= 18 then followup must be visible
```
