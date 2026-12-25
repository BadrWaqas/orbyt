import { useState } from "react";

import { Chem } from "../app/Chem";
import { Link } from "../app/Link";
import { METHOD_STEPS } from "../app/methodText";
import { formatOneDecimal, formatTonnes } from "../data/format";
import type { Finding, FindingDetail } from "../data/types";
import { methodDiagrams } from "./MethodDiagrams";

// PLAN.md 9.6, MethodDrawer: five steps, numbered because it is a sequence. Each step carries
// this facility's own number where there is one, and a small diagram drawn from its own data.

function stepFacts(finding: Finding): (string | null)[] {
  const o = finding.observed;
  if (!o) return [null, null, null, null, null];
  return [
    o.n_days ? `${o.n_days} usable days for ${finding.period.label}.` : null,
    null,
    null,
    o.lifetime_h ? `Fitted lifetime of NO2 in the plume: ${formatOneDecimal(o.lifetime_h)} hours.` : null,
    `Estimate ${formatTonnes(o.value)} t, 95% interval ${formatTonnes(o.lo)} to ${formatTonnes(o.hi)} t (sampling only).`,
  ];
}

interface Props {
  finding: Finding;
  /** The facility's detail file, for the diagrams. Null until it has loaded: the words stand alone. */
  detail: FindingDetail | null;
}

export function MethodDrawer({ finding, detail }: Props) {
  // The diagrams are made on the first opening, so a closed drawer costs nothing.
  const [opened, setOpened] = useState(false);
  const { observed } = finding;
  if (!observed) return null;
  const facts = stepFacts(finding);
  const { evidence, profile, days } = detail ?? {};
  const diagrams =
    opened && evidence && profile && days ? methodDiagrams({ finding, observed, evidence, profile, days }) : [];
  return (
    <details className="method-drawer" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>How we know</summary>
      <ol>
        {METHOD_STEPS.map((s, i) => (
          <li key={s.title}>
            <strong>{s.title}.</strong> <Chem text={s.text} />
            {facts[i] && <span className="method-fact"><Chem text={facts[i]} /></span>}
            {diagrams[i] && <span className="method-diagram">{diagrams[i]}</span>}
          </li>
        ))}
      </ol>
      <p className="mt-2">
        <Link to="method" className="nav-link">
          Read the full method
        </Link>
      </p>
    </details>
  );
}
