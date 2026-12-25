import { loadRegisterDetail, siteOf } from "../data/register";
import { request } from "../data/request";
import type { Finding, FindingDetail, FindingsPayload, Manifest } from "../data/types";
import { drawReport, type DrawnReport } from "./draw";
import { buildReport, type ReportModel } from "./model";

// Loaded on the first press of the button and never before: this file brings the PDF library, the
// fonts and the map shapes with it.

const BASE = "/data/v1";

async function getJson<T>(path: string): Promise<T> {
  const response = await request(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

export async function makeReport(siteId: string, now = new Date()): Promise<DrawnReport & { model: ReportModel }> {
  const [detail, findings, manifest] = await Promise.all([
    loadRegisterDetail(siteId),
    getJson<FindingsPayload>(`${BASE}/pollution-hunter/findings.json`),
    getJson<Manifest>(`${BASE}/manifest.json`),
  ]);
  if (!detail) throw new Error(`no register site ${siteId}`);
  const site = siteOf(siteId, detail);
  const finding: Finding | null = findings.findings.find((f) => f.subject.id === site.ph_id) ?? null;
  const findingDetail = finding?.verdict
    ? await getJson<FindingDetail>(`${BASE}/pollution-hunter/finding/${finding.id}.json`)
    : null;
  const method = manifest.modules.find((m) => m.id === "pollution-hunter")?.method_version;
  if (!method) throw new Error("the manifest names no method version");

  const model = buildReport({
    site,
    detail,
    source: findings.source,
    lastYear: Number(findings.period),
    finding,
    findingDetail,
    dataVersion: manifest.data_version,
    methodVersion: method,
    now,
  });
  return { model, ...(await drawReport(model)) };
}

export async function downloadReport(siteId: string): Promise<void> {
  const { blob, model } = await makeReport(siteId);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = model.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
