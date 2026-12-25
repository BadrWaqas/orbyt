import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, CSSProperties, UIEvent } from "react";

import { clearDayIndex } from "../data/clearDays";
import { useFindingDetail, useFindings } from "../data/findings";
import type { PageEarthProps } from "../earth/PageEarth";
import { Stars } from "../globe/Stars";
import { Legend } from "../modules/pollution-hunter/Legend";
import { plumeClock, plumeFrames } from "../modules/pollution-hunter/plumeClock";
import type { SitePlumeSpec } from "../modules/pollution-hunter/sitePlume";
import { timeClock } from "../modules/pollution-hunter/timeClock";
import { FacilityPicker } from "../panels/FacilityPicker";
import { FacilityPanel } from "../panels/FacilityPanel";
import { TimeRail, useNo2Layers } from "../panels/TimeRail";
import { Boundary } from "./Boundary";
import { focusGlobe } from "./focus";
import { EarthLimb, EarthPoster, Home, OrbitRing } from "./Home";
import { homeLayout, posterLayout, STORY_FLIGHT_MS, STORY_PANEL_LEAD_MS } from "./layout";
import { Link } from "./Link";
import { useMonthLink } from "./monthLink";
import { GlobeNotice, type GlobeFailure } from "./GlobeNotice";
import { Page, PAGE_TITLES } from "./Page";
import { SiteNav } from "./SiteNav";
import { linkedMonth, navigate, selectFacility, useRoute, type PageView, type View } from "./route";
import type { ChapterView } from "../globe/Globe";
import { chapters, type ChapterFacts } from "../story/chapters";
import { Story } from "../story/Story";
import { tourSite } from "../tour/steps";
import { Tour } from "../tour/Tour";
import { tour, useTourStep } from "../tour/tour";

// MapLibre is the heaviest dependency. Loading it as its own chunk lets the text paint first.
const Globe = lazy(() =>
  import("../globe/Globe").then(
    (m) => ({ default: m.Globe }),
    () => {
      throw new GlobeNotLoaded();
    },
  ),
);
/** The map's code did not arrive. Any other error from the globe means it could not run. */
class GlobeNotLoaded extends Error {}

/** A page whose code did not arrive. */
function PageNotLoaded() {
  return (
    <p className="globe-notice" role="status">
      This page did not load.{" "}
      <button type="button" onClick={() => window.location.reload()}>
        Reload the page
      </button>
    </p>
  );
}

/** The Earth's code did not arrive. The pages read as well on black. */
function NoEarth({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}

/** The Earth beside the pages. Its code comes with the first page that needs it. */
const PageEarth = lazy<ComponentType<PageEarthProps>>(() =>
  import("../earth/PageEarth").then(
    (m) => ({ default: m.PageEarth }),
    () => ({ default: NoEarth }),
  ),
);

const CretePage = lazy(() => import("../crete/CretePage"));
const CheckPages = lazy(() => import("../check/CheckPages").then((m) => ({ default: m.CheckPages })));

// The intro (PLAN.md 9.7): the one orchestrated moment. It belongs to Pollution Hunter and plays
// when the module opens. The matching animations are in design/index.css under "The intro".
//
// A visitor who lands in the module directly gets it as the page loads. Times are from the
// moment the live map is ready:
//
//   0.0 s  the map cross-fades in over the stars, turning slowly, and the NO2 starts to glow
//   0.6 s  the wordmark
//   1.2 s  hero line 1, the record voice
//   2.0 s  hero line 2, the instrument voice
//   2.8 s  the tagline
//   3.5 s  the button
//
// Any input skips it. It plays once per browser session, never for visitors who ask for reduced
// motion, and never on a link that opens a facility.
const INTRO_AT_MS = { wordmark: 600, record: 1200, instrument: 2000, tagline: 2800, button: 3500 };
const INTRO_TAIL_MS = 900; // the last piece's own animation
const INTRO_SEEN_KEY = "orbyt:intro-seen";
const GLOBE_MAX_WAIT_MS = 5000; // show whatever the map has by then, tiles or not

type Intro = "waiting" | "playing" | "done";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function introSeen() {
  try {
    window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Storage is blocked. The intro will play again on the next visit.
  }
}

/** Whether a page that loads straight into the module opens with the intro. */
function introWanted(inModule: boolean, facilityOpen: boolean): boolean {
  if (!inModule || facilityOpen || reducedMotion()) return false;
  try {
    return window.sessionStorage.getItem(INTRO_SEEN_KEY) === null;
  } catch {
    return true; // storage is blocked: play it, there is no way to remember
  }
}

const at = (ms: number) => ({ "--intro-at": `${ms}ms` }) as CSSProperties;

function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const update = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}

