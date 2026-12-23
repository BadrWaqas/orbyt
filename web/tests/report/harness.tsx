import { createRoot } from "react-dom/client";

import { makeReport } from "../../src/report/generate";
import { ReportButton } from "../../src/report/ReportButton";

// The button on its own, for the site named in ?id=. Served by the dev server only.
const id = new URLSearchParams(window.location.search).get("id") ?? "";
createRoot(document.getElementById("root")!).render(<ReportButton siteId={id} />);

/** Lays out many reports without saving them, for tests/report/layout.mjs. */
Object.assign(window, {
  measure: async (ids: string[]) => {
    const out = [];
    for (const site of ids) {
      const { contentEnd, footTop, missing, blob } = await makeReport(site);
      out.push({ site, gap: footTop - contentEnd, missing, bytes: blob.size });
    }
    return out;
  },
});
