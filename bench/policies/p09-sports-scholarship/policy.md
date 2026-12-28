# Sports scholarship

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `sport_level`, one of: `school`, `district`, `state`, `national`.
- `age`, the player's age, a whole number from 14 to 30.
- `training_hours`, training hours per week, a whole number from 0 to 60.

## Ask only some applicants

- `athlete_section`, a section containing `coach_letter` (one of: `yes`, `no`) and `travel_grant` (one of: `yes`, `no`).

## Rules

1. State- and national-level players aged 25 or younger are asked whether they have a coach's letter, in the athlete section.
2. School- and district-level players never see the athlete section.
3. Players older than 25 never see the athlete section.
4. National-level players aged 25 or younger who train more than 20 hours a week are also asked about a travel grant.
5. Players who train 20 hours a week or less are not asked about the travel grant.
6. State-level players are not asked about the travel grant.
