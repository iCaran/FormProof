# 0009 · Verify externally edited revisions

Status: proposed for FP-1. An author can correct the original applicant's experience and still violate the same written policy elsewhere.

**Decision.** Keep the workbook read-only. On opening a revision, fingerprint the new bytes, clear current readiness and rebind confirmed rule references by unique group path, name and type. For a select rule, require the policy constant still to be offered. Retain a compatible policy across row moves and reread every cell location. An ambiguous, removed or incompatible reference requires reconfirmation. Changed rule text always needs confirmation.

Replay each prior confirmed applicant from scratch under the new workbook, tracking the same rule's applicability. Report separately whether it still violates, now satisfies the applicable rule, no longer matches, became illegal, or could not be replayed. A blank optional/new field may remain blank. Never invent answers for a newly required field or silently reinterpret a removed code. Rerun full verification including reachability on every confirmed rule. Retain historical observations under their original fingerprint.

**Alternatives.** Replaying only known applicants misses regressions. Automatic expression rewriting or patch suggestions would require a repair language, edit safety and independent policy intent beyond the release scope. Matching fields by row number loses identity across inserted rows.

**Consequences.** The author edits an external copy. A row move preserves a compatible rule and changes its reported cell. Replacing `> 18` with `= 18` fixes age 18 and exposes age 19. Replacing it with `>= 18` verifies the bounded rule. Converting age to a select requires fresh confirmation. [Revision tests](../plan/PRD.md)
