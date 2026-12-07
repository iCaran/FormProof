# ADR 0001 · Proposed A1 stack

Status: Proposed. A1 uses these tools for the baseline. Product architecture, an XLSForm library, a UI framework, a bundler, and an XLSForm oracle remain open.

| Tool or dependency | Version | Why | Alternative |
| --- | --- | --- | --- |
| Node.js | 24.17.0 | Runs cross-platform ESM tooling and tests | Bun |
| npm | 11.13.0 | Ships with the Node toolchain and links four workspaces | pnpm |
| typescript | 5.9.3 | Strict source checking and one parser for JavaScript and TypeScript lint rules | JavaScript with ESLint and a separate TypeScript parser |
| @types/node | 24.10.0 | Checks the CLI's Node APIs | Local ambient declarations |
| undici-types | 7.16.0 (transitive lockfile pin) | Required by the Node typings for fetch-related types | Omit Node types and maintain declarations |
| actions/checkout | 6.0.3 | Checks out the PR merge commit with history for scans | Clone manually in CI |
| actions/setup-node | 6.5.0 | Installs the Node version selected by the repo | Use the runner's Node version |
| actions/upload-artifact | 7.0.1 | Retains gate receipts even when a test fails | Keep receipts in workflow logs |
| Gitleaks | 8.30.1 | Scans Git history and working-tree files with redacted output | TruffleHog |

## Runtime and build proposals

- Use workspace linking and ECMAScript modules for the baseline. CommonJS and a separate monorepo runner would add another module or execution path.
- Build the A1 web shell by copying its static assets. Introduce a bundler in a separate ADR when the web app has code that needs bundling.
- Use strict TypeScript checking for workspace source even when it is authored as JavaScript. Revisit plain JavaScript as source APIs take shape.
