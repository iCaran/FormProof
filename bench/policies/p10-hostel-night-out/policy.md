# Hostel night-out register

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `residence`, one of: `hostel`, `day_scholar`.
- `age`, the student's age, a whole number from 17 to 30.
- `nights_out`, planned nights out per month, a whole number from 0 to 15.

## Ask only some applicants

- `local_guardian`, one of: `yes`, `no`. Whether they have a local guardian.
- `night_out_section`, a section containing `destination`, one of: `home`, `relative`, `other`.

## Rules

1. Hostel residents under 18 are asked whether they have a local guardian.
2. Nobody aged 18 or older is asked about a local guardian.
3. Day scholars are never asked about a local guardian.
4. Hostel residents who plan more than four nights out a month are asked where they go, in the night-out section.
5. Nobody planning four or fewer nights out a month sees the night-out section.
6. Day scholars never see the night-out section.
