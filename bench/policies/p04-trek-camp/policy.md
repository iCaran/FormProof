# Trekking camp registration

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `age`, the participant's age, a whole number from 12 to 70.
- `trek`, one of: `easy`, `moderate`, `hard`.
- `treks_done`, number of earlier treks, a whole number from 0 to 50.

## Ask only some applicants

- `medical_section`, a section containing `doctor_clearance`, one of: `yes`, `no`.
- `guide_request`, one of: `yes`, `no`. Whether they want a guide.

## Rules

1. Anyone over 55 is asked about doctor's clearance, in the medical section.
2. Anyone who picks the hard trek is asked too, whatever their age.
3. People aged 55 or younger on the easy or moderate trek do not see the medical section.
4. Hard-trek participants with fewer than two earlier treks are asked whether they want a guide.
5. Anyone with two or more earlier treks is not asked about a guide.
6. Easy-trek and moderate-trek participants are not asked about a guide.
