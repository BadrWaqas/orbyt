import { meterWanted } from "./app/flags"; // first: route.ts tidies the address

import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app/App";
import { Boundary } from "./app/Boundary";
import { markHiddenForCss } from "./app/visibility";
import { cardIdFromPath } from "./share/cardId";
import "./design/index.css";

markHiddenForCss();
if (meterWanted) void import("./app/meter").then((m) => m.showMeter());

// The share card has its own hidden route and loads on its own, so the app never pays for it.
const CardPage = lazy(() => import("./share/CardPage"));
const cardId = cardIdFromPath(window.location.pathname);

/** The last resort: something outside the globe failed. Never a black page. */
function Broken() {
  return (
    <main className="page">
      <div className="page-column">
        <h1 className="page-title">This page stopped working</h1>
        <p className="page-body">
          Reload to try again, or open the{" "}
          <a className="page-link" href="/leaderboard">
            results as a table
          </a>
          .
        </p>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary fallback={<Broken />}>
      {cardId ? (
        <Suspense fallback={null}>
          <CardPage id={cardId} />
        </Suspense>
      ) : (
        <App />
      )}
    </Boundary>
  </StrictMode>,
);
