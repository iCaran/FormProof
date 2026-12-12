# FormProof user research

## Method

Recruit 3–5 people who have recently built or reviewed a form with skip logic, where earlier answers determine which questions appear. Seek a mix of researchers, NGO data staff, student researchers, and club organisers where feasible. Use the same script and sample scenario in each individual 15-minute session. Ask about past work before showing the prototype.

| Time | Activity |
| --- | --- |
| 0–2 min | Read the consent note and get verbal agreement. |
| 2–9 min | Ask the six interview questions. |
| 9–14 min | Run the think-aloud task. |
| 14–15 min | Thank the participant and check any uncertainty in the notes. |

**n = 0** sessions represented in the notes available for this report. Target n = 3–5. Update the count from the anonymised notes supplied after the sessions.

### Consent note to read aloud

> We’re studying how people build and check forms. This session takes about 15 minutes. Taking part is voluntary. You can skip any question or stop at any time. The session won’t be recorded, and we won’t store personal data. We’ll take anonymous notes and report what we learn in aggregate, using paraphrases. Please leave out names, organisation or project details, and real respondent answers. Is it OK to go ahead and take anonymous notes?

Continue only after verbal agreement. Keep notes free of names, contact details, organisation or project names, form titles, exact dates, respondent data, and combinations of details that could identify someone. Use the supplied sample scenario for the task.

### Six interview questions

1. Think of the most recent form with skip logic you built or reviewed. What were you responsible for on that form?
2. When you last tested that form before it went live or was handed off, what did you actually do to check which questions appeared?
3. How did you choose the answers and paths to try on that occasion?
4. What was the most recent time a question appeared when it should have been skipped, or was skipped when it should have appeared? If there was no known error, use the last time you were unsure whether a path worked.
5. What did that incident cost in practice? Probe for time spent, rework, delay, or affected submissions, and record any figures as estimates when appropriate.
6. What did you do afterward to check the problem was resolved? If nobody changed the form, ask what happened to the issue after it was found.

### Prototype think-aloud task

**Read aloud:** “This sample registration form should show a follow-up question to anyone aged 18 or older. Use FormProof to decide whether this form follows that rule. If you find a problem, show how you’d check what happened and how you’d confirm a correction. As you work, say what you’re looking for, what you expect to happen, and what you think each result means.”

**Moderator setup:** Use a sample form with an integer age field, one follow-up question, and a condition that shows it only for ages over 18. Age 18 is the failing case. If the prototype supports editing or loading a revised version, have a copy that shows the question for ages 18 and above. Keep the failing answer and correction out of the task prompt. Use the same prototype version and sample across sessions where possible. Record which steps the version makes available.

**Observe:** Note how the participant starts, how they interpret the result, whether they can identify the failing answer and explain what should have happened, and what evidence they look for after a correction. Allow pauses and use neutral prompts such as “Tell me what you’re thinking now.” Record where the participant needed help and which steps were unavailable.

### Notes and synthesis

Keep per-session notes outside the repo. Use a temporary session label with no identity lookup. Capture the testing steps and tools, how paths were chosen, the incident or uncertainty, who or what was affected in broad terms, the cost and units if available, what happened afterward, and the prototype actions and interpretation. Omit identifying detail before sharing the notes. Save only aggregate findings and non-identifying paraphrases in this report.

Count each participant once per pain, even if it came up several times. Rank the five most common pains by participant count and use reported impact to break ties where the notes support it. Report fewer than five if the notes support fewer. For each pain, record `participants / n`, a non-identifying paraphrase, and the pillar it supports or demotes with a short rationale. Flag missing observations and conflicting evidence where they affect interpretation. Use past behaviour to establish pains and prototype observations to inform the workflow decisions.

Use the three capabilities in the repo overview as working pillar labels: **Find counterexamples**, **Replay failures**, and **Verify repairs**. A pain supports a pillar when it shows an unmet need that the capability addresses. Evidence can demote a pillar when participants already handle that step effectively or repeatedly show that a different step matters more. Silence alone leaves the priority open. Write the concrete change in priority or scope, with the evidence behind it, under **Decisions this changed**.

## Findings

Pending anonymised session notes.

## Decisions this changed

- Pending synthesis of the session evidence.
