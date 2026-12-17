# Releasing FormProof

GitHub Actions releases the commit named by a version tag such as `v1.0.0-rc1` or `v1.0.0`. Repository Settings → Pages must use **GitHub Actions** as the source. In Settings → Environments → **github-pages**, allow the tag pattern `v*.*.*`. Keep the existing `main` branch rule available for the pre-release deployment during the first rollout.

## Ship a version

Merge the release-ready changes through CI. From the repository root, fetch the current default branch and create and push an unused annotated tag.

```sh
git fetch --tags origin
git tag -a v1.0.0-rc1 origin/main -m "FormProof v1.0.0-rc1"
git push origin refs/tags/v1.0.0-rc1
gh run list --workflow pages.yml --branch v1.0.0-rc1
gh release view v1.0.0-rc1
```

The **Release** workflow runs the full gate and builds both archives from the tag. A fresh runner extracts the CLI and runs a seeded benchmark with only Node.js. Pages deploys the same web build that goes into the release archive, including the public evidence site. The smoke test checks the deployed revision, runs the scholarship demo in a worker, replays the counterexample, and verifies the repair. The workflow publishes the release after the smoke test passes and keeps the screenshot and gate receipt in the Actions run.

GitHub marks tags with a suffix such as `-rc1` as prereleases. Release notes list non-merge commit subjects since the nearest earlier version tag reachable from the tagged commit's first parent. The first release uses the available history. If a run fails transiently, use **Re-run failed jobs**. If source changes are needed, merge the fix and choose a new version tag.

## Use the artifacts on a clean machine

Download the CLI archive and extract it anywhere with Node.js 24 installed. The CLI ships as a standalone JavaScript file.

```sh
gh release download v1.0.0-rc1 -p formproof-cli-v1.0.0-rc1.tar.gz
tar -xzf formproof-cli-v1.0.0-rc1.tar.gz
node formproof.mjs bench --seed 716807 --count 4
```

Expect a successful exit and `"checked": 4` in the JSON. For the web build, extract `formproof-web-v1.0.0-rc1.tar.gz` into an empty directory and serve that directory over HTTP with any static file server. Open its index and run the scholarship demo.

## Roll back Pages

Choose the last known-good published release. Dispatch the workflow against that tag to rebuild, deploy, and smoke-test its revision. The dispatch mode keeps published release assets intact.

```sh
gh workflow run pages.yml --ref v1.0.0-rc1
gh run list --workflow pages.yml --branch v1.0.0-rc1 --event workflow_dispatch
```

Watch the rollback run until the smoke test passes. CLI users can download the last known-good release and switch back to its `formproof.mjs`. Keep version tags fixed so existing downloads and links identify the same source.

Before the first tagged release, record the latest green `main` Pages run. If the first release needs a rollback, use `gh run rerun RUN_ID` for that pre-release run and wait for its smoke test. GitHub allows re-runs for 30 days. After that window, land a revert of the faulty changes through a pull request and ship the restored source with a new tag.
