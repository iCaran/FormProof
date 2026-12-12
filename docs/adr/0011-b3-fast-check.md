# 0011 · Use fast-check for expression properties

Use `fast-check@4.11.0` as a development dependency for deterministic, shrinking round-trip and evaluator properties. The version and integrity were checked with `npm view fast-check@4.11.0 version dependencies dist.integrity --json`. A custom generator would require maintaining its own shrinking and replay helpers. The XPath campaign reuses the test-only pins and integrity check in [ADR 0003](0003-u5-oracle.md).

The lockfile resolves the test runner's random generator to `pure-rand@8.4.2`, confirmed from the installed manifest.
