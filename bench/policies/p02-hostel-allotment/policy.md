# Hostel allotment

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `year_of_study`, year of study, a whole number from 1 to 5.
- `distance_km`, distance from home in km, a whole number from 0 to 3000.
- `room_preference`, one of: `single`, `shared`.

## Ask only some applicants

- `single_room_fee_ok`, one of: `yes`, `no`. Whether they accept the single-room fee.
- `priority_request`, one of: `yes`, `no`. Whether they want priority allotment.

## Rules

1. Students who prefer a single room are asked to accept the extra fee.
2. Students who prefer a shared room are not asked about the fee.
3. First- and second-year students whose home is more than 50 km away are asked whether they want priority allotment.
4. Students whose home is 50 km away or closer are not asked about priority.
5. Students in their third year or later are not asked about priority.
