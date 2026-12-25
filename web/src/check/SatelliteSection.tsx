import { PlumeHero } from "../charts/PlumeHero";
import { useFindingDetail } from "../data/findings";
import { CHAINED } from "../data/footprint";
import { formatTonnes } from "../data/format";
import type { RegisterDetail, RegisterSite } from "../data/register";
import { sitePath } from "../data/register";
import type { Finding, NoCheckReason } from "../data/types";
import { hrefFor } from "../app/route";
import { ClusterNote } from "../panels/ValidationCheck";
import { FigureVersion, GapCaveat } from "../panels/FindingNotes";
import { VERDICT_LABEL, VerdictBlock, VerdictIcon } from "../panels/VerdictBlock";
import { Nox } from "./gas";
import { SiteLink } from "./SiteLink";

/** The quality checks an estimate has to pass (METHODS.md 4), as the reason it did not. */
const GATE: Record<string, string> = {
  too_few_days: "there were too few clear days",
  poor_fit: "the measurements did not fit the shape of a plume well",
  source_offset: "the plume did not start at the site",
  lifetime_out_of_range: "the plume faded at a rate outside the range we accept",
  low_signal_to_noise: "the signal was too noisy",
};

/** Why there is no check, in a few words. The section says the same and then explains. */
const NO_CHECK_LABEL: Record<NoCheckReason, string> = {
  part_of_tested: "Counted in the check of a site nearby",
  no_recent_nox: "No recent NO\u2093 figure to check",
  no_location: "No location to look at",
  too_small: "Too small for this satellite method",
  near_others: "Too close to other sources",
  not_tested: "Not in our test list",
};

/** The same two cases as noEstimateReason in web/src/report/model.ts. */
const inTestRun = (detail: RegisterDetail) => detail.nox.at(-1)?.[0] === 2024;

/** The label for one site, the same words at the top of its page, in its section and on /near. */
export const noCheckLabel = (detail: RegisterDetail) =>
  detail.no_check === "not_tested" && inTestRun(detail)
    ? "Too close to other pollution to check"
    : NO_CHECK_LABEL[detail.no_check];

const joined = (parts: string[]) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

interface Props {
  site: RegisterSite;
  detail: RegisterDetail;
  /** The Pollution Hunter finding of this site, where there is one. */
  finding: Finding | null;
}

/** What the satellite saw. Only NOx is ever checked, and only a published finding has a number. */
export function SatelliteSection({ site, detail, finding }: Props) {
  if (finding?.observed) return <Estimate finding={finding} />;
  if (finding?.verdict === "inconclusive") return <Tried finding={finding} />;
  return <NoCheck site={site} detail={detail} />;
}

function Estimate({ finding }: { finding: Finding }) {
  const { observed, claimed, period, cluster } = finding;
  const detail = useFindingDetail(finding.id);
  const evidence = detail.status === "ready" ? detail.data.evidence : null;
  if (!observed) return null;
  const n = claimed?.n_facilities ?? 1;
  return (
    <>
      {evidence ? (
        <PlumeHero src={evidence.stack_image} stack={evidence.stack} year={period.label} />
      ) : (
        detail.status === "loading" && <div className="plume-hero plume-hero-wait skeleton-block" />
      )}
      <div className="pair check-pair">
        <div>
          <p className="label">Reported</p>
          <p className="pair-record">
            {claimed ? formatTonnes(claimed.value) : "None"}
            {claimed && <span className="unit">t</span>}
          </p>
          <p className="record-source mt-2">
            <Nox />, {period.label}
            {n > 1 && `, ${n} sites, ${CHAINED}`}
          </p>
        </div>
        <div>
          <p className="label">Satellite estimate</p>
          <p className="pair-instrument">
            {formatTonnes(observed.value)}
            <span className="unit">t</span>
          </p>
          <p className="instrument-note mt-2">
            {formatTonnes(observed.lo)} to {formatTonnes(observed.hi)}, 95% interval
            {observed.interval_basis === "sampling" && " for sampling noise only"}
          </p>
          {observed.n_days != null && <p className="instrument-note">From {observed.n_days} clear days</p>}
        </div>
      </div>
      <div className="check-verdict">
        <VerdictBlock finding={finding} />
        {cluster && <ClusterNote cluster={cluster} />}
      </div>
      <p>
        The range on the bar is wider than the interval above, because it also holds the error we found
        when we tested the method against US stack monitors.
      </p>
      <GapCaveat finding={finding} detail={detail.status === "ready" ? detail.data : null} />
      <FigureVersion finding={finding} />
      <p>
        <SiteLink className="button-secondary" href={hrefFor("module", finding.subject.id)}>
          See the plume and the evidence
        </SiteLink>
      </p>
    </>
  );
}

