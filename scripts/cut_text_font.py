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

Most pages need few of these letters in the text around the words. ``JambuText-*-common.woff2`` have
those alone, a third of the size, and the larger files are fetched only by a page that shows another
letter. Without a folder the script makes only these small files anew, from the larger ones.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from cut_fonts import FONTS, ROOT, characters_shown, drop_accented_small_capitals, ranges, to_keep
from fontTools import subset
from fontTools.ttLib import TTFont

FACES = {"Regular": ("normal", 400), "SemiBold": ("normal", 600), "Italic": ("italic", 400)}
# Charis has larger small letters. At this size the two typefaces match in a line of text.
SIZE = "106%"
# What the small files have. Firefox takes an accent from the file of the letter below it or else puts it
# in the wrong place, so these are all accents that Jambu's texts put on such letters.
COMMON = {
    *range(0x20, 0x7F),
    *map(ord, "āēīōūĀĒĪŌŪáéíóúÁÉàèìòùâêîôûäëïöüÄÖÜãẽĩõũåæœøçñÑăĕĭŏŭạảćčċĆČśšşŚŠṣṢṭṬḍḌṇṆṅṁṃḥḷḻḹṛṚṝṟṉṯḏḵžźẓŽǰǵṓ"),
    *map(ord, "ŋɑʌɔəɛɨɪʊɡɣʈɖɳɽɲʃʒʦʣʔʰʱʷʸʻˀˈːδ\u00a0‘’“”–—−…·•×°√←→↑↓✓∅◊¹²³₁₂§†′"),
    *(0x300, 0x301, 0x302, 0x303, 0x304, 0x306, 0x307, 0x308, 0x30A, 0x30B, 0x30C, 0x30D, 0x310, 0x311, 0x313),
    *(0x31A, 0x31B, 0x31C, 0x31E, 0x320, 0x321, 0x322, 0x323, 0x324, 0x325, 0x328, 0x329, 0x32A, 0x32C, 0x32D),
    *(0x32E, 0x32F, 0x330, 0x331, 0x332, 0x335, 0x339, 0x33B, 0x345, 0x35C, 0x35E, 0x361, 0x1DF4),
}


def how_to_cut() -> subset.Options:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features += ["smcp", "onum", "lnum", "tnum", "pnum"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 10, 13, 14]
    options.notdef_outline = True
    options.drop_tables += ["Silt", "FFTM"]  # settings for SIL's own tools
    return options


def cut(source: Path, face: str, shown: set[int]) -> None:
    options = how_to_cut()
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
    subset.save_font(font, str(FONTS / f"JambuText-{face}.woff2"), options)


def cut_common(face: str) -> None:
    options = how_to_cut()
    font = subset.load_font(str(FONTS / f"JambuText-{face}.woff2"), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=COMMON & set(font.getBestCmap()))
    subsetter.subset(font)
    subset.save_font(font, str(FONTS / f"JambuText-{face}-common.woff2"), options)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("source", nargs="?", type=Path, help="folder with the Gentium-*.ttf files")
    parser.add_argument("database", nargs="?", type=Path, default=ROOT / ".dbwork/jambu.db")
    arguments = parser.parse_args()
    shown = characters_shown(arguments.database) if arguments.source else set()
    rules = ""
    for face in FACES:
        if arguments.source:
            cut(arguments.source, face, shown)
        cut_common(face)
    for part in ("", "-common"):
        for face, (style, weight) in FACES.items():
            path = FONTS / f"JambuText-{face}{part}.woff2"
            kept = set(TTFont(path).getBestCmap())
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
            print(f"{path.name}: {len(kept)} characters, {path.stat().st_size / 1000:.0f} KB")
    (FONTS / "text.css").write_text(
        "/* Written by scripts/cut_text_font.py, which explains it. Do not edit.\n"
        "   Each list names exactly the characters that its file has; others come from Charis. The files\n"
        "   with the common letters come last, because browsers take the last rule that has a character. */\n" + rules,
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
