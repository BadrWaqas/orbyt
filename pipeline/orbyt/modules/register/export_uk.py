"""Fetch the UK register and write its lookup, separate from the EU one.

    uv run orbyt register uk

Writes ``web/public/data/v1/register-uk/`` in the shape of ``register/`` (export.py), with the UK
register's own source and licence in its index. ``register/`` is only read, to make sure that no
site id is in both. Every file is checked before it replaces an earlier one. The site does not
read this folder yet: docs/uk-norway.md lists what that needs.

Two things differ from the EU lookup:
- No UK site has a satellite finding, so none links to one.
- ``surroundings`` counts UK sites only. Near the Irish border it misses sites on the other side.
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

from orbyt.core import contracts as c
from orbyt.core import publish
from orbyt.modules.register import export
from orbyt.sources import uk_prtr

OUT_DIR = export.OUT_DIR.with_name("register-uk")


def id_key(register_id: str) -> str:
    """What is hashed into the site id. The prefix keeps it apart from the EEA's ids."""
    return f"UK-PRTR:{register_id}"


def build(
    paths: dict[int, Path],
) -> tuple[c.RegisterIndex, dict[str, dict[str, c.RegisterDetail]]]:
    return export.assemble(
        uk_prtr.read_sites(paths),
        source=uk_prtr.SOURCE,
        source_url=uk_prtr.SOURCE_URL,
        licence=uk_prtr.LICENCE,
        id_key=id_key,
    )


def check_no_shared_ids(index: c.RegisterIndex, eu_dir: Path = export.OUT_DIR) -> None:
    eu = json.loads((eu_dir / "index.json").read_text(encoding="utf-8"))
    shared = {r[0] for r in eu["rows"]} & {r[0] for r in index.rows}
    if shared:
        raise ValueError(f"site ids in both registers: {sorted(shared)}")


def write(
    index: c.RegisterIndex,
    shards: dict[str, dict[str, c.RegisterDetail]],
    out_dir: Path = OUT_DIR,
) -> None:
    """Write next to ``out_dir``, validate, and only then put the new folder in its place."""
    fresh = out_dir.with_name(f".{out_dir.name}.part")
    shutil.rmtree(fresh, ignore_errors=True)
    export.write(index, shards, fresh)
    publish.validate_register(fresh, set())
    if out_dir.exists():
        shutil.rmtree(out_dir)
    fresh.rename(out_dir)


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch the UK register and write its lookup")
    parser.add_argument("--raw", type=Path, default=uk_prtr.RAW_DIR, help="folder of the XML files")
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--force", action="store_true", help="download again")
    args = parser.parse_args()
    if args.out.resolve() == export.OUT_DIR.resolve():
        parser.error("the UK lookup needs its own folder")
    index, shards = build(uk_prtr.download(uk_prtr.MEDIA_IDS, args.raw, args.force))
    check_no_shared_ids(index)
    write(index, shards, args.out)
    details = [d for shard in shards.values() for d in shard.values()]
    only_excl = sum(1 for d in details if d.co2_excl_biomass and not d.co2)
    print(
        f"{len(details)} UK sites, latest year {index.latest_year}. "
        f"{sum(d.lat is None for d in details)} without a usable position. "
        f"{only_excl} with CO2 excluding biomass only. Wrote {args.out}"
    )


if __name__ == "__main__":
    main()
