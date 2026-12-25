import { useEffect, useRef, useState } from "react";

import { Chem } from "../app/Chem";
import { Link } from "../app/Link";
import { GapBar } from "../charts/GapBar";
import { PlumeHero } from "../charts/PlumeHero";
import { useFindingDetail } from "../data/findings";
import { formatDay, formatTonnes, ratioText } from "../data/format";
import type { Finding } from "../data/types";
import { chapterBody, chapters, type ChapterFacts } from "./chapters";

// The scroll story's text column (M7.4, PLAN.md 9.5): one chapter per screen height, 440 px
// wide at the left over the globe, in the bottom third on a phone. The globe flies when a
// chapter crosses the middle of the screen: the driver here watches the chapters and reports
// the one in the middle, and app/App.tsx hands that to the globe.
//
// Styles are in design/index.css under "The scroll story".

interface Props {
  /** Null until the data is there. */
  facts: ChapterFacts | null;
  /** The first story facility, whose two numbers the fourth chapter shows. Null until loaded. */
  showcase: Finding | null;
  /** The one day the globe holds when motion is reduced, or null while the days play. */
  stillDay: string | null;
  /** Called with the index of the chapter in the middle of the screen when it changes. */
  onChapter: (index: number) => void;
}

/** The number pair of PLAN.md 9.6, in the two voices, for the chapter about the check. */
function NumberPair({ finding }: { finding: Finding }) {
  const { claimed, observed, subject, period, ratio } = finding;
  if (!claimed || !observed) return null;
  return (
    <div className="story-pair" role="group" aria-label={`${subject.display_name ?? subject.name}, ${period.label}`}>
      <p className="story-pair-name">
        {subject.display_name ?? subject.name}, {period.label}
      </p>
      <div className="story-pair-row">
        <div>
          <p className="label">Reported</p>
          <p className="voice-record story-pair-number">{formatTonnes(claimed.value)} t</p>
        </div>
        <div>
          <p className="label">Satellite estimate</p>
          <p className="observed-number story-pair-number">{formatTonnes(observed.value)} t</p>
          <p className="instrument-note">
            {formatTonnes(observed.lo)} to {formatTonnes(observed.hi)}, 95% sampling interval
          </p>
        </div>
      </div>
      {ratio && (
        <>
        <GapBar ratio={ratio} />
        <p className="story-pair-ratio">
          {ratioText(ratio)} once the method&apos;s own error is counted.
        </p>
        </>
      )}
    </div>
  );
}

export function Story({ facts, showcase, stillDay, onChapter }: Props) {
  const column = useRef<HTMLDivElement>(null);
  const detail = useFindingDetail(showcase?.id ?? null);
  const evidence = detail.status === "ready" ? detail.data.evidence : null;
  const [active, setActive] = useState(0);
  const report = useRef(onChapter);
  report.current = onChapter;

  // The page itself does not scroll, this does. With the focus here, so do the keys.
  useEffect(() => column.current?.focus({ preventScroll: true }), []);

  // A chapter becomes the active one when it covers the middle of the screen.
  useEffect(() => {
    const root = column.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-chapter]"));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset.chapter);
          setActive(index);
          report.current(index);
        }
      },
      // A band across the middle of the screen: the chapter crossing it is the one on show.
      { root, rootMargin: "-45% 0px -45% 0px", threshold: 0 },
    );
    for (const item of items) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={column} className="story" data-active={active} tabIndex={0} role="region" aria-label="How it works">
      <ol className="story-column">
        {chapters.map((chapter, i) => (
          <li key={chapter.id} data-chapter={i} className="story-chapter" data-active={i === active}>
            <div className="story-card glass">
              <p className="axis-text story-count">
                {i + 1} of {chapters.length}
                <span className="story-progress" aria-hidden="true">
                  {chapters.map((c, j) => (
                    <span key={c.id} data-on={j <= i} />
                  ))}
                </span>
              </p>
              <h2 className="story-title">{chapter.title}</h2>
              <p className="story-body"><Chem text={chapterBody(chapter, facts)} /></p>
              {chapter.id === "plume" && stillDay && (
                <p className="mt-3 text-[12px] leading-4 text-text-3">
                  The globe holds one day, {formatDay(stillDay)}, picked because its plume is easy to see.
                </p>
              )}
              {/* What the chapter describes, as it came out: every clear day of the year on one picture. */}
              {chapter.id === "plume" && showcase && evidence && (
                <PlumeHero src={evidence.stack_image} stack={evidence.stack} year={showcase.period.label} />
              )}
              {chapter.id === "check" && showcase && <NumberPair finding={showcase} />}
              {i === 0 && (
                <p className="story-next" aria-hidden="true">
                  Scroll on
                  <svg width="14" height="14" viewBox="0 0 14 14">
                    <path d="M2 4.5l5 5 5-5" />
                  </svg>
                </p>
              )}
              {i === chapters.length - 1 && (
                <p className="story-actions">
                  <Link to="module" className="button-primary">
                    Explore the globe
                  </Link>
                  <Link to="method" className="text-button nav-link">
                    Read the method
                  </Link>
                  <Link to="crete" className="text-button nav-link">
                    Read: the plume that disappeared
                  </Link>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="story-hint axis-text" aria-hidden="true" data-shown={active === 0}>
        Scroll
      </p>
    </div>
  );
}
