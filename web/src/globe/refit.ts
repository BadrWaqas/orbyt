/**
 * The zoom for a window that has changed size, for instance a phone turned on its side.
 *
 * `before` and `after` are the zooms at which the whole globe fits the old and the new window. A
 * camera that is still about there, up to `nearby` zoom steps closer in, is looking at the whole
 * globe, so the globe keeps its share of the window. Closer in the camera is looking at a place,
 * and the map keeps its scale.
 */
export function zoomAfterResize(zoom: number, before: number, after: number, nearby: number): number {
  return zoom < before + nearby ? zoom + (after - before) : zoom;
}
