#!/usr/bin/env python3
"""Cut Gentium, the typeface of everything but the words themselves, to the letters that Jambu uses.

This makes ``src/fonts/JambuText-*.woff2`` and the style sheet for them, ``src/fonts/text.css``,
the way cut_fonts.py makes "Jambu Serif" from Charis; the name is different for the same reason (the
SIL Open Font License reserves "Gentium" and "SIL"). A character that the cut lacks is taken from
Charis, so the complete Gentium is not part of this repository. Fetch it only to run this again::

    pip install fonttools brotli
    # Gentium-Regular.ttf, -SemiBold.ttf and -Italic.ttf from https://software.sil.org/gentium/download/
    python3 scripts/cut_text_font.py FOLDER_WITH_GENTIUM

Google Fonts' "Gentium Plus" is an older version that lacks ʰ, √ and several accents of the words.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from cut_fonts import FONTS, ROOT, characters_shown, drop_accented_small_capitals, ranges, to_keep
from fontTools import subset

FACES = {"Regular": ("normal", 400), "SemiBold": ("normal", 600), "Italic": ("italic", 400)}
# Charis has larger small letters. At this size the two typefaces match in a line of text.
SIZE = "106%"


def cut(source: Path, face: str, shown: set[int]) -> tuple[Path, set[int]]:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features += ["smcp", "onum", "lnum", "tnum", "pnum"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 10, 13, 14]
    options.notdef_outline = True
    options.drop_tables += ["Silt", "FFTM"]  # settings for SIL's own tools
    font = subset.load_font(str(source / f"Gentium-{face}.ttf"), options)
    kept = to_keep(shown, set(font.getBestCmap()))
    drop_accented_small_capitals(font)
    names = font["name"]
    version = names.getDebugName(5)
    for number, text in {
        1: "Jambu Text",
        2: "Italic" if face == "Italic" else "Regular",
        3: f"Jambu Text {face}, cut from Gentium {version}",
        4: f"Jambu Text {face}",
        5: f"{version}, cut",
        6: f"JambuText-{face}",
        10: "Gentium by SIL Global, cut to the letters that Jambu uses. Complete font: https://software.sil.org/gentium/",
    }.items():
        names.setName(text, number, 3, 1, 0x409)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=kept)
    subsetter.subset(font)
    path = FONTS / f"JambuText-{face}.woff2"
    subset.save_font(font, str(path), options)
    return path, kept


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("source", type=Path, help="folder with the Gentium-*.ttf files")
    parser.add_argument("database", nargs="?", type=Path, default=ROOT / ".dbwork/jambu.db")
    arguments = parser.parse_args()
    shown = characters_shown(arguments.database)
    rules = ""
    for face, (style, weight) in FACES.items():
        path, kept = cut(arguments.source, face, shown)
        rules += (
            "@font-face {\n"
            "\tfont-family: 'Jambu Text';\n"
            f"\tfont-style: {style};\n"
            f"\tfont-weight: {weight};\n"
            "\tfont-display: swap;\n"
            f"\tsize-adjust: {SIZE};\n"
            f"\tsrc: url('./{path.name}') format('woff2');\n"
            f"\tunicode-range: {ranges(kept)};\n"
            "}\n"
        )
        print(f"{face}: {len(kept)} characters, {path.stat().st_size / 1000:.0f} KB")
    (FONTS / "text.css").write_text(
        "/* Written by scripts/cut_text_font.py, which explains it. Do not edit.\n"
        "   Each list names exactly the characters that its file has; others come from Charis. */\n" + rules,
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
