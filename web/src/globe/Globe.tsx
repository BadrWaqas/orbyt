import maplibregl from "maplibre-gl";
import type { PaddingOptions } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import {
  DIVE_MS,
  DIVE_TURN_MS,
  heroHeightPx,
  HOME_RETURN_MS,
  homeLayout,
  OUTER_MARGIN_PX,
  PANEL_WIDTH_PX,
  SHEET_HEIGHT_FRACTION,
  SIDE_PANEL_MIN_WIDTH_PX,
  STORY_COLUMN_PX,
  STORY_FLIGHT_MS,
  STORY_SHEET_FRACTION,
  STORY_SIDE_MIN_WIDTH_PX,
} from "../app/layout";
import { isHidden, onVisibilityChange } from "../app/visibility";
import type { Finding } from "../data/types";
import {
  addFacilityMarkers,
  type FacilityMarkers,
} from "../modules/pollution-hunter/facilityMarkers";
import { NO2_ATTRIBUTION } from "../modules/pollution-hunter/no2";
import { addNo2Layer, type No2Layer } from "../modules/pollution-hunter/no2Layer";
import type { SitePlumeSpec } from "../modules/pollution-hunter/sitePlume";
import { followTimeClock } from "../modules/pollution-hunter/timePlayer";
import { followGlobe } from "./limb";
import { makeDaylight } from "./daylight";
import { zoomAfterResize } from "./refit";
import { restWhenStill } from "./rest";
import { FIRST_LABEL_LAYER_ID, FIRST_OVERLAY_LAYER_ID, hideLandUnderEarth, nightStyle } from "./style";
import { startingPixelRatio, watchQuality } from "./watchQuality";

const SPIN_DEG_PER_S = 2; // PLAN.md 9.6
const GLOBE_FILL = 0.72; // share of the shorter viewport side the globe should cover
const GLOBE_TOP_MARGIN_PX = 24; // on a short window the globe shrinks to keep this much above it
const PHONE_MAX_WIDTH_PX = 768; // below Tailwind's md breakpoint
const GLOBE_FILL_PHONE = 0.96; // a phone has height to spare
const START: [number, number] = [14, 28]; // Europe and Africa facing the viewer

// The intro (PLAN.md 9.7) opens a little further out and a little to the east, and drifts in
// while the globe turns, so Europe arrives at the centre as the hero lines do.
const INTRO_PULL_BACK_ZOOM = 0.3;
const INTRO_PUSH_IN_MS = 7000;
const INTRO_START_EAST_DEG = 10;

// Fly-to on select (PLAN.md 9.7): 1.8 to 3.5 s depending on distance, ease-out, pitch 45.
const ARRIVAL_ZOOM = 6; // close enough to single out a site, wide enough to keep the glow sharp
const ARRIVAL_PITCH_DEG = 45;
const FLY_MIN_MS = 1800;
const FLY_MAX_MS = 3500;
const FLY_FAR_KM = 4000; // from here on a flight takes the full 3.5 s
// The flight to the first story facility (PLAN.md 9.7): 4.5 s, zoom 7.5, pitch 50.
const STORY_ZOOM = 7.5;
const STORY_PITCH_DEG = 50;
const SETTLE_MS = 600; // easing the camera back when the panel closes
// The scroll story's flights (M7.4): a chapter's camera arrives in 1.8 to 3.5 s, like a fly-to.
const CHAPTER_MIN_MS = 1800;
const CHAPTER_MAX_MS = 3500;
const EXPLORE_ZOOM_STEPS = 0.4; // zooming in this far counts as leaving the opening view

// In the module the globe never gets smaller than this. The home view's globe is smaller than
// that on a phone, so the floor is lifted there and put back once the camera is past it.
const MODULE_MIN_ZOOM = 0.5;
const HOME_MIN_ZOOM = -2;

// The home screen's Earth has a day side. In the module the sun goes down on the way in, so the
// NO2 lies over an evenly dark Earth and its colours can be read against the legend.
const MODULE_DAYLIGHT = 0.25;

