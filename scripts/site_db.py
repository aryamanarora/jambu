#!/usr/bin/env python3
"""
site_db.py — lay the compact database out so the site can read it in small pieces.

build_static_db.py + compact_db.py produce the *compact* database: one table of words, ordered by
hashed public id. That is a good interchange format, but a page that shows one headword and its
hundred descendants touches a hundred places in it. This last step rewrites it, losslessly, into
the *site* database:

  * rowids are display order, so a headword and its descendants sit next to each other;
  * the word table is split by use (what lists filter on, words, meanings, display extras), so a
    page reads only the columns it needs;
  * anything a page would otherwise scan the whole corpus for is stored as a list or a count.

scripts/pack_site_db.mjs then cuts the file into small compressed blocks for the browser. The
codecs are mirrored in src/lib/dbCodec.ts and MUST stay in sync; scripts/verify_site_db.mjs checks
every row of the result against the compact database it came from.

    python3 scripts/site_db.py COMPACT.db SITE.db

Tables (rid = display order, 1..N; "varints" are unsigned LEB128, "deltas" are varints of
differences between sorted values, zigzag marks a signed first value):

  lem_core   rid → language, origin, etymon, redirect, cognate set, clade mask, counts, flags (same
             bits as compact_db.py), tags (varints), refs (varints: the reference of each citation),
             children (zigzag(first - rid), then deltas)
  lem_word   rid → word, phonemic            (what a form search reads)
  lem_gloss  rid → gloss, notes, locs   (locs: one locator per citation, \\x1f-separated; NULL when
             every locator is empty)
  lem_native  rid → native: the word in its own script, for those whose source gives it
  lem        view joining the four; an unused part is never read
  far_origins   rid → what lists show of the word it comes from, for the few whose origin is not
             stored near them
  heads      every listed headword and every word something descends from: the columns that the
             headword list searches and sorts by, including the variant forms, the ancestors' and
             comparison words, and how many of each there are
  heads_more the other columns of the same rows, for the rows a page shows: public id, native
             script, notes, …, ancestors as JSON, and derived_count (derived terms in the same
             language; heads.derived_edges counts all of them, as the list sorts by)
  ids        chunk of 256 consecutive rids → their public ids
  id_lookup  hash bucket → (check bits, rid) pairs, to find a rid from a public id
  aliases    (prefix, first number) → (number deltas, rid deltas) for retired "<prefix>-<n>" ids
  aliases_misc  every other retired id
  lang_lex, ref_lex, tag_lex, entry_lex   the rids of one language, of one source, with one tag, and
             of the headword list (owner 0) in display order, 4096 per row; key = owner * 4096 + part
  flags      4096 consecutive rids → the flags of each, once more, for filters that only ask for them
  families   4096 consecutive rids → the family of each: the headword it comes from or, if it is a
             headword without an origin, itself. A variant of a word that comes from nothing has none
             either. 0 stands for none, and v > 0 for the last family in this row plus the signed
             number zigzag(v - 1)
  word_lex   loose spelling or, for a word in another script, what is written → the rids of the
             words that are spelled so, 1000 per row
  gloss_lex, note_lex   the same for the single words in the meanings and in the notes, without case
             and accents. A word is whatever stands between characters that are no letters or digits
  lang_stats  per language: how many words it has and how many of them are linked to nothing, its tags,
             its sources and the languages its words come from (both with counts)
  ref_stats   per source: how many words cite it, and the languages they belong to
  texts      key → the texts of a word: kind, format, content (or the key of the text it repeats),
             and the citation it belongs to: `cite` is an index into the word's own refs; ref_rid +
             locator are set only when it cites something the word itself does not. `also` has the
             other sources of a text that names several: [[ref_rid, locator], ...]. The texts with
             main = 1 make up the single-string `etymology` of the CLDF tables; where none do, one
             with main = 2 holds that string and is not a text of its own
  concept_forms, form_concepts   meaning → words and word → meanings (ordered by name)
  concept_etyma  meaning → (rid delta, words, languages) for every headword its words come from
  cited_texts  the texts that dictionaries cite words from, in the order in which they date a word: by
             the year by which each was surely written, then by the first possible one, and undated
             ones last. `words` is how many words are cited from the text, `firsts` how many of them
             from no earlier text
  text_lex, text_firsts   the rids of those words, like lang_lex (owner = rowid in cited_texts)
  attestations  rid → the texts that a word is cited from, earliest first (varints), and the years
             between which it is first cited: NULL if they are the earliest years of these texts, as
             they nearly always are, since few quotations have a year of their own
  edges      key of the child → its links in the typed graph beside the accepted origin, with what
             pages show of the parent
  edges_down  key of the parent → the same links by their key in edges, with what pages show of the
             child
  comparisons  key of the word whose article they are printed in → cross-family comparisons, with
             what lists show of both words
  compared   key of the other word → the key in comparisons
  alignment  rid → varints of align_pair ids, one per aligned segment
  corr_langs  which languages have aligned words for each ancestor language
  root_langs  per ancestor language, for each of its headwords that has no origin itself: how many
             languages have a reflex of it, then which
  spellings  (loose spelling, headword) → what a search box shows of the headword's descendants that
             are spelled so: how many languages have them (`langs`), the most widespread one (`word`),
             the best recorded language that has it (`lang_rid`), and whether all of them are borrowed
             (`loan`). `size` is set where the headword itself is spelled so: how many languages have
             a descendant of it. The headword's id, the headword (`old`) and the meaning are here
             too, except for the many spellings that a single language has

The last few tables above and texts have several rows per word: key = rid * 4096 + n. All of a
word's rows in every table can so be located without reading anything first.

Tags, references, cognate sets and aligned pairs are numbered by how much they are used, so the
first few pages of those tables are enough for most words; the packer sends them with every visit.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sqlite3
import sys
import time
import unicodedata
from array import array
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from compact_db import (  # noqa: E402
    FLAG_BUILT,
    FLAG_ENTRY,
    FLAG_LOAN_SOURCE,
    FLAG_OCR,
    FLAG_SECTION,
    F_ALPHABET,
    decode_id,
    put_varint,
    varints,
)

PAGE_SIZE = 16384
ID_CHUNK = 256
LIST_PART = 4096
# So many rids take less than a quarter of a page, which SQLite needs to keep a row of an index in one piece.
INDEX_PART = 1000
SLOTS = 4096
# Words at most this many rows apart are usually in the same block of every table, or in neighbours.
NEAR = 200
ALIAS_PART = 512
CHECK_BITS = 14
IDS_PER_BUCKET = 200
SEP = "\x1f"
GLOSS_LENGTH = 48
ADDENDUM = "<!--addendum-->"

REL_REFLEX, REL_VARIANT, REL_BORROWED, REL_UNLINKED = 1, 2, 3, 4
KIND_COMPONENT, KIND_DERIVED = 5, 6

ID_MISC, ID_HASH, ID_NUM, ID_NUM_NUM, ID_NUM_LETTER, ID_D_NUM = 0, 1, 2, 3, 4, 5

T0 = time.time()


def log(msg: str) -> None:
    print(f"[site_db {time.time() - T0:5.1f}s] {msg}", flush=True)


# ── codecs ───────────────────────────────────────────────────────────────────


def read_varints(blob: bytes | None) -> list[int]:
    out = []
    n = shift = 0
    for b in blob or b"":
        n |= (b & 0x7F) << shift
        if b & 0x80:
            shift += 7
        else:
            out.append(n)
            n = shift = 0
    return out


def zigzag(n: int) -> int:
    return n << 1 if n >= 0 else (-n << 1) - 1


def deltas(values: list[int], base: int = 0) -> bytes:
    """Sorted values as differences; with `base`, the first one is signed and relative to it."""
    out = bytearray()
    prev = None
    for v in values:
        if prev is None:
            put_varint(out, zigzag(v - base) if base else v)
        else:
            assert v >= prev, "delta list is not sorted"
            put_varint(out, v - prev)
        prev = v
    return bytes(out)


def front_coded(blob: bytes, count: int) -> list[str]:
    """Inverse of compact_db.frontcode."""
    out = []
    i = 0
    prev = b""

    def read() -> int:
        nonlocal i
        n = shift = 0
        while True:
            b = blob[i]
            i += 1
            n |= (b & 0x7F) << shift
            if not b & 0x80:
                return n
            shift += 7

    for _ in range(count):
        common, length = read(), read()
        prev = prev[:common] + blob[i : i + length]
        i += length
        out.append(prev.decode("utf-8"))
    assert i == len(blob)
    return out


F_VALUE = {c: i for i, c in enumerate(F_ALPHABET)}


def encode_id_chunk(ids: list[str]) -> bytes:
    """How many ids less one, a tag byte for each, then their payloads: 8 raw bytes for a hashed
    id, varints for numbers."""
    tags = bytearray([len(ids) - 1])
    out = bytearray()
    for id_ in ids:
        if len(id_) == 15 and id_.startswith("f_"):
            n = 0
            for c in id_[2:]:
                n = (n << 5) | F_VALUE.get(c, 32)
            if all(c in F_VALUE for c in id_[2:]) and n & 1 == 0:
                tags.append(ID_HASH)
                out += (n >> 1).to_bytes(8, "big")
                continue
        a, dash, b = id_.partition("-")
        if plain(a) and dash and plain(b):
            tags.append(ID_NUM_NUM)
            put_varint(out, int(a))
            put_varint(out, int(b))
        elif plain(id_):
            tags.append(ID_NUM)
            put_varint(out, int(id_))
        elif id_[:1] == "d" and plain(id_[1:]):
            tags.append(ID_D_NUM)
            put_varint(out, int(id_[1:]))
        elif plain(id_[:-1]) and "a" <= id_[-1:] <= "z":
            tags.append(ID_NUM_LETTER)
            put_varint(out, int(id_[:-1]))
            out.append(ord(id_[-1]))
        else:
            tags.append(ID_MISC)
            raw = id_.encode("utf-8")
            put_varint(out, len(raw))
            out += raw
    return bytes(tags) + bytes(out)


def plain(s: str) -> bool:
    """A canonical decimal number that JavaScript can hold exactly."""
    return s.isascii() and s.isdigit() and (s == "0" or s[0] != "0") and len(s) <= 15


def hash_id(id_: str) -> int:
    """32-bit FNV-1a with a final mix; mirrored by hashId in dbCodec.ts."""
    h = 0x811C9DC5
    for b in id_.encode("utf-8"):
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    h ^= h >> 15
    h = (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & 0xFFFFFFFF
    return h ^ (h >> 16)


# ── spelling ─────────────────────────────────────────────────────────────────

ACCENTS = re.compile("[\u0300-\u036f]")
# Letters that are not a basic letter plus accents, by how most people type them; the same list as
# in src/lib/spelling.ts.
TYPED = {
    letter: typed
    for typed, letters in {
        "h": "ʰʱɦħ", "n": "ŋɲɳɴƞⁿᵑ", "m": "ɱᵐ", "c": "ʦʧʨ", "j": "ʤʥʄɟɉȷʝ", "z": "ʣʒ",
        "s": "ʃʂɕ", "a": "əǝɐʌɑɜᵊᵃ", "e": "æɛɘεᴂ", "o": "ɔͻɒøœɵ", "i": "ɨɪıɩʏ", "u": "ʊɯʉ",
        "r": "ɾɽɻɹʀ", "t": "ʈ", "d": "ɖđɗᶑ", "l": "ɭłɫɬʎʟλ", "v": "ʋwʷᵛ", "b": "βɓ",
        "g": "ɡɣγɠɢ", "y": "ʸյ", "k": "q", "kh": "xχ", "ph": "fɸ", "th": "θϑ", "dh": "ð",
    }.items()
    for letter in letters
}
SAME = [
    (re.compile(pattern), typed)
    for pattern, typed in (
        ("a+", "a"), ("ee|i+", "i"), ("oo|u+", "u"), ("chh?", "c"), ("sh", "s"),
        (r"([b-df-hj-np-tv-z])\1", r"\1"),
    )
]


WRITTEN_ZH = re.compile("ṛ\u0306|ɻ")  # Tamil paṛ̆am is pazham for most people


def word_spellings(word: str) -> set[str]:
    """The spellings by which a word is found; mirrors wordSpellings in src/lib/spelling.ts."""
    return {loose_spelling(word), loose_spelling(WRITTEN_ZH.sub("z", word))} - {""}


def word_keys(word: str) -> set[str]:
    """What `word_lex` lists a word under; mirrors wordKeys in src/lib/spelling.ts."""
    written = {unicodedata.normalize("NFC", word).strip()} if any(map(str.isalpha, word)) else set()
    return word_spellings(word) or written


def loose_spelling(word: str) -> str:
    """A word as somebody may type it who has no special letters; mirrors looseSpelling in
    src/lib/spelling.ts, which explains it."""
    plain_ = ACCENTS.sub("", unicodedata.normalize("NFD", word.lower()))
    plain_ = re.sub("[^a-z ]|[wqxf]", lambda m: TYPED.get(m[0], ""), plain_)
    for pattern, typed in SAME:
        plain_ = pattern.sub(typed, plain_)
    if len(plain_) > 3:
        plain_ = re.sub("[nm](?=[b-df-hj-km-np-qs-tv-z])", "", plain_)
    return plain_.strip()


class InWords(dict):
    """For str.translate: marks go, and whatever is neither a letter nor a digit becomes a space."""

    def __missing__(self, code: int) -> int | str | None:
        kind = unicodedata.category(chr(code))[0]
        self[code] = None if kind == "M" else code if kind in "LN" else " "
        return self[code]


IN_WORDS = InWords({ord("ɡ"): "g", ord("ı"): "i"})


def folded_words(text: str) -> set[str]:
    """The words of a text without case and accents; mirrors foldedWords in src/lib/unicodeSearch.ts."""
    return set(unicodedata.normalize("NFKD", text).lower().translate(IN_WORDS).split())


def short_gloss(gloss: str | None) -> str:
    """The start of a meaning, for one line of a search box."""
    text = html.unescape(re.sub("<[^>]*>", "", gloss or "")).strip().lstrip(";,:. ")
    if len(text) <= GLOSS_LENGTH:
        return text
    cut = max(text.rfind(mark, 0, GLOSS_LENGTH) for mark in ";,")
    return text[:cut] if cut > GLOSS_LENGTH // 3 else text[: GLOSS_LENGTH - 1].rstrip() + "…"


# ── build ────────────────────────────────────────────────────────────────────

SCHEMA = """
CREATE TABLE lem_core (
    rid INTEGER PRIMARY KEY, lang_rid INTEGER, origin_rid INTEGER, etymon_rid INTEGER,
    link_rid INTEGER, cogset_rid INTEGER, clades_mask INTEGER, counts INTEGER,
    flags INTEGER NOT NULL, tags BLOB, refs BLOB, children BLOB
);
CREATE TABLE lem_word (rid INTEGER PRIMARY KEY, word TEXT, phonemic TEXT);
CREATE TABLE lem_gloss (rid INTEGER PRIMARY KEY, gloss TEXT, notes TEXT, locs TEXT);
CREATE TABLE lem_native (rid INTEGER PRIMARY KEY, native TEXT NOT NULL);
CREATE VIEW lem AS
    SELECT c.rid, w.word, g.gloss, n.native, w.phonemic, g.notes, c.lang_rid, c.origin_rid,
           c.etymon_rid, c.link_rid, c.cogset_rid, c.clades_mask, c.counts, c.flags, c.tags,
           c.refs, g.locs, c.children
    FROM lem_core c
    LEFT JOIN lem_word w ON w.rid = c.rid
    LEFT JOIN lem_gloss g ON g.rid = c.rid
    LEFT JOIN lem_native n ON n.rid = c.rid;
