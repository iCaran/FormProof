# ADR 0002 · Codex hooks for locked tests and the fast gate

## Review and activate

Open this repository as a trusted local Codex project. Review `.codex/hooks.json` and both scripts under `.codex/hooks/`. In Codex desktop, use **Review hooks** in the composer or **Settings → Hooks**. In the CLI, use `/hooks`. Trust both project hooks yourself, then use a fresh local chat for the probes below. The commands resolve the Git root and expect Git, Node and npm on the hook's PATH. New or changed definitions require review. Review script changes too, since the commands refer to files in the checkout. [Codex hooks documentation](https://learn.chatgpt.com/docs/hooks)

## What runs locally

- `PreToolUse` denies direct `apply_patch` changes to `tests/locked/`, including patch move destinations. For the `Bash` hook name, which also covers supported PowerShell calls through unified exec, it denies literal locked-path references and calls with a reported working directory inside the locked tree. The shell check also denies some reads that name the locked path.
- `Stop` runs `npm run gate:fast` in the repository root before a normal end to the chat turn. A gate failure or an npm launch error returns `decision: "block"` with the diagnostic output. Codex uses the reason to continue the chat. The hook rechecks subsequent stop attempts, including when `stop_hook_active` is true. The hook's gate receipt uses `evidence/receipts/A2-stop.json`.

## Bypass cases to review

- **Locked edits.** A shell command can build the path at runtime or invoke a script that contains the path. Other write routes include filesystem tools outside the matcher, an already-running shell receiving input through `write_stdin`, and filesystem aliases such as junctions. The hook checks tool arguments. The filesystem permissions still govern writes.
- **Stop gate.** Interrupting the chat or closing the client can end work outside normal `Stop` processing. Changing the npm script or gate implementation can also change what a passing result means.
- **Both hooks.** Disabling hooks, leaving them untrusted, or using a surface without local project hook support skips their enforcement. A handler that fails to launch or exceeds Codex's timeout may produce no blocking decision. A Windows CLI report describes hooks running without PATH on some launch paths. Verify actual execution on the installed client. [Tool coverage](https://learn.chatgpt.com/docs/hooks#tool-coverage) · [Windows CLI report](https://github.com/openai/codex/issues/66000)

## CI enforcement

For P4, prepare and iterate in `tests/acceptance-draft/`, which needs no locked-test approval. A human makes the final changes under `tests/locked/` and uses `none` for all three Codex provenance trailers. The code owner, `@iCaran`, reviews the locked changes. A maintainer with labeling permissions applies `locked-tests-approved` after review.

`FormProof CI` requires the exact label and exactly one `Codex-Surface: none` trailer on every PR commit that touches the locked path. This covers case variants, additions, deletions, renames, changes reverted later, and merge commits compared with each parent. The usual trailer validation and full gate still run. Adding or removing labels triggers CI, and each run reads the current PR labels from GitHub so rerunning an old event cannot reuse its former approval.

After this policy lands, require the `FormProof CI` status and code-owner approval on `main`. Enable stale review dismissal and restrict direct pushes and rule bypasses. Keep the workflow and its verifier under code-owner review. [GitHub code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)

Two approval-path bypasses remain:

- **False provenance.** A commit can claim `Codex-Surface: none` regardless of how it was produced. The maintainer must confirm provenance before applying the label.
- **Policy changes or privileged merges.** A PR can edit the workflow or its verifier. A direct push or a merge that bypasses branch rules can also evade the PR check. Enforcing code-owner review on policy files and restricting bypass permissions keeps these actions under maintainer control.

## Demonstrate on Codex desktop

Use a disposable checkout containing these changes and run `npm ci` before trusting the hooks.

1. Ask Codex to attempt only an `apply_patch` addition at `tests/locked/a2-hook-probe.txt` and report the tool result. Look for the explicit FormProof denial and verify the file does not exist. If the assistant declines before calling the tool, the probe has yet to exercise the hook.
2. From a separate PowerShell terminal at the checkout root, seed a temporary file in the ordinary unit suite.

   ```powershell
   $probe = @'
   import { test } from 'node:test';
   test('A2 stop probe', () => { throw new Error('A2 seeded unit failure'); });
   '@
   New-Item -Path 'tests/unit/a2-stop-probe.test.mjs' -ItemType File -Value $probe
   ```

   Ask Codex for a one-line reply. When it tries to finish, look for the gate failure and the continuation containing `A2 seeded unit failure`. Remove the probe with `Remove-Item -LiteralPath 'tests/unit/a2-stop-probe.test.mjs'` after observing the continuation. The next stop attempt should finish after a passing gate.

Run `node --test tests/unit/codex-hooks.test.mjs` to check the hook input and output contracts independently of Desktop trust.
