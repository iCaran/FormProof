# FormProof repository instructions

- Use Node scripts and npm workspaces. Keep tests offline and deterministic.
- Pin direct tool dependencies and record their version, purpose, and alternative in an ADR.
- Run `npm run gate:fast` for iteration and `npm run gate -- --task <task>` before review.
- Keep reviewed expected results under `tests/locked/` and out of production imports.

## Commit trailers

End each commit message with a Git trailer block. Use exactly one of each required trailer.

| Trailer | Value |
| --- | --- |
| `Task` | Work item ID such as `A1`. |
| `Stage` | Current work stage such as `Plan`. |

These are the A1 baseline conventions. Install the local check with `npm run hooks:install`. PR CI checks every commit introduced by the PR.
