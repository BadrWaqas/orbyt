// Layout numbers shared by the panel (CSS) and the camera (padding), PLAN.md 9.4 and 9.5.
// The matching CSS lives in design/index.css under ".facility-panel".

/** From this width up the panel sits at the right edge. Below it, it is a bottom sheet. */
export const SIDE_PANEL_MIN_WIDTH_PX = 768;
export const PANEL_WIDTH_PX = 420;
export const OUTER_MARGIN_PX = 24;
/** Share of the viewport height the bottom sheet covers on a phone. */
export const SHEET_HEIGHT_FRACTION = 0.56;

// The hero lines grow with the window (PLAN.md 9.3: 72 px on a desktop, 40 px on a phone, here
// held a little smaller so each line stays on one line). The CSS twin is ".hero-title" in
// design/index.css: clamp(26px, min(8.6vw, 8.4vh), 72px), the token --size-display.
const HERO_FONT_MIN_PX = 26;
const HERO_FONT_MAX_PX = 72;
const HERO_LINES_PER_FONT = 2.12; // two lines at a line height of 1.06
const HERO_REST_PX = 140; // the tagline, the button and the space under them

/** Height of the hero block at the bottom of the opening view, which the globe has to clear. */
export function heroHeightPx(viewportWidth: number, viewportHeight: number): number {
  const font = Math.min(
    HERO_FONT_MAX_PX,
    Math.max(HERO_FONT_MIN_PX, Math.min(viewportWidth * 0.086, viewportHeight * 0.084)),
  );
  return Math.round(font * HERO_LINES_PER_FONT + HERO_REST_PX);
}

// The flight from the opening view to the first story facility (PLAN.md 9.7): 4.5 s, and the
// panel slides in 300 ms before arrival.
export const STORY_FLIGHT_MS = 4500;
export const STORY_PANEL_LEAD_MS = 300;

// The scroll story (PLAN.md 9.5): a text column 440 px wide at the left over the globe, one
// chapter per screen height. On a phone the text sits in the bottom third. The CSS twin is
// ".story-column" in design/index.css.
export const STORY_SIDE_MIN_WIDTH_PX = 768;
export const STORY_COLUMN_PX = 440;
export const STORY_SHEET_FRACTION = 0.38;

// The home screen. On a wide window the Earth stands large at the right and the words at the left,
// running a little way over its dark side ("wide"). On a narrow one the Earth fills the top and the
// words sit under it ("stack"). The camera (globe/Globe.tsx) and the page (app/Home.tsx and
// design/index.css) both read these numbers, so the globe, its light and the words always agree on
// where the Earth is. index.html repeats them in a few lines of script, to place the poster of the
// Earth before the app has loaded.

const HOME_WIDE_MIN_WIDTH_PX = 900;
const HOME_STACK_TOP_PX = 60; // the header

export interface HomeLayout {
  kind: "wide" | "stack";
  /** Centre and diameter of the globe, px from the window's top left. */
  cx: number;
  cy: number;
  diameter: number;
  /** Stack only: where the words start, px from the top. */
  titleTop: number;
}

export function homeLayout(viewportWidth: number, viewportHeight: number): HomeLayout {
  const w = viewportWidth;
  const h = viewportHeight;
  if (w >= HOME_WIDE_MIN_WIDTH_PX) {
    return { kind: "wide", cx: 0.71 * w, cy: 0.51 * h, diameter: Math.min(0.9 * h, 0.56 * w), titleTop: 0 };
  }
  const diameter = Math.max(150, Math.min(0.9 * w, 0.42 * h));
  return {
    kind: "stack",
    cx: w / 2,
    cy: HOME_STACK_TOP_PX + diameter / 2,
    diameter,
    titleTop: HOME_STACK_TOP_PX + 0.93 * diameter,
  };
}

/** Where the poster stands when there is no live globe to take its place, in the views that lay
 *  something over the Earth. The same places the camera would have put it. */
export function posterLayout(
  view: "module" | "story",
  panelOpen: boolean,
  viewportWidth: number,
  viewportHeight: number,
): { cx: number; cy: number; diameter: number } {
  const w = viewportWidth;
  const h = viewportHeight;
  const wide = w >= SIDE_PANEL_MIN_WIDTH_PX;
  const story = view === "story";
  // What the text covers: at the side on a wide window, at the bottom otherwise.
  const left = story && wide ? STORY_COLUMN_PX + OUTER_MARGIN_PX : 0;
  const right = !story && panelOpen && wide ? PANEL_WIDTH_PX + OUTER_MARGIN_PX : 0;
  const bottom = story
    ? wide ? 0 : h * STORY_SHEET_FRACTION
    : panelOpen
      ? wide ? 0 : h * SHEET_HEIGHT_FRACTION
      : heroHeightPx(w, h) + 88; // with the line that says the globe is missing, and the list
  const freeW = w - left - right;
  const freeH = h - bottom;
  return {
    cx: left + freeW / 2,
    cy: freeH / 2,
    diameter: Math.max(96, Math.min(0.72 * Math.min(w, h), freeW - 48, freeH - 48)),
  };
}

// From the home screen into a module (PLAN.md 9.7 and 9.11): the camera dives toward the Earth,
// and the words fall away.
export const DIVE_MS = 2400;
/** Added in full when the globe has to turn half way round to bring Europe to the front. */
export const DIVE_TURN_MS = 1000;
export const HOME_RETURN_MS = 1600;
