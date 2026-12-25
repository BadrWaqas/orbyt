import { plumeLight } from "./plumeLight";
import type { FromWorker, ToWorker } from "./plumeWorker";
import type { FlipbookSheet } from "../../data/types";
import { request } from "../../data/request";

// The daily plume of one facility, turned into light for the globe.
//
// The pipeline's flipbook sheet holds one frame per clear day: a north-up square around the
// source, coloured with the plume ramp over the night ocean colour, with cloud gaps in a grey
// blue (PLAN.md 9.6, Flipbook). On the globe a frame is added to the map as light, so here the
// ocean colour is taken back out, the cloud gaps are dropped, the faintest speckle is dimmed and
// the square's edge is faded, leaving only the plume (plumeLight.ts).

export interface SitePlumeSpec {
  /** The finding the frames belong to. */
  id: string;
  lat: number;
  lon: number;
  /** URL of the flipbook sheet. */
  src: string;
  sheet: FlipbookSheet;
  /** Sheet position of each frame, in playing order. */
  positions: number[];
  /** The wind the estimate used on each of those days, for the drift (ERA5, METHODS.md). */
  winds: { ms: number; fromDeg: number }[];
}

export interface SitePlumeImages {
  /** The frame at a sheet position, as an opaque image of light. */
  frame(position: number): Promise<ImageData>;
  /** Give the sheet's memory back. A frame still on order never arrives. */
  close(): void;
}

const CACHE_SIZE = 12;

/** Cuts and converts frames, one at a time: in a worker, or here where that is not possible. */
interface FrameSource {
  make(position: number): Promise<ImageData>;
  close(): void;
}

function inWorker(sheet: Blob, spec: FlipbookSheet): Promise<FrameSource> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./plumeWorker.ts", import.meta.url), { type: "module" });
    const send = (message: ToWorker) => worker.postMessage(message);
    const waiting = new Map<number, (image: ImageData) => void>();
    const fail = () => {
      worker.terminate();
      reject(new Error("The plume worker did not start"));
    };
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if ("failed" in data) fail();
      else if ("ready" in data) {
        resolve({
          make: (position) =>
            new Promise((done) => {
              waiting.set(position, done);
              send({ position });
            }),
          close: () => worker.terminate(),
        });
      } else {
        waiting.get(data.position)?.(new ImageData(new Uint8ClampedArray(data.pixels), spec.frame_w, spec.frame_h));
        waiting.delete(data.position);
      }
    };
    send({ sheet, shape: { ...spec } });
  });
}

async function onThePage(sheet: Blob, spec: FlipbookSheet): Promise<FrameSource> {
  const { frame_w: w, frame_h: h, columns } = spec;
  const picture = await createImageBitmap(sheet);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No 2D canvas");
  const convert = plumeLight(spec);
  return {
    async make(position) {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(picture, (position % columns) * w, Math.floor(position / columns) * h, w, h, 0, 0, w, h);
      const image = ctx.getImageData(0, 0, w, h);
      convert(image.data);
      return image;
    },
    close: () => picture.close(),
  };
}

/** Load the sheet. Frames are cut out and converted one at a time, as they are asked for. */
export async function loadSitePlume(spec: SitePlumeSpec): Promise<SitePlumeImages> {
  const response = await request(spec.src);
  if (!response.ok) throw new Error(`${spec.src} answered ${response.status}`);
  const sheet = await response.blob();
  const canWork = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
  const source = await (canWork
    ? inWorker(sheet, spec.sheet).catch(() => onThePage(sheet, spec.sheet))
    : onThePage(sheet, spec.sheet));

  const cache = new Map<number, Promise<ImageData>>();
  return {
    frame(position) {
      let image = cache.get(position);
      if (!image) {
        image = source.make(position);
        if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value as number);
        cache.set(position, image);
      }
      return image;
    },
    close: () => source.close(),
  };
}

/** The square a frame covers, as [west, south, east, north] in degrees. */
export function sitePlumeBounds(spec: SitePlumeSpec): [number, number, number, number] {
  const dLat = spec.sheet.half_km / 110.574;
  const dLon = spec.sheet.half_km / (111.32 * Math.cos((spec.lat * Math.PI) / 180));
  return [spec.lon - dLon, spec.lat - dLat, spec.lon + dLon, spec.lat + dLat];
}
