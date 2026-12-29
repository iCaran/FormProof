# Benchmarks

## First-draft XLSForm pilot

Read the [results and caveats](../evidence/ai-forms-study.md). This is the 10-policy, 3-setting design in [Z1](../docs/plan/Z1.md). Each policy has one draft per setting. There are no revision arms.

Use Node 24, npm 11 and Python 3.14.6. Run `npm ci`, `npm run build:cli`, then `node bench/run.mjs --offline` with the original CLI build. This materializes the CSVs from the saved responses, reconstructs each XLSX and checks the cached reports against rule text and workbook digest. Missing proofs are scored locally. A missing draft stops offline mode. To inspect the page run `npm run build:web` and open `apps/web/dist/study.html`.

The original collection used `node bench/run.mjs --pilot` and then `node bench/run.mjs`. These commands can spend Codex allowance for missing drafts. They use an authenticated Codex CLI with a fresh read-only temporary directory per cell. Only the CSV schema is placed there. The exact user prompt is the frozen policy file, a newline, then the output contract. The runner rejects changed inputs, rule references, leaked rules and generator tool calls. It disables shell, web, plugins and memory. A draft is never repaired or regenerated on a normal resume.

To re-prove the saved drafts with the current parser, run `npm run build:cli` and `node --import ./scripts/offline.mjs bench/reprove.mjs`. The runner compares the rebuilt workbook hashes with the originals and writes `results/after-parser-fix.json` for the study page.

The seed is `Z1:20261228:` followed by the policy folder name. Sort by SHA-256 within each setting. Inspect `results/<config>/<policy>/` for the input hashes, raw response, workbook and numbered proofs. The extracted CSVs and prompt are local views. The committed [results.json](results/results.json) holds ordered verdicts, time, usage readings, diagnostics and detached choices. To rescore independently, copy the saved responses and metadata to a separate checkout of the same revision without the proof files and use offline mode there.
