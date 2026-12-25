import { CONTACT_EMAIL } from "./credits";
import { Link } from "./Link";

/** One entry of the log. Add new entries at the top, and mirror them in CORRECTIONS.md. */
export interface Correction {
  /** ISO date the correction was published. */
  date: string;
  /** What was wrong, in plain words, and where it appeared. */
  what: string;
  /** What it said before and what it says now. */
  change: string;
  /** The data and method versions the correction applies to. */
  versions: string;
}

const CORRECTIONS: readonly Correction[] = [
  {
    date: "2026-12-25",
    what: "Shared links and pictures for 11 groups of neighbouring sites gave the total of the group as if one site had reported it.",
    change:
      "Before, for example: Santos Barosa, reported 2,016 t. Now: 2,016 t reported by 6 neighbouring sites together. Santos Barosa itself reported 500 t. No figure in the data changed.",
    versions: "Data 2026-12, method ph-emg-1.2.",
  },
  {
    date: "2026-12-23",
    what: "The panel for Auvere in Estonia gave the wrong number of facilities behind its reported total.",
    change: "Before: 5 facilities add up to 1,616 t. Now: 4 facilities. The 1,616 t is unchanged.",
    versions: "Data 2026-12, method ph-emg-1.2.",
  },
  {
    date: "2026-11-20",
    what: "The method changed from the wind at 100 m to the wind at 500 m. This entry was added on 23 December 2026.",
    change:
      "Atherinolakkos: 9,124 t before, 10,519 t now. Los Guinchos: 6,055 t before, 5,838 t now. Both are still consistent with reported. Melilla: consistent with reported at 8,115 t before, inconclusive now.",
    versions: "Data 2026-11, method ph-emg-1.2.",
  },
];

/** The /corrections page: the public log, and how to report a mistake. */
export function CorrectionsBody() {
  return (
    <>
      <p>
        This is the public log of corrections to figures, verdicts and wording on Orbyt Earth. Each
        entry gives the date, what was wrong, what it said before, what it says now, and the data
        and method version it applies to. Newest first. Entries are not removed.
      </p>

      <h2>Log</h2>
      {CORRECTIONS.length === 0 ? (
        <p>No corrections have been published yet.</p>
      ) : (
        <ol className="correction-log">
          {CORRECTIONS.map((c) => (
            <li key={`${c.date}-${c.what}`}>
              <time dateTime={c.date}>{c.date}</time>
              <p>{c.what}</p>
              <p className="text-text-3">{c.change}</p>
              <p className="text-text-3">{c.versions}</p>
            </li>
          ))}
        </ol>
      )}

      <h2>Report a mistake or send a reply</h2>
      <p>
        If you find an error, or you run a site we show and want to respond, write to{" "}
        <a className="page-link" href={`mailto:${CONTACT_EMAIL}`}>
          {CONTACT_EMAIL}
        </a>
        . Name the facility and send a link to the page. Errors are fixed as soon as they are
        confirmed, and the fix is logged here. Replies from operators are published next to the
        finding they answer.
      </p>
      <p>
        The estimates are uncertain and are not findings of non-compliance. How they are made is on
        the{" "}
        <Link to="method" className="page-link">
          method page
        </Link>
        .
      </p>
    </>
  );
}
