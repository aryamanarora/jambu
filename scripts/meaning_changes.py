#!/usr/bin/env python3
"""
meaning_changes.py — how meanings turn into each other, read off the words of each family.

An old word has a meaning, and so have the words that come from it. Where languages of today agree on
one that the old word did not have, the meaning has changed: *cʰōkara 'boy' is 'girl' in 23 of them.

  * A word has a meaning of the list (Concepticon's) only if its gloss says so in so many words, that
    is, if one part of it is a gloss that words with this meaning usually have. The links of the
    data alone also join words that sound alike in English, or mention something in passing.
  * Two languages have to share the new meaning, and for each change listed at least one old word has
    to show it in three. The old word must not name the new meaning anywhere in its gloss.
  * Meanings that say nearly the same are no change: the pairs in same_meanings.tsv, which were set
    by hand, and other forms of one English word ('goes' and 'go').
  * An old word with several meanings gives a change from each of the first of them. Only the most
    widespread of those that rest on the same words is listed, with the names of the others.
  * An old meaning that is not in the list ('pendent' for 'long') goes by the first words of the gloss.
  * The data goes by the spelling of a gloss, and many English words have two meanings: 'fly', 'ass',
    'lie', 'bank'. MIXED_UP, WITH_TO and OTHER_WORD below keep them apart as far as a gloss shows it.

    python3 scripts/meaning_changes.py COMPACT.db MEANINGS.db

adds the table `changes` to the file that meaning_words.py made. It has a row for each meaning that
changed: its number and a JSON object with `before`, what its words used to mean, and `after`, what its
old words mean now. Both are lists of

  [number of the other meaning (0 if it is not in the list), what to call it ('' for the name that it
   has in the list), how many languages of today went through the change, old words]

with each old word as [id of its entry ('' if it has none), word, gloss, [[id of a language, its word],
…]]. The most widespread changes, the old words with the most languages, and the languages with the
most words in Jambu come first.
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meaning_words import Corpus, family, shorten  # noqa: E402

T0 = time.time()
SHARE = 2  # languages of today that have to agree on a new meaning
WITNESS = 3  # languages in which one old word at least has to show a change
KNOWN = 8  # languages that a meaning needs before its changes say something

SAME = Path(__file__).with_name("same_meanings.tsv")

#: Meanings that begin with one of these are words of grammar, which go ways of their own.
GRAMMAR = set(
    "I ME MY WE US OUR YOU THOU YOUR HE HIS SHE HER IT THEY THEIR THIS THAT THESE THOSE WHO WHAT WHICH AND OR BUT IF"
    " NOT IN AT FROM WITH".split()
)

# The data links a gloss to a meaning by its spelling, and many English words have two meanings.
#: Most words linked to these have the other one: 'fine' is thin, 'bolt' closes a door, 'type' is a kind.
MIXED_UP = {
    "FINE (PENALTY)", "BOLT (OF LIGHTNING)", "TYPE (ON SOMETHING)", "COMMON COLD (DISEASE)", "POINT (WITH FINGER)",
    "DRAW (WATER)", "DATE (FRUIT)",
}  # fmt: skip
#: Verbs that need a 'to', since the bare word is a noun or an adjective as well: 'fly', 'a lie', 'fast'.
WITH_TO = {
    "FLY (MOVE THROUGH AIR)", "BLOW (OF WIND)", "BLOW (WITH MOUTH)", "BLOW (WITH NOSE)", "LIE (REST)", "HIDE",
    "HIDE (CONCEAL)", "BORE", "BOIL", "BOIL (OF LIQUID)", "BARKING", "CROW (VERB)", "ABSTAIN FROM FOOD", "LAST (ENDURE)",
    "RING (MAKE SOUND)", "ROW", "LIKE", "BOLT (MOVE IN HASTE)", "SHOOT", "SOIL", "LEAVE", "REFUSE", "STICKING",
}  # fmt: skip
#: Other words in a gloss that give the other meaning away, and the meaning that it is then.
OTHER_WORD = {
    name: (re.compile(clue), other)
    for name, clue, other in [
        ("LIGHT (RADIATION)", r"slight|weight|easy|quick|heavy", "LIGHT (WEIGHT)"),
        ("BUTTOCKS", r"^(?!.*(?:buttock|anus|backside|rump|bottom|posterior|hip)).*\bass\b", "DONKEY"),
        ("TEAR (OF EYE)", r"pound|pierce|split|burst|rend|cut|pluck|scratch|pull|break|strip", ""),
        ("FAUCET", r"blow|knock|strike|beat|hit|\bpat\b", ""),
        ("STILL (CONTINUING)", r"distil|liquor|furnace|kiln|oven|quiet|calm|motionless|silent|firm", ""),
        ("GROUND", r"crush|grind|pound|powder|flour", ""),
        ("GUMS", r"^(?!.*(?:gums|teeth|tooth)).*\bgum\b", ""),
        ("TREE TRUNK", r"beak|snout|elephant|\bbox\b", ""),
        ("WEAR", r"\brub|whet|grind", ""),
        ("SUGAR CANE", r"^(?!.*sugar).*\bcane\b", ""),
        ("WILD CAT", r"\bflea", ""),
        ("PEN", r"fence|enclos|\bfold\b|cattle|sheep|stall", ""),
        ("LIME (MATERIAL)", r"fruit|citr|lemon|\btree|sour", ""),
        ("PALM OF HAND", r"coconut|\btree|fruit|toddy|palmyra", ""),
        ("SPRINGTIME", r"water|fountain|source|\bwell\b|spout|jump|leap", ""),
        ("SPRING (OF WATER)", r"season|month|jump|leap", ""),
        ("PAINTING", r"^(?!.*(?:paint|picture|sketch|\bline)).*\bdraw", ""),
        ("SET (HEAVENLY BODIES)", r"place|\bput|join|jewel|stand", ""),
        ("LIE (REST)", r"\bfals|untru|deceiv|mislead|\bliar|trick", ""),
    ]
}


# ── glosses ──────────────────────────────────────────────────────────────────

PART_OF_SPEECH = re.compile(r"\s*\((?:v|n|adj|adv|vt|vi)\.?\)\s*")
LEAD = re.compile(r"^(?:to be |to become |to |a |an |the |\*|sp\. of |kind of |any |some )+")


@lru_cache(maxsize=None)
def senses(gloss: str) -> tuple[tuple[str, bool], ...]:
    """The meanings that a gloss names one after the other, and whether each is a verb."""
    gloss = re.sub(r"\([^)]*(?:\)|$)", "", gloss).lower()
    parts = []
    for part in gloss.split(";"):
        part = part.strip()
        if re.match(r"(this|that|these|those|which|what|who|he|she|it) ", part):
            parts.append(part)  # 'this thing/woman' is one meaning
            continue
        single = re.split(r"/| or ", part)
        parts += single if all(len(word.split()) <= 1 for word in single) else [part]
    found = []
    for part in parts:
        verb = part.strip().startswith("to ")
        for sense in part.split(","):
            sense = sense.strip(" .*‘’'\"")
            if sense.startswith("?"):
                continue  # the dictionary doubts it
            here = verb or sense.startswith("to ")
            sense = LEAD.sub("", sense).strip()
            if sense:
                found.append((sense, here))
    return tuple(found)


def base(name: str) -> str:
    """RAIN (PRECIPITATION) is called 'rain' in glosses."""
    return re.split(r" \(", name)[0].lower()


def base_forms(sense: str) -> list[str]:
    """Turner gives verbs in the third person: 'goes' is GO, and 'is born' is BE BORN."""
    first, *rest = sense.split()
    if first in ("is", "are"):
        return [" ".join(["be", *rest]), " ".join(rest)] if rest else []
    if first in ("has", "does"):
        verb = {"has": "have", "does": "do"}[first]
    elif first.endswith("ies") and len(first) > 4:
        verb = first[:-3] + "y"
    elif re.search(r"(ch|sh|ss|x|zz|go)es$", first):
        verb = first[:-2]
    elif first.endswith("s") and not re.search(r"(ss|us|is)$", first):
        verb = first[:-1]
    else:
        return []
    return [" ".join([verb, *rest])]


def first_sense(gloss: str) -> str:
    """The name of an old meaning that is not in the list. A star says that the dictionary inferred it."""
    return shorten(re.split(r"[;,]", PART_OF_SPEECH.sub("", gloss))[0].strip(" *"), 30)


# for telling whether two glosses are forms of the same English words
IRREGULAR = {
    form: word
    for word, forms in {
        "go": "gone goes", "give": "given", "take": "taken", "break": "broken", "bear": "born", "lose": "lost",
        "hide": "hidden", "steal": "stolen", "die": "dying dead death", "lie": "lying", "tie": "tied", "swell": "swollen",
        "do": "done does", "see": "seen saw", "make": "made", "throw": "thrown", "fall": "fallen", "tear": "torn", "wear": "worn",
        "weave": "woven", "eat": "eaten", "become": "became", "child": "children", "man": "men", "woman": "women",
        "tooth": "teeth", "foot": "feet", "leaf": "leaves", "knife": "knives",
    }.items()
    for form in forms.split()
}  # fmt: skip
ENDINGS = [
    ("ies", "y"), ("shes", "sh"), ("ches", "ch"), ("xes", "x"), ("oes", "o"), ("zzes", "zz"), ("sses", "ss"),
    ("ing", ""), ("ied", "y"), ("ed", ""), ("es", "e"), ("s", ""),
]  # fmt: skip
EMPTY = set(
    "be is are am was were being been become becomes becoming get gets to a an the of in on up out oneself one self"
    " person partic particular kind sort thing something somebody someone name various".split()
)


def stem(word: str) -> str:
    if word in IRREGULAR:
        return IRREGULAR[word]
    if word.endswith("ness") and len(word) > 6:
        return word[:-4]
    if not word.endswith("ss"):
        for ending, instead in ENDINGS:
            if word.endswith(ending) and len(word) - len(ending) >= 2:
                word = word[: -len(ending)] + instead
                break
    word = word.rstrip("e")
    doubled = len(word) > 3 and word[-1] == word[-2] and word[-1] not in "ls"
    return word[:-1] if doubled else word


def stems(gloss: str) -> set[str]:
    return {stem(word) for word in re.findall(r"[a-z]+", gloss.lower()) if word not in EMPTY}


def same_words(old: str, new: str) -> bool:
    """The old meaning is the new one in another form: 'goes' and 'go', 'blindness' and 'blind'."""
    before, now = stems(old), stems(new)
    if now and now <= before and "rainy day" not in old:  # a rainy day is no day
        return True
    if len(now) != 1:
        return False
    word = next(iter(now))
    return any(
        (one.startswith(word) and len(word) >= 4) or (word.startswith(one) and len(one) >= 5)
        for one in before
        if one != "rainy"
    )


# ── the meanings of each word ────────────────────────────────────────────────


class Meanings:
    def __init__(self, corpus: Corpus, categories: dict[int, str]) -> None:
        self.corpus = corpus
        self.name: dict[int, str] = {}
        self.verb = {id_ for id_, category in categories.items() if category == "verb"}
        self.numeral = {id_ for id_, category in categories.items() if category == "numeral"}
        #: the glosses that stand for each meaning
        self.said: dict[int, set[str]] = {}
        #: how many languages of today have a word for it
        self.known: dict[int, int] = {}
        #: the meanings of each word
        self.of: dict[int, set[int]] = defaultdict(set)
        self.glosses: dict[int, str] = {}
        ids = {name: id_ for id_, name, _ in corpus.meanings}
        for id_, name, rids in corpus.meanings:
            if " OR " in name or name.split()[0] in GRAMMAR or name in MIXED_UP:
                continue
            self.name[id_] = name
            verb, with_to = id_ in self.verb, name in WITH_TO
            clue, instead = OTHER_WORD.get(name, (None, ""))
            alone = Counter()
            for rid in rids:
                texts = {text for text, _ in self.senses_of(rid)}
                if len(texts) == 1:
                    alone[next(iter(texts))] += 1
            often = max(4, 0.03 * sum(alone.values()))
            said = {text for text, n in alone.items() if n >= often and not (clue and clue.search(text))}
            self.said[id_] = said | {base(name)}
            languages = set()
            for rid in rids:
                languages.add(corpus.language[rid])
                if clue and clue.search(corpus.meaning(rid).lower()):
                    if instead in ids:
                        self.of[rid].add(ids[instead])
                    continue
                if any(
                    text in self.said[id_] and (is_verb or not with_to if verb else not is_verb)
                    for text, is_verb in self.senses_of(rid)
                ):
                    self.of[rid].add(id_)
            self.known[id_] = sum(1 for k in languages if k and not corpus.languages[k]["old"])
        #: verbs by the glosses that stand for them
        self.verbs: dict[str, set[int]] = defaultdict(set)
        for id_ in self.verb & self.said.keys():
            for text in self.said[id_]:
                self.verbs[text].add(id_)

    def senses_of(self, rid: int) -> tuple[tuple[str, bool], ...]:
        if rid not in self.glosses:
            self.glosses[rid] = self.corpus.meaning(rid)
        return senses(self.glosses[rid])

    def of_old(self, rid: int) -> set[int]:
        """The meanings of a headword. Turner gives nouns bare and verbs in the third person, so that
        'blow' under a word of his is never the blowing of the wind."""
        corpus, found = self.corpus, self.senses_of(rid)
        kin = family(corpus.languages[corpus.language[rid]]["clade"])
        if kin not in ("Indo-Aryan", "Dravidian"):
            return set(self.of[rid])
        turner = kin == "Indo-Aryan"
        plain = unicodedata.normalize("NFD", corpus.name(rid)).replace("\u0301", "").replace("\u0300", "")
        looks_verb = turner and re.search(r"t[ie]\u0304?$", plain)
        result = set()
        for id_ in self.of[rid]:
            here = [(text, is_verb) for text, is_verb in found if text in self.said[id_]]
            if id_ in self.verb:
                fits = any(is_verb for _, is_verb in here)
            else:
                fits = not looks_verb or any(not text.split()[0].endswith("s") for text, _ in here)
            if fits:
                result.add(id_)
        if turner:
            for text, _ in found:
                for form in base_forms(text):
                    result |= self.verbs.get(form, set())
        return result

    def named_in(self, id_: int, gloss: str) -> bool:
        """Whether this is among the first meanings of a gloss."""
        said, start = self.said[id_], ";".join(gloss.lower().split(";")[:2])
        return bool(re.search(rf"\b{re.escape(base(self.name[id_]))}", start)) or any(
            text in said or any(form in said for form in base_forms(text)) for text, _ in senses(gloss)[:3]
        )


# ── the changes ──────────────────────────────────────────────────────────────


class Witness:
    """An old word, and its words of today that have the new meaning, one for each language."""

    def __init__(self, rid: int, gloss: str, words: dict[int, str]) -> None:
        self.rid, self.gloss, self.words = rid, gloss, words


Change = list[Witness]


def languages(change: Change) -> int:
    return len({language for witness in change for language in witness.words})


class Changes:
    def __init__(self, corpus: Corpus, meanings: Meanings, same: set[frozenset[str]]) -> None:
        self.corpus, self.meanings, self.same = corpus, meanings, same
        #: how many words there are of each language
        self.size = Counter(corpus.language)
        #: from one meaning of the list to another
        self.listed: dict[tuple[int, int], Change] = defaultdict(list)
        #: to a meaning of the list from anything else
        self.unlisted: dict[int, Change] = defaultdict(list)
        families: dict[int, list[int]] = defaultdict(list)
        for rid in range(1, len(corpus.word)):
            if corpus.origin[rid]:
                families[corpus.root(rid)].append(rid)
        for root, members in families.items():
            self.read(root, members)

        def widespread(meaning: int) -> bool:
            return meanings.known[meaning] >= KNOWN

        self.listed = {
            (old, new): change
            for (old, new), change in self.listed.items()
            if max(len(witness.words) for witness in change) >= WITNESS
            and widespread(old) and widespread(new) and not {old, new} <= meanings.numeral
        }  # fmt: skip
        self.unlisted = {new: change for new, change in self.unlisted.items() if widespread(new)}

    def is_same(self, old: str, new: int) -> bool:
        return frozenset((old, base(self.meanings.name[new]))) in self.same

    def read(self, root: int, members: list[int]) -> None:
        """What the words of one family mean today, set against the meaning of its old word."""
        corpus, meanings = self.corpus, self.meanings
        head = corpus.hub(root)
        # some entries are named after one of their words, which is not an old one
        old_words = [rid for rid in (head, root) if rid not in corpus.named and not corpus.is_modern(rid)]
        gloss = next((corpus.meaning(rid) for rid in old_words if corpus.meaning(rid)), "")
        if not gloss or not corpus.language[root] or not corpus.language[head]:
            return
        today: dict[int, dict[int, str]] = defaultdict(dict)
        for rid in members:
            language = corpus.language[rid]
            if language and not corpus.languages[language]["old"] and not corpus.languages[language]["head"]:
                for id_ in meanings.of.get(rid, ()):
                    today[id_].setdefault(language, corpus.name(rid))
        if not today:
            return
        old = meanings.of_old(head) | meanings.of_old(root)
        names, said = {base(meanings.name[id_]) for id_ in old}, stems(gloss)
        every = names | {form for text, _ in senses(gloss) for form in (text, *base_forms(text))}
        for new, words in today.items():
            name = base(meanings.name[new])
            if len(words) < SHARE or new in old or name in names or re.search(rf"\b{re.escape(name)}\b", gloss.lower()):
                continue
            if " " not in name and stem(name) in said or any(self.is_same(one, new) for one in every):
                continue  # 'itching' is no change to ITCH
            witness = Witness(head, gloss, words)
            from_listed = [id_ for id_ in old if meanings.named_in(id_, gloss)]
            for id_ in from_listed:
                self.listed[id_, new].append(witness)
            if not from_listed and len(words) >= WITNESS:
                self.unlisted[new].append(witness)

    # ---- how they are listed ----

    def place(self, meaning: int, gloss: str) -> int:
        """Where a gloss names a meaning."""
        found = re.search(rf"\b{re.escape(base(self.meanings.name[meaning]))}", gloss.lower())
        return found.start() if found else 999

    def main(self) -> dict[tuple[int, int], list[int]]:
        """The changes to list, each with the other old meanings that rest on the same words."""
        into: dict[int, dict[int, Change]] = defaultdict(dict)
        for (old, new), change in self.listed.items():
            into[new][old] = change
        names, known = self.meanings.name, self.meanings.known
        result = {}
        for new, changes in into.items():
            words = {old: {witness.rid for witness in change} for old, change in changes.items()}
            left = set().union(*words.values())
            while left:

                def rank(old: int) -> tuple:
                    change = [witness for witness in changes[old] if witness.rid in left]
                    return -languages(change), -len(change), self.place(old, changes[old][0].gloss), -known[old], old

                best = min((old for old in changes if words[old] & left), key=rank)
                twins = [
                    old for old in changes
                    if old != best and words[old] == words[best] and base(names[old]) != base(names[best])
                ]  # fmt: skip
                result[best, new] = sorted(twins, key=lambda old: self.place(old, changes[best][0].gloss))
                left -= words[best]
        return result

    def called(self, old: int, change: Change, twins: list[int]) -> str:
        """What the old words meant, where the name of the old meaning would not say it as well: for a
        single one the part of its gloss that does ('skull, cranium'), or else the twins too."""
        if len(change) == 1 and old not in self.meanings.verb:
            for part in re.split(r"\s*;\s*", PART_OF_SPEECH.sub("", change[0].gloss)):
                if self.place(old, part) < 999:
                    return shorten(part.strip(" *"), 34)
        return shorten(", ".join(base(self.meanings.name[id_]) for id_ in [old, *twins[:2]]), 34) if twins else ""

    def rows(self) -> list[tuple[int, str]]:
        corpus, meanings = self.corpus, self.meanings
        before: dict[int, list[list]] = defaultdict(list)
        after: dict[int, list[list]] = defaultdict(list)
        for (old, new), twins in self.main().items():
            change = self.listed[old, new]
            before[new].append([old, self.called(old, change, twins), languages(change), self.words(change)])
        for (old, new), change in self.listed.items():
            after[old].append([new, "", languages(change), self.words(change)])
        for new, change in self.unlisted.items():
            by_name: dict[str, Change] = defaultdict(list)
            for witness in change:
                name = first_sense(witness.gloss)
                if (
                    name and name.split()[0].upper() not in GRAMMAR and not name.startswith("onom")
                    and not same_words(name, base(meanings.name[new])) and not self.is_same(name.lower(), new)
                ):  # fmt: skip
                    by_name[name.lower()].append(witness)
            for part in by_name.values():
                largest = max(part, key=lambda witness: len(witness.words))
                before[new].append([0, first_sense(largest.gloss), languages(part), self.words(part)])
        for changes in (*before.values(), *after.values()):
            changes.sort(key=lambda row: (-row[2], row[1] or meanings.name[row[0]].lower()))
        return [
            (id_, json.dumps({"before": before[id_], "after": after[id_]}, ensure_ascii=False, separators=(",", ":")))
            for id_ in sorted({*before, *after})
        ]

    def words(self, change: Change) -> list[list]:
        corpus = self.corpus
        result = []
        for witness in sorted(change, key=lambda witness: (-len(witness.words), witness.rid)):
            # some glosses say a thing twice: 'friend; friendship; friend'
            gloss = "; ".join(dict.fromkeys(part.strip() for part in witness.gloss.split(";") if part.strip()))
            words = sorted(witness.words.items(), key=lambda item: (-self.size[item[0]], corpus.rank[item[0]]))
            result.append([
                corpus.id(witness.rid) if corpus.is_page(witness.rid) else "", corpus.name(witness.rid), shorten(gloss, 40),
                [[corpus.languages[language]["id"], word] for language, word in words],
            ])  # fmt: skip
        return result


def same_meanings() -> set[frozenset[str]]:
    lines = SAME.read_text(encoding="utf-8").splitlines()
    return {frozenset(line.split("\t")) for line in lines if line and not line.startswith("#")}


def build(source: str, target: str) -> None:
    con = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
    corpus = Corpus(con)
    categories = dict(con.execute("SELECT id, category FROM concepts"))
    con.close()
    changes = Changes(corpus, Meanings(corpus, categories), same_meanings())
    rows = changes.rows()
    con = sqlite3.connect(target)
    con.execute("DROP TABLE IF EXISTS changes")
    con.execute("CREATE TABLE changes (id INTEGER PRIMARY KEY, data TEXT NOT NULL)")
    con.executemany("INSERT INTO changes VALUES (?, ?)", rows)
    con.commit()
    con.close()
    listed = sum(len(json.loads(data)["before"]) for _, data in rows)
    print(
        f"[meaning_changes {time.time() - T0:.1f}s] {listed:,} changes, to or from {len(rows):,} meanings,"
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
