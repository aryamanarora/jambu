#!/usr/bin/env python3
"""
meaning_words.py — the everyday word of each language for each meaning, and where it comes from.

The map of a meaning shows one word for every language. The sources list common and rare words side
by side (under 'village', Hindi has gā̃v, but also kʰãṛar 'ruins of a village'), and every second word
is not linked to an older one. So this script chooses:

  * Each source has one vote in a language, shared out among its words for the meaning by how squarely
    their glosses say it. A word list of the language counts in full, an etymological dictionary,
    which gives common and rare words alike, for half, and a book that only quotes it for little.
  * Words of one origin are counted together. A word without a link joins a similar word of its own
    language, or else the origin of a similar word within 700 km. The second kind is marked as a
    guess; tried on words whose origin is known, it is right in 92 of 100 cases.
  * Between words that come out close, the one whose origin more languages of the same family share
    goes first.

Checked against 538 everyday words of eleven large languages that were set by hand, 92 of 100 agree.

    python3 scripts/meaning_words.py COMPACT.db MEANINGS.db

MEANINGS.db is only read while the site is built. Its one table, `meanings`, has a row for each
meaning: its number, its topic and definition from Concepticon, and a JSON object with

  origins   [id of the entry ('' if it has none), word, id of its language, gloss, how many languages
            today use a word from it, 1 if the entry has no headword and `word` is its first word]
  words     [id of the language, word, index in `origins` or -1, how that is known (0 not at all,
            1 linked, 2 guessed), 1 if it is a loan, the language that gave it ('?' if the source only
            says that it is a loan), up to four other words as [word, index in `origins`, loan]]

Words come in the order of the languages, the living ones and then the old ones.

concepticon.tsv, beside this script, is the list of meanings of Concepticon (List, Tjuka et al.,
https://concepticon.clld.org, CC BY 4.0) as it stands in concepticondata/concepticon.tsv of
https://github.com/concepticon/concepticon-data. New meanings in the data need a newer copy.
"""
from __future__ import annotations

import argparse
import bisect
import csv
import html
import json
import math
import multiprocessing
import os
import re
import sqlite3
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, str(Path(__file__).resolve().parent))
from compact_db import FLAG_ENTRY, decode_id  # noqa: E402
from site_db import read_varints  # noqa: E402

BORROWED = 3
RELATION = 7

SIMILAR = 0.8  # how alike two words of different languages have to be for the same origin
FAR = 700  # km
SAME_FAMILY = 0.82  # what a likeness between words of different families is worth
SHARED = 0.12  # weight of an origin that many languages of a family share, between words that come out close
UNSURE = 0.6  # the same where the sources of a language say little

ETYMOLOGICAL = {"CDIAL", "dedr", "dbia", "zoller2023", "zoller2005", "cheung2007ediv", "burrow-emeneau1972den2"}
QUOTING = ("dedr", "CDIAL")  # the two that repeat the words of smaller sources
LOANS_ONLY = "dbia"
SANSKRIT = {"Indo-Aryan", "Sanskrit", "Old Indo-Aryan", "Indo-Aryan Proper"}
STAGES = SANSKRIT | {
    "Middle Indo-Aryan", "Early Middle Indo-Aryan", "New Indo-Aryan", "Dardic", "Iranian", "Dravidian", "Munda",
    "Austroasiatic",
}  # languages of headwords, not of speakers
# An entry without a headword is named after its first word, in the order of the etymological dictionary.
DRAVIDIAN_ORDER = [
    "Tamil", "Malayalam", "Kota", "Toda", "Kannada", "Kodagu", "Tulu", "Telugu", "Kolami", "Naikri", "Naiki (Chanda)",
    "Parji", "Gadaba", "Gondi", "Konda", "Pengo", "Manda", "Kui", "Kuvi", "Kurux", "Malto", "Brahui",
]
LOAN_TAG = re.compile(r"loanword$|loan:|borrow")
LOAN_TAG_NAMES = {"Urdu", "Arabic", "Persian", "English", "Pashto", "Khowar", "Nepali", "Shina", "Panjabi", "Turkish"}

MARKUP = re.compile(r"<[^>]+>")
LATIN = re.compile(r"[A-Za-zɐ-ʯḀ-ỿÀ-ɏα-ω]")

CONCEPTICON = Path(__file__).with_name("concepticon.tsv")

T0 = time.time()


def log(message: str) -> None:
    print(f"[meaning_words {time.time() - T0:5.1f}s] {message}", flush=True)


# ── spelling ─────────────────────────────────────────────────────────────────

