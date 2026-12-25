/** Hand the keyboard focus to the globe, or to the main part of the page where there is no globe. */
export function focusGlobe() {
  const globe = document.querySelector<HTMLElement>(".maplibregl-canvas") ?? document.querySelector("main");
  globe?.focus({ preventScroll: true });
}
