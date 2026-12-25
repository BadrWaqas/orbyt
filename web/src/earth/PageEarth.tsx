import { useEffect, useMemo, useRef } from "react";

import { homeLayout } from "../app/layout";
import type { PageView } from "../app/route";
import { leaderboardRows } from "../data/leaderboard";
import type { Finding } from "../data/types";
import { facing, paintRows, projector, type Pictures, type View } from "./paint";
import { loadDay, loadNight, windowAt } from "./pictures";
import { useAskedScene, type EarthPoint, type EarthScene } from "./scene";
import "./earth.css";

// The Earth beside the pages. It is one picture that stays while the pages change: going from one
// page to the next turns it to the new place, and coming from the home screen it moves up from
// where the home screen's Earth stood. It is painted by script on a 2D canvas (paint.ts) and only
// while it moves, so at rest it costs nothing, and it is never painted while the globe is shown.

const TURN_MS = 1100;
const MOVING_PIXELS = 90_000; // while it turns it is painted small, then once in full
const STILL_PIXELS = 1_500_000;
const SLICE_MS = 7; // the full picture is painted in pieces, so typing and scrolling stay smooth
const WAIT_FOR_SHARP_MS = 1200;
const LATEST_MS = 2500; // on a slow connection the page goes to black after this and gets its Earth later
const WIDE_FROM_PX = 900;
const SIDE_FROM_PX = 1180;
const MAP_FROM_PX = 1080;
const MOST_ZOOM = 3.4;

/** What each page turns the Earth to. A page can ask for something closer (scene.ts). */
const PLACES: Record<Exclude<PageView, "crete">, EarthScene> = {
  check: { layout: "map", lon: 9, lat: 50, lights: 0.15 },
  site: { layout: "corner", lon: 12, lat: 48 },
  leaderboard: { layout: "corner", lon: 10, lat: 40 }, // the sources on the list are drawn on it
  method: { layout: "corner", lon: 26, lat: 35 }, // the power station its pictures follow
  validation: { layout: "corner", lon: -92, lat: 38 }, // the US plants of the test
  near: { layout: "corner", lon: 6, lat: 51 },
  data: { layout: "side", lon: 14, lat: 34 },
  about: { layout: "side", lon: -4, lat: 44 },
  corrections: { layout: "side", lon: 24, lat: 40 },
};

interface Size {
  width: number;
  height: number;
}

/** Where a scene puts the Earth in the window. */
function viewOf(scene: EarthScene, { width: w, height: h }: Size): View {
  const wide = w >= WIDE_FROM_PX;
  if (scene.layout === "map") {
    const beside = w >= MAP_FROM_PX; // else above the words
    const base: View = beside
      ? { cx: 0.755 * w, cy: 0.52 * h, radius: Math.min(0.68 * h, 0.44 * w), lon: scene.lon, lat: scene.lat }
      : { cx: 0.5 * w, cy: 178, radius: Math.min(0.72 * w, 340), lon: scene.lon, lat: scene.lat };
    return scene.frame?.length ? zoomed(base, scene.frame, beside ? 0.2 * w : 0.42 * w, beside ? 0.33 * h : 80) : base;
  }
  if (scene.layout === "side" && w >= SIDE_FROM_PX) {
    return { cx: 0.755 * w, cy: 0.5 * h, radius: Math.min(0.37 * h, 0.21 * w), ...facing(scene.lon, scene.lat, 0) };
  }
  const radius = wide ? Math.min(0.28 * w, 0.52 * h, 440) : Math.min(0.52 * w, 300);
  // The place sits below the middle of the disc, which is up under the header.
  return {
    cx: wide ? 0.745 * w : 0.78 * w,
    cy: wide ? 40 : -16,
    radius,
    ...facing(scene.lon, scene.lat, wide ? 0.47 : 0.42),
  };
}