SOUNDS = str.maketrans({
    **dict.fromkeys("ʰʱʲʷːˑˈˌ˞ʼˀʔʕ", ""),
    **dict.fromkeys("ʈθϑ", "t"), **dict.fromkeys("ɖɗđðδ", "d"), **dict.fromkeys("ɽɾɹʀɻ", "r"),
    **dict.fromkeys("ɳŋɲɴ", "n"), **dict.fromkeys("ɭɬɮʎł", "l"), **dict.fromkeys("ʃʂɕ", "s"),
    **dict.fromkeys("ʒʐʑ", "z"), **dict.fromkeys("ʧʨʦ", "c"), **dict.fromkeys("ʤʥʣɟ", "j"),
    **dict.fromkeys("ɡɣʁγ", "g"), "χ": "x", **dict.fromkeys("βɓ", "b"), **dict.fromkeys("ʋw", "v"), "ɸ": "f",
    **dict.fromkeys("əʌɑɒæɐɜ", "a"), **dict.fromkeys("ɛɘ", "e"), **dict.fromkeys("ɪɨıɩ", "i"),
    **dict.fromkeys("ʊʉɯ", "u"), **dict.fromkeys("ɔøœɵɤ", "o"),
})  # fmt: skip
VOICELESS = str.maketrans("dgbjszxq", "tkpccckk")
LETTERS_ALONE = re.compile(r"(?<=[bcdgjkptrlnmvszx])h|[^a-z]")
DOUBLED = re.compile(r"(.)\1+")


@lru_cache(maxsize=None)
def rough(word: str) -> str:
    """A word in plain letters, without length, tone, aspiration or accents: gā̃v and gaaon are gav, gaon."""
    word = re.split(r"[,;/]| or ", word.lower())[0]
    word = unicodedata.normalize("NFD", re.sub(r"[()\[\]*?]", "", word))
    word = word.replace("t͡ʃ", "c").replace("d͡ʒ", "j").replace("tʃ", "c").replace("dʒ", "j")
    word = word.replace("ts", "c").replace("dz", "j")
    word = "".join(c for c in word.translate(SOUNDS) if not unicodedata.combining(c))
    return DOUBLED.sub(r"\1", LETTERS_ALONE.sub("", word.replace("ch", "c").replace("sh", "s")))


def rougher(word: str) -> str:
    """The same with ḍ and ṛ as one sound."""
    apart = unicodedata.normalize("NFD", word).replace("d\u0323", "r").replace("ɖ", "r").replace("ɽ", "r")
    return rough(unicodedata.normalize("NFC", apart))


def stem(word: str) -> str:
    """Without a final vowel, which mostly marks gender or case."""
    short = word.rstrip("aeiou")
    return short if len(short) >= 3 else word


def distance(a: str, b: str) -> int:
    """How many letters have to be added, dropped or changed to get from one word to the other."""
    where: dict[str, int] = {}
    for i, letter in enumerate(a):
        where[letter] = where.get(letter, 0) | 1 << i
    every = (1 << len(a)) - 1
    last = 1 << (len(a) - 1)
    up, down, steps = every, 0, len(a)
    for letter in b:
        same = where.get(letter, 0)
        level = same | down
        cross = (((same & up) + up) ^ up) | same
        plus = down | ~(cross | up)
        minus = up & cross
        if plus & last:
            steps += 1
        elif minus & last:
            steps -= 1
        plus = plus << 1 | 1
        up = (minus << 1 | ~(level | plus)) & every
        down = plus & level & every
    return steps


@lru_cache(maxsize=1 << 18)
def likeness(a: str, b: str) -> float:
    """1 for the same word, 0 for nothing in common. Words of up to three letters are the same or not."""
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    longest = max(len(a), len(b))
    return 0.0 if longest <= 3 else 1 - distance(a, b) / longest


def consonants(word: str) -> str:
    """Voiced and voiceless together: vidu and vitu, kei and kay are one word."""
    return re.sub("[aeiouyvw]", "", word.translate(VOICELESS))


@lru_cache(maxsize=1 << 18)
def alike(a: str, b: str) -> bool:
    """Are these two words of one language the same one?"""
    if a == b:
        return True
    if not a or not b:
        return False
    if min(len(a), len(b)) >= 3 and abs(len(a) - len(b)) <= 3 and (a.startswith(b) or b.startswith(a)):
        return True  # a stem and its infinitive
    near = likeness(a, b)
    if near >= 0.75:
        return True
    first = ["a" if w[0] in "aeiou" else w[0].translate(VOICELESS) for w in (a, b)]
    if first[0] != first[1]:
        return False
    return near >= 0.6 or abs(len(a) - len(b)) <= 2 and consonants(a) == consonants(b) != ""


