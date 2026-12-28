# Summer camp registration

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `child_age`, the child's age, a whole number from 5 to 17.
- `camp_type`, one of: `day`, `overnight`.
- `swimming`, one of: `none`, `basic`, `confident`.

## Ask only some applicants

- `guardian_consent`, one of: `yes`, `no`. The parent's consent.
- `kayaking`, one of: `yes`, `no`. Whether the child wants to join kayaking.

## Rules

1. Consent is asked for every overnight camper.
2. Consent is also asked for day campers under 10.
3. Consent is not asked for day campers aged 10 or older.
4. Kayaking is offered to confident swimmers aged 12 or older.
5. Kayaking is never offered to a child under 12.
6. Kayaking is never offered to a child who is not a confident swimmer.
