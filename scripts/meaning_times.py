#!/usr/bin/env python3
"""
meaning_times.py — since when each word for a meaning is written down.

Many dictionaries say in which texts a word stands, and data's texts.csv knows when these were written.
So the words for 'horse' can be put in the order of their texts: áśva in the Rigveda, gʰōṭa in
Āpastamba's Śrautasūtra, and both in the songs of Kabīr.

  * A word has a meaning only if one part of its gloss says so, as in meaning_changes.py. 'To give',
    from which 'to set on fire' is made, is no word for fire.
  * The words stand with the old word that they come from, as on the map of a meaning. Those without a
    relative in another language are left out: they would fill the list with what one poet said once.
  * Of each language an old word has the one with the earliest text. The earliest is the one that was
    surely written first, which isEarlier in src/lib/texts.ts says in the same way.

    python3 scripts/meaning_times.py COMPACT.db MEANINGS.db

adds the table `times` to the file that meaning_words.py made. It has a row for each meaning with two
such words or more: its number and a JSON list of old words, the most important first, each with

  [place in the list `origins` of meaning_words.py (-1 if no language has it on the map), id of its
   entry ('' if it has none), word, gloss, words]

and each of these words as [language, word, its id, text, first and last year of the text], the
earliest first.
"""
from __future__ import annotations

import argparse
import json
import math
import sqlite3
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meaning_changes import Meanings  # noqa: E402
from meaning_words import SANSKRIT, Corpus, read_varints, shorten  # noqa: E402

T0 = time.time()
MOST = 24  # old words that a meaning shows at most

Dated = tuple[int, int, int, int]  # last and first year of a text, rid of the word, number of the text


def times(corpus: Corpus, meanings: Meanings, dates: dict[int, tuple[int, int, int]], id_: int, rids: list[int]):
    """The dated words of a meaning by the old word that they come from, and of each language the earliest."""
    found: dict[int, dict[int, Dated]] = defaultdict(dict)
    for rid in rids:
        if rid not in dates or id_ not in meanings.of.get(rid, ()) or not corpus.language[rid] or not corpus.word[rid]:
            continue
        origin, language = corpus.root(rid), corpus.language[rid]
        if origin not in corpus.shared:
            continue
        if corpus.languages[language]["name"] in SANSKRIT:
            language = 0  # one language, whichever dictionary its words are from
        start, end, text = dates[rid]
        word = (end, start, rid, text)
        if language not in found[origin] or word < found[origin][language]:
            found[origin][language] = word
    return found


def build(source: str, target: str) -> None:
    con = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
    corpus = Corpus(con)
    meanings = Meanings(corpus, dict(con.execute("SELECT id, category FROM concepts")))
    dates = {
        rid: (start, end, read_varints(texts)[0])
        for rid, start, end, texts in con.execute(
            "SELECT lemma_rid, year_from, year_to, texts FROM attestations WHERE year_to IS NOT NULL"
        )
    }
    texts = dict(con.execute("SELECT rowid, title FROM cited_texts"))
    con.close()
    con = sqlite3.connect(target)
    listed = {id_: json.loads(data)["origins"] for id_, data in con.execute("SELECT id, data FROM meanings")}
    rows = []
    for id_, _, rids in corpus.meanings:
        if id_ not in meanings.name:
            continue
        found = times(corpus, meanings, dates, id_, rids)
        if sum(len(words) for words in found.values()) < 2:
            continue
        place = {(row[0], row[1]): (i, row[4]) for i, row in enumerate(listed.get(id_, ()))}
        olds = []
        for origin, words in found.items():
            head = corpus.hub(origin)
            entry, name = corpus.id(head) if corpus.is_page(head) else "", corpus.name(head)
            at, today = place.get((entry, name), (-1, 0))
            dated = sorted(words.items(), key=lambda item: item[1])
            weight = len(words) + math.log2(1 + today)
            olds.append((-weight, dated[0][1], [
                at, entry, name, shorten(corpus.meaning(head) or corpus.meaning(origin), 44),
                [
                    [corpus.languages[corpus.language[rid]]["id"], corpus.word[rid], corpus.id(rid), texts[text], start, end]
                    for _, (end, start, rid, text) in dated
                ],
            ]))  # fmt: skip
        olds.sort(key=lambda old: old[:2])
        rows.append((id_, json.dumps([row for *_, row in olds[:MOST]], ensure_ascii=False, separators=(",", ":"))))
    con.execute("DROP TABLE IF EXISTS times")
    con.execute("CREATE TABLE times (id INTEGER PRIMARY KEY, data TEXT NOT NULL)")
    con.executemany("INSERT INTO times VALUES (?, ?)", rows)
    con.commit()
    con.close()
    print(
        f"[meaning_times {time.time() - T0:.1f}s] {len(rows):,} meanings with words from dated texts,"
        f" {sum(len(data) for _, data in rows) / 1e6:.1f} MB", flush=True,
    )  # fmt: skip


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("source", help="the compact database, .dbwork/jambu.db")
    parser.add_argument("target", help="the file that meaning_words.py made, .dbwork/meanings.db")
    args = parser.parse_args()
    build(args.source, args.target)


if __name__ == "__main__":
    main()
