import { Link } from "./Link";

/** "start": this browser cannot run the globe. "load": the globe's code did not arrive. */
export type GlobeFailure = "start" | "load";

/** One line for a visitor who gets the picture of the Earth in place of the live globe. */
export function GlobeNotice({ failure, className = "" }: { failure: GlobeFailure; className?: string }) {
  return (
    <p className={`globe-notice ${className}`} role="status">
      {failure === "load" ? (
        <>
          The live globe did not load.{" "}
          <button type="button" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </>
      ) : (
        <>
          This browser cannot show the live globe. See the <Link to="leaderboard">results as a table</Link>.
        </>
      )}
    </p>
  );
}