class Similar:
    """Finds the words of a list that are at least SIMILAR to a given one.

    Up to nine letters, that allows one step between two words. Two such words become the same when
    one letter or none is dropped from each, so that they can be looked up. Longer words are compared
    one by one.
    """

    def __init__(self, words: list[str]) -> None:
        self.short: dict[str, list[str]] = defaultdict(list)
        self.long = [w for w in words if len(w) >= 8]
        for word in words:
            for form in self.shortened(word):
                self.short[form].append(word)

    @staticmethod
    def shortened(word: str) -> set[str]:
        return {word, *(word[:i] + word[i + 1 :] for i in range(len(word)))}

    def to(self, word: str) -> set[str]:
        found = {w for form in self.shortened(word) for w in self.short.get(form, ())}
        if len(word) >= 8:
            found.update(w for w in self.long if max(len(w), len(word)) >= 10)
        return found


# ── the corpus ───────────────────────────────────────────────────────────────


def plain(text: str | None) -> str:
    return html.unescape(MARKUP.sub("", text or "")).strip()


class Corpus:
    """What the choice has to know of every word, by its row number."""

    def __init__(self, con: sqlite3.Connection) -> None:
        self.languages = {}
        for rid, id_, name, clade, long, lat, order, marker in con.execute(
            'SELECT rowid, id, name, clade, long, lat, "order", map_marker FROM languages'
        ):
            self.languages[rid] = {
                "id": id_, "name": name, "clade": clade or "", "long": long, "lat": lat,
                "old": "polygon" in (marker or ""), "head": name in STAGES or name.startswith(("Proto-", "Pre-")),
            }  # fmt: skip
            self.languages[rid]["order"] = (order or 0, rid)
        ranks = sorted(self.languages, key=lambda k: self.languages[k]["order"])
        self.rank = {k: i for i, k in enumerate(ranks)}

        size = con.execute("SELECT max(rowid) FROM lem").fetchone()[0] + 1
        self.word, self.gloss = [""] * size, [""] * size
        self.language, self.origin, self.flags = [0] * size, [0] * size, [0] * size
        self.tagset: list[int] = [0] * size
        self.link: dict[int, int] = {}
        self.cites: dict[int, bytes] = {}
        self.children: dict[int, list[int]] = defaultdict(list)
        for rid, word, gloss, native, phonemic, language, origin, link, tagset, flags, cites in con.execute(
            "SELECT rowid, word, gloss, native, phonemic, lang_rid, origin_rid, link_rid, tagset_rid, flags, cites FROM lem"
        ):
            word = plain(word)
            if not LATIN.search(word):
                word = next((w for w in (plain(phonemic), plain(native)) if LATIN.search(w)), word)
            self.word[rid], self.gloss[rid] = word, gloss or ""
            self.language[rid], self.origin[rid], self.flags[rid] = language or 0, origin or 0, flags
            self.tagset[rid] = tagset or 0
            if origin:
                self.children[origin].append(rid)
            if link:
                self.link[rid] = link
            if cites:
                self.cites[rid] = cites
        # An addendum of a dictionary points to its main entry. The few words that hang on an addendum
        # belong with the main entry.
        for rid, link in self.link.items():
            for child in self.children.pop(rid, ()):
                self.origin[child] = link
                self.children[link].append(child)

        tags = {rid: text for rid, text in con.execute("SELECT rowid, txt FROM tags")}
        self.tagsets = {0: []}
        for rid, data in con.execute("SELECT rowid, data FROM tagsets"):
            self.tagsets[rid] = [tags[t] for t in read_varints(data)]
        self.references = dict(con.execute('SELECT rowid, id FROM "references"'))
        self.meanings = []
        for id_, name, rids in con.execute("SELECT id, name, rids FROM concepts"):
            rid, members = 0, []
            for step in read_varints(rids):
                rid += step
                members.append(rid)
            self.meanings.append((id_, name, members))
        self.citations = con.execute("SELECT first_rid, ref_rid FROM cites ORDER BY first_rid").fetchall()
        self.first_citations = [first for first, _ in self.citations]
        self.id_data: bytes = con.execute("SELECT data FROM ids").fetchone()[0]
        self.id_misc = [r[0] for r in con.execute("SELECT id FROM ids_misc ORDER BY rank")]
        first_misc = con.execute("SELECT min(rank) FROM ids_misc").fetchone()[0] or 0
        self.id_misc = [""] * first_misc + self.id_misc

        self.roots: dict[int, int] = {}
        self.named = self.name_entries()
        spread = defaultdict(set)
        for rid in range(1, size):
            if self.language[rid] and rid not in self.named:
                spread[self.root(rid)].add(self.language[rid])
        #: words that more than one language goes back to; a word linked only to others of its own
        #: language has no known origin
        self.shared = {rid for rid, languages in spread.items() if len(languages) > 1 and not self.is_language(rid)}

    def id(self, rid: int) -> str:
        return decode_id(self.id_data[(rid - 1) * 10 : rid * 10], self.id_misc)

    def is_language(self, rid: int) -> bool:
        """Some rows stand for a language that loans come from, not for a word."""
        return "loan-source" in self.tags(rid)

    def is_modern(self, rid: int) -> bool:
        """An entry is headed by a word of today as long as no old form of its words is known."""
        return "not-reconstructed" in self.tags(rid)

    def is_page(self, rid: int) -> bool:
        return bool(self.flags[rid] & FLAG_ENTRY) and rid not in self.link

    def root(self, rid: int) -> int:
        """The oldest word that this one goes back to."""
        path = []
        while self.origin[rid] and rid not in self.roots:
            path.append(rid)
            rid = self.origin[rid]
        top = self.roots.get(rid, rid)
        for step in path:
            self.roots[step] = top
        return top

    def name_entries(self) -> dict[int, int]:
        """The word that an entry without a headword is named after: a loan that several Dravidian
        languages share, or words of the Burushaski dialects."""
        order = {name: i for i, name in enumerate(DRAVIDIAN_ORDER)}
        named = {}
        for rid in list(self.children):
            if self.word[rid] or not self.is_page(rid):
                continue
            words = [c for c in self.children[rid] if self.word[c]]
            if words:
                language = self.language
                named[rid] = min(
                    words,
                    key=lambda c: (
                        not self.word[c][0].isalpha(),  # a bracket is a slip of a scan
                        order.get(self.languages[language[c]]["name"], 99), self.rank[language[c]], c,
                    ),  # fmt: skip
                )
        return named

    def hub(self, rid: int) -> int:
        """The headword that most of the family hangs on, such as the Sanskrit word below an Indo-Iranian one."""
        while True:
            children = self.children.get(rid, ())
            heads = [
                c for c in children
                if self.flags[c] & FLAG_ENTRY and self.language[c] and self.languages[self.language[c]]["old"]
            ]  # fmt: skip
            if not heads:
                return rid
            largest = max(heads, key=lambda c: len(self.children.get(c, ())))
            if len(self.children.get(largest, ())) <= len(children):
                return rid
            rid = largest

    def tags(self, rid: int) -> list[str]:
        return self.tagsets[self.tagset[rid]]

    def loan(self, rid: int) -> tuple[int, list[str]]:
        """The word that this one was borrowed from by its own language, if it is linked, and what its
        sources say about it. A variant is a loan where its main word is one; a word inherited from an
        older loan is not a loan itself."""
        language, tags, now = self.language[rid], [], rid
        for _ in range(9):
            tags += [t for t in self.tags(now) if LOAN_TAG.match(t)]
            before = self.origin[now]
            if not before:
                break
            if self.language[before] != language:
                return (before if self.flags[now] & RELATION == BORROWED else 0), tags
            now = before
        return 0, tags

    def giver(self, rid: int, tags: list[str]) -> str:
        """The language that a loan came from, as far as the link or a tag says it."""
        if rid:
            if self.is_language(rid):
                return self.name(rid)
            name = self.languages[self.language[rid]]["name"]
            if name in SANSKRIT:
                return "Indo-Aryan" if self.is_modern(rid) else "Sanskrit"
            return name.replace("Indo-Aryan Kalasha", "Kalasha")
        names = [unquote(t.split(":", 1)[1]) for t in tags if ":" in t]
        return next((n for n in names if n in LOAN_TAG_NAMES), "Hindi" if "hin" in names else "")

    def name(self, rid: int) -> str:
        return self.word[self.named.get(rid, rid)]

    def meaning(self, rid: int) -> str:
        """The gloss of an entry. Most of those from one dictionary of loans begin with the word itself,
        or with variants of it: 'jalli, jhalli tassels'."""

        def own(rid: int) -> str:
            gloss = re.sub(r"\s+", " ", plain(self.gloss[rid]))
            gloss = re.sub(r"\s*;(\s*;)+", ";", gloss)  # senses that are only markup leave gaps
            word = self.word[rid]
            if len(word) < 2 or not gloss.startswith(word) or gloss[len(word) : len(word) + 1] not in (" ", ","):
                return gloss
            rest = gloss[len(word) :].lstrip(" ,")
            while (first := re.match(r"([^\s,;.()]{3,})(?:,\s*|\s+)(?=\S)", rest)) and likeness(
                rough(first[1]), rough(word)
            ) >= 0.75:
                rest = rest[first.end() :]
            return rest or gloss

        return own(rid) or (own(self.named[rid]) if rid in self.named else "")

    def sources(self, rid: int) -> Counter:
        """How many places of each source give this word."""
        found: Counter = Counter()
        for citation in read_varints(self.cites.get(rid)):
            at = bisect.bisect_right(self.first_citations, citation) - 1
            if at >= 0:
                found[self.citations[at][1]] += 1
        return found


