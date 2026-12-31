#!/usr/bin/env python3
"""Cut Charis to the letters that Jambu uses, so that a page loads 90 KB a style instead of 320.

``src/fonts/Charis-*.woff2`` are the complete fonts. Pages load a cut version of them, "Jambu
Serif", and fetch a complete file only when they show a character that the cut lacks. The style
sheet that this script writes, ``src/fonts/serif.css``, tells the browser which file has which
characters. The cut needs a name of its own: the licence (SIL Open Font License) reserves the
names "Charis" and "SIL" for the unchanged fonts.

Run it again when a new version of the data brings new letters. Nothing breaks until then, because
the complete files step in::

    pip install fonttools brotli
    npm run db:build                     # the data that is live now, as .dbwork/jambu.db
    python3 scripts/cut_fonts.py
"""

from __future__ import annotations

import argparse
import sqlite3
import unicodedata
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "src/fonts"
FACES = {
    "Regular": ("normal", 400),
    "Bold": ("normal", 700),
    "Italic": ("italic", 400),
    "BoldItalic": ("italic", 700),
}
PAGES = {".svelte", ".ts", ".md", ".html", ".json"}


def characters_shown(database: Path) -> set[int]:
    """Every character in the database's texts and in the pages themselves."""
    shown = set(map(chr, range(0x20, 0x7F)))
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    tables = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    for (table,) in tables:
        for row in connection.execute(f'SELECT * FROM "{table}"'):
            for value in row:
                if isinstance(value, str):
                    shown.update(value)
    connection.close()
    for path in (ROOT / "src").rglob("*"):
        if path.suffix in PAGES and path.is_file():  # a route's folder may be called coverage.json
            shown.update(path.read_text(encoding="utf-8"))
    return {ord(part) for character in shown for part in character + unicodedata.normalize("NFD", character)}


def to_keep(shown: set[int], available: set[int]) -> set[int]:
    """The characters shown, every combining accent, and the accented letters that these make up.

    Accents that Jambu does not use yet are kept too, because Firefox would take a missing one from
    the complete file and could not place it on a letter of the cut.
    """
    kept = shown & available
    kept |= {code for code in available if unicodedata.combining(chr(code))}
    for code in available:
        parts = unicodedata.normalize("NFD", chr(code))
        if len(parts) > 1 and all(ord(part) in kept for part in parts):
            kept.add(code)
    return kept


def drop_accented_small_capitals(font: TTFont) -> None:
    """Small capitals are only used for concept names, which are plain English words."""
    table = font["GSUB"].table
    plain = {font.getBestCmap()[code] for code in range(0x20, 0x7F)}
    for record in table.FeatureList.FeatureRecord:
        if record.FeatureTag == "smcp":
            for index in record.Feature.LookupListIndex:
                for rules in table.LookupList.Lookup[index].SubTable:
                    rules = getattr(rules, "ExtSubTable", rules)
                    rules.mapping = {a: b for a, b in rules.mapping.items() if a in plain}


def cut(face: str, kept: set[int]) -> Path:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features += ["smcp"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 10, 13, 14]
    options.notdef_outline = True
    options.drop_tables += ["Silt"]  # settings for SIL's own tools
    font = subset.load_font(str(FONTS / f"Charis-{face}.woff2"), options)
    drop_accented_small_capitals(font)
    names = font["name"]
    style = names.getDebugName(2)
    version = names.getDebugName(5)
    for number, text in {
        1: "Jambu Serif",
        3: f"Jambu Serif {style}, cut from Charis {version}",
        4: f"Jambu Serif {style}",
        5: f"{version}, cut",
        6: f"JambuSerif-{face}",
        10: "Charis by SIL Global, cut to the letters that Jambu uses. Complete font: https://software.sil.org/charis/",
    }.items():
        names.setName(text, number, 3, 1, 0x409)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=kept)
    subsetter.subset(font)
    path = FONTS / f"JambuSerif-{face}.woff2"
    subset.save_font(font, str(path), options)
    return path


def ranges(codes: set[int]) -> str:
    runs: list[list[int]] = []
    for code in sorted(codes):
        if runs and code == runs[-1][1] + 1:
            runs[-1][1] = code
        else:
            runs.append([code, code])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


def font_face(family: str, file: str, face: str, codes: set[int]) -> str:
    style, weight = FACES[face]
    return (
        "@font-face {\n"
        f"\tfont-family: '{family}';\n"
        f"\tfont-style: {style};\n"
        f"\tfont-weight: {weight};\n"
        "\tfont-display: swap;\n"
        f"\tsrc: url('./{file}') format('woff2');\n"
        f"\tunicode-range: {ranges(codes)};\n"
        "}\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("database", nargs="?", type=Path, default=ROOT / ".dbwork/jambu.db")
    shown = characters_shown(parser.parse_args().database)
    rules = {"Jambu Serif": "", "Charis SIL": ""}
    for face in FACES:
        whole = FONTS / f"Charis-{face}.woff2"
        available = set(TTFont(whole).getBestCmap())
        kept = to_keep(shown, available)
        path = cut(face, kept)
        rules["Jambu Serif"] += font_face("Jambu Serif", path.name, face, kept)
        rules["Charis SIL"] += font_face("Charis SIL", whole.name, face, available)
        print(
            f"{face}: {len(kept)} of {len(available)} characters, "
            f"{path.stat().st_size / 1000:.0f} of {whole.stat().st_size / 1000:.0f} KB"
        )
    (FONTS / "serif.css").write_text(
        "/* Written by scripts/cut_fonts.py, which explains it. Do not edit.\n"
        "   Each list names exactly the characters that its file has, so a browser fetches a complete\n"
        "   Charis file only for a character that the cut version lacks. */\n"
        + rules["Jambu Serif"]
        + rules["Charis SIL"],
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
