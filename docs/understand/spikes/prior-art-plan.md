# Measure XLSForm prior art and replay an answer in ODK

This ExecPlan follows `.agent/PLANS.md`. The report is `docs/understand/prior-art-coverage.md`. Commands run from the repository root. All temporary downloads, XLSForms and XML go under `node_modules/u5b`.

## Purpose / Big Picture

Readers should be able to reproduce any two coverage rows and see what the existing tools report on an XLSForm that converts successfully but contains a logic defect. They should also be able to see ODK Web Forms react to the hand-written T01 answer.

## Progress

- [x] (2026-12-12 04:44Z) Pinned the local comparators and generated two synthetic fixtures per defect class.
- [x] (2026-12-12 04:47Z) Confirmed T01 relevance in the ODK Web Forms engine and ran FormPath's applicable public examples.
- [x] (2026-12-12 04:57Z) Ran the full baseline and reproduced the diagnostics for T01 and U02.
- [x] (2026-12-12 04:47Z) Ran the full repository gate and generated the U5b receipt.

## Surprises & Discoveries

XFormTest 0.3.2 depends on an internal Nashorn class missing from Java 25. Its relevance assertion can print an error on stderr and still exit zero. The ODK engine stores an XLSForm integer as a JavaScript bigint. Enketo Validate’s old DOM selector syntax works with the nwsapi version in its upstream Yarn lock. Its Puppeteer shutdown printed Windows process cleanup errors even after successful validation.

## Decision Log

Use synthetically authored XLSForms to keep the known defect and policy explicit. Give only the scenario runner the hand-authored answers and assertions. Use FormPath's own examples for closely related defects because its analyzer lists SurveyJS, REDCap and FHIR inputs.

## Outcomes & Retrospective

The native engine marked the T01 follow-up irrelevant at 18 and relevant at 19. rxeval diagnosed the broken path in U02. The four other local automatic checks reported none of the planted defects, and all ten authored XFormTest scenarios failed as expected. The report records how both review rows reproduced and which FormPath examples apply.

## Context and Orientation

`prior-art.py` contains the fixture definitions and invokes the local converters and checkers. Its `--convert-only` mode produces an ordinary XForm for `prior-art-engine.mjs`, the Node replay. `prior-art-formpath.mjs` drives the public analyzer with its own examples. `setup-prior-art.ps1` installs the versioned tools.

## Plan of Work

Run the converters and checkers on all ten cases and compare their raw diagnostics with the defined defects. Then run the ODK answer and its age-19 control. Rerun two rows by ID and review that they report the same findings. Finish by running the repository gate.

## Concrete Steps and Validation

    pwsh -NoProfile -File docs/understand/spikes/setup-prior-art.ps1
    python docs/understand/spikes/prior-art.py
    python docs/understand/spikes/prior-art.py T01 U02
    node docs/understand/spikes/prior-art-engine.mjs
    node docs/understand/spikes/prior-art-formpath.mjs
    npm run gate -- --task U5b

Expect one JSON object per requested case, a hidden follow-up for age 18 with a visible control at 19, and a summary ending in `PASS evidence/receipts/U5b.json`. The report gives the prerequisites and environment variables. Recover from interrupted setup using the same script and rerun the selected cases.
