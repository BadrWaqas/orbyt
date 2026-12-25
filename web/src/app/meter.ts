import { quality, startingPixelRatio } from "../globe/watchQuality";
import { pinnedQuality } from "./flags";

// The frame meter behind ?meter=1, for measuring a real phone without a cable or any tools
// (docs/perf/round-two.md). It waits for the globe, flies the same route on every device and
// prints what the browser managed. Nothing loads it without the switch.

const NEAR = "ph-eu-347c8cef"; // the Ruhr
const FAR = "ph-eu-12a5336d"; // Crete, a long flight from there, with a plume that drifts
const NAMES = ["full", "reduced", "low"];

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function open(facility: string | null) {
  window.history.pushState(null, "", `/explore?m=pollution-hunter${facility ? `&f=${facility}` : ""}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Frames over `ms`: the average rate, the fewest in any one second, and the 95th percentile. */
function sample(ms: number): Promise<string> {
  return new Promise((resolve) => {
    const at: number[] = [];
    const tick = (now: number) => {
      at.push(now);
      if (now - at[0] < ms) {
        requestAnimationFrame(tick);
        return;
      }
      const gaps = at.slice(1).map((t, i) => t - at[i]);
      const fps = (gaps.length / (now - at[0])) * 1000;
      let worst = Infinity;
      for (let end = 0, start = 0; end < at.length; end++) {
        while (at[end] - at[start] > 1000) start++;
        if (at[end] - at[0] >= 1000) worst = Math.min(worst, end - start);
      }
      const slow = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.95)];
      resolve(`${fps.toFixed(0)} fps, worst second ${worst}, 95% under ${slow.toFixed(0)} ms`);
    };
    requestAnimationFrame(tick);
  });
}

function graphicsCard(): string {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "unknown";
}

export async function showMeter(): Promise<void> {
  const box = document.createElement("pre");
  box.style.cssText =
    "position:fixed;left:8px;right:8px;top:64px;z-index:99;margin:0;padding:8px 10px;white-space:pre-wrap;" +
    "font:12px/17px monospace;color:#f2f4f7;background:#000c;border-radius:4px;pointer-events:none";
  document.body.append(box);
  const say = (line: string) => {
    box.textContent += `${line}\n`;
  };
  const level = () => `${NAMES[quality()]}${pinnedQuality === null ? "" : " (held)"}, pixel ratio ${startingPixelRatio()}`;

  say("Frame meter. Do not touch the screen.");
  while (!document.querySelector('main[data-globe="ready"]')) await wait(200);
  open(null);
  await wait(7000);
  say(`start: ${level()}`);
  say(`turning: ${await sample(5000)}`);
  open(NEAR);
  say(`flight, near: ${await sample(3000)}`);
  await wait(3000);
  open(FAR);
  say(`flight, far: ${await sample(3000)}`);
  await wait(3000);
  say(`plume drifting: ${await sample(5000)}`);
  say(`end: ${level()}`);
  say(`screen ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio}`);
  say(graphicsCard());
  say("Done. Take a screenshot.");
}
