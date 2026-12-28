# Merit-cum-means scholarship

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `course_level`, one of: `ug`, `pg`, `phd`.
- `family_income`, family income in whole rupees, a whole number from 0 to 5000000.
- `marks_percent`, marks as a whole percentage, a whole number from 0 to 100.

## Ask only some applicants

- `income_certificate`, one of: `yes`, `no`. Whether they have an income certificate.
- `merit_section`, a section containing `class_rank`, a whole number from 1 to 500.

## Rules

1. Applicants with a family income of ₹2,50,000 or less are asked whether they have an income certificate.
2. Applicants with a family income above ₹2,50,000 are not asked that.
3. Undergraduates who scored 85 percent or more are asked for their class rank, in the merit section.
4. Postgraduates who scored 85 percent or more are asked for it too.
5. Nobody who scored below 85 percent sees the merit section.
6. PhD applicants never see the merit section.
