import type { ExpressionSpecification, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

// The night-side Earth close in (PLAN.md 9.2). Ocean and land are a step bluer and lighter than the
// --earth-* tokens, which the panel's plume frames are laid over, so they carry on from the picture
// of the Earth without a jump (docs/globe-look.md).
const OCEAN = "#06101A";
const LAND = "#11171E";
const BORDER = "#2A3440";
const LABEL = "#8A94A3";
const LABEL_MINOR = "#7D8794";

/** Data layers are inserted below this one, so borders and labels stay on top of them. */
export const FIRST_OVERLAY_LAYER_ID = "boundary-country";
/** Markers are inserted below this one, so place names are never covered by a marker. */
export const FIRST_LABEL_LAYER_ID = "label-country-major";

const TILES = "https://tiles.openfreemap.org";
const placeName: ExpressionSpecification = ["coalesce", ["get", "name_en"], ["get", "name"]];

// The Earth from orbit: Natural Earth's land cover, relief and sea floor, graded down to a cool
// night, with the city lights of NASA Black Marble in the same picture. Self-hosted, made by
// pipeline/orbyt/sources/earth.py. It is kept dark and blue on purpose: the NO2 is added to it
// as warm light, so the only warm colour on the globe is the data, and the legend stays true.
// Close in the vector map takes over: first its crisp coast, then its land.
export const EARTH_TILES_PATH = "/tiles/earth/{z}/{x}/{y}.webp";
export const EARTH_TILES_MAX_ZOOM = 4;
export const EARTH_ATTRIBUTION = "Made with Natural Earth | Night lights: NASA Black Marble";
const EARTH_FADE_FROM_ZOOM = 5;
const EARTH_FADE_TO_ZOOM = 7.5;
const COAST_FROM_ZOOM = 3.5;
const COAST_TO_ZOOM = 5;

/**
 * Once the picture of the Earth is there, it covers the plain land colour completely until it
 * starts to fade. So the land is not drawn under it: one layer less over the whole globe.
 */
export function hideLandUnderEarth(map: MapLibreMap): void {
  if (!map.isSourceLoaded("earth")) return; // no picture, the land stays
  map.setLayerZoomRange("land", EARTH_FADE_FROM_ZOOM, 24);
}

export const nightStyle: StyleSpecification = {
  version: 8,
  name: "Orbyt night",
  projection: { type: "globe" },
  // The air along the limb is drawn with the daylight (globe/daylight.ts), so MapLibre's own
  // atmosphere, a full screen pass that greys the lit side, stays off.
  sky: { "atmosphere-blend": 0 },
  glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
  sources: {
    openmaptiles: { type: "vector", url: `${TILES}/planet` },
    earth: {
      type: "raster",
      tiles: [EARTH_TILES_PATH],
      tileSize: 512,
      minzoom: 0,
      maxzoom: EARTH_TILES_MAX_ZOOM,
      attribution: EARTH_ATTRIBUTION,
    },
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": LAND } },
    {
      id: "earth",
      type: "raster",
      source: "earth",
      maxzoom: EARTH_FADE_TO_ZOOM,
      paint: {
        "raster-resampling": "linear",
        "raster-fade-duration": 300,
        "raster-opacity": ["interpolate", ["linear"], ["zoom"], EARTH_FADE_FROM_ZOOM, 1, EARTH_FADE_TO_ZOOM, 0],
      },
    },
    {
      // From orbit the picture has its own sea, so the vector water waits until the camera is
      // close enough to need a sharper coast.
      id: "water",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "water",
      minzoom: COAST_FROM_ZOOM,
      filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: {
        "fill-color": OCEAN,
        "fill-antialias": true,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], COAST_FROM_ZOOM, 0, COAST_TO_ZOOM, 1],
      },
    },
    {
      id: "boundary-country",
      type: "line",
      source: "openmaptiles",
      "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": BORDER,
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 5, 1, 10, 1.8],
      },
    },
    {
      id: "label-country-major",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      maxzoom: 8,
      filter: ["all", ["==", ["get", "class"], "country"], ["<=", ["get", "rank"], 2]],
      layout: {
        "text-field": placeName,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 1, 10, 5, 15],
        "text-max-width": 7,
      },
      paint: {
        "text-color": LABEL,
        "text-halo-color": OCEAN,
        "text-halo-width": 1,
        // From orbit the names step back, so the glow is the first thing seen.
        "text-opacity": ["interpolate", ["linear"], ["zoom"], 1.2, 0.55, 3, 1],
      },
    },
    {
      id: "label-country-minor",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      minzoom: 3,
      maxzoom: 9,
      filter: ["all", ["==", ["get", "class"], "country"], [">=", ["get", "rank"], 3], ["<=", ["get", "rank"], 4]],
      layout: {
        "text-field": placeName,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 3, 10, 7, 14],
        "text-max-width": 7,
      },
      paint: { "text-color": LABEL, "text-halo-color": OCEAN, "text-halo-width": 1 },
    },
    {
      // The smallest states wait until there is room for them.
      id: "label-country-small",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      minzoom: 5,
      maxzoom: 9,
      filter: ["all", ["==", ["get", "class"], "country"], [">=", ["get", "rank"], 5]],
      layout: {
        "text-field": placeName,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 5, 10, 8, 13],
        "text-max-width": 7,
      },
      paint: { "text-color": LABEL_MINOR, "text-halo-color": OCEAN, "text-halo-width": 1 },
    },
    {
      id: "label-city",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      minzoom: 4.5,
      filter: ["==", ["get", "class"], "city"],
      layout: {
        "text-field": placeName,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 4.5, 10, 10, 14],
        "text-max-width": 8,
      },
      paint: { "text-color": LABEL_MINOR, "text-halo-color": LAND, "text-halo-width": 1 },
    },
  ],
};
