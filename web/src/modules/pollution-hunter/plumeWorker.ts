import { plumeLight } from "./plumeLight";
import type { FrameShape } from "./plumeLight";

// Decodes a facility's flipbook sheet, about 12 megapixels, and turns its frames into light, off
// the page's own thread. One worker for each open facility: closing it gives the memory back.

export type ToWorker = { sheet: Blob; shape: FrameShape & { columns: number } } | { position: number };
export type FromWorker = { ready: true } | { position: number; pixels: ArrayBuffer } | { failed: true };

// The page's own types do not cover a worker's scope.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
};

let cut: ((position: number) => ImageData) | null = null;
let convert: ((px: Uint8ClampedArray) => void) | null = null;

async function open(sheet: Blob, shape: FrameShape & { columns: number }) {
  const { frame_w: w, frame_h: h, columns } = shape;
  const picture = await createImageBitmap(sheet);
  const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No 2D canvas");
  convert = plumeLight(shape);
  cut = (position) => {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(picture, (position % columns) * w, Math.floor(position / columns) * h, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  };
}

scope.onmessage = ({ data }) => {
  if ("sheet" in data) {
    open(data.sheet, data.shape).then(
      () => scope.postMessage({ ready: true }),
      () => scope.postMessage({ failed: true }),
    );
    return;
  }
  if (!cut || !convert) return;
  const image = cut(data.position);
  convert(image.data);
  const pixels = image.data.buffer as ArrayBuffer;
  scope.postMessage({ position: data.position, pixels }, [pixels]);
};
