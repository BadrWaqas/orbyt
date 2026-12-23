import { useEffect } from "react";

import { timeClock, useTimeClock } from "../modules/pollution-hunter/timeClock";
import { linkedMonth, monthInAddress } from "./route";

// The month on the time rail is part of the address (PLAN.md 2.7): /explore?m=...&t=2024-06.
// The clock stays the source of truth while the page is open. The address follows it, and a link
// or the Back button sets it. A month the layer does not have is dropped by the time rail.

const MONTH_PARAM = "t"; // read by monthInAddress() in route.ts
const WRITE_DELAY_MS = 250; // a drag passes many months, and browsers limit how often this is written

/** Keep the address and the time clock in step while `active` (the module's own view). */
export function useMonthLink(active: boolean, facilityId: string | null) {
  const { month, playing } = useTimeClock();

  useEffect(() => {
    if (active && linkedMonth) timeClock.scrubTo(linkedMonth);
    // Only the page load has a linked month. Later visits to the module start at the annual mean.
  }, []);

  useEffect(() => {
    if (!active) return;
    const follow = () => {
      const linked = monthInAddress();
      if (linked) timeClock.scrubTo(linked);
      else timeClock.reset();
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [active]);

  // Opening or closing a facility writes a new address without the month, so that runs this too.
  useEffect(() => {
    if (!active || playing) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get(MONTH_PARAM) === month) return;
      if (month) url.searchParams.set(MONTH_PARAM, month);
      else url.searchParams.delete(MONTH_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }, WRITE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, facilityId, month, playing]);
}
