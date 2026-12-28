# Library book renewal

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `overdue_books`, number of overdue books, a whole number from 0 to 20.
- `fines_due`, unpaid fines in rupees, a whole number from 0 to 10000.
- `membership`, one of: `basic`, `premium`.

## Ask only some applicants

- `renewal_request`, one of: `yes`, `no`. Whether they want to renew their loans.

## Rules

1. Members with no overdue books and fines of ₹500 or less are offered a renewal.
2. A premium member with exactly one overdue book is still offered a renewal if they owe ₹500 or less.
3. A basic member with any overdue book is not offered a renewal.
4. Nobody with two or more overdue books is offered a renewal.
5. Nobody who owes more than ₹500 is offered a renewal.