/** The view that has these places in a box of `halfW` by `halfH` round the middle. */
function zoomed(base: View, places: readonly { lon: number; lat: number }[], halfW: number, halfH: number): View {
  const project = projector(base);
  let [west, east, north, south] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of places) {
    const { x, y } = project(p.lon, p.lat);
    west = Math.min(west, x);
    east = Math.max(east, x);
    north = Math.min(north, y);
    south = Math.max(south, y);
  }
  const zoom = Math.min(MOST_ZOOM, halfW / Math.max(1, (east - west) / 2), halfH / Math.max(1, (south - north) / 2));
  if (!(zoom > 1.15)) return base;
  // Turn the Earth so the middle of them faces the viewer, then come closer.
  const x = ((west + east) / 2 - base.cx) / base.radius;
  const y = (base.cy - (north + south) / 2) / base.radius;
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const f = (base.lat * Math.PI) / 180;
  const lat = Math.asin(y * Math.cos(f) + z * Math.sin(f));
  const lon = Math.atan2(x, z * Math.cos(f) - y * Math.sin(f));
  return { ...base, lon: base.lon + (lon * 180) / Math.PI, lat: (lat * 180) / Math.PI, radius: base.radius * zoom };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function between(a: View, b: View, t: number): View {
  const mix = (p: number, q: number) => p + (q - p) * t;
  const turn = ((((b.lon - a.lon) % 360) + 540) % 360) - 180;
  return {
    cx: mix(a.cx, b.cx),
    cy: mix(a.cy, b.cy),
    radius: a.radius * (b.radius / a.radius) ** t,
    lon: a.lon + turn * t,
    lat: mix(a.lat, b.lat),
  };
}

const LEDGER = "233, 225, 208";

function drawPoint(c: CanvasRenderingContext2D, p: EarthPoint, x: number, y: number, unit: number, quiet: boolean) {
  const disc = (radius: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, radius, 0, 2 * Math.PI);
    c.fill();
  };
  if (p.kind === "site") return disc(unit, `rgba(${LEDGER}, ${quiet ? 0.28 : 0.8})`);
  if (p.kind === "lit") {
    disc(unit * 4.2, `rgba(${LEDGER}, 0.16)`);
    return disc(unit * 1.9, `rgb(${LEDGER})`);
  }
  if (p.kind === "measured") disc(2, "#ffb02e");
  c.strokeStyle = `rgba(${LEDGER}, 0.9)`;
  c.lineWidth = 1.3;
  c.beginPath();
  c.arc(x, y, 4.5, 0, 2 * Math.PI);
  c.stroke();
}


const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pause = () => new Promise<void>((done) => setTimeout(done, 0));

export interface PageEarthProps {
  /** The open page, or null while the globe has the screen. */
  page: PageView | null;
  /** The home screen was the view before this page. */
  fromHome: boolean;
  findings: readonly Finding[] | null;
  /** Called when the first picture is on screen, and when it can no longer come. */
  onReady: () => void;
}

export function PageEarth({ page, fromHome, findings, onReady }: PageEarthProps) {
  const picture = useRef<HTMLCanvasElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  const asked = useAskedScene();
  const scene = useMemo<EarthScene | null>(() => {
    if (!page || page === "crete") return null; // the story of Crete has a stage of its own
    if (asked) return asked;
    const place = PLACES[page];
    if (page !== "leaderboard" || !findings) return place;
    const points = leaderboardRows([...findings]).map(
      ({ finding: { subject, observed } }): EarthPoint => ({
        id: subject.id,
        lon: subject.lon,
        lat: subject.lat,
        kind: observed ? "measured" : "source",
      }),
    );
    return { ...place, points };
  }, [page, asked, findings]);

  useEffect(() => {
    if (!picture.current || !marks.current) return;
    const made = new Engine(picture.current, marks.current, () => ready.current());
    engine.current = made;
    const resize = () => made.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      made.stop();
    };
  }, []);

  useEffect(() => {
    engine.current?.show(scene, fromHome);
  }, [scene, fromHome]);

  return (
    <div className="page-earth" data-shown={scene !== null} data-layout={scene?.layout} aria-hidden="true">
      <canvas ref={picture} />
      <canvas ref={marks} className="page-earth-marks" />
    </div>
  );
}

