# From a local workbook to a per-rule verdict

Proposed FP-1 architecture for the [author's release decision](PRD.md). The browser owns one in-memory session. It holds the selected XLSX bytes, their SHA-256 fingerprint, confirmed structured rules and revision-scoped evidence. Refresh or close ends the session. No service receives forms, rules or applicants.

| Boundary and owner | Input → output | Contract at the boundary |
| --- | --- | --- |
| Local import worker, hosted by apps/web | Bounded file bytes → fingerprint, validated sheet/cell stream or import error | Enforce container, XML and output limits before handing cells onward. Stream once. Validate every worksheet for formulas, including ignored sheets. No current verdict after import failure. |
| Importer and expression layer, packages/core | Validated cells → source-located model, group tree, typed expressions and exclusions | Keep original text and addresses beside bound IDs. Each opaque feature records its possible dependencies or unknown reach. Reject ambiguous workbook structure. [Parser decision](../adr/0006-p2-parser.md) |
| Rule editor, apps/web | Author selections → confirmed rule snapshot | Key the rule by revision of its content. Invalidate readiness on edit or reload. Display the exact read-back before confirmation. |
| Analysis worker running packages/core | Model, rule, profile, deterministic limits → coverage, legal match, candidate or reason | Build dependencies and certify extensions before projecting. Keep a search candidate private until independent validation succeeds. [Search decision](../adr/0007-p2-search.md) |
| Local replay adapter, apps/web or automated Node host | Safely imported original cells, revision and full answers → independent ODK observations | Build the reference form independently of the search expression tree. Keep DOM and ODK out of core. Bind observations to the current run. [Replay decision](../adr/0008-p2-replay.md) |
| Verdict, revision comparison and report model, packages/core | Coverage or replay observations → one verdict per confirmed rule plus separate prior-applicant outcomes | Apply S10–S18, even if the UI or CLI calls these components directly. Only this boundary can construct publishable verdict evidence. [Repair decision](../adr/0009-p2-repair.md) · [Report decision](../adr/0010-p2-report.md) |
| Presentation, apps/web | Current results → release summary, explanations and cell locations | Zero rules prompts confirmation. A running check withholds readiness. At rest a current Counterexample means Fix, otherwise unresolved results/confirmations mean Investigate. All current rules confirmed and Verified means Ready to publish for the checked rules. |

Workers receive immutable messages tagged with workbook fingerprint, rule version, profile version and run ID. Hosts terminate cancelled workers and discard late messages before display. Changing workbooks invalidates old readiness immediately, including when the new import fails. Browser replay that requires DOM runs in a disposable, network-isolated browser context with a host deadline. The host must demonstrate it can terminate stalled replay while keeping the authoring UI responsive before shipping it.

Core is pure deterministic TypeScript. It consumes bounded bytes/tokens, typed limits and data records. Host adapters supply file access, ZIP/XML streaming, hashing, runtime isolation and deadlines. Core has no DOM, clock, network or model calls. apps/cli supplies an automated host for fixture runs. packages/kernel independently generates seeded small forms, enumerates full assignments, shrinks disagreements and runs mutations. Production code never reads fixtures or calls the kernel.

## Evidence before enabling the pipeline

1. Compare parser outcomes with the [syntax matrix](SUPPORTED_SYNTAX.md) and independent field runtime. Retain exclusions and original locations. Run S01–S09 and X1–X4 from the [semantics](SEMANTICS.md).
2. Compare reachability, violation and full-witness legality with unpruned enumeration on generated small forms. Reproduce the 576-assignment control and track the 19-node projection benchmark independently of wall time. Include impossible disconnected components and budget stops.
3. In an offline browser, import the three scholarship revisions, confirm the rule, replay 18, discover 19 on the partial repair, then complete the corrected check. Record runtime version and readbacks. Force stale responses, timeouts and rejected submissions.
4. Exercise each [threat hook](THREAT_MODEL.md) at its owning boundary. Run the repository gate. The present gate covers workspace infrastructure. The engine acceptance checks above belong to implementation.
