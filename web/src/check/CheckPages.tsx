import { siteIdFromPath } from "../data/register";
import { CheckPage } from "./CheckPage";
import { SitePage } from "./SitePage";
import "./check.css";

/** The two pages of "Check a company": the search at /check and one site at /site/<name>-<id>. */
export function CheckPages({ view }: { view: "check" | "site" }) {
  if (view === "check") return <CheckPage />;
  const path = window.location.pathname;
  return <SitePage key={path} id={siteIdFromPath(path)} />;
}
