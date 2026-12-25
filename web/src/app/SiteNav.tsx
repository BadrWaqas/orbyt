import { useEffect, useRef, useState } from "react";

import { Link } from "./Link";
import type { View } from "./route";

// The site's links: what a visitor can do first, then what they can read. On a wide window they
// stand in a row. On a narrow one they are behind a Menu button, with room to touch each.
// Styles are in design/index.css under "The site's links".

const LINKS: readonly { to: View; name: string }[] = [
  { to: "check", name: "Check a company" },
  { to: "near", name: "Near me" },
  { to: "module", name: "Globe" },
  { to: "leaderboard", name: "Results" },
  { to: "story", name: "How it works" },
  { to: "about", name: "About" },
];
/** Only in the menu, where there is room. In the row they are left to the footer. */
const MORE: readonly { to: View; name: string }[] = [
  { to: "method", name: "Method" },
  { to: "data", name: "Data" },
];

interface Props {
  view: View;
  /** A facility's panel is open and needs the corner. */
  hidden: boolean;
  /** Opens the globe the way the home screen's button does. */
  onExplore: () => void;
}

export function SiteNav({ view, hidden, onExplore }: Props) {
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [view, hidden]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!nav.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const link = ({ to, name }: { to: View; name: string }, more = false) => (
    <Link
      key={to}
      to={to}
      className={`text-button nav-link${more ? " nav-more" : ""}`}
      aria-current={view === to || (to === "check" && view === "site") ? "page" : undefined}
      onNavigate={to === "module" ? onExplore : undefined}
      onClick={() => setOpen(false)}
    >
      {name}
    </Link>
  );

  return (
    <nav ref={nav} className="site-nav" aria-label="Site" inert={hidden} data-open={open}>
      <button
        ref={button}
        type="button"
        className="text-button site-menu-button"
        aria-expanded={open}
        aria-controls="site-links"
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d={open ? "M4 4l10 10M14 4L4 14" : "M2 5.5h14M2 12.5h14"} />
        </svg>
        Menu
      </button>
      <div id="site-links" className="site-links">
        {LINKS.map((l) => link(l))}
        {MORE.map((l) => link(l, true))}
      </div>
    </nav>
  );
}
