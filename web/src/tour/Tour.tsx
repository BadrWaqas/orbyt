import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { Chem } from "../app/Chem";
import { currentRoute, hrefFor } from "../app/route";
import { markTarget } from "./target";
import { tourSteps, type TourSite } from "./steps";
import { tour, useTourStep } from "./tour";
import "./tour.css";

// The guided tour: a small card over the real site. Each step opens a real view and marks the part
// it talks about. Nothing is locked: the page behind stays usable, and going elsewhere ends it.

/** The one way in. Its place is held while the findings load, so nothing moves when it appears. */
export function TourStart({ ready, onStart }: { ready: boolean; onStart: () => void }) {
  return (
    <button type="button" className="tour-start" data-ready={ready} disabled={!ready} onClick={onStart}>
      Take the one-minute tour
    </button>
  );
}

const FOCUS_WAIT_MS = 3000;

/** Hand the keyboard to the first of these that is there, waiting for a page still loading. */
function focusFirst(...selectors: string[]) {
  const started = performance.now();
  const attempt = () => {
    // The visitor got there first.
    if (document.activeElement && document.activeElement !== document.body) return;
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el || el.closest("[inert]")) continue;
      if (el.tabIndex < 0) el.tabIndex = -1;
      el.focus({ preventScroll: true });
      if (document.activeElement === el) return;
    }
    if (performance.now() - started < FOCUS_WAIT_MS) window.setTimeout(attempt, 60);
  };
  window.setTimeout(attempt);
}

export function Tour({ site, live }: { site: TourSite | null; live: boolean }) {
  const step = useTourStep();
  const running = step !== null && site !== null;

  // However it ends, by the button, by Escape or by Back, the card takes the focus with it. The
  // view that is left gets it: the panel, the page's title, or the button that started the tour.
  const ran = useRef(false);
  useEffect(() => {
    if (running) ran.current = true;
    else if (ran.current) {
      ran.current = false;
      // At home only the button will do, and it is a moment before the home screen is back.
      if (currentRoute().view === "home") focusFirst(".tour-start");
      else focusFirst('.facility-panel[data-state="open"]', ".page h1", ".maplibregl-canvas");
    }
  }, [running]);

  return running ? <Card site={site} live={live} index={step} /> : null;
}

function Card({ site, live, index }: { site: TourSite; live: boolean; index: number }) {
  const card = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const steps = tourSteps(site, live);
  const { title: heading, body, target } = steps[index];
  const last = index === steps.length - 1;
  const show = (to: number) => tour.show(to, steps[to].href);
  const end = useCallback((href?: string) => tour.end(href), []);
  // The page is already here. With a mouse the cursor goes to its field, as on the search page. On
  // a phone that would throw the keyboard up over it.
  const lookNear = () => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      document.querySelector<HTMLElement>(".near-search input")?.focus();
    }
    end();
  };

  // The panel on a phone leaves room for the card, whose height depends on its words.
  useLayoutEffect(() => {
    const el = card.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const write = () => main.style.setProperty("--tour-h", `${el.offsetHeight}px`);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(el);
    return () => {
      observer.disconnect();
      main.style.removeProperty("--tour-h");
    };
  }, []);

  useEffect(() => (target && card.current ? markTarget(target, card.current) : undefined), [target]);

  // The focus stays on Next while it is there. On the last step it is gone, and the title takes
  // the focus instead of an action, so a second press of Enter cannot choose one by accident.
  useEffect(() => {
    if (card.current?.contains(document.activeElement)) return;
    (next.current ?? title.current)?.focus({ preventScroll: true });
  }, [index]);

  // Escape closes the tour and only the tour, before the panel under it hears the key. In a
  // search field or an open menu the key keeps its own meaning.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target instanceof Element && e.target.closest("input, .site-nav"))) return;
      e.stopImmediatePropagation();
      end();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [end]);

  return (
    <section
      ref={card}
      className="tour glass"
      role="dialog"
      aria-modal="false"
      aria-label="Guided tour"
      aria-describedby="tour-text"
    >
      <div className="tour-head">
        <p className="tour-count">
          Step {index + 1} of {steps.length}
        </p>
        <button type="button" className="icon-button" aria-label="Close the tour" onClick={() => end()}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div id="tour-text" className="tour-text" aria-live="polite" aria-atomic="true">
        <h2 ref={title} tabIndex={-1} className="tour-title">
          {heading}
        </h2>
        <p>
          <Chem text={body} />
        </p>
      </div>
      <div className="tour-actions" data-last={last}>
        {index > 0 && (
          <button key="back" type="button" className="text-button tour-back" onClick={() => show(index - 1)}>
            Back
          </button>
        )}
        {last ? (
          <>
            <button key="check" type="button" className="button-secondary" onClick={() => end(hrefFor("check"))}>
              Check a company
            </button>
            <button key="near" type="button" className="button-primary" onClick={lookNear}>
              Look near a town
            </button>
          </>
        ) : (
          <button key="next" ref={next} type="button" className="button-primary" onClick={() => show(index + 1)}>
            Next
          </button>
        )}
      </div>
    </section>
  );
}
