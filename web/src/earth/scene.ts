import { useEffect, useSyncExternalStore } from "react";

// What the Earth beside a page shows. Each page asks for a place on the Earth that belongs to it:
// a site's page turns to the site, the validation page to the United States. PageEarth.tsx paints it.

/** `corner`: under the header, behind the title, gone once the page scrolls.
 *  `side`: the whole Earth beside a narrow column. `map`: large, as the picture of the page. */
export type EarthLayout = "corner" | "side" | "map";

export interface EarthPoint {
  id: string;
  lon: number;
  lat: number;
  /** `site` one of many, `lit` found by the search, `source` a ring, `measured` a ring with a glow. */
  kind: "site" | "lit" | "source" | "measured";
}

export interface EarthScene {
  layout: EarthLayout;
  lon: number;
  lat: number;
  /** How bright the city lights are, 0 to 1. */
  lights?: number;
  points?: readonly EarthPoint[];
  /** The point to ring: what the pointer or the keyboard is on, or the site of the page. */
  marked?: { lon: number; lat: number } | null;
  /** Map layout only: go in until these are in view. */
  frame?: readonly { lon: number; lat: number }[] | null;
}

let asked: EarthScene | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};

/** The scene a page asked for itself, or null for the one its address stands for. */
export function useAskedScene(): EarthScene | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => asked,
  );
}

/** Ask for a scene while the calling component is on the page. Keep the object stable. */
export function useEarthScene(scene: EarthScene | null): void {
  useEffect(() => {
    if (!scene) return;
    asked = scene;
    tell();
  }, [scene]);
  useEffect(
    () => () => {
      asked = null;
      tell();
    },
    [],
  );
}