const NO_PADDING: PaddingOptions = { top: 0, right: 0, bottom: 0, left: 0 };
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Zoom at which the globe's diameter is about `diameterPx`. */
function zoomForDiameter(diameterPx: number): number {
  // At zoom z the equator is 512 * 2^z px long, so the diameter is that divided by pi.
  return Math.log2((diameterPx * Math.PI) / 512);
}

const FIELD_OF_VIEW_DEG = 36.87; // MapLibre's default, top to bottom of the window

/**
 * Zoom at which the globe's outline on screen is exactly `diameterPx` across, for a map
 * `heightPx` tall centred on `latitudeDeg`. Measured against the drawn canvas to the pixel.
 *
 * Two things separate this from zoomForDiameter. MapLibre scales its globe up away from the
 * equator, so the map scale at the centre matches the flat map's. And the camera looks at the
 * near side of a sphere, so the outline it sees is a little smaller than the sphere itself.
 */
function zoomForOutline(diameterPx: number, heightPx: number, latitudeDeg: number): number {
  const cameraPx = heightPx / 2 / Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360); // to the map's centre
  const sine = Math.sin(Math.atan(diameterPx / 2 / cameraPx));
  const radiusPx = (cameraPx * sine) / (1 - sine);
  return Math.log2((2 * Math.PI * radiusPx * Math.cos((latitudeDeg * Math.PI) / 180)) / 512);
}

interface View {
  zoom: number;
  padding: PaddingOptions;
}

/** The opening view: the globe above the hero lines, as large as the window allows. */
function openingView(el: HTMLElement): View {
  const w = el.clientWidth;
  const h = el.clientHeight;
  const hero = heroHeightPx(w, h);
  const fill = w < PHONE_MAX_WIDTH_PX ? GLOBE_FILL_PHONE : GLOBE_FILL;
  const diameter = Math.min(fill * Math.min(w, h), h - hero - GLOBE_TOP_MARGIN_PX);
  // Bottom padding lifts the globe's centre, so it clears the hero text.
  return { zoom: zoomForDiameter(diameter), padding: { ...NO_PADDING, bottom: hero } };
}

// "Explore the globe" arrives over Europe, where nearly all the sites are, close enough to tell
// their circles apart. The zoom is for a window of 1170 px and follows the window from there.
const EUROPE: [number, number] = [11, 48];
const EUROPE_ZOOM = 3.3;
const EUROPE_ZOOM_MIN = 2.25; // a phone gives up the edges of Europe for circles a finger can tell apart
const EUROPE_WINDOW_PX = 1170;

function europeZoom(el: HTMLElement): number {
  const across = Math.min(el.clientWidth, 1.3 * el.clientHeight);
  return Math.max(EUROPE_ZOOM_MIN, EUROPE_ZOOM + Math.log2(across / EUROPE_WINDOW_PX));
}

/** The home view: the whole Earth, at the size and place app/layout.ts gives it. */
function homeView(el: HTMLElement): View {
  const h = el.clientHeight;
  const w = el.clientWidth;
  const { cx, cy, diameter } = homeLayout(w, h);
  // The map centres the globe in what the padding leaves free. The outline has to be exact here:
  // the halo behind the globe (design/index.css) is drawn to the same diameter.
  const lift = h - 2 * cy;
  const aside = w - 2 * cx;
  return {
    zoom: zoomForOutline(diameter, h, START[1]),
    padding: {
      top: Math.max(0, -lift),
      bottom: Math.max(0, lift),
      left: Math.max(0, -aside),
      right: Math.max(0, aside),
    },
  };
}

/** The part of the map the open panel covers, so a selected site lands in the part that is free. */
function panelPadding(el: HTMLElement): PaddingOptions {
  if (el.clientWidth >= SIDE_PANEL_MIN_WIDTH_PX) {
    return { ...NO_PADDING, right: PANEL_WIDTH_PX + OUTER_MARGIN_PX };
  }
  return { ...NO_PADDING, bottom: Math.round(el.clientHeight * SHEET_HEIGHT_FRACTION) };
}