export function App() {
  const { view, selectedId } = useRoute();
  const inStory = view === "story";
  const inModule = view === "module" || inStory; // the story is the module's globe with the chapters over it
  const onGlobe = view === "home" || inModule;
  const page = onGlobe ? null : (view as PageView);
  const select = selectFacility;
  useMonthLink(view === "module", selectedId);

  useEffect(() => {
    const here = inStory ? "How it works" : inModule ? "Pollution Hunter" : page ? PAGE_TITLES[page] : null;
    document.title = here ? `${here} | Orbyt Earth` : "Orbyt Earth";
  }, [inModule, inStory, page]);

  // The home screen's geometry: where the Earth sits and how large, and where the cards go.
  const size = useWindowSize();
  const layout = useMemo(() => homeLayout(size.width, size.height), [size.width, size.height]);
  // Coming back to the home screen, its pieces wait for the camera to pull away first.
  const [hasLeftHome, setHasLeftHome] = useState(view !== "home");
  if (view !== "home" && !hasLeftHome) setHasLeftHome(true);
  const entry = useRef(view).current; // the view this page load opened on

  // The map is only fetched once a view needs it. From then on the one instance lives for the
  // whole session (PLAN.md 2.7), and every view drives the same camera.
  const [globeWanted, setGlobeWanted] = useState(onGlobe);
  if (onGlobe && !globeWanted) setGlobeWanted(true);

  const [no2Visible, setNo2Visible] = useState(false);
  const showLegend = useCallback(() => setNo2Visible(true), []);
  // The NO2 layers the pipeline published: the annual mean and the months for the time rail.
  const no2Layers = useNo2Layers(globeWanted);
  const months = useMemo(() => no2Layers?.monthly?.periods ?? [], [no2Layers]);

  // The pages that need the findings ask for them by themselves. The leaderboard is given them.
  const findings = useFindings(globeWanted || view === "leaderboard");
  const list = findings.status === "ready" ? findings.data.findings : null;
  const showcaseId = findings.status === "ready" ? (findings.data.showcase ?? null) : null;

  // The scroll story (M7.4): which chapter is in the middle of the screen, and what it asks
  // of the globe. In the story the open facility is the chapter's, not the address's.
  const [chapterIndex, setChapterIndex] = useState(0);
  const chapter = inStory ? chapters[chapterIndex] : null;
  const chapterFacilityId = chapter?.show.facility === "showcase" ? showcaseId : null;
  const chapterView = useMemo<ChapterView | null>(() => {
    if (!chapter) return null;
    const showcase = list?.find((f) => f.subject.id === showcaseId);
    const { camera } = chapter;
    const center: [number, number] =
      camera.center === "showcase"
        ? showcase
          ? [showcase.subject.lon, showcase.subject.lat]
          : [14, 28]
        : camera.center;
    return { index: chapterIndex, center, zoom: camera.zoom, pitch: camera.pitch, bearing: camera.bearing };
  }, [chapter, chapterIndex, list, showcaseId]);
  useEffect(() => {
    if (!inStory) return;
    return () => {
      setChapterIndex(0);
      plumeClock.setPlaying(!reducedMotion()); // the story may have started it for its own chapters
    };
  }, [inStory]);
  // The last chapter plays the months; the others show the annual mean. The chapters with a
  // facility play its daily frames. For a visitor who prefers stillness the months stay on the
  // annual mean and the plume holds one clear day (below), since many single days are cloudy.
  useEffect(() => {
    if (!chapter) return;
    if (chapter.show.time === "play" && !reducedMotion()) timeClock.setPlaying(true);
    else timeClock.reset();
    if (chapter.show.facility && !reducedMotion()) plumeClock.setPlaying(true);
  }, [chapter]);
  const year = findings.status === "ready" ? findings.data.period : null;
  const facts = useMemo<ChapterFacts | null>(
    () =>
      list && year
        ? { reporters: list.filter((f) => f.subject.register === "EEA" && f.claimed).length, year }
        : null,
    [list, year],
  );

  const selected = useMemo(() => {
    const id = inStory ? chapterFacilityId : selectedId;
    return list?.find((f) => f.subject.id === id) ?? null;
  }, [list, selectedId, inStory, chapterFacilityId]);

  // A link can name a facility that is no longer in the data. Drop it from the address.
  // The prompt then says why no panel opened, until another one does.
  const [unknownFacility, setUnknownFacility] = useState(false);
  useEffect(() => {
    if (!list || !selectedId || inStory) return;
    setUnknownFacility(!selected);
    if (!selected) select(null);
  }, [list, selectedId, selected, select, inStory]);

  // The live map cross-fades in when it has drawn its first complete frame.
  const [globeReady, setGlobeReady] = useState(false);
  const showGlobe = useCallback(() => setGlobeReady(true), []);
  // No WebGL, or the map's code did not load. The poster stands in for the globe and everything
  // else works on: the cards, the panel, the pages and the story's text.
  const [globeFailure, setGlobeFailure] = useState<GlobeFailure | null>(null);
  const noteFailure = useCallback((error: unknown) => {
    setGlobeFailure(error instanceof GlobeNotLoaded ? "load" : "start");
  }, []);
  useEffect(() => {
    if (globeReady || globeFailure || !globeWanted) return;
    const timer = window.setTimeout(showGlobe, GLOBE_MAX_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [globeReady, globeFailure, globeWanted, showGlobe]);

  // The intro.
  const [intro, setIntro] = useState<Intro>(() =>
    introWanted(inModule && !inStory, selectedId !== null || linkedMonth !== null) ? "waiting" : "done",
  );
  const introRuns = useRef(intro !== "done").current; // fixed for this page view
  useEffect(() => {
    if (intro !== "waiting" || !(globeReady || globeFailure)) return;
    setIntro("playing");
    introSeen();
  }, [intro, globeReady, globeFailure]);
  useEffect(() => {
    if (intro !== "playing") return;
    const timer = window.setTimeout(() => setIntro("done"), INTRO_AT_MS.button + INTRO_TAIL_MS);
    return () => window.clearTimeout(timer);
  }, [intro]);
  useEffect(() => {
    if (intro === "done") return;
    const skip = () => setIntro("done");
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const name of events) window.addEventListener(name, skip, { capture: true, passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, skip, { capture: true });
    };
  }, [intro]);

  // "Explore the globe" on the home screen: the camera dives toward the Earth (globe/Globe.tsx
  // does that when the view changes). The hero lines were on the home screen already, so the
  // module opens on its own controls.
  const [fromHome, setFromHome] = useState(false);
  const enterModule = useCallback(() => {
    setFromHome(true);
    introSeen();
    navigate("module");
  }, []);

  // "Explore the globe" flies to the first story facility. The flight is the long one of 9.7,
  // and the panel waits for it: it slides in 300 ms before arrival.
  const [storyId, setStoryId] = useState<string | null>(null);
  const storyTimer = useRef(0);
  const explore = useCallback(() => {
    if (!showcaseId) return;
    if (!reducedMotion()) {
      setStoryId(showcaseId);
      window.clearTimeout(storyTimer.current);
      storyTimer.current = window.setTimeout(() => setStoryId(null), STORY_FLIGHT_MS - STORY_PANEL_LEAD_MS);
    }
    select(showcaseId);
  }, [showcaseId, select]);
  useEffect(() => () => window.clearTimeout(storyTimer.current), []);
  // Anything else the visitor picks in the meantime ends the wait. In the story the chapter
  // card is the text, so the panel stays closed.
  const inFlight = storyId !== null && storyId === selectedId && !globeFailure;
  // The guided tour starts with the same flight. Its first step is about the plume, so the panel
  // waits for the second one, unless there is no globe to look at.
  const tourStep = useTourStep();
  const startTour = useCallback(() => tour.start(explore), [explore]);
  const waiting = tourStep === null ? inFlight : tourStep === 0 && !globeFailure;
  const shown = waiting || inStory ? null : selected;
  const close = useCallback(() => {
    setStoryId(null);
    select(null);
  }, [select]);

  // A facility with a satellite estimate has a frame for each clear day. The globe draws them
  // around the site, one day at a time, and the legend names the day on show.
  const detail = useFindingDetail(selected?.observed ? selected.id : null);
  const detailData = detail.status === "ready" ? detail.data : null;
  const site = useMemo(() => {
    if (!selected || detailData?.id !== selected.id) return null;
    const { evidence, days } = detailData;
    if (!evidence || !days) return null;
    const frames = plumeFrames(days);
    if (frames.length === 0) return null;
    const plume: SitePlumeSpec = {
      id: selected.id,
      lat: selected.subject.lat,
      lon: selected.subject.lon,
      src: evidence.flipbook,
      sheet: evidence.flipbook_sheet,
      positions: frames.map((d) => d.frame as number),
      winds: frames.map((d) => ({ ms: d.wind_ms, fromDeg: d.wind_dir_deg })),
    };
    return { plume, frames, fullScale: evidence.flipbook_sheet.full_scale_umol_m2 };
  }, [selected, detailData]);
  const siteId = site?.plume.id;
  // The day the story's globe stands still on, or null while its frames play.
  const [stillDay, setStillDay] = useState<string | null>(null);
  useEffect(() => {
    const frames = site?.frames;
    if (!inStory || !frames || !reducedMotion()) {
      setStillDay(null);
      plumeClock.rewind();
      return;
    }
    const index = clearDayIndex(frames);
    plumeClock.scrubTo(index);
    setStillDay(frames[index].date);
    // The frames belong to the site, so its id is enough.
  }, [siteId, inStory]);
  const [sitePlumeShown, setSitePlumeShown] = useState(false);

  // The hero belongs to the module's opening view. It steps aside once the visitor zooms in or
  // opens a facility, and a short prompt takes its place.
  const [zoomedIn, setZoomedIn] = useState(false);
  const [hasSelected, setHasSelected] = useState(selectedId !== null || linkedMonth !== null);
  if (selectedId && !hasSelected) setHasSelected(true);
  // With no globe to explore, the opening view is where the visitor comes back to.
  const explored = globeFailure ? selectedId !== null : zoomedIn || hasSelected || fromHome;
  const noteZoom = useCallback(() => setZoomedIn(true), []);
  const heroHidden = !inModule || inStory || explored || (unknownFacility && !globeFailure) || findings.status === "error"; // the error notice takes its place

  // Leaving the module ends its stay: the next visit starts from the opening view again.
  useEffect(() => {
    if (inModule) return;
    setZoomedIn(false);
    setHasSelected(false);
    setFromHome(false);
    setUnknownFacility(false);
    setStoryId(null);
    setIntro("done");
    timeClock.reset();
  }, [inModule]);

  const earth =
    globeFailure && inModule
      ? posterLayout(inStory ? "story" : "module", shown !== null, size.width, size.height)
      : layout;
  const vars = {
    "--globe-cx": `${Math.round(earth.cx)}px`,
    "--globe-cy": `${Math.round(earth.cy)}px`,
    "--globe-d": `${Math.round(earth.diameter)}px`,
    "--home-delay": hasLeftHome ? "700ms" : "0ms",
  } as CSSProperties;

  // The Earth beside the pages arrives with the first page and then stays for the visit. Until its
  // first picture is there the globe of the home screen keeps showing behind the page.
  const [earthWanted, setEarthWanted] = useState(page !== null);
  if (page && !earthWanted) setEarthWanted(true);
  const [trail, setTrail] = useState<{ now: View; before: View | null }>({ now: view, before: null });
  if (trail.now !== view) setTrail({ now: view, before: trail.now });
  const [earthReady, setEarthReady] = useState(false);
  const showEarth = useCallback(() => setEarthReady(true), []);

  // A page scrolls under the header, which then gets a ground to stand on. The pages are several
  // components with a scroller each, so the event is caught here on its way down.
  const main = useRef<HTMLElement>(null);
  const noteScroll = useCallback((e: UIEvent<HTMLElement>) => {
    const page = e.target as HTMLElement;
    if (!page.classList.contains("page")) return;
    main.current?.toggleAttribute("data-scrolled", page.scrollTop > 4);
    main.current?.querySelector<HTMLElement>(".page-earth")?.style.setProperty("--scrolled", `${Math.min(page.scrollTop, 900)}`);
  }, []);
  useEffect(() => {
    main.current?.removeAttribute("data-scrolled");
    main.current?.querySelector<HTMLElement>(".page-earth")?.style.setProperty("--scrolled", "0");
  }, [view]);

  // The pages and the story take the focus when they open. The home screen and the module do too
  // when the link that led there is gone, or a visitor on the keyboard would be left nowhere.
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    const active = document.activeElement;
    const onSomething = active && !active.closest("[inert]") && !active.matches("body, main, .maplibregl-canvas");
    if (onSomething) return;
    if (view === "home") document.querySelector<HTMLElement>(".home")?.focus({ preventScroll: true });
    else if (view === "module") focusGlobe();
  }, [view]);

  return (
    <main
      ref={main}
      tabIndex={-1}
      onScrollCapture={noteScroll}
      className="relative h-dvh w-full overflow-hidden bg-void text-text"
      style={vars}
      data-view={page ? "page" : view}
      data-entry={entry === "home" ? "home" : "other"}
      data-panel={shown ? "open" : "closed"}
      data-globe={globeFailure ? "failed" : globeReady ? "ready" : "loading"}
      data-earth={earthReady ? "ready" : "waiting"}
      data-intro={intro}
      data-intro-runs={introRuns}
    >
      {/* First in the document, so Tab reaches the site's links before a page's content. */}
      <header className="site-header intro-item" style={at(INTRO_AT_MS.wordmark)}>
        {/* The logo returns home from anywhere. */}
        <Link to="home" className="logo" aria-label="Orbyt Earth, home">
          <svg className="logo-mark" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            {/* The Earth with one orbit round it: the far half behind, the near half in front. */}
            <ellipse cx="12" cy="12" rx="10.5" ry="3.6" transform="rotate(-18 12 12)" />
            <circle className="logo-earth" cx="12" cy="12" r="5.2" />
            <path d="M1.5 12a10.5 3.6 0 0 0 21 0" transform="rotate(-18 12 12)" />
            <circle className="logo-satellite" cx="22" cy="8.8" r="1.3" />
          </svg>
          <span className="wordmark logo-word text-[18px] leading-6">Orbyt Earth</span>
        </Link>
        <SiteNav view={view} hidden={inModule && !inStory && shown !== null} onExplore={enterModule} />
      </header>
      <Stars />
      <EarthLimb />
      <EarthPoster />
      <OrbitRing half="far" diameter={layout.diameter} />
      {globeWanted && (
        <Boundary onError={noteFailure}>
          <Suspense fallback={null}>
            <Globe
              mode={page ? "idle" : inModule ? "module" : "home"}
              chapter={chapterView}
              findings={inModule && (!chapter || chapter.show.markers) ? list : null}
              selected={selected}
              storyId={storyId}
              intro={introRuns}
              months={months}
              sitePlume={site?.plume ?? null}
              onSitePlume={setSitePlumeShown}
              onSelect={select}
              onReady={showGlobe}
              onNo2Visible={showLegend}
              onExplore={noteZoom}
            />
          </Suspense>
        </Boundary>
      )}
      <OrbitRing half="near" diameter={layout.diameter} />

      {earthWanted && (
        <Boundary fallback={null}>
          <Suspense fallback={null}>
            <PageEarth page={page} fromHome={trail.before === "home"} findings={list} onReady={showEarth} />
          </Suspense>
        </Boundary>
      )}

      {!page && (
        <Home
          shown={view === "home"}
          layout={layout}
          example={list?.find((f) => f.subject.id === showcaseId) ?? null}
          onEnter={enterModule}
          onOpen={select}
          onTour={startTour}
          failure={globeFailure}
        />
      )}
      {(page === "check" || page === "site") && (
        <Boundary fallback={<PageNotLoaded />}>
          <Suspense fallback={null}>
            <CheckPages view={page} />
          </Suspense>
        </Boundary>
      )}
      {page === "crete" && (
        <Boundary fallback={<PageNotLoaded />}>
          <Suspense fallback={null}>
            <CretePage />
          </Suspense>
        </Boundary>
      )}
      {page && page !== "check" && page !== "site" && page !== "crete" && (
        <Boundary key={page} fallback={<PageNotLoaded />}>
          <Page view={page} findings={findings} />
        </Boundary>
      )}
      {inStory && globeFailure && <GlobeNotice failure={globeFailure} className="story-notice" />}
      {inStory && (
        <Story
          facts={facts}
          showcase={list?.find((f) => f.subject.id === showcaseId) ?? null}
          stillDay={sitePlumeShown ? stillDay : null}
          onChapter={setChapterIndex}
        />
      )}

      {/* The way to a facility for a visitor on the keyboard. Out of sight until Tab reaches it. */}
      {inModule && !inStory && !globeFailure && list && (
        <FacilityPicker findings={list} className="facility-picker-key glass" />
      )}

      {/* Between these widths the hero lines reach the legend's corner, so it waits until they are gone. */}
      <Legend
        visible={no2Visible && inModule && !inStory && (heroHidden || size.width < 1024 || size.width >= 1400)}
        site={site && sitePlumeShown ? { frames: site.frames, fullScale: site.fullScale } : null}
      />

      <section
        aria-hidden={heroHidden}
        inert={heroHidden || intro === "waiting"}
        className={`pointer-events-none absolute inset-x-0 bottom-[max(48px,env(safe-area-inset-bottom))] px-[var(--margin-outer)] text-center motion-safe:transition-opacity motion-safe:duration-[240ms] ${
          heroHidden ? "opacity-0" : "opacity-100"
        }`}
      >
        <h1 className="hero-title">
          <span className="intro-item voice-record block" style={at(INTRO_AT_MS.record)}>
            Reported on paper.
          </span>
          <span className="intro-item voice-instrument hero-glow block" style={at(INTRO_AT_MS.instrument)}>
            Measured from orbit.
          </span>
        </h1>
        <p className="intro-item mt-3 text-[14px] leading-5 text-text-2 md:text-[16px] md:leading-6" style={at(INTRO_AT_MS.tagline)}>
          Fact-checking the world from space.
        </p>
        {inModule && globeFailure && (
          <div className={heroHidden ? "" : "pointer-events-auto"}>
            <GlobeNotice failure={globeFailure} className="mt-2" />
            {unknownFacility && <p className="globe-notice">That site is not in the current data.</p>}
            {list && <FacilityPicker findings={list} className="mt-2" />}
          </div>
        )}
        {/* PLAN.md 9.7: a quiet button that flies to the first story facility. */}
        {showcaseId && (
          <button
            type="button"
            className={`intro-item glass quiet-button mt-4 ${heroHidden ? "" : "pointer-events-auto"}`}
            style={at(INTRO_AT_MS.button)}
            onClick={explore}
          >
            See an example
          </button>
        )}
      </section>

      {inModule &&
        !inStory &&
        (findings.status === "error" ? (
          <p className="glass absolute bottom-[max(48px,env(safe-area-inset-bottom))] left-1/2 w-max max-w-[calc(100%-2*var(--margin-outer))] -translate-x-1/2 px-4 py-1 text-[14px] leading-5 text-text-2">
            Could not load the sites.{" "}
            <button type="button" className="text-button underline underline-offset-4" onClick={findings.retry}>
              Try again
            </button>
          </p>
        ) : (
          list &&
          !selectedId &&
          !globeFailure &&
          (unknownFacility || explored) && (
            <p role="status" className="module-prompt glass">
              {unknownFacility ? "That site is not in the current data." : "Pick a circle to open a site"}
              {showcaseId && (
                <button type="button" className="text-button" onClick={explore}>
                  See an example
                </button>
              )}
            </p>
          )
        ))}
      {/* A link to a facility, and the data is slow: say so, where there would be nothing. */}
      {inModule && !inStory && selectedId && findings.status === "loading" && (
        <p className="glass late-notice pointer-events-none absolute bottom-[max(48px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-2 text-[14px] leading-5 text-text-2" role="status">
          Loading the site
        </p>
      )}

      <FacilityPanel
        finding={shown}
        lastYear={findings.status === "ready" ? Number(findings.data.period) : 0}
        onClose={close}
      />

      {/* The time rail (PLAN.md 9.6) takes the hero's place once the visitor has explored. */}
      <TimeRail layers={no2Layers} shown={inModule && !inStory && explored && no2Visible && tourStep === null} />

      <Tour site={tourSite(list?.find((f) => f.subject.id === showcaseId))} live={!globeFailure} />
    </main>
  );
}
