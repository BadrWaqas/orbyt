import { useSyncExternalStore } from "react";

import { currentRoute, go, onRoute, type Route } from "../app/route";

// The guided tour's place, and its one rule about the address: starting the tour adds a single
// history entry, and every step rewrites that entry. So Back leaves for the home screen from any
// step, and closing half way leaves an ordinary address that can be shared. The tour itself is
// never in the address: a link or a reload shows the view without it.
//
// It never starts by itself. The only caller of start() is the button on the home screen.

export const TOUR_STEPS = 6;

let step: number | null = null;
let expected: Route | null = null;
let moving = false;

const listeners = new Set<() => void>();
function set(next: number | null) {
  step = next;
  for (const listener of listeners) listener();
}

/** Change the view on the tour's behalf, and remember where that put the visitor. */
function move(change: () => void) {
  moving = true;
  try {
    change();
  } finally {
    moving = false;
  }
  expected = currentRoute();
}

// The visitor is free to use the site during the tour. Going anywhere else ends it.
onRoute(() => {
  if (step === null || moving) return;
  const now = currentRoute();
  if (now.view !== expected?.view || now.selectedId !== expected.selectedId) set(null);
});

export const tour = {
  /** `open` shows the first step's view and adds the one history entry. */
  start(open: () => void) {
    move(open);
    set(0);
  },
  /** Go to a step whose view is at `href`. */
  show(index: number, href: string) {
    move(() => go(href, true));
    set(index);
  },
  /** End it here, or at another address that takes the tour's place in the history. */
  end(href?: string) {
    if (href) move(() => go(href, true));
    set(null);
  },
};

/** While this is true the tour's card has the keyboard, so a view that opens must not take it. */
export const touring = () => step !== null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The step on show, from 0, or null when there is no tour. */
export function useTourStep(): number | null {
  return useSyncExternalStore(subscribe, () => step);
}
