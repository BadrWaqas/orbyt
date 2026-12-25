import type { ReactNode } from "react";

import { Link } from "../app/Link";

/** Context for one site's 12-month estimates, with a source. Evidence: docs/atherinolakkos-trend.md. */
export const TREND_NOTES: Readonly<Record<string, ReactNode>> = {
  "ph-eu-12a5336d": (
    <>
      The estimate falls in the windows that reach past May 2025, and later windows show no clear plume.
      One possible explanation: a{" "}
      <a
        href="https://balkangreenenergynews.com/greece-launches-attica-crete-subsea-power-interconnector/"
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-4 hover:text-text"
      >
        power cable from the mainland to Crete
      </a>{" "}
      started running on 24 May 2025. We have not confirmed how much this plant ran afterwards.{" "}
      <Link to="crete" className="underline underline-offset-4 hover:text-text">
        Read the story: the plume that disappeared
      </Link>
      .
    </>
  ),
};
