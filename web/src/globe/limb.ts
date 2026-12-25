import type maplibregl from "maplibre-gl";

// The light at the edge of the Earth. It is one picture drawn by CSS (".earth-limb" in
// design/index.css), behind the transparent map, so only what spills past the globe shows.
// Here it is kept on the globe: moved and scaled to the outline the camera draws. That is one
// transform for the compositor and no work for the map. Once the Earth is far larger than the
// window its edge is out of sight, so the light fades out and is then left alone.

const FIELD_OF_VIEW_DEG = 36.87; // MapLibre's default, top to bottom of the window
/** The size the light is drawn at, for a globe this many px across. CSS: --limb-base. */
export const LIMB_BASE_PX = 800;
const FADE_FROM = 1.3; // the globe's diameter as a share of the window's longer side
const FADE_TO = 1.9;

/** The element, set by app/Home.tsx. The map finds it here without the app passing it along. */
export const limb: { current: HTMLDivElement | null } = { current: null };

/** Diameter on screen of the globe's outline. The inverse of zoomForOutline in Globe.tsx. */
function outlineDiameterPx(zoom: number, latitudeDeg: number, heightPx: number): number {
  const cameraPx = heightPx / 2 / Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);
  const radiusPx = (512 * 2 ** zoom) / (2 * Math.PI * Math.cos((latitudeDeg * Math.PI) / 180));
  const sine = radiusPx / (cameraPx + radiusPx);
  return 2 * cameraPx * Math.tan(Math.asin(sine));
}

export function followGlobe(map: maplibregl.Map): () => void {
  let last = "";
  let drawnOn: HTMLDivElement | null = null;
  // Asking the page for a size in every frame makes it work out its layout in every frame.
  const box = map.getContainer();
  let { clientWidth: width, clientHeight: height } = box;
  const measure = () => {
    ({ clientWidth: width, clientHeight: height } = box);
  };
  const follow = () => {
    const el = limb.current;
    if (!el) return;
    const centre = map.getCenter();
    const diameter = outlineDiameterPx(map.getZoom(), centre.lat, height);
    const share = diameter / Math.max(width, height);
    const opacity = Math.min(1, Math.max(0, (FADE_TO - share) / (FADE_TO - FADE_FROM)));
    // A tilted camera sees the Earth's edge somewhere else, so the light goes with the tilt too.
    const shown = opacity * Math.max(0, 1 - map.getPitch() / 20);
    const at = map.project(centre);
    const next =
      shown === 0
        ? "hidden"
        : `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) scale(${(diameter / LIMB_BASE_PX).toFixed(4)})`;
    const look = `${next} ${shown.toFixed(3)}`;
    if (look === last && drawnOn === el) return; // the slow turn moves neither
    last = look;
    drawnOn = el;
    el.style.visibility = shown === 0 ? "hidden" : "visible";
    if (shown === 0) return;
    el.style.transform = next;
    el.style.opacity = shown.toFixed(3);
  };
  map.on("render", follow);
  map.on("resize", measure);
  return () => {
    map.off("render", follow);
    map.off("resize", measure);
  };
}
