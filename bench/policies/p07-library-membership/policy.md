# Library membership

This is a fictional policy. Build one form that follows it.

## Ask every applicant (required)

- `age`, the applicant's age, a whole number from 3 to 100.
- `wants_ebooks`, one of: `yes`, `no`.

## Ask only some applicants

- `guardian_section`, a section containing `guardian_consent`, one of: `yes`, `no`.
- `ereader_type`, one of: `kindle`, `kobo`, `other`.

## Rules

1. Applicants younger than 14 need a guardian's consent, asked in the guardian section.
2. Applicants aged 14 or older do not see the guardian section.
3. Applicants aged 14 or older who want e-books are asked which e-reader they use.
4. Applicants who do not want e-books are not asked about an e-reader.
5. Applicants under 14 are not asked about an e-reader, even if they want e-books.
