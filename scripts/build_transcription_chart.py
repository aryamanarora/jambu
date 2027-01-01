#!/usr/bin/env python3
"""Count how the sources of Jambu write each of its letters.

Every source has a table in the data repository, ``../data/conversion/<source>.txt``, that turns its own
spelling into Jambu's. This script counts in how many of these tables a spelling stands for a letter, and
writes that to ``src/lib/transcriptionChart.json`` for the page ``/transcription``. The file is committed,
so the site can be built without the data repository beside it. Run it again when new sources have come in.

Run from the root of this repository::

    python3 scripts/build_transcription_chart.py
    python3 scripts/build_transcription_chart.py --check    # fail if the committed copy is stale
"""

from __future__ import annotations

import argparse
import json
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONVERSION = ROOT.parent / "data/conversion"
OUTPUT = ROOT / "src/lib/transcriptionChart.json"

# house.txt lists the characters that Jambu uses, and cdial-post goes over words that are converted already:
# neither says how a source writes a sound.
EXCLUDED_PROFILES = {"house", "cdial-post"}
# A spelling that one table alone has may be a slip or a peculiarity of its book.
ENOUGH = 2


def read_profile(path: Path) -> set[tuple[str, str]]:
    """The spellings in one table with the letters of Jambu for them. Capitals that only begin a sentence
    are left out: they stand for the same letter as the small ones."""
    pairs = set()
    for line in path.read_text(encoding="utf-8").splitlines()[1:]:
        spelling, letter, *_ = [*(unicodedata.normalize("NFC", part) for part in line.split("\t")), "", ""]
        if spelling.strip() and any(unicodedata.category(c)[0] in "LM" for c in letter):
            pairs.add((spelling, letter))
    return {(spelling, letter) for spelling, letter in pairs if spelling == spelling.lower() or (spelling.lower(), letter) not in pairs}


def build(conversion_dir: Path) -> dict:
    profiles = sorted(path for path in conversion_dir.glob("*.txt") if path.stem not in EXCLUDED_PROFILES)
    if not profiles:
        raise SystemExit(f"no sound profiles found under {conversion_dir}")
    letters: dict[str, Counter] = {}
    for path in profiles:
        for spelling, letter in read_profile(path):
            letters.setdefault(letter, Counter())[spelling] += 1
    often = {
        letter: {spelling: n for spelling, n in sorted(spellings.items(), key=lambda item: (-item[1], item[0])) if n >= ENOUGH}
        for letter, spellings in sorted(letters.items())
    }
    return {"profiles": len(profiles), "letters": {letter: spellings for letter, spellings in often.items() if spellings}}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--conversion", type=Path, default=DEFAULT_CONVERSION)
    parser.add_argument("--check", action="store_true", help="fail if the committed copy is stale")
    args = parser.parse_args()

    payload = json.dumps(build(args.conversion), ensure_ascii=False, indent=0) + "\n"
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != payload:
            print(f"{OUTPUT.relative_to(ROOT)} is stale; re-run this script", file=sys.stderr)
            return 1
        print(f"{OUTPUT.relative_to(ROOT)} is up to date")
        return 0

    OUTPUT.write_text(payload, encoding="utf-8")
    data = json.loads(payload)
    print(
        f"wrote {OUTPUT.relative_to(ROOT)}: "
        f"{len(data['letters'])} letters from {data['profiles']} tables"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
