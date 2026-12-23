import { Link } from "../app/Link";
import { useManifest } from "../data/findings";
import { formatDay } from "../data/format";
import type { Finding, FindingDetail } from "../data/types";

// What PLAN.md 7.2 asks to stand beside every figure: what could explain a difference (rules 1
// and 4), the site flags behind the grade, and the method, data version and date (rule 6), with
// a way to report a mistake (rule 8).

// PLAN.md 4.5: sea within 15 km, and an elevation range over 300 m within 30 km.
const FLAG_TEXT: Record<string, string> = {
  coast: "the sea is within 15 km",
  terrain: "the ground rises or falls more than 300 m within 30 km",
};

/** What could explain a gap, and what the estimate is not. Only where two numbers are compared. */
export function GapCaveat({ finding, detail }: { finding: Finding; detail: FindingDetail | null }) {
  if (!finding.observed || !finding.ratio) return null;
  const flags = (detail?.comparison?.flags ?? []).map((f) => FLAG_TEXT[f] ?? f);
  const period = detail?.comparison?.periods.find((p) => String(p.year) === finding.period.label);
  const others = (period?.members.length ?? 1) - 1;
  return (
    <div className="mt-2 space-y-2 text-[12px] leading-4 text-text-3">
      {others > 0 && (
        <p>
          {others === 1 ? "One other reporting facility lies" : `${others} other reporting facilities lie`} within
          20 km and {others === 1 ? "is" : "are"} included in the reported total.
        </p>
      )}
      {flags.length > 0 && (
        <p>
          Wind and satellite readings are less reliable here: {flags.join(", and ")}.
          {finding.grade && " This lowers the grade."}
        </p>
      )}
      <p>
        Differences can come from sources that do not report, from the satellite seeing midday and not the
        average output, and from uncertainty in our method. This is an estimate, not a finding of
        non-compliance.
      </p>
    </div>
  );
}

/** The method, data version and build date behind the figures on the panel. */
export function FigureVersion({ finding }: { finding: Finding }) {
  const manifest = useManifest();
  if (manifest.status !== "ready") return null;
  const { data_version, built_at, modules } = manifest.data;
  const method = finding.observed?.method ?? modules.find((m) => m.id === finding.module)?.method_version;
  return (
    <p className="mt-3 text-[12px] leading-4 text-text-3">
      Data version {data_version}, built {formatDay(built_at.slice(0, 10))}.
      {finding.observed && method && (
        <>
          {" "}
          Estimate by{" "}
          <Link to="method" className="underline underline-offset-4 hover:text-text">
            method {method}
          </Link>
          .
        </>
      )}{" "}
      <Link to="corrections" className="underline underline-offset-4 hover:text-text">
        Report a mistake or send a reply
      </Link>
      .
    </p>
  );
}