# ── the choice ───────────────────────────────────────────────────────────────

LEAD = re.compile(r"^(?:to be |to |be |a |an |the |one's |his |her |my )+")
KINDS = set(
    "tree fruit plant bird fish flower grass bush creeper grain seed wood leaf insect snake animal root vegetable"
    " cloth disease month".split()
)


def senses(gloss: str) -> list[str]:
    gloss = re.sub(r"\([^)]*\)|\[[^\]]*\]|《[^》]*》|｟[^｠]*｠", " ", gloss.lower())
    parts = (re.sub(r"\s+", " ", part).strip(" .?!*'\"‘’“”") for part in re.split(r"[;,/:]| or | and ", gloss))
    return [sense for part in parts if (sense := LEAD.sub("", part + " ").strip())]


def fit(gloss: str, names: set[str]) -> float:
    """How squarely a gloss says this meaning: 1 for 'village', little for 'ruins of a town or village'."""
    text = gloss.lower().strip()
    if not text:
        return 0.8
    kind = re.match(r"(the|a|an|kind of|a kind of|species of|a species of)\s+(\w+)\b", text)
    if kind and kind[2] in names and kind[2] in KINDS:
        return 0.35 if kind[1] in ("a", "an") else 0.1  # 'the tree (pomegranate tree)' names one kind
    found = senses(gloss)
    hits = [
        i for i, sense in enumerate(found)
        if sense in names or sense.endswith("s") and (sense[:-1] in names or sense[:-2] in names)
    ]  # fmt: skip
    if hits and len(found) > 1 and any(re.search(r"\w to \w", sense) for sense in found):
        return 0.12  # 'sun, moon to set'
    if not hits:
        return 0.12 if any(re.search(rf"\b{re.escape(name)}s?\b", text) for name in names) else 0.1
    if re.search(r"\b(name|names|compounds?|cpds?|suffix|ending|measure)\b", text):
        square = 0.3
    elif re.match(r"\W*\([^)]*\)\s*\w", gloss):
        square = 0.5
    else:
        square = 0.85 if "(" in gloss else 1.0
    if len(found) == 1:
        return square
    if hits[0] == 0:
        return 0.85 * square
    if re.search(r"\b(of|for|with|as|like|in|from|by|on)\b", found[0]) or "etc" in gloss:
        return 0.12
    return max(0.3, 0.62 - 0.08 * hits[0])


