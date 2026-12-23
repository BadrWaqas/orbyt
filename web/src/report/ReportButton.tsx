import { useState } from "react";

interface Props {
  /** A register site: its 8 character id, or the same id as a subject ("ph-eu-a43eff1e"). */
  siteId: string;
  className?: string;
}

/**
 * "Download report": a one-page PDF about a register site, made in the browser. The code that
 * makes it is fetched on the first press. A subject outside the EU register (a US test site) has
 * no register entry to report on, so there the button is not shown.
 */
export function ReportButton({ siteId, className = "button-secondary" }: Props) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");
  const id = /^(?:ph-eu-)?([0-9a-f]{8})$/.exec(siteId)?.[1];
  if (!id) return null;

  const download = async () => {
    if (state === "working") return;
    setState("working");
    try {
      const { downloadReport } = await import("./generate");
      await downloadReport(id);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <button type="button" className={className} aria-disabled={state === "working"} onClick={download}>
      <span aria-live="polite">
        {state === "working"
          ? "Making the report"
          : state === "failed"
            ? "Could not make the report. Try again"
            : "Download report"}
      </span>
    </button>
  );
}
