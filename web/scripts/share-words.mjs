// The text under a shared facility link: title, description and the picture's alternative text.
// Used by make-share-pages.mjs, apart from it so tests/share-words.test.mjs can read every one.
// PLAN.md 7.2 binds it: two facts and a caveat, the interval wherever the estimate is, and the
// fixed verdict labels.

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const tonnes = (n) => whole.format(n);
const country = (iso2) => {
  try {
    return regions.of(iso2) ?? iso2;
  } catch {
    return iso2;
  }
};

// PLAN.md 7.2: the verdict words are fixed. Keep in step with VERDICT_LABEL in VerdictBlock.tsx.
export const VERDICT = {
  higher: "Higher than reported",
  consistent: "Consistent with reported",
  lower: "Lower than reported",
  inconclusive: "Inconclusive",
  unpaired: "Nothing to compare",
};

/** The wording of one finding, in the same two-facts-and-a-caveat voice as the panel. */
export function shareWords(f) {
  const { subject, period, claimed, observed, verdict } = f;
  const name = subject.display_name ?? subject.name;
  const us = f.validation_site === true;
  const record = us ? "Stack monitors" : "Reported";
  const several = claimed?.n_facilities > 1 ? ` by ${claimed.n_facilities} neighbouring sites together` : "";
  const parts = [];
  // The register's own name, where the title is a short one (rule 5).
  if (subject.display_name && !us) parts.push(`${subject.name}.`);
  if (claimed) {
    parts.push(`${record} for ${period.label}${several}: ${tonnes(claimed.value)} t of NOx (${claimed.source}).`);
  }
  let estimate = "no satellite estimate";
  if (observed) {
    const interval = `95% sampling interval ${tonnes(observed.lo)} to ${tonnes(observed.hi)}`;
    const days = observed.n_days ? `, from ${observed.n_days} clear days` : "";
    estimate = `satellite-based estimate ${tonnes(observed.value)} t, ${interval}`;
    parts.push(`Satellite-based estimate: ${tonnes(observed.value)} t, ${interval}${days}.`);
    if (us) parts.push("A test site for the method.");
    else if (verdict) parts.push(`${VERDICT[verdict]}.`);
    parts.push("An estimate, not a finding of non-compliance.");
  } else if (verdict === "inconclusive") {
    estimate = "satellite check inconclusive";
    parts.push("Satellite check: Inconclusive, because a quality check failed. No estimate is shown.");
  } else {
    parts.push("No satellite estimate.");
  }
  return {
    title: `${name}, ${country(subject.country)}`,
    description: parts.join(" "),
    alt: claimed
      ? `Share card for ${name}: ${record.toLowerCase()} ${tonnes(claimed.value)} t, ${estimate}.`
      : `Share card for ${name}.`,
  };
}