/** Loads, moves and paints. One instance for the visit, driven by the scene of the open page. */
class Engine {
  private scene: EarthScene | null = null;
  private view: View | null = null;
  private pictures: Pictures | null = null;
  private frame = 0;
  private job = 0; // a newer scene or size ends the work of an older one
  private buffer: ImageData | null = null;
  private lights = 1;

  constructor(
    private picture: HTMLCanvasElement,
    private marks: HTMLCanvasElement,
    private onReady: () => void,
  ) {}

  private size(): Size {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  stop() {
    this.job++;
    cancelAnimationFrame(this.frame);
  }

  resize() {
    if (!this.scene || !this.pictures) return;
    this.stop();
    this.view = viewOf(this.scene, this.size());
    void this.settle(this.job, this.scene);
  }

  show(scene: EarthScene | null, fromHome: boolean) {
    const before = this.scene;
    this.scene = scene;
    if (!scene) {
      // The globe has the screen: nothing is painted until a page is back.
      this.stop();
      this.view = null;
      return;
    }
    const target = viewOf(scene, this.size());
    const from = this.view;
    const same =
      from !== null &&
      before !== null &&
      this.lights === (scene.lights ?? 1) &&
      (["cx", "cy", "radius", "lon", "lat"] as const).every((k) => Math.abs(from[k] - target[k]) < 0.01);
    if (same && this.pictures) {
      this.drawMarks(from, scene); // only the points changed
      return;
    }
    this.stop();
    void this.go(this.job, scene, from, target, fromHome);
  }

  private async go(job: number, scene: EarthScene, from: View | null, target: View, fromHome: boolean) {
    const current = () => job === this.job;
    const { width, height } = this.size();
    const z = target.radius * Math.min(window.devicePixelRatio, 1.5) > 800 ? 4 : 3;
    const middle = scene.layout === "map" ? target : scene;
    const at = windowAt(middle.lon, middle.lat, z);
    const sharp = Promise.all([loadDay(), loadNight(2, 0, 0), loadNight(z, at.x, at.y)]).then(
      ([day, wide, window]): Pictures => ({ day, night: [wide, window] }),
      () => null,
    );
    // The whole Earth first. The sharper pictures of the place come while it turns.
    const late = window.setTimeout(this.onReady, LATEST_MS); // the globe behind a page may not stay
    try {
      const [day, wide] = await Promise.all([loadDay(), loadNight(2, 0, 0)]);
      if (!current()) return;
      this.pictures ??= { day, night: [wide] };
    } catch {
      if (current()) this.onReady(); // the page stands on black without it
      return;
    } finally {
      window.clearTimeout(late);
    }
    this.lights = scene.lights ?? 1;

    // The first page after the home screen: start from where its Earth stood.
    let start = from;
    if (!start && fromHome) {
      const home = homeLayout(width, height);
      start = { cx: home.cx, cy: home.cy, radius: home.diameter / 2, lon: 14, lat: 26 };
    }
    if (start && !calm()) {
      await new Promise<void>((done) => {
        const began = performance.now();
        const step = (now: number) => {
          if (!current()) return done();
          const t = Math.min(1, Math.max(0, (now - began) / TURN_MS));
          this.view = between(start, target, ease(t));
          this.paintSmall(this.view, scene);
          this.onReady();
          if (t < 1) this.frame = requestAnimationFrame(step);
          else done();
        };
        this.frame = requestAnimationFrame(step);
      });
      if (!current()) return;
    }
    this.view = target;
    if (!start) {
      this.paintSmall(target, scene); // soft at first, and there at once
      this.onReady();
    }
    const next = await Promise.race([sharp, new Promise<null>((r) => setTimeout(() => r(null), WAIT_FOR_SHARP_MS))]);
    if (!current()) return;
    if (next) this.pictures = next;
    await this.settle(job, scene);
    if (!next) {
      const sharper = await sharp;
      if (!sharper || !current()) return;
      this.pictures = sharper;
      await this.settle(job, scene);
    }
  }

  /** The part of the window the Earth and its light cover. */
  private box(view: View) {
    const { width, height } = this.size();
    const reach = view.radius * 1.36;
    const left = Math.max(0, Math.floor(view.cx - reach));
    const top = Math.max(0, Math.floor(view.cy - reach));
    return {
      left,
      top,
      width: Math.max(1, Math.min(width, Math.ceil(view.cx + reach)) - left),
      height: Math.max(1, Math.min(height, Math.ceil(view.cy + reach)) - top),
    };
  }

  private place(box: { left: number; top: number; width: number; height: number }, image: ImageData) {
    const { picture } = this;
    if (picture.width !== image.width || picture.height !== image.height) {
      picture.width = image.width;
      picture.height = image.height;
    }
    picture.getContext("2d")?.putImageData(image, 0, 0);
    Object.assign(picture.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
  }

  private image(width: number, height: number): ImageData {
    if (this.buffer?.width !== width || this.buffer.height !== height) this.buffer = new ImageData(width, height);
    return this.buffer;
  }

  private paintSmall(view: View, scene: EarthScene) {
    if (!this.pictures) return;
    const box = this.box(view);
    const scale = Math.min(1, Math.sqrt(MOVING_PIXELS / (box.width * box.height)));
    const image = this.image(Math.max(1, Math.round(box.width * scale)), Math.max(1, Math.round(box.height * scale)));
    paintRows(image, inBox(view, box, scale), this.pictures, this.lights, 0, image.height);
    this.place(box, image);
    this.drawMarks(view, scene);
  }

  /** The Earth at rest, in full, a few rows at a time. */
  private async settle(job: number, scene: EarthScene) {
    const { view, pictures } = this;
    if (!view || !pictures) return;
    const box = this.box(view);
    const density = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(STILL_PIXELS / (box.width * box.height)));
    const image = new ImageData(Math.round(box.width * density), Math.round(box.height * density));
    const target = inBox(view, box, density);
    let since = performance.now();
    for (let row = 0; row < image.height; row += 8) {
      paintRows(image, target, pictures, this.lights, row, Math.min(image.height, row + 8));
      if (performance.now() - since < SLICE_MS) continue;
      await pause();
      if (job !== this.job) return;
      since = performance.now();
    }
    this.place(box, image);
    // The scene can have new points by now, with the Earth in the same place.
    this.drawMarks(view, this.scene ?? scene);
    this.onReady();
  }

  private drawMarks(view: View, scene: EarthScene) {
    const { marks } = this;
    const { width, height } = this.size();
    const density = Math.min(window.devicePixelRatio, 2);
    const w = Math.round(width * density);
    const h = Math.round(height * density);
    if (marks.width !== w || marks.height !== h) {
      marks.width = w;
      marks.height = h;
    }
    const c = marks.getContext("2d");
    if (!c) return;
    c.setTransform(density, 0, 0, density, 0, 0);
    c.clearRect(0, 0, width, height);
    const { points = [], marked } = scene;
    // On a phone the corner is small and the title lies over it: only the page's own place is marked.
    const few = scene.layout === "corner" && width < WIDE_FROM_PX;
    if ((few || points.length === 0) && !marked) return;
    const project = projector(view);
    const unit = Math.min(2.4, Math.max(0.9, view.radius * 0.0019));
    const searching = points.some((p) => p.kind === "lit");
    const draw = (p: EarthPoint) => {
      const { x, y, z } = project(p.lon, p.lat);
      if (z > 0.06 && x > -20 && y > -20 && x < width + 20 && y < height + 20) drawPoint(c, p, x, y, unit, searching);
    };
    if (!few) {
      for (const p of points) if (p.kind !== "lit") draw(p);
      for (const p of points) if (p.kind === "lit") draw(p);
    }
    if (!marked) return;
    const { x, y, z } = project(marked.lon, marked.lat);
    if (z < 0.06) return;
    c.strokeStyle = "#f2f4f7";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, y, 11, 0, 2 * Math.PI);
    c.stroke();
    c.fillStyle = `rgb(${LEDGER})`;
    c.beginPath();
    c.arc(x, y, 3, 0, 2 * Math.PI);
    c.fill();
  }
}

const inBox = (view: View, box: { left: number; top: number }, scale: number): View => ({
  ...view,
  cx: (view.cx - box.left) * scale,
  cy: (view.cy - box.top) * scale,
  radius: view.radius * scale,
});
