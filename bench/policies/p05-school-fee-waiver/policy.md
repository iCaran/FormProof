# School fee waiver

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `household_income`, yearly household income in rupees, a whole number from 0 to 2000000.
- `siblings_enrolled`, other children of the household at this school, a whole number from 0 to 8.
- `grade`, school grade, a whole number from 1 to 12.

## Ask only some applicants

- `income_section`, a section containing `income_proof` (one of: `yes`, `no`) and `textbook_waiver` (one of: `yes`, `no`).
- `sibling_section`, a section containing `sibling_grade`, a whole number from 1 to 12.

## Rules

1. Households earning less than ₹1,80,000 a year are asked for proof of income, in the income section.
2. Households earning ₹1,80,000 or more do not see the income section.
3. In households earning less than ₹1,80,000, students in grade 9 or higher are also asked about the textbook waiver, in the same section.
4. Students in grade 8 or lower are never asked about the textbook waiver.
5. Households with two or more other children at the school are asked for a sibling's grade, in the sibling section.
6. Households with one other child at the school, or none, do not see the sibling section.
