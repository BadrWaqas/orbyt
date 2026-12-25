import { request } from "../data/request";

// The pictures the page Earth is painted from: the same night tiles and the same day picture the
// globe uses (globe/style.ts, globe/daylight.ts), so the Earth beside a page is the Earth of the
// home screen. They are read back as plain pixels, because paint.ts works without WebGL.

import { request } from "../data/request";

const TILE_PX = 512;
const WINDOW_TILES = 4;
const DAY_IMAGE = "/img/earth-day.webp";
const DAY_WIDTH = 1024;
const DAY_HEIGHT = 512;

/** A square of night tiles in web mercator. x and y are the tile it starts at, at zoom z. */
export interface NightWindow {
  z: number;
  x: number;
  y: number;
  size: number;
  pixels: Uint32Array;
}

export interface DayPicture {
  width: number;
  height: number;
  pixels: Uint32Array;
}

async function loadImage(src: string): Promise<ImageBitmap> {
  const response = await request(src);
  if (!response.ok) throw new Error(`${src} answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

function pixelsOf(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): Uint32Array {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2d canvas");
  draw(context);
  return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
}

let day: Promise<DayPicture> | null = null;
export function loadDay(): Promise<DayPicture> {
  day ??= loadImage(DAY_IMAGE).then((image) => ({
    width: DAY_WIDTH,
    height: DAY_HEIGHT,
    pixels: pixelsOf(DAY_WIDTH, DAY_HEIGHT, (c) => c.drawImage(image, 0, 0, DAY_WIDTH, DAY_HEIGHT)),
  }));
  day.catch(() => (day = null));
  return day;
}

/** Where the window for a place starts. Rows stay on the map, columns run round the world. */
export function windowAt(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  const u = (lon / 360 + 0.5) * n;
  const v = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  const y = Math.round(v - WINDOW_TILES / 2);
  return {
    x: Math.round(u - WINDOW_TILES / 2),
    y: Math.min(n - WINDOW_TILES, Math.max(0, y)),
  };
}

const KEEP = 3; // pictures of 16 MB each: the last few places are enough
const windows = new Map<string, Promise<NightWindow>>();

export function loadNight(z: number, x: number, y: number): Promise<NightWindow> {
  const key = `${z}/${x}/${y}`;
  const known = windows.get(key);
  if (known) {
    windows.delete(key);
    windows.set(key, known);
    return known;
  }
  const n = 2 ** z;
  const size = WINDOW_TILES * TILE_PX;
  const made = Promise.all(
    Array.from({ length: WINDOW_TILES ** 2 }, (_, i) => {
      const column = (((x + (i % WINDOW_TILES)) % n) + n) % n;
      return loadImage(`/tiles/earth/${z}/${column}/${y + Math.floor(i / WINDOW_TILES)}.webp`);
    }),
  ).then((tiles) => ({
    z,
    x,
    y,
    size,
    pixels: pixelsOf(size, size, (c) => {
      tiles.forEach((tile, i) =>
        c.drawImage(tile, (i % WINDOW_TILES) * TILE_PX, Math.floor(i / WINDOW_TILES) * TILE_PX, TILE_PX, TILE_PX),
      );
    }),
  }));
  windows.set(key, made);
  made.catch(() => windows.delete(key));
  while (windows.size > KEEP) windows.delete(windows.keys().next().value as string);
  return made;
}
