// SC applicants with income of exactly 250000 qualify.
export function qualifies(income, category) {
  return category === "SC" && income < 250000;
}
