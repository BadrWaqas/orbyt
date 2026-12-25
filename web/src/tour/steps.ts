import { hrefFor } from "../app/route";
import { countryName, formatOneDecimal, formatRatio, formatTonnes } from "../data/format";
import type { Finding, Observed, Claimed, Ratio, Verdict } from "../data/types";
import { VERDICT_LABEL } from "../panels/VerdictBlock";

// The words of the tour, with the figures of the site it visits. Every number comes from the
// published findings, so the tour can never disagree with the panel beside it. PLAN.md 7.2 binds
// this text: two facts and a caveat, the interval wherever the estimate appears, fixed labels.

/** A finding the tour can explain: both numbers, and a verdict that rests on them. */
export type TourSite = Finding & { claimed: Claimed; observed: Observed; ratio: Ratio; verdict: Verdict };

export function tourSite(finding: Finding | null | undefined): TourSite | null {
  if (!finding?.claimed || !finding.observed || !finding.ratio) return null;
  const compared = finding.verdict === "consistent" || finding.verdict === "higher" || finding.verdict === "lower";
  return compared ? (finding as TourSite) : null;
}

export interface TourStep {
  title: string;
  body: string;
  /** Where the step takes place. */
  href: string;
  /** The part of the real page it talks about, as a selector. None: the globe. */
  target: string | null;
}

const VERDICT_TEXT: Partial<Record<Verdict, string>> = {
  higher: "Even its low end is well above the reported figure, in two separate periods.",
  lower: "Even its high end is well below the reported figure, in two separate periods.",
};

/** `live` is false when the globe could not start and its poster stands in. */
export function tourSteps(site: TourSite, live: boolean): TourStep[] {
  const { subject, period, claimed, observed, ratio, verdict } = site;
  const name = subject.display_name ?? subject.name;
  const place = `${name}, ${countryName(subject.country)}`;
  const facility = hrefFor("module", subject.id);
  const days = observed.n_days === undefined ? "clear days" : `${observed.n_days} clear days`;
  const inRange = ratio.lo <= 1 && ratio.hi >= 1;
  const why =
    VERDICT_TEXT[verdict] ??
    (inRange
      ? "The range takes in the reported figure, so no gap is shown. That does not prove the figure right."
      : "The range comes too close to the reported figure to show a gap. That does not prove the figure right.");
  return [
    {
      title: "Start with one real site",
      body: live
        ? `${place}. The glow is NO2, a gas made by burning fuel, as a satellite saw it here in ${period.label}. The pictures step through the clear days.`
        : `${place}. The live globe is not running here, so the framed picture stands in. It shows NO2, a gas made by burning fuel, averaged over ${days} in ${period.label}.`,
      href: facility,
      target: live ? null : ".plume-hero",
    },
    {
      title: "Two numbers, side by side",
      body: `On the left, what was reported to the EU register for ${period.label}: ${formatTonnes(claimed.value)} tonnes of NOx. On the right, our satellite-based estimate: ${formatTonnes(observed.value)} tonnes (${formatTonnes(observed.lo)} to ${formatTonnes(observed.hi)}).`,
      href: facility,
      target: ".facility-panel .pair",
    },
    {
      title: "How sure the estimate is",
      body: `Days differ, and the method has its own error. Counting both, the estimate is ${formatRatio(ratio.value)} reported, and the 95% interval runs from ${formatOneDecimal(ratio.lo)} to ${formatOneDecimal(ratio.hi)}. That is the line across this bar.`,
      href: facility,
      target: ".facility-panel .gap-bar",
    },
    {
      title: "What the verdict means",
      body: `\u201c${VERDICT_LABEL[verdict]}\u201d compares that whole line with the reported figure, not just the dot. ${why} It is never a finding of non-compliance.`,
      href: facility,
      target: ".facility-panel .verdict-line",
    },
    {
      title: "Search for a company",
      body: "Type a company, site, city or country. Here is the same site, found by its name. Most sites are too small for a satellite check, but each has a page with what it reported.",
      href: `${hrefFor("check")}?${new URLSearchParams({ q: name })}`,
      target: ".check-form",
    },
    {
      title: "Look near a town",
      body: "Type a town to list the large sites around it and what each one reported. That is the whole tour. Pick one to try yourself.",
      href: hrefFor("near"),
      target: ".near-ask",
    },
  ];
}
