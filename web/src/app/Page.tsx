import { lazy, Suspense, useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { FindingsState } from "../data/findings";
import { Leaderboard } from "../panels/Leaderboard";
import { CorrectionsBody } from "./CorrectionsBody";
import { STANDING_LINE } from "./credits";
import { DataBody } from "./DataBody";
import { MethodBody } from "./MethodBody";
import { touring } from "../tour/tour";
import { Link } from "./Link";
import type { PageView, View } from "./route";
import { SiteFooter } from "./SiteFooter";
import { ValidationBody } from "./ValidationBody";

const NearBody = lazy(() => import("../near/NearBody").then((m) => ({ default: m.NearBody })));

// The pages behind the quiet links of the home screen. They are placeholders for now: each says
// what the page will hold and nothing more (AGENTS.md rule 6, no invented numbers). The full
// pages are milestones of their own in PLAN.md section 6: M6.4, M6.7 and M8.3.

export const PAGE_TITLES: Record<PageView, string> = {
  check: "Check a company",
  site: "Site",
  leaderboard: "Results",
  method: "Method",
  validation: "Validation",
  data: "Data",
  about: "About",
  corrections: "Corrections",
  near: "What's near me",
  crete: "The plume that disappeared",
};

/** Where each page leads next: from reading about the checks to looking one up. */
const NEXT: Record<Exclude<PageView, "check" | "site" | "crete">, { to: View; name: string }> = {
  near: { to: "check", name: "Check a company" },
  leaderboard: { to: "check", name: "Check a company" },
  method: { to: "leaderboard", name: "See the results" },
  validation: { to: "leaderboard", name: "See the results" },
  data: { to: "module", name: "Explore the globe" },
  about: { to: "leaderboard", name: "See the results" },
  corrections: { to: "check", name: "Check a company" },
};

/** The check and site pages and the Crete story lay themselves out, in check/ and crete/. */
type BodyView = Exclude<PageView, "check" | "site" | "crete">;

const BODIES: Record<Exclude<BodyView, "leaderboard">, ReactNode> = {
  method: <MethodBody />,
  validation: <ValidationBody />,
  data: <DataBody />,
  about: (
    <>
      <p>
        Large industrial sites in Europe report how much they pollute. Orbyt Earth puts those reports next
        to estimates made from satellite data, and shows its working.
      </p>
      <h2>What you can do here</h2>
      <ul>
        <li>
          <Link to="check" className="page-link">Look up a company or site</Link> and see the
          NO<sub>x</sub> and CO<sub>2</sub> it reported, year by year.
        </li>
        <li>
          <Link to="near" className="page-link">Find the large sites near a town</Link>.
        </li>
        <li>
          <Link to="leaderboard" className="page-link">Read the satellite checks</Link>, including the ones
          that came out inconclusive.
        </li>
      </ul>
      <p>
        Only the largest sites that stand on their own can be checked by satellite, so most have their
        reported figures alone. {STANDING_LINE}
      </p>
      <h2>How it was built</h2>
      <p>
        A Python pipeline reads the European register, Sentinel-5P satellite images and wind data. It fits a
        curve to each site&apos;s plume to estimate its NO<sub>x</sub>. The same method was{" "}
        <Link to="validation" className="page-link">tested at US power plants</Link> that measure
        their stacks every hour. This site is React and MapLibre, with no server behind it.
      </p>
      <h2>Who built it</h2>
      <p>Built by Badr Waqas, Data Science student at National College of Ireland.</p>
      <ul className="page-links">
        <li>
          Code:{" "}
          <a className="page-link" href="https://github.com/BadrWaqas/orbyt" target="_blank" rel="noopener noreferrer">
            github.com/BadrWaqas/orbyt
          </a>
        </li>
        <li>
          GitHub:{" "}
          <a className="page-link" href="https://github.com/BadrWaqas" target="_blank" rel="noopener noreferrer">
            github.com/BadrWaqas
          </a>
        </li>
        <li>
          LinkedIn:{" "}
          <a className="page-link" href="https://www.linkedin.com/in/badrw" target="_blank" rel="noopener noreferrer">
            linkedin.com/in/badrw
          </a>
        </li>
      </ul>
    </>
  ),
  corrections: <CorrectionsBody />,
  near: (
    <Suspense fallback={null}>
      <NearBody />
    </Suspense>
  ),
};

export function Page({ view, findings }: { view: BodyView; findings: FindingsState }) {
  // Keyboard and screen reader users land on the new page's title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!touring()) title.current?.focus({ preventScroll: true });
  }, [view]);

  return (
    <article className="page" data-page={view} key={view}>
      <div className={`page-column${["leaderboard", "method", "near", "validation"].includes(view) ? " page-column-wide" : ""}`}>
        <h1 ref={title} tabIndex={-1} className="page-title">
          {PAGE_TITLES[view]}
        </h1>
        <div className={view === "near" ? "page-body near-page" : "page-body"}>
          {view === "leaderboard" ? <Leaderboard findings={findings} /> : BODIES[view]}
        </div>
        <p className="mt-8 flex flex-wrap items-center gap-2">
          <Link to={NEXT[view].to} className="button-secondary">
            {NEXT[view].name}
          </Link>
          <Link to="home" className="text-button nav-link">
            Back to the start
          </Link>
        </p>
        <SiteFooter />
      </div>
    </article>
  );
}