def tidy(word: str) -> str:
    """'tinu (tiṇṭ-)' is written tinu on a map."""
    if word.startswith("("):
        return word.strip("() ") or word
    return re.split(r"\s*[;(/]", word)[0].strip(" -–") or word


def family(clade: str) -> str:
    if "Dravidian" in clade or clade == "Brahui":
        return "Dravidian"
    if "Iranian" in clade or clade == "Pamir":
        return "Iranian"
    return clade if clade in ("Munda", "Burushaski", "Nihali", "Other") else "Indo-Aryan"


class Chooser:
    def __init__(self, corpus: Corpus) -> None:
        self.corpus = corpus
        languages = corpus.languages
        self.living = {k for k, v in languages.items() if not v["old"] and v["lat"] is not None}
        self.family = {k: family(v["clade"]) for k, v in languages.items()}
        members = {rid for _, _, rids in corpus.meanings for rid in rids}
        cited = {rid: corpus.sources(rid) for rid in corpus.cites}
        ids = {id_: rid for rid, id_ in corpus.references.items()}
        self.etymological = {ids[x] for x in ETYMOLOGICAL if x in ids}
        self.loans_only = ids.get(LOANS_ONLY)

        # Sources that one of the two big dictionaries quotes in full: a word that both give has one
        # witness, not two.
        big = [ids[x] for x in QUOTING if x in ids]
        total: Counter = Counter()
        together: Counter = Counter()
        for sources in cited.values():
            for source in sources:
                total[source] += 1
                for main in big:
                    if main in sources and source != main:
                        together[main, source] += 1
        quoted = {
            (main, source) for (main, source), n in together.items() if n >= 0.4 * total[source] and source not in big
        }
        self.votes: dict[int, dict[int, int]] = {}
        for rid in members:
            sources = cited.get(rid)
            if not sources:
                self.votes[rid] = {0: 1}
                continue
            mains = [main for main in big if main in sources]
            self.votes[rid] = {s: n for s, n in sources.items() if not any((main, s) in quoted for main in mains)}

        # how many of the meanings a source has a word for, in each language
        covered: dict[tuple[int, int], set[int]] = defaultdict(set)
        for number, (_, _, rids) in enumerate(corpus.meanings):
            for rid in rids:
                for source in cited.get(rid, ()):
                    covered[source, corpus.language[rid]].add(number)
        self.covered = {key: len(numbers) for key, numbers in covered.items()}
        self.most: Counter = Counter()
        for (source, _), n in self.covered.items():
            self.most[source] = max(self.most[source], n)

    def weight(self, source: int, language: int) -> float:
        n = self.covered.get((source, language), 0)
        if not n:
            return 0.1
        kind = 0.2 if source == self.loans_only else 0.5 if source in self.etymological else 1
        return min(1.0, n / 100) * (n / self.most[source]) ** 0.5 * kind

    def standard(self, rid: int) -> bool:
        """Not the word of one dialect, unless of the one that carries the language's own name."""
        dialects = [tag for tag in self.corpus.tags(rid) if tag.startswith("dialect:")]
        if not dialects:
            return True
        name = self.corpus.languages[self.corpus.language[rid]]["name"].lower().split("-")[0].split(" ")[0]
        return any("LSI-" + name.upper() in tag.upper() for tag in dialects)

    def km(self, a: int, b: int) -> float:
        one, two = self.corpus.languages[a], self.corpus.languages[b]
        x = (one["long"] - two["long"]) * 111 * math.cos(math.radians((one["lat"] + two["lat"]) / 2))
        return math.hypot(x, (one["lat"] - two["lat"]) * 111)

    def words_for(self, name: str, rids: list[int]) -> list[dict]:
        corpus = self.corpus
        names = {part.strip().lower() for part in re.sub(r"\([^)]*\)", "", name).split(" OR ")}
        rids = [rid for rid in rids if corpus.language[rid] and corpus.name(rid)]
        # Sanskrit and the reconstructed languages are named as origins; their own words count only
        # where a meaning has no others
        rids = [rid for rid in rids if not corpus.languages[corpus.language[rid]]["head"]] or rids
        found = []
        for rid in rids:
            language = corpus.language[rid]
            linked = bool(corpus.origin[rid] or corpus.children.get(rid))
            root = corpus.root(rid) if linked else 0
            origin = root if root in corpus.shared else 0
            word = corpus.name(rid)
            found.append({
                "rid": rid, "language": language, "word": word, "rough": rough(word), "origin": origin, "guess": 0,
                "main": root if not origin else 0,  # the main word that a variant belongs to
                "fit": fit(corpus.meaning(rid), names), "standard": self.standard(rid), "votes": 0.0,
            })  # fmt: skip
        return found

    def guess(self, words: list[dict]) -> None:
        """Give words without a link the origin of the most similar word that is spoken nearby."""
        if len({w["language"] for w in words if not self.corpus.languages[w["language"]]["old"]}) < 20:
            return
        known: dict[str, list[dict]] = defaultdict(list)
        for word in words:
            if word["origin"] and word["language"] in self.living:
                known[rougher(word["word"])].append(word)
        known.pop("", None)
        by_stem: dict[str, list[str]] = defaultdict(list)
        for spelling in known:
            by_stem[stem(spelling)].append(spelling)
        whole, stems = Similar(list(known)), Similar(list(by_stem))

        @lru_cache(maxsize=None)
        def similar(spelling: str) -> list[tuple[float, str]]:
            root = stem(spelling)
            candidates = whole.to(spelling)
            if len(root) >= 3:
                candidates |= {s for other in stems.to(root) if len(other) >= 3 for s in by_stem[other]}
            near = []
            for other in candidates:
                if abs(len(other) - len(spelling)) > 3:
                    continue
                score, rest = likeness(spelling, other), stem(other)
                if len(root) >= 3 and len(rest) >= 3:
                    score = max(score, 0.95 if root == rest else likeness(root, rest) - 0.03)
                if score >= SIMILAR:
                    near.append((score, other))
            return near

        for word in words:
            if word["origin"] or word["language"] not in self.living or not (spelling := rougher(word["word"])):
                continue
            best = (0.0, 0)
            for score, other in similar(spelling):
                for neighbour in known[other]:
                    km = self.km(word["language"], neighbour["language"])
                    if km > FAR:
                        continue
                    kin = self.family[word["language"]] == self.family[neighbour["language"]]
                    value = score * (1 if kin else SAME_FAMILY) - 0.0001 * km
                    if value > best[0] or value == best[0] and neighbour["origin"] < best[1]:
                        best = (value, neighbour["origin"])
            if best[0] >= SIMILAR - 0.07:
                word["guess"] = best[1]
        said = {word["main"]: word["guess"] for word in words if word["main"] and word["guess"]}
        for word in words:
            if not word["guess"] and word["main"] in said:
                word["guess"] = said[word["main"]]

    def ranked(self, words: list[dict], common: Counter) -> list[tuple[object, list[dict]]]:
        """The words of one language by origin, the likeliest everyday word first."""
        by_source: dict[int, list[tuple[dict, int]]] = defaultdict(list)
        for word in words:
            for source, n in self.votes[word["rid"]].items():
                by_source[source].append((word, n))
        for source, given in by_source.items():
            for standard, share in ((True, 1.0), (False, 0.45)):
                own = [(word, n) for word, n in given if word["standard"] == standard]
                if not own:
                    continue
                parts = [word["fit"] ** 1.5 * n for word, n in own]
                vote = self.weight(source, own[0][0]["language"]) * max(word["fit"] for word, _ in own) * share
                for (word, _), part in zip(own, parts):
                    word["votes"] += vote * part / sum(parts)
        if max(word["fit"] for word in words) >= 0.3:
            for word in words:
                if word["fit"] <= 0.12:
                    word["votes"] *= 0.1  # a gloss that never names the meaning counts only where no other does

        words = sorted(words, key=lambda word: -word["votes"])
        groups: dict[object, list[dict]] = defaultdict(list)
        for word in words:
            if key := word["origin"] or word["guess"] or word["main"] and ("main", word["main"]):
                groups[key].append(word)
        known = [word for group in groups.values() for word in group]
        unknown: list[list[dict]] = []
        for word in words:
            if word["origin"] or word["guess"] or word["main"]:
                continue
            same = [other for other in known if alike(other["rough"], word["rough"])]
            if same:
                nearest = max(same, key=lambda other: (likeness(other["rough"], word["rough"]), other["votes"]))
                word["guess"] = nearest["origin"] or nearest["guess"]
                groups[word["guess"] or ("main", nearest["main"])].append(word)
                continue
            for group in unknown:
                if alike(group[0]["rough"], word["rough"]):
                    group.append(word)
                    break
            else:
                unknown.append([word])
        for group in unknown:
            groups["alone", group[0]["rid"]] = group

        # with little to go on, the origin that the neighbours share is the better bet
        shared = SHARED + UNSURE * max(0.0, 1 - sum(word["votes"] for word in words))

        # A learned loan has relatives in most languages of the family that it comes from, which says
        # nothing about how common it is here: Telugu lavaṇam 'salt' beside uppu.
        kin = self.family[words[0]["language"]]

        def score(item: tuple[object, list[dict]]) -> float:
            key, group = item
            return sum(word["votes"] for word in group) * (1 + shared * math.log2(1 + common[kin, key]))

        return sorted(groups.items(), key=lambda item: -score(item))

    @staticmethod
    def shown(group: list[dict]) -> dict:
        """The word to show for one origin."""
        spelled: Counter = Counter()
        for word in group:
            spelled[word["rough"]] += word["votes"]

        def value(word: dict) -> float:
            odd = 0.25 if re.search(r"[ \-A-Z0-9?=+.]", tidy(word["word"])) else 1
            dialect = 1 if word["standard"] else 0.5
            return (spelled[word["rough"]] + 0.25 * word["votes"]) * odd * dialect - 0.004 * len(word["word"])

        best = max(group, key=value)
        if best["origin"]:
            return best
        linked = [word for word in group if word["origin"] and alike(word["rough"], best["rough"])]
        return max(linked, key=lambda word: (likeness(word["rough"], best["rough"]), value(word)), default=best)

    def choose(self, meaning: tuple[int, str, list[int]]) -> tuple[int, str]:
        corpus = self.corpus
        id_, name, rids = meaning
        words = self.words_for(name, rids)
        self.guess(words)
        common = Counter(
            (self.family[language], origin)
            for origin, language in {(w["origin"], w["language"]) for w in words if w["origin"] and w["language"] in self.living}
        )  # fmt: skip
        single = {word["rough"] for word in words if " " not in word["word"]}

        def whole(word: str) -> str:
            """Letters set apart in a scan ('kūt t ā') are joined where the joined word is known."""
            word = tidy(word)
            joined = word.replace(" ", "")
            return joined if joined != word and rough(joined) in single else word

        by_language: dict[int, list[dict]] = defaultdict(list)
        for word in words:
            by_language[word["language"]].append(word)
        rows, today = [], Counter()
        for language, own in by_language.items():
            old = corpus.languages[language]["old"]
            (key, group), *others = self.ranked(own, common)[:5]
            word = self.shown(group)
            origin = key if isinstance(key, int) else 0
            lender, tags = corpus.loan(word["rid"])
            loan = bool(lender or tags)
            giver = ""
            if loan and not (lender and origin and corpus.hub(origin) == lender):  # else the origin is the giver
                giver = corpus.giver(lender, tags) or "?"
            more = []
            for other_key, other_group in others:
                other = self.shown(other_group)
                other_origin = other_key if isinstance(other_key, int) else 0
                more.append((whole(other["word"]), other_origin, int(any(corpus.loan(other["rid"])))))
            how = 0 if not origin else 1 if word["origin"] else 2
            rows.append((old, language, whole(word["word"]), origin, how, int(loan), giver, more))
            if origin:
                today[origin] += not old
        order = sorted(today, key=lambda origin: (-today[origin], origin))
        index = {origin: i for i, origin in enumerate(order)}
        origins = []
        for origin in order:
            head = corpus.hub(origin)
            gloss = corpus.meaning(head) or corpus.meaning(origin)
            language = corpus.languages[corpus.language[head]]["id"] if corpus.language[head] else ""
            origins.append([
                corpus.id(head) if corpus.is_page(head) else "", corpus.name(head), language, shorten(gloss, 44),
                today[origin], *([1] if head in corpus.named else []),
            ])  # fmt: skip
        rows.sort(key=lambda row: (row[0], corpus.rank[row[1]]))
        result = []
        for _, language, word, origin, how, loan, giver, more in rows:
            row = [corpus.languages[language]["id"], word, index.get(origin, -1), how, loan, giver]
            result.append(row + [[w, index.get(o, -1), l] for w, o, l in more])
        return id_, json.dumps({"origins": origins, "words": result}, ensure_ascii=False, separators=(",", ":"))


