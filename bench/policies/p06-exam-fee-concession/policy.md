# Exam fee concession

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `candidate_type`, one of: `regular`, `repeat`, `private`.
- `attempts`, number of this attempt, counting this one, a whole number from 1 to 6.
- `family_income`, yearly family income in rupees, a whole number from 0 to 3000000.

## Ask only some applicants

- `concession_section`, a section containing `concession_reason`, one of: `income`, `other`.
- `late_undertaking`, one of: `yes`, `no`.

## Rules

1. Regular candidates with a family income of at most ₹3,00,000 are asked why they need a concession, in the concession section.
2. Repeat and private candidates never see the concession section.
3. Nobody with a family income over ₹3,00,000 sees the concession section.
4. Repeat candidates on their third or later attempt are asked to sign a late undertaking.
5. Nobody on a first or second attempt is asked to sign it.
6. Regular and private candidates are never asked to sign it.