/** Degrees to turn from one longitude to another, the short way round. */
function turnDeg(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/**
 * What the globe is showing.
 *
 *   home    the whole Earth turning in space, the NO2 glow, no interaction (the buttons are the way in)
 *   module  the module's view: the NO2 glow, the markers, a camera the visitor can take
 *   idle    another page is on screen, so the globe holds still until it is wanted again
 */
export type GlobeMode = "home" | "module" | "idle";

/** Where a story chapter puts the camera (M7.4). Resolved by app/App.tsx from chapters.json. */
export interface ChapterView {
  index: number;
  center: [number, number];
  /** A zoom, or "opening" for the module's opening view at the current window size. */
  zoom: number | "opening";
  pitch: number;
  bearing: number;
}

interface GlobeProps {
  mode: GlobeMode;
  /** The story chapter on show. Set only on the story view: the camera flies to it and the
   *  visitor cannot take the camera, since the page scrolls instead. */
  chapter?: ChapterView | null;
  /** Facilities to draw as markers. Null until they have loaded, and on the home screen. */
  findings: Finding[] | null;
  /** The facility whose panel is open. The camera flies to it. */
  selected: Finding | null;
  /** The facility the intro's long flight is heading for, while that flight is under way. */
  storyId?: string | null;
  /** Whether the intro plays. Read once, when the map is made. */
  intro?: boolean;
  onSelect: (subjectId: string) => void;
  /** Called once, when the map has drawn its first complete frame. */
  onReady?: () => void;
  /** Called once, when the NO2 layer has its tiles and can show. */
  onNo2Visible?: () => void;
  /** Called when the visitor zooms in from the module's opening view. Once for each stay. */
  onExplore?: () => void;
  /** The months the NO2 layer has, oldest first, for the time rail. Empty until known. */
  months?: string[];
  /** The selected facility's daily plume frames, to be drawn around it. Null for none. */
  sitePlume?: SitePlumeSpec | null;
  /** Called when that plume appears on the map and when it goes. */
  onSitePlume?: (shown: boolean) => void;
}

export function Globe({
  mode,
  chapter = null,
  findings,
  selected,
  storyId = null,
  intro = false,
  months = [],
  sitePlume = null,
  onSelect,
  onReady,
  onNo2Visible,
  onExplore,
  onSitePlume,
}: GlobeProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopSpinRef = useRef(() => {});
  const enterRef = useRef<(mode: GlobeMode) => void>(() => {});
  const hasFlownRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [markers, setMarkers] = useState<FacilityMarkers | null>(null);

  // Callbacks are kept in a ref so a new function from the parent never rebuilds the map.
  const callbacks = useRef({ onSelect, onReady, onNo2Visible, onExplore, onSitePlume });
  callbacks.current = { onSelect, onReady, onNo2Visible, onExplore, onSitePlume };
  const no2Ref = useRef<No2Layer | null>(null);
  const introRef = useRef(intro);
  const modeRef = useRef(mode);
  const storyIdRef = useRef(storyId);
  storyIdRef.current = storyId;
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;
  const flyChapterRef = useRef<(view: ChapterView) => void>(() => {});
  const setStoryRef = useRef<(on: boolean) => void>(() => {});

  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Facility markers, once both the map and the findings are there.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !findings) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const added = addFacilityMarkers(map, findings, {
      beforeId: FIRST_LABEL_LAYER_ID,
      reducedMotion,
      onSelect: (subjectId) => callbacks.current.onSelect(subjectId),
    });
    setMarkers(added);
    return () => {
      setMarkers(null);
      if (mapRef.current === map) added.remove(); // otherwise the map is already gone
    };
  }, [ready, findings]);

  // The selection ring follows the selected facility.
  useEffect(() => {
    markers?.setSelected(selected);
  }, [markers, selected]);

  // So does its own plume, where the facility has daily frames.
  useEffect(() => {
    if (!ready) return;
    no2Ref.current?.setSitePlume(sitePlume, (shown) => callbacks.current.onSitePlume?.(shown));
  }, [ready, sitePlume]);

  // The NO2 layer follows the time clock (the time rail), once the months are known.
  useEffect(() => {
    const no2 = no2Ref.current;
    if (!ready || !no2 || months.length === 0) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return followTimeClock(no2, months, reducedMotion);
  }, [ready, months]);

  // In the story the camera belongs to the chapters.
  useEffect(() => {
    if (!ready) return;
    setStoryRef.current(chapter !== null);
    if (chapter) flyChapterRef.current(chapter);
  }, [ready, chapter]);

  // The camera follows it too.
  useEffect(() => {
    const map = mapRef.current;
    const el = container.current;
    if (!map || !el || !ready) return;
    if (chapterRef.current) return; // the chapter's camera already frames the facility
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!selected) {
      // The panel closed: hand its share of the screen back to the map.
      if (!hasFlownRef.current) return;
      if (reducedMotion) map.setPadding(NO_PADDING);
      else map.easeTo({ padding: NO_PADDING, duration: SETTLE_MS, easing: easeOut });
      return;
    }

    stopSpinRef.current();
    hasFlownRef.current = true;
    const story = storyIdRef.current === selected.subject.id;
    const centre = new maplibregl.LngLat(selected.subject.lon, selected.subject.lat);
    // A facility with a satellite estimate has its own plume to show, so the camera goes closer.
    const zoom = Math.max(map.getZoom(), story || selected.observed ? STORY_ZOOM : ARRIVAL_ZOOM);
    const pitch = story ? STORY_PITCH_DEG : ARRIVAL_PITCH_DEG;
    const camera = { center: centre, zoom, pitch, padding: panelPadding(el) };
    if (reducedMotion) {
      map.jumpTo(camera);
      return;
    }
    if (story) {
      // One long, even move: slow away, glide, slow in.
      map.flyTo({ ...camera, duration: STORY_FLIGHT_MS, easing: easeInOut });
      return;
    }
    const km = map.getCenter().distanceTo(centre) / 1000;
    const share = Math.min(1, km / FLY_FAR_KM + Math.abs(zoom - map.getZoom()) / 12);
    map.flyTo({
      ...camera,
      duration: FLY_MIN_MS + (FLY_MAX_MS - FLY_MIN_MS) * share,
      easing: easeOut,
    });
  }, [ready, selected]);

  // A change of view moves the camera between the home view and the module's opening view.
  // Declared after the effect above: leaving a facility for the home screen changes both, and
  // the move home has to be the one that wins.
  useEffect(() => {
    if (modeRef.current === mode) return;
    modeRef.current = mode;
    enterRef.current(mode);
  }, [mode]);

  // The map itself. Declared last, so on unmount the effects above clean up while it still exists.
  useEffect(() => {
    const el = container.current;
    if (!el) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The scene is where the camera is: at the home view or in the module. A page on top of the
    // globe (idle) leaves the scene as it was.
    let scene: "home" | "module" = modeRef.current === "module" ? "module" : "home";
    let idle = modeRef.current === "idle";
    let opening = openingView(el);
    let home = homeView(el);
    const playIntro = introRef.current && !reducedMotion && scene === "module";
    const first = scene === "module" ? opening : home;

    const map = new maplibregl.Map({
      container: el,
      style: nightStyle,
      center: playIntro ? [START[0] + INTRO_START_EAST_DEG, START[1]] : START,
      zoom: playIntro ? opening.zoom - INTRO_PULL_BACK_ZOOM : first.zoom,
      minZoom: scene === "module" ? Math.min(MODULE_MIN_ZOOM, opening.zoom) : HOME_MIN_ZOOM,
      maxPitch: 60,
      pixelRatio: startingPixelRatio(), // 2 at most, less on a device that could not keep up
      // The NO2 layer is drawn by deck.gl, which has no map source to carry its credit.
      attributionControl: { compact: true, customAttribution: NO2_ATTRIBUTION },
    });
    mapRef.current = map;
    const daylight = makeDaylight(scene === "home" ? 1 : MODULE_DAYLIGHT);
    // Dev server only: a handle on the map for the browser console. Not in production builds.
    if (import.meta.env.DEV) (window as unknown as { __orbytMap?: maplibregl.Map }).__orbytMap = map;
    map.setPadding(first.padding);
    const letGoOfLimb = followGlobe(map);
    const rest = restWhenStill(map);

    // On a phone the open attribution would cover the hero text, so it starts folded behind its
    // info button. MapLibre opens it when the first source reports its credits. This handler is
    // registered after MapLibre's own, so it folds it again before anything is painted.
    const foldAttribution = () => {
      const attribution = el.querySelector(".maplibregl-ctrl-attrib");
      if (!attribution?.classList.contains("maplibregl-compact-show")) return;
      attribution.classList.remove("maplibregl-compact-show");
      map.off("sourcedata", foldAttribution);
    };
    if (el.clientWidth < PHONE_MAX_WIDTH_PX) map.on("sourcedata", foldAttribution);

    // On the home screen the Earth is a picture, not a control: it turns, and the buttons beside
    // it are the way in. The camera is the visitor's from the module on.
    const setInteractive = (on: boolean) => {
      const handlers = [
        map.dragPan,
        map.scrollZoom,
        map.touchZoomRotate,
        map.doubleClickZoom,
        map.boxZoom,
        map.keyboard,
        map.dragRotate,
        map.touchPitch,
      ];
      for (const handler of handlers) {
        if (on) handler.enable();
        else handler.disable();
      }
      map.getCanvas().tabIndex = on ? 0 : -1;
    };
    setInteractive(scene === "module");

    // Slow rotation. On the home screen it never stops. In the module it runs until the first
    // touch, click, scroll or key press. During the intro the camera also drifts in: each
    // one-second step of the spin ends at the zoom the push-in has reached by then.
    let loaded = false;
    let spinning = false;
    let touched = false; // the visitor has taken the camera since the last change of view
    let moving = false; // a move between the two views is under way
    let moveToken = 0; // names the latest of those moves, so an overtaken one does nothing more
    let pushIn = playIntro;
    let pushInStarted = 0;

    const restZoom = (now: number): number => {
      if (scene === "home") return home.zoom;
      if (!pushIn) return opening.zoom;
      const t = Math.min(1, (now - pushInStarted) / INTRO_PUSH_IN_MS);
      return opening.zoom - INTRO_PULL_BACK_ZOOM * (1 - easeOut(t));
    };

    const spin = () => {
      if (!spinning || !loaded) return; // not before the first complete frame
      const centre = map.getCenter();
      map.easeTo({
        center: [centre.lng - SPIN_DEG_PER_S, centre.lat],
        zoom: restZoom(performance.now() + 1000),
        duration: 1000,
        easing: (t) => t,
      });
    };

    let spinWhenShown = false; // a hidden tab stopped the turn, or kept it from starting

    const startSpin = () => {
      if (reducedMotion || idle || touched) return;
      if (isHidden()) {
        spinWhenShown = true;
        return;
      }
      spinning = true;
      spin();
    };

    const stopSpin = () => {
      if (!spinning) return;
      spinning = false;
      map.stop();
    };

    // PLAN.md 9.10: a hidden tab stands still. The turn stops and starts again where it was.
    const stopWatchingVisibility = onVisibilityChange((hidden) => {
      if (hidden) {
        if (spinning) {
          spinWhenShown = true;
          stopSpin();
        }
      } else if (spinWhenShown) {
        spinWhenShown = false;
        startSpin();
      }
    });

    /** The camera is taken, by the visitor or by a flight to a facility. The slow turn ends. */
    const hold = () => {
      touched = true;
      moving = false;
      moveToken++; // a move between views that is still under way does nothing on arrival
      stopSpin();
    };
    stopSpinRef.current = hold;

    const take = () => {
      if (scene === "module" && !idle) hold();
    };

    // Once the camera is in the module and past the floor, the floor goes back in.
    const restoreFloor = () => {
      const floor = Math.min(MODULE_MIN_ZOOM, opening.zoom);
      if (scene === "module" && map.getMinZoom() < floor && map.getZoom() >= floor) map.setMinZoom(floor);
    };
    map.on("moveend", restoreFloor);

    let exploreArmed = scene === "module";
    const noteExplore = () => {
      if (!exploreArmed || scene !== "module") return;
      if (map.getZoom() < opening.zoom + EXPLORE_ZOOM_STEPS) return;
      exploreArmed = false;
      callbacks.current.onExplore?.();
    };
    map.on("zoom", noteExplore);

    /** Ease the camera to one of the two views, and take up the slow turn again on arrival. */
    const moveTo = (view: View, lng: number, ms: number, lat = START[1]) => {
      const token = ++moveToken;
      spinning = false; // before the move starts: stopping the old one must not restart the spin
      const camera = { center: [lng, lat] as [number, number], ...view, pitch: 0, bearing: 0 };
      if (reducedMotion) {
        map.jumpTo(camera);
        return;
      }
      moving = true;
      map.easeTo({ ...camera, duration: ms, easing: easeInOut });
      map.once("moveend", () => {
        if (token !== moveToken) return;
        moving = false;
        startSpin();
      });
    };

    const goHome = () => {
      scene = "home";
      daylight.setLevel(1, reducedMotion ? 0 : HOME_RETURN_MS);
      touched = false;
      pushIn = false;
      exploreArmed = false;
      hasFlownRef.current = false;
      home = homeView(el);
      setInteractive(false);
      map.setMinZoom(HOME_MIN_ZOOM);
      moveTo(home, map.getCenter().lng, HOME_RETURN_MS);
    };

    const dive = () => {
      scene = "module";
      daylight.setLevel(MODULE_DAYLIGHT, reducedMotion ? 0 : DIVE_MS);
      pushIn = false;
      exploreArmed = true;
      opening = openingView(el);
      setInteractive(chapterRef.current === null);
      const lng = map.getCenter().lng;
      const turn = turnDeg(lng, EUROPE[0]);
      // Into the story, or straight to a facility from another page: the camera is already on its
      // way there, and a dive to the opening view would call it back.
      if (chapterRef.current || selectedRef.current) return;
      touched = true; // it holds still there: Europe is what there is to look at
      // The further the Earth has to turn to bring Europe round, the longer the dive.
      const view = { zoom: Math.max(opening.zoom, europeZoom(el)), padding: NO_PADDING };
      moveTo(view, lng + turn, DIVE_MS + DIVE_TURN_MS * (Math.abs(turn) / 180), EUROPE[1]);
    };

    enterRef.current = (next) => {
      if (next === "idle") {
        idle = true;
        stopSpin();
        rest.setAsleep(loaded); // until it has loaded it needs its frames to get there
        return;
      }
      rest.setAsleep(false);
      const wasIdle = idle;
      idle = false;
      if (next === scene) {
        if (wasIdle && !moving) startSpin();
      } else if (next === "home") goHome();
      else dive();
    };

    // The scroll story (M7.4). While it is on, the camera is the chapters': the visitor scrolls
    // the text and the globe flies to each chapter as it reaches the middle of the screen. The
    // text column covers the left of a wide window and the bottom third of a narrow one, so the
    // camera keeps the chapter's centre in the part that is free.
    let inStory = false;
    const storyPadding = (): PaddingOptions =>
      el.clientWidth >= STORY_SIDE_MIN_WIDTH_PX
        ? { ...NO_PADDING, left: STORY_COLUMN_PX + OUTER_MARGIN_PX }
        : { ...NO_PADDING, bottom: Math.round(el.clientHeight * STORY_SHEET_FRACTION) };
    setStoryRef.current = (on) => {
      if (on === inStory) return;
      inStory = on;
      if (on) {
        hold();
        setInteractive(false);
        map.setMinZoom(HOME_MIN_ZOOM);
      } else {
        setInteractive(scene === "module");
        if (reducedMotion) map.setPadding(NO_PADDING);
        else map.easeTo({ padding: NO_PADDING, duration: SETTLE_MS, easing: easeOut });
      }
    };
    const chapterCamera = (view: ChapterView) => ({
      center: view.center,
      zoom: view.zoom === "opening" ? openingView(el).zoom : view.zoom,
      pitch: view.pitch,
      bearing: view.bearing,
      padding: storyPadding(),
    });
    flyChapterRef.current = (view) => {
      hold();
      const camera = chapterCamera(view);
      if (reducedMotion) {
        map.jumpTo(camera);
        return;
      }
      const km = map.getCenter().distanceTo(new maplibregl.LngLat(...view.center)) / 1000;
      const share = Math.min(1, km / FLY_FAR_KM + Math.abs(camera.zoom - map.getZoom()) / 12);
      map.flyTo({ ...camera, duration: CHAPTER_MIN_MS + (CHAPTER_MAX_MS - CHAPTER_MIN_MS) * share, easing: easeInOut });
    };

    // A new window size, for instance a phone turned on its side. The home view, the module's
    // opening view and a story chapter each have a place for the globe in every window, so the
    // camera goes there. Once the visitor has the camera, or a facility is open, it keeps looking
    // at the same place, in the part of the new window that is free.
    const refit = () => {
      home = homeView(el);
      const before = opening.zoom;
      opening = openingView(el);
      const wasSpinning = spinning;
      spinning = false; // so the jump does not start a turn of its own half way through
      if (scene === "home") {
        map.jumpTo({ ...home, center: [map.getCenter().lng, START[1]] });
      } else {
        if (!inStory) map.setMinZoom(Math.min(MODULE_MIN_ZOOM, opening.zoom));
        const view = chapterRef.current;
        if (view) map.jumpTo(chapterCamera(view));
        else if (selectedRef.current) map.jumpTo({ padding: panelPadding(el) });
        else {
          // The hero lines need their room only while the camera still keeps it for them.
          const padding = (map.getPadding().bottom ?? 0) > 0 ? opening.padding : NO_PADDING;
          map.jumpTo({ zoom: zoomAfterResize(map.getZoom(), before, opening.zoom, EXPLORE_ZOOM_STEPS), padding });
        }
      }
      if (wasSpinning) startSpin();
    };
    let refitLater = false;
    const onResize = () => {
      if (spinning || !map.isMoving()) {
        refit();
        return;
      }
      // A flight or a drag is under way. It ends first, a jump now would cut it off.
      if (refitLater) return;
      refitLater = true;
      map.once("moveend", () => {
        refitLater = false;
        refit();
      });
    };
    map.on("resize", onResize);

    map.once("load", () => {
      loaded = true;
      map.addLayer(daylight.layer, FIRST_OVERLAY_LAYER_ID);
      hideLandUnderEarth(map);
      no2Ref.current = addNo2Layer(map, {
        beforeId: FIRST_OVERLAY_LAYER_ID,
        reducedMotion,
        shown: true, // the plumes are the first thing seen, on the home screen too
        onVisible: () => callbacks.current.onNo2Visible?.(),
      });
      setReady(true);
      callbacks.current.onReady?.();
      pushInStarted = performance.now();
      if (!moving) startSpin();
      if (idle) rest.setAsleep(true);
    });

    map.on("moveend", spin);
    // A new size is taken up at rest or during the slow turn, never in the middle of a move.
    const letGoOfQuality = watchQuality(map, () => !idle && !moving && (spinning || !map.isMoving()));
    el.addEventListener("pointerdown", take);
    el.addEventListener("wheel", take, { passive: true });
    el.addEventListener("keydown", take);

    return () => {
      stopWatchingVisibility();
      letGoOfLimb();
      letGoOfQuality();
      no2Ref.current?.remove();
      no2Ref.current = null;
      el.removeEventListener("pointerdown", take);
      el.removeEventListener("wheel", take);
      el.removeEventListener("keydown", take);
      stopSpinRef.current = () => {};
      enterRef.current = () => {};
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, []);

  // MapLibre's stylesheet sets `position: relative` on its container, which would cancel
  // `absolute inset-0`. So the outer div does the positioning and the map fills it.
  return (
    <div className="globe-layer absolute inset-0">
      <div
        ref={container}
        className="h-full w-full"
        role="application"
        aria-label="Interactive globe. Drag to rotate, scroll or pinch to zoom."
      />
    </div>
  );
}
