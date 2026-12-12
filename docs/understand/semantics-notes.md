# FormProof semantics notes

## Relevance on questions and groups

A question is effectively relevant when its own `relevant` expression and the `relevant` expressions of all enclosing groups are true. A blank `relevant` cell adds no condition. A false outer group makes all its descendants non-relevant, even when an inner group or question has a true condition. [ODK Form Logic](https://docs.getodk.org/form-logic/#conditionally-showing-questions) · [XForms relevance inheritance](https://www.w3.org/TR/xforms11/#model-prop-relevant)

**Worked example.** The XLSForm docs put `${age} <= 5` on the `begin group` row for `child`. Both `muac` and `mrdt` have blank `relevant` cells. At age `5`, both questions are shown. At age `6`, both are skipped. [XLSForm Docs, Skipping](https://xlsform.org/en/#skipping)

## In my own words
