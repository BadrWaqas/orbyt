"""The fonts of the site report (web/src/report/assets/*.ttf), cut from the site's own fonts.

    cd web && uv run --no-project --with fonttools --with brotli python scripts/make-report-fonts.py

A PDF needs plain TrueType files, and the site ships variable WOFF2 files split by alphabet. This
fixes each font at one weight and width, joins the alphabets the register uses (Latin, Greek and
Cyrillic) and drops hinting and layout tables, which the report does not use.

Both fonts are under the SIL Open Font License, which reserves the names "Mona" and "Source" for
the originals. These are modified copies, so they carry other names. The licences are copied next
to the files.
"""

from __future__ import annotations

import io
import shutil
import tempfile
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEB = Path(__file__).resolve().parents[1]
SOURCE = WEB / "node_modules" / "@fontsource-variable"
OUT = WEB / "src" / "report" / "assets"

SERIF = ("cyrillic-ext", "cyrillic", "greek", "latin-ext", "latin")
SANS = ("latin-ext", "latin")

# out name, package, file pattern, alphabets, axes
FONTS = [
    ("record-regular", "source-serif-4", "source-serif-4-{}-wght-normal.woff2", SERIF, {"wght": 400}),
    ("instrument-regular", "mona-sans", "mona-sans-{}-standard-normal.woff2", SANS, {"wght": 400, "wdth": 100}),
    ("instrument-wide", "mona-sans", "mona-sans-{}-standard-normal.woff2", SANS, {"wght": 600, "wdth": 112}),
]  # fmt: skip

# Latin with accents, Greek, Cyrillic, and the punctuation of the page.
KEEP = [
    *range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x218, 0x21C), *range(0x370, 0x400),
    *range(0x400, 0x460), 0x1E9E, *range(0x2010, 0x2027), 0x2039, 0x203A, 0x20AC, 0x2116, 0x2212,
]  # fmt: skip


def cut(path: Path, axes: dict[str, float]) -> TTFont:
    font = TTFont(path)
    fixed = {a.axisTag: axes.get(a.axisTag, a.defaultValue) for a in font["fvar"].axes}
    font = instantiateVariableFont(font, fixed)
    options = Options(layout_features=[], hinting=False, notdef_outline=True, glyph_names=False)
    options.drop_tables += ["GSUB", "GPOS", "GDEF", "STAT", "MVAR", "HVAR", "DSIG", "gasp"]
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=KEEP)
    subsetter.subset(font)
    font.flavor = None
    return font


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, package, pattern, alphabets, axes in FONTS:
        with tempfile.TemporaryDirectory() as tmp:
            parts = []
            for i, alphabet in enumerate(alphabets):
                part = Path(tmp) / f"{i}.ttf"
                cut(SOURCE / package / "files" / pattern.format(alphabet), axes).save(part)
                parts.append(str(part))
            font = Merger().merge(parts)
        family = "Orbyt Report " + name.replace("-", " ").title()
        post = "OrbytReport-" + name.title().replace("-", "")
        for record in list(font["name"].names):
            if record.nameID in (1, 4, 16):
                record.string = family
            elif record.nameID in (3, 6):
                record.string = post
            elif record.nameID not in (0, 2, 13, 14):
                font["name"].removeNames(nameID=record.nameID)
        font["post"].formatType = 3.0
        buffer = io.BytesIO()
        font.save(buffer)
        (OUT / f"{name}.ttf").write_bytes(buffer.getvalue())
        cmap = font.getBestCmap()
        print(f"{name}: {len(cmap)} characters, {len(buffer.getvalue()) / 1000:.0f} KB")
        shutil.copyfile(SOURCE / package / "LICENSE", OUT / f"LICENSE-{package}.txt")


if __name__ == "__main__":
    main()
