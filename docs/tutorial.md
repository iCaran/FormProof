# Check the scholarship form in 10 minutes

Open the [live FormProof app](https://icaran.github.io/FormProof/). The built-in scholarship workbook gives you a case to investigate and a copy you can repair in the browser.

## 1. Load the form (1 minute)

Click **Run scholarship demo**. FormProof opens `Scholarship.xlsx` and checks the prefilled policy. It asks whether applicants aged 18 or older see **Scholarship follow-up**. The workbook accepts ages 17 through 19.

## 2. Read the counterexample (3 minutes)

In **Findings**, look for **Counterexample**, `age = 18`, and **Expected visible · observed hidden**. The applicant meets the policy's age condition, and the follow-up is hidden.

Click **Open replay →**, then **Fill next answer**. Under **Why**, find `${age} > 18 → false` at `survey!D3`. This is the `relevant` cell for the follow-up. Age 18 fails the strict greater-than comparison. The replay also shows which evaluator confirmed the finding.

## 3. Apply the repair (3 minutes)

1. In the replay dialog click **View repair**. Check the proposed edit to `survey!D3`. The new expression is `${age} >= 18`.
2. Click **Apply to demo copy & re-verify**. Look for **Re-verification Verified** and **The previous applicant now meets the policy.** The first reports the rerun of the original rule on the revised workbook. The second describes the age-18 replay.
3. Click **Close** to return to the revised workbook. Use **Download revised copy** in the repair dialog if you want to keep the XLSX. The browser session clears on refresh.

## 4. Write a rule (3 minutes)

The first policy covers ages 18 and up. Add the other direction by checking that the follow-up stays hidden below 18. Replace the text in **Visibility policy** with this rule.

```text
When age < 18 then followup must be hidden
```

Click **Confirm & check**. **Findings** should show **Verified** for the revised workbook. Here, age 17 is the only matching age. The rule checks whether `followup` is hidden for that applicant.

For your own rule, use the field names from **Form outline**, a comparison with an integer or offered choice code, and the expected visibility. Each result applies to the rule you confirmed and the revision you checked. The app handles a subset of XLSForm and may stop with **Inconclusive** or **Unsupported**. [What verdicts mean](plan/SEMANTICS.md) · [Supported syntax](plan/SUPPORTED_SYNTAX.md)