CREATE TABLE far_origins (
    rid INTEGER PRIMARY KEY, id TEXT NOT NULL, word TEXT, gloss TEXT, lang_rid INTEGER,
    origin_rid INTEGER, counts INTEGER, flags INTEGER NOT NULL
);
CREATE TABLE heads (
    rid INTEGER PRIMARY KEY, word TEXT, gloss TEXT, lang_rid INTEGER, origin_rid INTEGER,
    counts INTEGER, flags INTEGER NOT NULL, tags BLOB, refs BLOB, children BLOB,
    variant_forms TEXT, parent_words TEXT, parent_langs BLOB, comparison_words TEXT,
    parents INTEGER NOT NULL, compared INTEGER NOT NULL, derived_edges INTEGER NOT NULL
);
CREATE TABLE heads_more (
    rid INTEGER PRIMARY KEY, id TEXT NOT NULL, native TEXT, phonemic TEXT, notes TEXT, locs TEXT,
    etymon_rid INTEGER, link_rid INTEGER, cogset_rid INTEGER, clades_mask INTEGER,
    ocr_variant_forms TEXT, ancestry TEXT, derived_count INTEGER NOT NULL
);
CREATE TABLE ids (chunk INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE id_lookup (bucket INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE aliases (
    prefix TEXT NOT NULL, first INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (prefix, first)
) WITHOUT ROWID;
CREATE TABLE aliases_misc (alias TEXT PRIMARY KEY, rid INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE lang_lex (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE ref_lex (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE tag_lex (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE entry_lex (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE families (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE flags (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE word_lex (word TEXT, part INTEGER, data BLOB NOT NULL, PRIMARY KEY (word, part)) WITHOUT ROWID;
CREATE TABLE gloss_lex (word TEXT, part INTEGER, data BLOB NOT NULL, PRIMARY KEY (word, part)) WITHOUT ROWID;
CREATE TABLE note_lex (word TEXT, part INTEGER, data BLOB NOT NULL, PRIMARY KEY (word, part)) WITHOUT ROWID;
CREATE TABLE lang_stats (
    lang_rid INTEGER PRIMARY KEY, forms INTEGER NOT NULL, unlinked INTEGER NOT NULL,
    tags BLOB NOT NULL, refs BLOB NOT NULL, origins BLOB NOT NULL
);
CREATE TABLE ref_stats (ref_rid INTEGER PRIMARY KEY, forms INTEGER NOT NULL, langs BLOB NOT NULL);
CREATE TABLE texts (
    key INTEGER PRIMARY KEY, kind_rid INTEGER NOT NULL, format_rid INTEGER NOT NULL,
    main INTEGER NOT NULL, txt TEXT, same_as INTEGER, cite INTEGER, ref_rid INTEGER, locator TEXT, also TEXT
);
CREATE TABLE concept_forms (concept_id INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE concept_etyma (concept_id INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE form_concepts (rid INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE cited_texts (
    id TEXT NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL, lang_rid INTEGER, kind TEXT NOT NULL,
    year_from INTEGER, year_to INTEGER, circa INTEGER NOT NULL, date_source TEXT NOT NULL,
    note TEXT NOT NULL, tags TEXT NOT NULL, words INTEGER NOT NULL, firsts INTEGER NOT NULL
);
CREATE TABLE text_lex (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE text_firsts (part INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE attestations (
    rid INTEGER PRIMARY KEY, texts BLOB NOT NULL, year_from INTEGER, year_to INTEGER
);
CREATE TABLE edges (
    key INTEGER PRIMARY KEY, parent_rid INTEGER NOT NULL, kind INTEGER NOT NULL,
    rank INTEGER NOT NULL, pos INTEGER, note TEXT,
    id TEXT NOT NULL, word TEXT, gloss TEXT, lang_rid INTEGER, origin_rid INTEGER, counts INTEGER,
    flags INTEGER NOT NULL
);
CREATE TABLE edges_down (
    key INTEGER PRIMARY KEY, edge INTEGER NOT NULL, kind INTEGER NOT NULL, rank INTEGER NOT NULL,
    id TEXT NOT NULL, word TEXT, gloss TEXT, lang_rid INTEGER, origin_rid INTEGER, counts INTEGER,
    flags INTEGER NOT NULL
);
CREATE TABLE comparisons (
    key INTEGER PRIMARY KEY, id TEXT NOT NULL, compared_rid INTEGER NOT NULL,
    relation TEXT NOT NULL, direction TEXT NOT NULL, confidence TEXT NOT NULL,
    reference_rid INTEGER NOT NULL, locator TEXT NOT NULL, evidence TEXT NOT NULL,
    entry_id TEXT NOT NULL, entry_word TEXT, entry_gloss TEXT, entry_lang_rid INTEGER,
    compared_id TEXT NOT NULL, compared_word TEXT, compared_gloss TEXT, compared_lang_rid INTEGER
);
CREATE TABLE compared (key INTEGER PRIMARY KEY, comparison INTEGER NOT NULL);
CREATE TABLE alignment (rid INTEGER PRIMARY KEY, segs BLOB NOT NULL);
CREATE TABLE align_pair (
    id INTEGER PRIMARY KEY, etymon TEXT NOT NULL, reflex TEXT NOT NULL, change TEXT NOT NULL
);
CREATE TABLE corr_seg (
    proto_rid INTEGER NOT NULL, seg TEXT NOT NULL, total INTEGER NOT NULL,
    PRIMARY KEY (proto_rid, seg)
) WITHOUT ROWID;
CREATE TABLE corr_langs (
    proto_rid INTEGER NOT NULL, lang_rid INTEGER NOT NULL, PRIMARY KEY (proto_rid, lang_rid)
) WITHOUT ROWID;
CREATE TABLE root_langs (family_rid INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE spellings (
    spelling TEXT NOT NULL, rid INTEGER NOT NULL, word TEXT NOT NULL, lang_rid INTEGER NOT NULL,
    langs INTEGER NOT NULL, loan INTEGER NOT NULL, size INTEGER, id TEXT, old TEXT, gloss TEXT,
    PRIMARY KEY (spelling, rid)
) WITHOUT ROWID;
CREATE TABLE tags (txt TEXT NOT NULL, forms INTEGER NOT NULL);
CREATE TABLE cogsets (txt TEXT NOT NULL);
"""

# Small tables that are copied as they are.
COPIED = ["dialects", "mask_clades", "text_kinds", "text_formats"]


def build(source: str, target: str) -> None:
    src = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
    if not src.execute("SELECT 1 FROM sqlite_master WHERE name = 'ids_misc'").fetchone():
        raise SystemExit(f"{source} is not a compact database (see scripts/compact_db.py)")
    work = target + ".building"
    for path in (work, target):
        if os.path.exists(path):
            os.unlink(path)
    out = sqlite3.connect(work, isolation_level=None)
    out.execute(f"PRAGMA page_size = {PAGE_SIZE}")
    out.execute("PRAGMA journal_mode = OFF")
    out.execute("PRAGMA synchronous = OFF")
    out.executescript(SCHEMA)
    out.execute("BEGIN")

    def many(sql: str, rows) -> None:
        out.executemany(sql, rows)

    def keyed(rows):
        """(rid, …) sorted by rid → (key, …)"""
        previous = n_ = 0
        for rid, *rest in rows:
            n_ = n_ + 1 if rid == previous else 0
            assert n_ < SLOTS, "too many rows for one word"
            previous = rid
            yield (rid * SLOTS + n_, *rest)

    # 1. Display order becomes the rowid.
    pairs = src.execute("SELECT rowid, ord FROM lem").fetchall()
    n = len(pairs)
    rid_of = array("l", [0]) * (n + 1)  # compact rowid → rid
    for old, ord_ in pairs:
        rid_of[old] = ord_
    assert sorted(rid_of) == list(range(n + 1)), "display order is not a permutation of 1..N"
    del pairs
    blob = src.execute("SELECT data FROM ids").fetchone()[0]
    misc = [r[0] for r in src.execute("SELECT id FROM ids_misc ORDER BY rank")]
    id_of: list[str] = [""] * (n + 1)
    for old in range(1, n + 1):
        id_of[rid_of[old]] = decode_id(blob[(old - 1) * 10 : old * 10], misc)
    log(f"{n:,} words")

    def by_use(uses: Counter[int], keys) -> dict[int, int]:
        """New numbers from 1, the most used first; ties keep their order."""
        return {key: i + 1 for i, key in enumerate(sorted(keys, key=lambda k: -uses[k]))}

    # 2. Citations: id → (reference, locator).
    ref_words = {r: read_varints(lex) for r, lex in src.execute("SELECT ref_rid, lex FROM ref_lex")}
    ref_no = by_use(
        Counter({r: len(words_) for r, words_ in ref_words.items()}),
        [r[0] for r in src.execute('SELECT rowid FROM "references" ORDER BY rowid')],
    )
    cite_ref = array("l", [0])
    cite_loc = [""]
    for ref_rid, first, count, locators in src.execute(
        "SELECT ref_rid, first_rid, n, locators FROM cites ORDER BY first_rid"
    ):
        assert first == len(cite_ref), "citation ids are not contiguous"
        cite_ref.extend([ref_no[ref_rid]] * count)
        cite_loc.extend(front_coded(locators, count))

    # 3. Tags. Words had a tag set, now each lists its tags.
    tag_text = [r[0] for r in src.execute("SELECT txt FROM tags ORDER BY rowid")]
    tagsets = dict(
        (rid, read_varints(data)) for rid, data in src.execute("SELECT rowid, data FROM tagsets")
    )
    tag_uses: Counter[int] = Counter()
    for tagset, n_words in src.execute(
        "SELECT tagset_rid, COUNT(*) FROM lem WHERE tagset_rid IS NOT NULL GROUP BY 1"
    ):
        for tag in tagsets[tagset]:
            tag_uses[tag] += n_words
    tag_no = by_use(tag_uses, sorted(range(1, len(tag_text) + 1), key=lambda t: tag_text[t - 1]))
    many("INSERT INTO tags VALUES (?, ?)", ((tag_text[t - 1], tag_uses[t]) for t in tag_no))
    tagsets = {rid: [tag_no[t] for t in members] for rid, members in tagsets.items()}
    tags_blob = {rid: varints(members) for rid, members in tagsets.items()}
    cogset_no = by_use(
        Counter(
            dict(src.execute("SELECT cogset_rid, COUNT(*) FROM lem WHERE cogset_rid IS NOT NULL GROUP BY 1"))
        ),
        [r[0] for r in src.execute("SELECT rowid FROM cogsets ORDER BY rowid")],
    )
    cog_text = dict(src.execute("SELECT rowid, txt FROM cogsets"))
    many("INSERT INTO cogsets VALUES (?)", ((cog_text[old],) for old in cogset_no))

    # 4. Words, streamed in display order.
    lang_of = array("l", [0]) * (n + 1)
    origin_of = array("l", [0]) * (n + 1)
    flags_of = array("l", [0]) * (n + 1)
    redirect = bytearray(n + 1)
    word_of: list[str | None] = [None] * (n + 1)
    refs_of: list[bytes | None] = [None] * (n + 1)
    locs_of: dict[int, str] = {}
    etymology_of: dict[int, int] = {}
    head_rows = []
    lex_of: dict[int, list[int]] = defaultdict(list)
    lang_tagsets: dict[int, dict[int, None]] = defaultdict(dict)
    lang_refs: dict[int, Counter[int]] = defaultdict(Counter)
    lang_unlinked: Counter[int] = Counter()
    core, words, glosses, natives = [], [], [], []

    def flush() -> None:
        many("INSERT INTO lem_core VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", core)
        many("INSERT INTO lem_word VALUES (?,?,?)", words)
        many("INSERT INTO lem_gloss VALUES (?,?,?,?)", glosses)
        many("INSERT INTO lem_native VALUES (?,?)", natives)
        for rows in (core, words, glosses, natives):
            rows.clear()

    for (
        old, word, gloss, native, phonemic, notes, etymology_rid, rid, lang_rid, origin, etymon,
        link, tagset, cogset, mask, counts, flags, cites, children,
    ) in src.execute(
        "SELECT rowid, word, gloss, native, phonemic, notes, etymology_rid, ord, lang_rid,"
        " origin_rid, etymon_rid, link_rid, tagset_rid, cogset_rid, clades_mask, counts, flags,"
        " cites, children FROM lem ORDER BY ord"
    ):
        refs = locs = None
        if cites:
            citations = read_varints(cites)
            cited = [cite_ref[c] for c in citations]
            refs = varints(cited)
            locators = [cite_loc[c] for c in citations]
            if any(locators):
                assert not any(SEP in loc for loc in locators), "separator inside a locator"
                locs = SEP.join(locators)
                locs_of[rid] = locs
            if lang_rid is not None:
                lang_refs[lang_rid].update(list(dict.fromkeys(cited)))
        kids = None
        if children:
            kids = deltas([rid_of[c] for c in read_varints(children)], base=rid)
        if cogset is not None:
            cogset = cogset_no[cogset]
        tags = tags_blob[tagset] if tagset is not None else None
        if lang_rid is not None:
            lex_of[lang_rid].append(rid)
            if tagset is not None:
                lang_tagsets[lang_rid].setdefault(tagset)
            if flags & (7 | FLAG_BUILT) == REL_UNLINKED:
                lang_unlinked[lang_rid] += 1
        origin = rid_of[origin] if origin is not None else None
        etymon = rid_of[etymon] if etymon is not None else None
        link = rid_of[link] if link is not None else None
        lang_of[rid] = lang_rid or 0
        origin_of[rid] = origin or 0
        flags_of[rid] = flags
        redirect[rid] = link is not None
        word_of[rid] = word
        refs_of[rid] = refs
        if etymology_rid is not None:
            etymology_of[rid] = etymology_rid
        core.append((rid, lang_rid, origin, etymon, link, cogset, mask, counts, flags, tags, refs, kids))
        words.append((rid, word, phonemic))
        if any(text is not None for text in (gloss, notes, locs)):
            glosses.append((rid, gloss, notes, locs))
        native = native or None
        if native:
            natives.append((rid, native))
        if kids or flags & (FLAG_ENTRY | FLAG_SECTION | FLAG_LOAN_SOURCE):
            head_rows.append(
                (
                    (rid, word, gloss, lang_rid, origin, counts, flags, tags, refs, kids),
                    (rid, id_of[rid], native, phonemic, notes, locs, etymon, link, cogset, mask),
                )
            )
        if len(core) >= 20000:
            flush()
    flush()
    log(f"words stored; {len(head_rows):,} heads")

    # 5. The typed graph. The original order of a word's links breaks ties, so keep it.
    edges = [
        (rid_of[c], rid_of[p], kind, rank, pos, note)
        for c, p, kind, rank, pos, note in src.execute(
            "SELECT child_rid, parent_rid, kind, rank, pos, note FROM edges ORDER BY rowid"
        )
    ]
    old_rid = array("l", [0]) * (n + 1)  # rid → compact rowid, the previous tie-breaker
    for old in range(1, n + 1):
        old_rid[rid_of[old]] = old

    def nodes(rids: set[int]) -> dict[int, tuple]:
        """What lists and graphs show of a word."""
        rows = out.execute(
            "SELECT rid, word, gloss, lang_rid, origin_rid, counts, flags FROM lem WHERE rid IN"
            " (SELECT value FROM json_each(?))",
            (json.dumps(sorted(rids)),),
        )
        return {rid: (id_of[rid], *row) for rid, *row in rows}

    node_of = nodes({rid for child, parent, *_ in edges for rid in (child, parent)})
    links = list(keyed(sorted(edges, key=lambda e: e[0])))
    many(f"INSERT INTO edges VALUES ({','.join('?' * 13)})", ((*link, *node_of[link[1]]) for link in links))
    down = sorted((parent, key, kind, rank) for key, parent, kind, rank, *_ in links)
    many(
        f"INSERT INTO edges_down VALUES ({','.join('?' * 11)})",
        ((*link, *node_of[link[1] // SLOTS]) for link in keyed(down)),
    )

    far = {rid: origin_of[rid] for rid in range(1, n + 1) if origin_of[rid] and abs(origin_of[rid] - rid) > NEAR}
    shown = nodes(set(far.values()))
    many("INSERT INTO far_origins VALUES (?,?,?,?,?,?,?,?)", ((rid, *shown[origin]) for rid, origin in far.items()))

    # 6. Cross-family comparisons, clustered by the article they are printed in and carrying what
    #    the lists show of both sides.
    gloss_of = {}
    comparisons = []
    for id_, entry, compared, relation, direction, confidence, reference, *rest in src.execute(
        "SELECT id, entry_rid, compared_rid, relation, direction, confidence, reference_rid,"
        " locator, evidence FROM comparisons ORDER BY id"
    ):
        comparisons.append(
            (rid_of[entry], id_, rid_of[compared], relation, direction, confidence, ref_no[reference], *rest)
        )
        gloss_of[rid_of[entry]] = gloss_of[rid_of[compared]] = None
    for rid in gloss_of:
        row = out.execute("SELECT gloss FROM lem_gloss WHERE rid = ?", (rid,)).fetchone()
        gloss_of[rid] = row[0] if row else None
    comparisons.sort(key=lambda c: c[0])

    def side(rid: int) -> tuple:
        return id_of[rid], word_of[rid], gloss_of[rid], lang_of[rid] or None

    stored = list(keyed((*c, *side(c[0]), *side(c[2])) for c in comparisons))
    many(f"INSERT INTO comparisons VALUES ({','.join('?' * 17)})", stored)
    many("INSERT INTO compared VALUES (?,?)", keyed(sorted((c[2], c[0]) for c in stored)))

    # 7. Heads: what the headword list shows and searches, worked out in advance.
    lang_name = dict(src.execute("SELECT rowid, name FROM languages"))
    variants_of: dict[int, list[int]] = defaultdict(list)
    for rid in range(1, n + 1):
        if flags_of[rid] & 7 == REL_VARIANT and origin_of[rid] and not redirect[rid]:
            variants_of[origin_of[rid]].append(rid)
    parents_of: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    derived_same: dict[int, set[int]] = defaultdict(set)
    derived_edges: Counter[int] = Counter()
    for child, parent, kind, rank, pos, _ in edges:
        if kind not in (KIND_COMPONENT, KIND_DERIVED) or rank != 1:
            continue
        parents_of[child].append((pos or 0, old_rid[parent], parent))
        if not origin_of[child]:
            derived_edges[parent] += 1
            if lang_of[child] == lang_of[parent]:
                derived_same[parent].add(child)
    compared_words: dict[int, dict[str, None]] = defaultdict(dict)
    for c in comparisons:
        for here, there in ((c[0], c[2]), (c[2], c[0])):
            compared_words[here].setdefault(word_of[there] or "")

    def head_extras(rid: int) -> tuple:
        variants = variants_of.get(rid, ())
        parents = list(parents_of.get(rid, ()))
        if origin_of[rid]:
            parents.append((-1, old_rid[origin_of[rid]], origin_of[rid]))
        unique = list(dict.fromkeys(p for _, _, p in sorted(parents)))
        ancestry = [
            {
                "id": id_of[p],
                "word": word_of[p],
                "lang": lang_name.get(lang_of[p]),
                "kind": "reflex" if origin_of[p] else "entry",
                "ocr": bool(flags_of[p] & FLAG_OCR),
            }
            for p in unique
        ]
        others = compared_words.get(rid)
        return (
            (
                SEP.join(word_of[v] or "" for v in variants) if variants else None,
                SEP.join(word_of[p] or "" for p in unique) if unique else None,
                varints(lang_of[p] for p in unique) if unique else None,
                SEP.join(others) if others is not None else None,
                len(unique),
                len(others) if others is not None else 0,
                derived_edges.get(rid, 0),
            ),
            (
                SEP.join(word_of[v] or "" for v in variants if flags_of[v] & FLAG_OCR) or None,
                json.dumps(ancestry, ensure_ascii=False, separators=(",", ":")) if unique else None,
                len(derived_same.get(rid, ())),
            ),
        )

    for listed, shown in head_rows:
        more_listed, more_shown = head_extras(listed[0])
        many(f"INSERT INTO heads VALUES ({','.join('?' * 17)})", [listed + more_listed])
        many(f"INSERT INTO heads_more VALUES ({','.join('?' * 13)})", [shown + more_shown])
    del head_rows
    log(f"heads, {len(edges):,} graph links and {len(comparisons):,} comparisons stored")

    # 8. Public ids both ways.
    many(
        "INSERT INTO ids VALUES (?, ?)",
        (
            (start // ID_CHUNK, encode_id_chunk(id_of[start + 1 : start + 1 + ID_CHUNK]))
            for start in range(0, n, ID_CHUNK)
        ),
    )
    alias_groups: dict[str, list[tuple[int, int]]] = {}
    aliased = set()
    for prefix, data in src.execute("SELECT prefix, data FROM aliases"):
        values = read_varints(data)
        number = 0
        members = []
        for i in range(0, len(values), 2):
            number += values[i]
            members.append((number, rid_of[values[i + 1]]))
            aliased.add(f"{prefix}-{number}")
        alias_groups[prefix] = members
    misc_aliases = [(a, rid_of[r]) for a, r in src.execute("SELECT alias, lemma_rid FROM aliases_misc")]
    aliased.update(a for a, _ in misc_aliases)
    bits = max(1, (n // IDS_PER_BUCKET).bit_length())
    buckets: list[list[tuple[int, int]]] = [[] for _ in range(1 << bits)]
    shadowed = 0
    for rid in range(1, n + 1):
        if id_of[rid] in aliased:  # a retired id wins over a current one
            shadowed += 1
            continue
        h = hash_id(id_of[rid])
        check = (h >> (32 - bits - CHECK_BITS)) & ((1 << CHECK_BITS) - 1)
        buckets[h >> (32 - bits)].append((check, rid))
    for members in buckets:
        members.sort()

    def bucket_blob(members: list[tuple[int, int]]) -> bytes:
        out_ = bytearray()
        prev = 0
        for check, rid in members:
            put_varint(out_, check - prev)
            put_varint(out_, rid)
            prev = check
        return bytes(out_)

    many("INSERT INTO id_lookup VALUES (?, ?)", ((i, bucket_blob(b)) for i, b in enumerate(buckets)))
    alias_rows = []
    for prefix, members in alias_groups.items():
        for start in range(0, len(members), ALIAS_PART):
            part = members[start : start + ALIAS_PART]
            blob_ = bytearray()
            prev_number, prev_rid = part[0][0], 0
            for number, rid in part:
                put_varint(blob_, number - prev_number)
                put_varint(blob_, zigzag(rid - prev_rid))
                prev_number, prev_rid = number, rid
            alias_rows.append((prefix, part[0][0], bytes(blob_)))
    many("INSERT INTO aliases VALUES (?,?,?)", sorted(alias_rows))
    many("INSERT INTO aliases_misc VALUES (?,?)", sorted(misc_aliases))
    log(f"ids stored; {len(aliased):,} retired ids, {shadowed} of them also current")

    # 9. Lists per language and per source, and what their pages count.
    def list_rows(owner: int, rids: list[int]):
        for part, start in enumerate(range(0, len(rids), LIST_PART)):
            yield owner * LIST_PART + part, deltas(rids[start : start + LIST_PART])

    many("INSERT INTO lang_lex VALUES (?,?)", (r for k in sorted(lex_of) for r in list_rows(k, lex_of[k])))
    entries = [r for r in range(1, n + 1) if flags_of[r] & FLAG_ENTRY and not redirect[r]]
    many("INSERT INTO entry_lex VALUES (?,?)", list_rows(0, entries))
    tagged: dict[int, list[int]] = defaultdict(list)
    for rid, tags in out.execute("SELECT rid, tags FROM lem_core WHERE tags IS NOT NULL ORDER BY rid"):
        for tag in read_varints(tags):
            tagged[tag].append(rid)
    many("INSERT INTO tag_lex VALUES (?,?)", (r for k in sorted(tagged) for r in list_rows(k, tagged[k])))

    def family_of(rid: int) -> int:
        origin, relation = origin_of[rid], flags_of[rid] & 7
        if not origin:
            return rid if flags_of[rid] & FLAG_ENTRY else 0
        return 0 if relation == REL_VARIANT and flags_of[origin] & 7 == REL_UNLINKED else origin

    def family_rows():
        for part, start in enumerate(range(1, n + 1, LIST_PART)):
            data, last = bytearray(), 0
            for rid in range(start, min(start + LIST_PART, n + 1)):
                family = family_of(rid)
                put_varint(data, 1 + zigzag(family - last) if family else 0)
                last = family or last
            yield part, bytes(data)

    many("INSERT INTO families VALUES (?,?)", family_rows())
    many(
        "INSERT INTO flags VALUES (?,?)",
        (
            (part, varints(flags_of[start : min(start + LIST_PART, n + 1)]))
            for part, start in enumerate(range(1, n + 1, LIST_PART))
        ),
    )
    origin_langs: dict[int, Counter[int]] = defaultdict(Counter)
    for rid in range(1, n + 1):
        if lang_of[rid] and origin_of[rid] and flags_of[rid] & 7 in (REL_REFLEX, REL_BORROWED):
            origin_langs[lang_of[rid]][lang_of[origin_of[rid]]] += 1

    def ranked(counter: Counter[int]) -> bytes:
        # most_common is stable, so equal counts stay in the order they first appear
        return varints(v for key, count in counter.most_common() for v in (key, count))

    many(
        "INSERT INTO lang_stats VALUES (?,?,?,?,?,?)",
        (
            (
                lang, len(lex_of[lang]), lang_unlinked[lang],
                varints(dict.fromkeys(t for s in lang_tagsets[lang] for t in tagsets[s])),
                ranked(lang_refs[lang]), ranked(origin_langs[lang]),
            )
            for lang in sorted(lex_of)
        ),
    )
    ref_stats = []
    ref_langs = dict(src.execute("SELECT ref_rid, langs FROM ref_lex"))
    for old in sorted(ref_words, key=lambda r: ref_no[r]):
        rids = [rid_of[r] for r in ref_words[old]]
        many("INSERT INTO ref_lex VALUES (?,?)", list_rows(ref_no[old], rids))
        ref_stats.append((ref_no[old], len(rids), ref_langs[old]))
    many("INSERT INTO ref_stats VALUES (?,?,?)", ref_stats)

    # 10. Words by their spelling, and by the words in their meanings and notes, so that a search need
    #     not read all of them.
    for index, column, table, parts_of in (
        ("word_lex", "word", "lem_word", word_keys),
        ("gloss_lex", "gloss", "lem_gloss", folded_words),
        ("note_lex", "notes", "lem_gloss", folded_words),
    ):
        rows_with: dict[str, list[int]] = defaultdict(list)
        for rid, text in out.execute(f"SELECT rid, {column} FROM {table} WHERE {column} != '' ORDER BY rid"):
            for word in parts_of(text):
                rows_with[word].append(rid)
        many(
            f"INSERT INTO {index} VALUES (?,?,?)",
            (
                (word, part, deltas(rows_with[word][start : start + INDEX_PART]))
                for word in sorted(rows_with)
                for part, start in enumerate(range(0, len(rows_with[word]), INDEX_PART))
            ),
        )
        log(f"{len(rows_with):,} keys in {index}")

    # 11. Texts, next to each other in word order. One that repeats an earlier text points to it.
    old_content = dict(src.execute("SELECT rowid, txt FROM text_contents"))
    old_locator = dict(src.execute("SELECT rowid, txt FROM text_locators"))
    blocks_of: dict[int, list[tuple]] = defaultdict(list)
    for lemma, *block in src.execute(
        "SELECT lemma_rid, kind_rid, format_rid, content_rid, ref_rid, locator_rid, also"
        " FROM texts ORDER BY lemma_rid, pos"
    ):
        blocks_of[rid_of[lemma]].append(block)
    etymologies = dict(src.execute("SELECT rowid, txt FROM etymologies"))
    first_use: dict[str, int] = {}
    text_rows = []
    whole = 0

    def add_text(rid: int, n_: int, kind: int, fmt: int, main: int, content: str, *source: object) -> None:
        assert n_ < SLOTS, "too many texts for one word"
        key = rid * SLOTS + n_
        # pointing elsewhere costs a reader another request, so short texts are simply repeated
        same = first_use.setdefault(content, key) if len(content) > 40 else key
        text_rows.append((key, kind, fmt, main, *((content, None) if same == key else (None, same)), *source))

    for rid in sorted(blocks_of.keys() | etymology_of.keys()):
        blocks = blocks_of.get(rid, [])
        contents = [old_content[b[2]] for b in blocks]
        full = etymologies[etymology_of[rid]] if rid in etymology_of else None
        main: set[int] = set()
        if full:
            # Some CLDF cells differ from their text block only in the spaces around it.
            for k, content in enumerate(contents):
                if content.strip() == full.strip():
                    main = {k}
                    break
            else:
                for k in range(2, len(contents) + 1):
                    if ADDENDUM.join(contents[:k]).strip() == full.strip():
                        main = set(range(k))
                        break
                else:
                    whole += 1
                    add_text(rid, SLOTS - 1, 1, 1, 2, full, None, None, None, None)
        own = list(
            zip(
                read_varints(refs_of[rid]),
                locs_of[rid].split(SEP) if rid in locs_of else [""] * 999,
            )
        )
        for k, (kind, fmt, _, ref, locator, also) in enumerate(blocks):
            ref = ref_no[ref] if ref is not None else None
            loc = old_locator[locator] if locator is not None else None
            cite = None
            if ref is not None and loc != "" and (ref, loc or "") in own:
                cite = own.index((ref, loc or ""))
                ref = loc = None
            if also:
                also = json.dumps([[ref_no[other], where] for other, where in json.loads(also)], ensure_ascii=False)
            add_text(rid, k, kind, fmt, int(k in main), contents[k], cite, ref, loc, also)
    many("INSERT INTO texts VALUES (?,?,?,?,?,?,?,?,?,?)", text_rows)
    log(f"{len(text_rows):,} texts stored; {whole} etymologies had to be kept whole")

    # 12. Meanings.
    columns = [r[1] for r in src.execute("PRAGMA table_info(concepts)") if r[1] != "rids"]
    ddl = ", ".join(
        f"{r[1]} {r[2]}{' PRIMARY KEY' if r[5] else ''}{f' DEFAULT {r[4]}' if r[4] is not None else ''}"
        for r in src.execute("PRAGMA table_info(concepts)")
        if r[1] != "rids"
    )
    out.execute(f"CREATE TABLE concepts ({ddl})")
    many(
        f"INSERT INTO concepts VALUES ({','.join('?' * len(columns))})",
        src.execute(f"SELECT {', '.join(columns)} FROM concepts ORDER BY id"),
    )
    concepts_of: dict[int, list[int]] = defaultdict(list)
    forms_of = []
    etyma_of = []
    for concept, rids_blob in src.execute("SELECT id, rids FROM concepts ORDER BY name, id"):
        if rids_blob is None:
            continue
        acc = 0
        members = []
        for d in read_varints(rids_blob):
            acc += d
            members.append(rid_of[acc])
        members.sort()
        forms_of.append((concept, deltas(members)))
        etyma: dict[int, list[int]] = defaultdict(list)
        for rid in members:
            if flags_of[rid] & 7 != REL_UNLINKED:
                etyma[origin_of[rid] or rid].append(lang_of[rid])
        packed = bytearray()
        prev = 0
        for etymon in sorted(etyma):
            for value in (etymon - prev, len(etyma[etymon]), len(set(etyma[etymon]))):
                put_varint(packed, value)
            prev = etymon
        etyma_of.append((concept, bytes(packed)))
        for rid in members:
            concepts_of[rid].append(concept)
    many("INSERT INTO concept_forms VALUES (?,?)", sorted(forms_of))
    many("INSERT INTO concept_etyma VALUES (?,?)", sorted(etyma_of))
    many("INSERT INTO form_concepts VALUES (?,?)", ((r, varints(concepts_of[r])) for r in sorted(concepts_of)))

    # 13. The texts that dictionaries cite, and the words cited from each.
    cited_texts = [
        (old, (end, start) if end is not None else None, text)
        for old, end, start, *text in src.execute(
            "SELECT t.rowid, year_to, year_from, t.id, title, author, l.rowid, kind, year_from, year_to,"
            " circa, date_source, note, tags FROM cited_texts t LEFT JOIN languages l ON l.id = language_id"
        )
    ]
    cited_texts.sort(key=lambda t: (t[1] is None, t[1], t[2][0]))
    text_no = {old: number for number, (old, *_) in enumerate(cited_texts, 1)}
    years_of = {number: years for number, (_, years, _) in enumerate(cited_texts, 1)}
    text_words: dict[int, list[int]] = defaultdict(list)
    text_firsts: dict[int, list[int]] = defaultdict(list)
    attested = []
    for rid, start, end, data in sorted(
        (rid_of[old], start, end, data)
        for old, start, end, data in src.execute("SELECT lemma_rid, year_from, year_to, texts FROM attestations")
    ):
        cited = [text_no[text] for text in read_varints(data)]
        dated = [years_of[text] for text in cited if years_of[text]]
        if dated and (start, end) == (min(y[1] for y in dated), min(y[0] for y in dated)):
            start = end = None
        attested.append((rid, varints(cited), start, end))
        if redirect[rid]:
            continue
        for text in cited:
            text_words[text].append(rid)
            if years_of[text] and years_of[text] == years_of[cited[0]]:
                text_firsts[text].append(rid)
    many("INSERT INTO attestations VALUES (?,?,?,?)", attested)
    many(
        f"INSERT INTO cited_texts VALUES ({','.join('?' * 13)})",
        ((*text, len(text_words[no]), len(text_firsts[no])) for no, (_, _, text) in enumerate(cited_texts, 1)),
    )
    for table, lists in ("text_lex", text_words), ("text_firsts", text_firsts):
        many(f"INSERT INTO {table} VALUES (?,?)", (r for k in sorted(lists) for r in list_rows(k, lists[k])))
    log(f"{len(attested):,} words cited from {len(cited_texts)} texts")

    # 14. Sound alignments. A cell was a (pair, neighbours) id; the neighbours are simply the
    #     segments next to it, so only the pair is kept.
    cells = read_varints(src.execute("SELECT data FROM cells").fetchone()[0])
    pair_of_cell = cells[0::2]
    aligned = sorted(
        (rid_of[form], [pair_of_cell[c - 1] for c in read_varints(segs)])
        for form, segs in src.execute("SELECT form_rid, segs FROM alignment")
    )
    pair_uses: Counter[int] = Counter()
    for _, pairs_ in aligned:
        pair_uses.update(pairs_)
    symbols = dict(src.execute("SELECT id, value FROM symbols"))
    old_pairs = {
        id_: [symbols[sid] for sid in sids]
        for id_, *sids in src.execute("SELECT id, etymon_sid, reflex_sid, change_sid FROM align_pair ORDER BY id")
    }
    pair_id = by_use(pair_uses, old_pairs)
    many("INSERT INTO align_pair VALUES (?,?,?,?)", ((new, *old_pairs[old]) for old, new in pair_id.items()))
    many(
        "INSERT INTO corr_seg VALUES (?,?,?)",
        (
            (proto, symbols[sid], total)
            for proto, sid, total in src.execute("SELECT proto_rid, etymon_sid, total FROM corr_seg")
        ),
    )
    many("INSERT INTO alignment VALUES (?,?)", ((r, varints(pair_id[p] for p in ps)) for r, ps in aligned))
    many(
        "INSERT INTO corr_langs VALUES (?,?)",
        src.execute("SELECT DISTINCT proto_rid, lang_rid FROM corr_lang2 ORDER BY 1, 2"),
    )
    log(f"{len(aligned):,} alignments stored")

    reflex_langs: dict[int, set[int]] = defaultdict(set)
    for rid in range(1, n + 1):
        if flags_of[rid] & 7 == REL_REFLEX and not origin_of[origin_of[rid]]:
            reflex_langs[origin_of[rid]].add(lang_of[rid])
    roots: dict[int, list[int]] = defaultdict(list)
    for rid in sorted(reflex_langs):
        roots[lang_of[rid]] += [len(reflex_langs[rid]), *sorted(reflex_langs[rid])]
    many("INSERT INTO root_langs VALUES (?,?)", ((f, varints(values)) for f, values in sorted(roots.items())))

    # 15. How headwords and their descendants are spelled, for the search box.
    loan_tags = {no for old, no in tag_no.items() if tag_text[old - 1] == "loanword" or tag_text[old - 1].startswith("loan:")}
    tagged_loan = {rid for no in loan_tags for rid in tagged[no]}

    def headword(rid: int) -> int:
        """The word itself if it is listed as a headword, or the nearest one that it comes from; 0 if none."""
        while rid and not flags_of[rid] & FLAG_ENTRY:
            rid = origin_of[rid]
        return rid

    def borrowed(rid: int) -> bool:
        """Whether its own language borrowed the word, as itself or as the word it is a variant of."""
        while rid not in tagged_loan and flags_of[rid] & 7 == REL_VARIANT:
            rid = origin_of[rid]
        return rid in tagged_loan or flags_of[rid] & 7 == REL_BORROWED

    def recorded(lang: int) -> tuple[int, int]:
        """How well a language is recorded, by its number of words."""
        return len(lex_of[lang]), -lang

    gloss_of = dict(out.execute("SELECT rid, gloss FROM lem_gloss WHERE gloss IS NOT NULL"))
    descendant_langs: dict[int, set[int]] = defaultdict(set)
    spelled: dict[tuple[str, int], list[int]] = defaultdict(list)  # (spelling, headword) → words
    for rid in range(1, n + 1):
        if redirect[rid] or not word_of[rid] or not lang_of[rid] or not (head := headword(rid)):
            continue
        if rid != head:
            descendant_langs[head].add(lang_of[rid])
        for spelling in word_spellings(word_of[rid]):
            spelled[spelling, head].append(rid)
    spelling_rows = []
    for (spelling, head), rids in spelled.items():
        size = len(descendant_langs[head]) if head in rids else None
        later = [rid for rid in rids if rid != head]
        langs = {lang_of[rid] for rid in later}
        word, lang, loan = word_of[head], lang_of[head], 0
        if later:
            at: dict[str, set[int]] = defaultdict(set)
            for rid in later:
                at[word_of[rid]].add(lang_of[rid])
            word = max(at, key=lambda word_: (len(at[word_]), max(map(recorded, at[word_])), word_))
            lang = max(at[word], key=recorded)
            loan = int(all(map(borrowed, later)))
        about: tuple = (None, None, None)
        if size is not None or len(langs) > 1:
            own = size is not None and gloss_of.get(head)
            meanings = Counter(short_gloss(gloss_of.get(rid)) for rid in ([head] if own else rids))
            # Tamil vīṭu is a house, although most words that are spelled like it mean ‘to leave’
            of_word = {short_gloss(gloss_of.get(rid)) for rid in rids if word_of[rid] == word} - {""}
            meaning = max(of_word & meanings.keys() or meanings, key=lambda g: (g != "", meanings[g], -len(g), g))
            about = (id_of[head], word_of[head], meaning)
        spelling_rows.append((spelling, head, word, lang, len(langs), loan, size, *about))
    many("INSERT INTO spellings VALUES (?,?,?,?,?,?,?,?,?,?)", sorted(spelling_rows, key=lambda row: row[:2]))
    log(f"{len(spelling_rows):,} spellings of headwords and their descendants")

    # 16. Everything small.
    entry_langs = {
        lang_of[rid]
        for rid in range(1, n + 1)
        if flags_of[rid] & (FLAG_ENTRY | FLAG_LOAN_SOURCE) and lang_of[rid]
    }
    language_columns = [r for r in src.execute("PRAGMA table_info(languages)") if r[1] != "lex"]
    names = ", ".join(f'"{r[1]}"' for r in language_columns)
    ddl = ", ".join(f'"{r[1]}" {r[2]}{" PRIMARY KEY" if r[5] else ""}' for r in language_columns)
    out.execute(f"CREATE TABLE languages ({ddl}, has_heads INTEGER NOT NULL)")
    many(
        f"INSERT INTO languages (rowid, {names}, has_heads) VALUES (?{',?' * (len(language_columns) + 1)})",
        (
            (*row, int(row[0] in entry_langs))
            for row in src.execute(f"SELECT rowid, {names} FROM languages ORDER BY rowid")
        ),
    )
    for table in [*COPIED, "references"]:
        ddl = src.execute("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)).fetchone()[0]
        out.execute(ddl)
        cols = [r[1] for r in src.execute(f'PRAGMA table_info("{table}")')]
        listed = ", ".join(f'"{c}"' for c in cols)
        rows = src.execute(f'SELECT rowid, {listed} FROM "{table}" ORDER BY rowid')
        if table == "references":
            rows = sorted((ref_no[row[0]], *row[1:]) for row in rows)
        many(f'INSERT INTO "{table}" (rowid, {listed}) VALUES ({",".join("?" * (len(cols) + 1))})', rows)
    out.execute("CREATE TABLE meta (key TEXT PRIMARY KEY, value)")
    many("INSERT INTO meta VALUES (?,?)", src.execute("SELECT key, value FROM meta ORDER BY key"))
    many(
        "INSERT INTO meta VALUES (?,?)",
        [
            ("id_bits", bits),
            ("check_bits", CHECK_BITS),
            ("redirects", deltas([r for r in range(1, n + 1) if redirect[r]])),
        ],
    )
    out.execute("COMMIT")
    log("compacting the file")
    out.execute(f"VACUUM INTO '{target}'")
    out.close()
    os.unlink(work)
    check = sqlite3.connect(f"file:{target}?mode=ro", uri=True)
    assert check.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    log(f"wrote {target}: {os.path.getsize(target) / 1e6:.1f} MB")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", help="compact database from build_static_db.py")
    parser.add_argument("target", help="site database to write")
    args = parser.parse_args()
    build(args.source, args.target)
