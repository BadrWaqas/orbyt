import type { RegisterDetail, RegisterSite } from "../data/register";
import { ReportButton } from "../report/ReportButton";

export interface ReportSlotProps {
  site: RegisterSite;
  detail: RegisterDetail;
}

/** The "Download report" button of a site's result page (docs/site-report.md). */
export function ReportSlot({ site }: ReportSlotProps) {
  return <ReportButton siteId={site.id} />;
}
