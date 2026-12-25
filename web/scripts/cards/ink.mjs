// The size and colours of the drawn share cards. render.mjs saves a card in these and a few steps between.

export const WIDTH = 1200;
export const HEIGHT = 630;

/** From src/design/tokens.css, by their names there. */
export const INK = {
  void: "#000000",
  text: "#f2f4f7",
  text2: "#aab2bd",
  text3: "#7d8794",
  ledger: "#e9e1d0",
  glow: "#ffb02e",
};

/** The map's fills. Lighter than the globe's night land, because a feed shows a card small. */
export const MAP = { sea: "#04070b", land: "#141b24", home: "#2b3643", border: "#3d4a59" };
