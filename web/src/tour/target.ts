// Finds the part of the page a step talks about, brings it into view and marks it. The mark is an
// attribute on the real element (tour.css draws it), so it scrolls and clips with the page.

const MARK = "data-tour-target";
const GIVE_UP_MS = 8000; // a page's code or data that has not come by then
const GAP_PX = 20;
const FADE_PX = 40; // the panel's lower edge fades out while there is more below
const HEADER_PX = 76; // what the site's header covers at the top of a page

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Mark `selector` and keep it clear of the card. Returns the way to undo it. */
export function markTarget(selector: string, card: HTMLElement): () => void {
  let marked: Element | null = null;
  let scroller: HTMLElement | null = null;
  const started = performance.now();
  const look = () => {
    const found = document.querySelector(selector);
    if (found !== marked) {
      marked?.removeAttribute(MARK);
      marked = found;
      if (found) {
        found.setAttribute(MARK, "");
        scroller = found.closest<HTMLElement>(".facility-panel-scroll, .page");
        reveal(found, scroller, card);
      }
    }
    if (performance.now() - started > GIVE_UP_MS) window.clearInterval(timer);
  };
  const timer = window.setInterval(look, 120);
  look();
  return () => {
    window.clearInterval(timer);
    marked?.removeAttribute(MARK);
  };
}

function reveal(target: Element, scroller: HTMLElement | null, card: HTMLElement) {
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const over = card.getBoundingClientRect();
  const top = box.top + (scroller.classList.contains("page") ? HEADER_PX : 0) + GAP_PX;
  const sideBySide = over.left >= box.right || over.right <= box.left;
  const bottom = (sideBySide ? box.bottom : Math.min(box.bottom, over.top)) - GAP_PX;
  const at = target.getBoundingClientRect();
  if (at.top >= top && at.bottom <= bottom) return;
  // Beside the card, the least movement that shows the part keeps the most of what was there. On a
  // phone the part goes to the top, the furthest from the card.
  const below = at.bottom - (bottom - FADE_PX);
  const by = sideBySide && at.top > top ? Math.min(below, at.top - top) : at.top - top;
  scroller.scrollBy({ top: by, behavior: calm() ? "auto" : "smooth" });
}