def shorten(text: str, length: int) -> str:
    text = re.sub(r"\s+", " ", text).strip(" ;,.")
    if len(text) <= length:
        return text
    return text[:length].rsplit(" ", 1)[0].rstrip(" ;,(") + "…"


# ── the build ────────────────────────────────────────────────────────────────

chooser: Chooser


def choose(meaning: tuple[int, str, list[int]]) -> tuple[int, str]:
    return chooser.choose(meaning)


def build(source: str, target: str) -> None:
    global chooser
    con = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
    corpus = Corpus(con)
    con.close()
    log(f"{len(corpus.word) - 1:,} words and {len(corpus.meanings):,} meanings read")
    chooser = Chooser(corpus)
    # the largest first, so that no process is left with a long one at the end
    jobs = sorted(corpus.meanings, key=lambda meaning: -len(meaning[2]))
    with multiprocessing.get_context("fork").Pool() as pool:
        rows = sorted(pool.imap_unordered(choose, jobs, chunksize=6))
    with CONCEPTICON.open(encoding="utf-8", newline="") as file:
        concepticon = {int(row["ID"]): row for row in csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE)}
    unlisted = {"SEMANTICFIELD": "Other", "DEFINITION": ""}
    described = [
        (id_, row["SEMANTICFIELD"], row["DEFINITION"], data)
        for id_, data in rows
        for row in [concepticon.get(id_, unlisted)]
    ]
    out = Path(target)
    part = out.with_suffix(".part")
    part.unlink(missing_ok=True)
    con = sqlite3.connect(part)
    con.execute(
        "CREATE TABLE meanings (id INTEGER PRIMARY KEY, topic TEXT NOT NULL, definition TEXT NOT NULL, data TEXT NOT NULL)"
    )
    con.executemany("INSERT INTO meanings VALUES (?, ?, ?, ?)", described)
    con.commit()
    con.close()
    os.replace(part, out)
    log(f"{len(rows):,} meanings written, {out.stat().st_size / 1e6:.1f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("source", help="the compact database, .dbwork/jambu.db")
    parser.add_argument("target", help="the file to write, .dbwork/meanings.db")
    args = parser.parse_args()
    build(args.source, args.target)


if __name__ == "__main__":
    main()