function Tried({ finding }: { finding: Finding }) {
  const detail = useFindingDetail(finding.id);
  const period =
    detail.status === "ready"
      ? detail.data.comparison?.periods.find((p) => String(p.year) === finding.period.label)
      : undefined;
  const gates = (period?.gates_failed ?? []).map((g) => GATE[g]).filter(Boolean);
  const n = finding.claimed?.n_facilities ?? 1;
  return (
    <>
      <p className="check-lead check-lead-icon">
        <VerdictIcon verdict="inconclusive" />
        {VERDICT_LABEL.inconclusive}
      </p>
      <p>
        We ran the satellite check for {finding.period.label} and the result did not pass our quality checks
        {gates.length > 0 ? `: ${joined(gates)}` : ""}. We publish no number in that case.
      </p>
      {n > 1 && finding.claimed && (
        <p>
          The check covers a group of {n} register sites, {CHAINED}, because a satellite sees nearby sites as
          one plume. They reported {formatTonnes(finding.claimed.value)} t of <Nox /> between them.
        </p>
      )}
    </>
  );
}

function NoCheck({ site, detail }: { site: RegisterSite; detail: RegisterDetail }) {
  const around = detail.surroundings;
  const doubtful = site.year_nox !== null && (detail.unusual?.nox ?? []).includes(site.year_nox);
  const doubt = doubtful && (
    <p>
      The reported <Nox /> figure stands out (see above), so the site may really be smaller than this suggests.
    </p>
  );
  switch (detail.no_check) {
    case "part_of_tested":
      return (
        <>
          <p className="check-lead">Counted in the check of a site nearby</p>
          <p>
            A satellite sees nearby sites as one plume, so this site has no estimate of its own. It is one of
            the sites counted in the check of{" "}
            {detail.part_of && (
              <SiteLink
                className="page-link"
                href={sitePath({ id: detail.part_of.ph_id.replace("ph-eu-", ""), name: detail.part_of.name })}
              >
                {detail.part_of.name}
              </SiteLink>
            )}
            .
          </p>
        </>
      );
    case "no_recent_nox":
      return (
        <>
          <p className="check-lead">
            No recent <Nox /> figure to check
          </p>
          <p>
            {site.year_nox === null ? (
              <>
                This site has no <Nox /> report in the register.
              </>
            ) : (
              <>
                This site last reported <Nox /> for {site.year_nox}.
              </>
            )}{" "}
            The satellite check needs a recent <Nox /> figure to compare with.
          </p>
        </>
      );
    case "no_location":
      return (
        <>
          <p className="check-lead">No location to look at</p>
          <p>The register gives no coordinates for this site, so we do not know where to measure.</p>
        </>
      );
    case "too_small":
      return (
        <>
          <p className="check-lead">Too small for this satellite method</p>
          {around && (
            <>
              <SizeBar value={around.footprint_t} limit={around.min_reliable_t} withinKm={around.n_others > 0 ? around.footprint_km : null} />
              <p>
                {around.n_others > 0
                  ? `This site and ${around.n_others} other register ${around.n_others === 1 ? "site" : "sites"} within ${around.footprint_km} km reported ${formatTonnes(around.footprint_t)} t of `
                  : `This site reported ${formatTonnes(around.footprint_t)} t of `}
                <Nox /> for {around.year}
                {around.n_others === 0 && `, and no other register site within ${around.footprint_km} km reported any`}. In
                our tests against measured power plants, almost no estimate below{" "}
                {formatTonnes(around.min_reliable_t)} t passed the quality checks.
              </p>
            </>
          )}
        </>
      );
    case "near_others":
      return (
        <>
          <p className="check-lead">Too close to other sources</p>
          {around && (
            <ul>
              {around.others_t > 0 && (
                <li>
                  {around.n_others} other register {around.n_others === 1 ? "site" : "sites"} within{" "}
                  {around.footprint_km} km reported {formatTonnes(around.others_t)} t of <Nox /> for {around.year}.
                </li>
              )}
              {around.neighbour && (
                <li>
                  {around.neighbour.name}, {Math.round(around.neighbour.distance_km)} km away, reported{" "}
                  {formatTonnes(around.neighbour.reported_t)} t.
                </li>
              )}
            </ul>
          )}
          <p>Seen from orbit the plumes mix, so an estimate could not be tied to this site.</p>
          {doubt}
        </>
      );
    default: {
      const inRun = inTestRun(detail);
      return (
        <>
          <p className="check-lead">{noCheckLabel(detail)}</p>
          <p>
            {inRun
              ? "By its reported amount this site is large enough. But a large city or another pollution hotspot is close enough to blur its plume, so an estimate could not be tied to this site."
              : "The 2024 register values decided which sites were tested, and this site has none."}
          </p>
          {doubt}
        </>
      );
    }
  }
}

/** How the reported NOx compares with the size the method needs. A bar with one mark. */
function SizeBar({ value, limit, withinKm }: { value: number; limit: number; withinKm: number | null }) {
  const share = Math.min(value / limit, 1) * 100;
  return (
    <div className="check-size" role="img" aria-label={`${formatTonnes(value)} t reported${withinKm === null ? "" : ` within ${withinKm} km`}, of the ${formatTonnes(limit)} t needed`}>
      <div className="check-size-track">
        <span style={{ width: `max(3px, ${share}%)` }} />
      </div>
      <p className="axis-text" aria-hidden="true">
        <span>
          {formatTonnes(value)} t reported{withinKm !== null && ` within ${withinKm} km`}
        </span>
        <span>about {formatTonnes(limit)} t needed</span>
      </p>
    </div>
  );
}
