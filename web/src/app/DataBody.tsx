import { Link } from "./Link";
import { useFields, useManifest } from "../data/findings";
import { NO2_ATTRIBUTION } from "../modules/pollution-hunter/no2";

const BASE = "/data/v1/pollution-hunter";

const DOWNLOADS = [
  { href: `${BASE}/findings.csv`, name: "findings.csv", text: "One row per facility, for spreadsheets." },
  { href: `${BASE}/findings.parquet`, name: "findings.parquet", text: "The same rows, for DuckDB, pandas and R." },
  { href: `${BASE}/findings.json`, name: "findings.json", text: "The file the globe and the results page read." },
  { href: `${BASE}/validation.json`, name: "validation.json", text: "The check against US stack monitors, plant by plant." },
  { href: "/data/v1/manifest.json", name: "manifest.json", text: "Data version, method version and build time." },
];

function Fields() {
  const fields = useFields();
  if (fields.status === "loading") return <p className="text-text-3">Loading the field list.</p>;
  if (fields.status === "error") {
    return (
      <p>
        Could not load the field list.{" "}
        <button type="button" className="text-button underline underline-offset-4" onClick={fields.retry}>
          Try again
        </button>
      </p>
    );
  }
  return (
    <table className="fields">
      <caption className="sr-only">Columns of findings.csv and findings.parquet</caption>
      <thead>
        <tr>
          <th scope="col">Column</th>
          <th scope="col">What it holds</th>
        </tr>
      </thead>
      <tbody>
        {fields.data.map((f) => (
          <tr key={f.name}>
            <th scope="row">{f.name}</th>
            <td className="text-text-2">{f.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The /data page: the files behind every number, and what each column means. */
export function DataBody() {
  const manifest = useManifest();
  const module = manifest.status === "ready" ? manifest.data.modules[0] : null;
  return (
    <>
      <p>
        Every facility figure on Orbyt Earth is in a file you can download and check. If you reuse the
        files, keep the credits under &quot;Sources&quot; below. Each source keeps its own terms.
      </p>
      {manifest.status === "ready" && module && (
        <p className="text-[14px] leading-5 text-text-3">
          Data version {manifest.data.data_version}, method {module.method_version}, built{" "}
          {manifest.data.built_at.slice(0, 10)}.
        </p>
      )}

      <h2>Downloads</h2>
      <ul className="download-list">
        {DOWNLOADS.map((d) => (
          <li key={d.name}>
            <a href={d.href} download>
              {d.name}
              <span>{d.text}</span>
            </a>
          </li>
        ))}
      </ul>
      <p>
        Each facility also has a detail file, at{" "}
        <code>{BASE}/finding/&lt;finding_id&gt;.json</code>. It holds the reported figures by
        year and, where we ran the method, the checks, the stacked curve, the days used and the
        rolling estimates.
      </p>

      <h2>Columns</h2>
      <p>
        There is one row for each facility, for the year in the period column. A blank cell means
        there is no value, for example no estimate where the method was not run or a quality check failed. Tonnes are NOx expressed as NO
        <sub>2</sub> mass. Intervals marked &quot;sampling&quot; cover the noise from the days used and
        not the systematic uncertainty.
      </p>
      <Fields />

      <h2>Sources</h2>
      <ul>
        <li>Satellite NO<sub>2</sub>: {NO2_ATTRIBUTION}.</li>
        <li>Reported emissions, Europe: EEA Industrial Reporting database, European Environment Agency.</li>
        <li>US stack monitors: EPA Clean Air Markets Program Data, read from PUDL (Catalyst Cooperative, CC BY 4.0).</li>
        <li>Other US sources near the test sites: EPA National Emissions Inventory 2023.</li>
        <li>Wind: ERA5 hourly, Copernicus Climate Change Service.</li>
      </ul>
      <p>
        Estimates are uncertain and are not findings of non-compliance. How they are made is on the{" "}
        <Link to="method" className="nav-link">
          method page
        </Link>
        .
      </p>
    </>
  );
}
