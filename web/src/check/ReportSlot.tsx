import type { RegisterDetail, RegisterSite } from "../data/register";

export interface ReportSlotProps {
  site: RegisterSite;
  detail: RegisterDetail;
}

/**
 * The place for the "Download report" button on a site's result page. web/src/report/ mounts it
 * here. It sits in a row of buttons, so a .button-secondary fits. Until then it draws nothing.
 */
export function ReportSlot(_: ReportSlotProps) {
  return null;
}
