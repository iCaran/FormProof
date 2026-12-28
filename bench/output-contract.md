# Output contract (append to every policy)

Return an XLSForm for the policy as three CSV files: survey.csv, choices.csv and settings.csv.

- survey.csv columns: type,name,label,relevant,required,constraint
- choices.csv columns: list_name,name,label
- settings.csv columns: form_title,form_id
- Types allowed: integer, select_one LIST, begin group, end group.
- Use the policy's question names, section names and choice codes exactly. Add no other questions, rows or columns.
- Put the questions asked of every applicant first, outside any section, with required = yes.
- Give every whole-number question a constraint for its range, for example: . >= 1 and . <= 5
