#!/usr/bin/env python3
"""
compact_db.py — second-phase schema compaction for the static Jambu DB.

build_static_db.py first constructs the legacy ("v1") browser schema exactly as before; this
module then rewrites it into the compact ("v2") schema that actually ships. Keeping the phases
separate means the v1 generation logic (dedup, aliases, tag folding, corr summaries) stays
untouched and the compaction is a pure, verifiable transformation.

v2 schema (mirrored by scripts/compact_codec.ts — the two codecs MUST stay in sync):

  lem            base lemma table. rowid = rank of the binary-encoded lemma id (so the sorted
                 id array doubles as both the id→rowid search structure and the rowid→id map).
                 Text ids, tag strings, cognateset labels, relation strings, citation links and
                 the origin/language indexes are all replaced by integer refs, bit flags and
                 varint blobs. link_rid holds redirect_to on relation-none rows and variant_of
                 on variant/borrowed rows (verified mutually exclusive); counts packs
                 reflex_count*1024 + lang_count on entry rows.
  ids            one row; concatenation of the 376k sorted fixed-width (10-byte) id records.
  ids_misc       rank → id text for the handful of ids the fixed-width codec can't express.
  tags           rowid → one structured tag token.
  tagsets        rowid → varint tag-rowids for one distinct tag set (lem.tagset_rid).
  cogsets        rowid → the distinct cognateset labels (lem.cogset_rid).
  cites          one row per reference: its contiguous citation-id range plus front-coded,
                 lexicographically sorted locators (lem.cites still stores citation ids).
  comparisons    source-attributed article comparisons with both endpoints remapped to lem rowids;
                 relation/direction/confidence stay readable because this table is small.
  aliases        legacy-id redirects, grouped: prefix → blob of (ΔM varint, lemma rowid varint)
                 pairs sorted by M, where the alias is "<prefix>-<M>".
  aliases_misc   alias → lemma rowid for aliases that don't fit the "<prefix>-<M>" shape.
  alignment      form_rid (rowid) → varint cell-id blob, one varint per aligned segment in
                 position order.  cells rowid → (pair_id, context_id).
  corr_lang2     (proto_rid, etymon_sid, lang_rid) → blob of (cell_id, n, example_rid) varints;
                 replaces both corr and corr_lang (clade rollups are aggregated at query time).
  concepts.rids  varint-delta blob of linked lemma rowids (replaces lemma_concept).
  cited_texts, attestations   the texts that dictionaries cite, and by lemma rowid the years between
                 which a word is first cited and all its texts, earliest first (varint rowids of
                 cited_texts). Empty for tables from before texts.csv.
  languages.lex  per-language lemma rowids in display ("order") order (replaces the
                 (language_id, "order") index).
  ref_lex        per-reference citation index: ref_rid → (lex, langs). `lex` is the non-redirect
                 lemma rowids citing that source in display ("order") order — the citation twin
                 of languages.lex, so the reference page needs no citation-blob scan of `lem`;
                 `langs` is (lang_rid, count) varint pairs for its language donut.
  edges          typed non-attestation graph: (child_rid, parent_rid, kind, rank, pos, note)
                 with kind codes 5=component / 6=derived plus rank>=2 alternate hypotheses
                 (kind 1-3); replaces the v2 `derivation` table.

lem.flags bit layout: bits 0-2 rank-1 edge kind (0 none, 1 reflex, 2 variant, 3 borrowed,
4 unlinked); bit 3 cites an OCR source; bit 4 CDIAL section-form id; bit 5 loan source (has a
borrowed child); bit 6 has rank>=2 alternate-etymology edges; bit 7 is a listed dictionary
headword; bit 8 is built from other words (has rank-1 component/derived edges). Headword status is
independent of the accepted graph parent. A word of kind 4 is linked to nothing only without bit 8.

v3 (edge model): origin_rid is the rank-1 edge target (a variant's actual target, not its
etymon); etymon_rid materialises the attestation-tree root; link_rid carries ONLY redirects;
the `edges` table ships the typed non-attestation graph (component/derived + ranked
alternates) in place of the old `derivation` table.
"""
from __future__ import annotations

import re
import sqlite3
from collections import defaultdict

F_ALPHABET = "234567abcdefghijklmnopqrstuvwxyz"
F_INDEX = {c: i for i, c in enumerate(F_ALPHABET)}

TAG_NUM, TAG_NM, TAG_NUML, TAG_D, TAG_F, TAG_MISC = 1, 2, 3, 4, 5, 6

RELATION_CODE = {None: 0, "": 0, "reflex": 1, "variant": 2, "borrowed": 3, "unlinked": 4}
KIND_CODE = {"reflex": 1, "variant": 2, "borrowed": 3, "component": 5, "derived": 6}
FLAG_OCR = 8
FLAG_SECTION = 16
FLAG_LOAN_SOURCE = 32
FLAG_HAS_ALT = 64
FLAG_ENTRY = 128
FLAG_BUILT = 256

_NUM = re.compile(r"0|[1-9]\d*")


def log(msg: str) -> None:
    print(f"[compact_db] {msg}", flush=True)


# ── varints ──────────────────────────────────────────────────────────────────


def put_varint(out: bytearray, n: int) -> None:
    assert n >= 0
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return


def varints(values) -> bytes:
    out = bytearray()
    for v in values:
        put_varint(out, v)
    return bytes(out)


def frontcode(strings: list[str]) -> bytes:
    """Losslessly front-code sorted UTF-8 strings as (prefix length, suffix length, suffix).

    Citation locators are already sorted within a reference when citation ids are assigned.
    Keeping their ids stable while storing each reference as one blob removes both repeated
    prose prefixes and the per-row SQLite B-tree overhead.
    """
    out = bytearray()
    previous = b""
    for value in strings:
        current = value.encode("utf-8")
        common = 0
        for a, b in zip(previous, current):
            if a != b:
                break
            common += 1
        suffix = current[common:]
        put_varint(out, common)
        put_varint(out, len(suffix))
        out.extend(suffix)
        previous = current
    return bytes(out)


# ── id codec ─────────────────────────────────────────────────────────────────


def encode_id(id_: str, misc_index: dict[str, int]) -> bytes:
    """10-byte record; byte order over records defines the canonical rowid ranking."""
    if id_.startswith("f_") and len(id_) == 15:
        body = id_[2:]
        if all(c in F_INDEX for c in body):
            n = 0
            for c in body:
                n = (n << 5) | F_INDEX[c]
            return bytes([TAG_F]) + n.to_bytes(9, "big")
    if _NUM.fullmatch(id_):
        return bytes([TAG_NUM]) + int(id_).to_bytes(9, "big")
    m = re.fullmatch(r"(0|[1-9]\d*)-(0|[1-9]\d*)", id_)
    if m and int(m.group(1)) < 2**32 and int(m.group(2)) < 2**32:
        return (
            bytes([TAG_NM])
            + int(m.group(1)).to_bytes(4, "big")
            + int(m.group(2)).to_bytes(4, "big")
            + b"\x00"
        )
    m = re.fullmatch(r"(0|[1-9]\d*)([a-z])", id_)
    if m:
        return bytes([TAG_NUML]) + int(m.group(1)).to_bytes(8, "big") + m.group(2).encode()
    m = re.fullmatch(r"d(0|[1-9]\d*)", id_)
    if m:
        return bytes([TAG_D]) + int(m.group(1)).to_bytes(9, "big")
    if id_ not in misc_index:
        misc_index[id_] = len(misc_index)
    return bytes([TAG_MISC]) + misc_index[id_].to_bytes(9, "big")


def decode_id(rec: bytes, misc: list[str]) -> str:
    tag, payload = rec[0], rec[1:]
    if tag == TAG_F:
        n = int.from_bytes(payload, "big")
        chars = []
        for _ in range(13):
            chars.append(F_ALPHABET[n & 31])
            n >>= 5
        return "f_" + "".join(reversed(chars))
    if tag == TAG_NUM:
        return str(int.from_bytes(payload, "big"))
    if tag == TAG_NM:
        return f"{int.from_bytes(payload[:4], 'big')}-{int.from_bytes(payload[4:8], 'big')}"
    if tag == TAG_NUML:
        return str(int.from_bytes(payload[:8], "big")) + chr(payload[8])
    if tag == TAG_D:
        return "d" + str(int.from_bytes(payload, "big"))
    if tag == TAG_MISC:
        return misc[int.from_bytes(payload, "big")]
    raise ValueError(f"bad id record tag {tag}")


# ── notes trimming (user-approved: OCR page provenance moves into the citation) ──────────────

SHACKLE_NOTE = re.compile(r"^Shackle PDF p\. (\d+) \(printed p\. ([^)]*)\);?\s*(.*)$", re.S)
PAGE_JUNK = re.compile(r"\s*<div id=\"display_toggle\">.*$", re.S)


def trim_ocr_notes(con: sqlite3.Connection) -> None:
    """Move 'Shackle PDF p. X (printed p. Y)' provenance out of notes into the citation locator
    (RefList renders locators inline), and strip scraped page-navigation HTML from notes."""
    shackle_rid = con.execute(
        "SELECT rowid FROM \"references\" WHERE id = 'shackle-auto'"
    ).fetchone()
    moved = junk = 0
    if shackle_rid:
        shackle_rid = shackle_rid[0]
        rows = con.execute(
            """SELECT l.rowid, l.notes, lr.locator FROM lemmas l
               JOIN lemma_reference lr ON lr.lemma_rid = l.rowid
               WHERE lr.reference_rid = ? AND l.notes LIKE 'Shackle PDF p.%'""",
            (shackle_rid,),
        ).fetchall()
        for rid, notes, locator in rows:
            m = SHACKLE_NOTE.match(notes)
            if not m:
                continue
            pdf, printed, rest = m.group(1), m.group(2).strip(), m.group(3).strip()
            new_locator = f"p. {printed} (PDF p. {pdf})" if printed else f"PDF p. {pdf}"
            con.execute("UPDATE lemmas SET notes = ? WHERE rowid = ?", (rest, rid))
            if not locator:
                # PK includes locator, so this is a delete+insert rather than an UPDATE.
                con.execute(
                    "DELETE FROM lemma_reference WHERE lemma_rid=? AND reference_rid=? AND locator=''",
                    (rid, shackle_rid),
                )
                con.execute(
                    "INSERT OR IGNORE INTO lemma_reference (lemma_rid,reference_rid,locator) VALUES (?,?,?)",
                    (rid, shackle_rid, new_locator),
                )
            moved += 1
    for rid, notes in con.execute(
        "SELECT rowid, notes FROM lemmas WHERE notes LIKE '%display_toggle%'"
    ).fetchall():
        con.execute(
            "UPDATE lemmas SET notes = ? WHERE rowid = ?", (PAGE_JUNK.sub("", notes).strip(), rid)
        )
        junk += 1
    con.commit()
    log(f"OCR notes: moved {moved} shackle page locators, stripped {junk} page-nav HTML blocks")


# ── main compaction ──────────────────────────────────────────────────────────


def compact(con: sqlite3.Connection, clade_order: list[str]) -> None:
    trim_ocr_notes(con)

    # 1. id codec: encode every lemma id, sort, rank → new rowid.
    old = con.execute(
        'SELECT rowid, id, word, gloss, native, phonemic, notes, clades, cognateset, "order", '
        "language_id, origin_lemma_id, etymon_id, tags, reflex_count, lang_count, etymology, "
        "relation, redirect_to FROM lemmas"
    ).fetchall()
    misc_index: dict[str, int] = {}
    encoded = [(encode_id(r[1], misc_index), r) for r in old]
    encoded.sort(key=lambda e: e[0])
    recs = [e[0] for e in encoded]
    assert len(set(recs)) == len(recs), "id codec collision"
    new_rowid_of_old = {e[1][0]: i + 1 for i, e in enumerate(encoded)}
    new_rowid_of_id = {e[1][1]: i + 1 for i, e in enumerate(encoded)}
    log(f"encoded {len(recs)} ids ({len(misc_index)} in misc table)")

    lang_rowid = {r[1]: r[0] for r in con.execute("SELECT rowid, id FROM languages")}
    # Mask alphabet: the canonical order plus any clades the data has grown that the build
    # script's constant doesn't know yet (e.g. "Early NIA") — never silently drop one.
    seen_clades: set[str] = set()
    for (clades,) in con.execute(
        "SELECT DISTINCT clades FROM lemmas WHERE clades IS NOT NULL AND clades != ''"
    ):
        seen_clades.update(clades.split(","))
    mask_alphabet = list(clade_order) + sorted(seen_clades - set(clade_order))
    assert len(mask_alphabet) <= 63, "clade mask exceeds 63 bits"
    clade_bit = {c: 1 << i for i, c in enumerate(mask_alphabet)}

    # 2. interning tables.
    tag_texts = sorted(
        t for (t,) in con.execute("SELECT DISTINCT tags FROM lemmas WHERE tags IS NOT NULL AND tags != ''")
    )
    tagset_rid = {t: i + 1 for i, t in enumerate(tag_texts)}
    tag_tokens = sorted({token for text in tag_texts for token in text.split()})
    tag_rid = {token: i + 1 for i, token in enumerate(tag_tokens)}
    cog_texts = sorted(
        c
        for (c,) in con.execute(
            "SELECT DISTINCT cognateset FROM lemmas WHERE cognateset IS NOT NULL AND cognateset != ''"
        )
    )
    cogset_rid = {c: i + 1 for i, c in enumerate(cog_texts)}
    cite_keys = sorted(
        (ref, loc)
        for ref, loc in con.execute("SELECT DISTINCT reference_rid, locator FROM lemma_reference")
    )
    cite_rid = {k: i + 1 for i, k in enumerate(cite_keys)}

    # Repeated long-form etymologies are display-only, so intern them without changing any
    # queryable/searchable lemma text. Empty strings remain distinct from NULL.
    etymology_texts = sorted({r[16] for r in old if r[16] is not None})
    etymology_rid = {t: i + 1 for i, t in enumerate(etymology_texts)}

    cites_of: dict[int, list[int]] = defaultdict(list)  # old lemma rowid → sorted cite ids
    for lemma_rid, ref_rid, loc in con.execute(
        "SELECT lemma_rid, reference_rid, locator FROM lemma_reference"
    ):
        cites_of[lemma_rid].append(cite_rid[(ref_rid, loc)])
    for v in cites_of.values():
        v.sort()
    ocr_refs = {r[0] for r in con.execute('SELECT rowid FROM "references" WHERE ocr = 1')}
    has_alt_ids = {
        r[0] for r in con.execute("SELECT DISTINCT child_id FROM edges WHERE rank >= 2")
    }
    built_ids = {
        r[0]
        for r in con.execute(
            "SELECT DISTINCT child_id FROM edges WHERE rank = 1 AND kind IN ('component', 'derived')"
        )
    }
    ocr_cites = {cite_rid[k] for k in cite_keys if k[0] in ocr_refs}
    ref_of_cite = {cite_rid[k]: k[0] for k in cite_keys}

    # 3. relationship prep on old rowids.
    #    borrowed_from was verified to always equal origin_lemma_id, so it is dropped entirely.
    children_of: dict[int, list[tuple[int, int]]] = defaultdict(list)  # (child ord, child new rowid)
    loan_sources: set[str] = set()
    for old_rowid, origin_id, relation, order in con.execute(
        "SELECT rowid, origin_lemma_id, relation, \"order\" FROM lemmas WHERE origin_lemma_id IS NOT NULL"
    ):
        children_of[origin_id].append((order, old_rowid, new_rowid_of_old[old_rowid]))
        if relation == "borrowed":
            loan_sources.add(origin_id)

    # 4. dense display order (ties broken by insertion order, deterministically).
    order_rank: dict[int, int] = {}
    for i, (_, old_rowid) in enumerate(
        sorted((r[9], r[0]) for r in old)
    ):
        order_rank[old_rowid] = i + 1

    # 5. build lem rows.
    section_re = re.compile(r"[0-9].*-[0-9].*")
    lem_rows = []
    cited_forms: list[tuple[int, int, int, int | None]] = []  # (ref rowid, ord, rowid, lang rowid)
    unresolved_refs = 0
    for rec, r in encoded:
        (old_rowid, id_, word, gloss, native, phonemic, notes, clades, cognateset, _order,
         language_id, origin_id, etymon_id, tags, reflex_count, lang_count, etymology,
         relation, redirect_to) = r
        flags = RELATION_CODE.get(relation, 0)
        cites = cites_of.get(old_rowid)
        if cites and any(c in ocr_cites for c in cites):
            flags |= FLAG_OCR
        if section_re.fullmatch(id_):
            flags |= FLAG_SECTION
        if id_ in loan_sources:
            flags |= FLAG_LOAN_SOURCE
        if id_ in has_alt_ids:
            flags |= FLAG_HAS_ALT
        if id_ in built_ids:
            flags |= FLAG_BUILT
        # Most listed entries are graph roots. A CDIAL article remains an independently
        # addressable dictionary headword when a curated comparison gives it an accepted
        # Proto-Indo-Iranian or Proto-Dravidian parent. CDIAL's article nodes use the dedicated
        # Indo-Aryan source language and retain their full article HTML; numbered section forms
        # have no article HTML and remain available through the separate Section-forms mode.
        # The same goes for the headwords of the Proto-Iranian dictionaries.
        # (LISTED_HEADWORD in build_static_db.py says the same in SQL.)
        is_cdial_article = language_id == "Indo-Aryan" and bool(etymology)
        is_iranian_headword = language_id == "PIr" and relation == "reflex"
        if (not origin_id and relation != "unlinked") or is_cdial_article or is_iranian_headword:
            flags |= FLAG_ENTRY
        mask = 0
        if clades:
            for c in clades.split(","):
                mask |= clade_bit.get(c, 0)
        kids = children_of.get(id_)
        kids_blob = None
        if kids:
            kids.sort()
            kids_blob = varints(k[2] for k in kids)
        origin_rid = new_rowid_of_id.get(origin_id) if origin_id else None
        etymon_rid = new_rowid_of_id.get(etymon_id) if etymon_id else None
        # v3: link_rid carries redirects only (variant targets live in origin_rid now)
        link_rid = new_rowid_of_id.get(redirect_to) if redirect_to else None
        if (origin_id and origin_rid is None) or (redirect_to and link_rid is None) or (
            etymon_id and etymon_rid is None
        ):
            unresolved_refs += 1
        counts = None
        if reflex_count is not None or lang_count is not None:
            assert (lang_count or 0) < 1024
            counts = (reflex_count or 0) * 1024 + (lang_count or 0)
        lem_rows.append(
            (
                new_rowid_of_old[old_rowid], word, gloss, native, phonemic, notes or None,
                etymology, order_rank[old_rowid], lang_rowid.get(language_id), origin_rid,
                etymon_rid, link_rid,
                tagset_rid.get(tags) if tags else None,
                cogset_rid.get(cognateset) if cognateset else None,
                mask or None, counts, flags,
                varints(cites) if cites else None, kids_blob,
            )
        )
        # one (source, form) pair per distinct reference cited by this form; see step 6b
        if cites and link_rid is None:
            for ref_rid_ in {ref_of_cite[c] for c in cites}:
                cited_forms.append(
                    (
                        ref_rid_,
                        order_rank[old_rowid],
                        new_rowid_of_old[old_rowid],
                        lang_rowid.get(language_id),
                    )
                )
    if unresolved_refs:
        log(f"WARNING: {unresolved_refs} rows had unresolvable origin/variant/redirect targets")
    orphan_langs = {r[10] for r in old if r[10] and r[10] not in lang_rowid}
    if orphan_langs:
        log(f"WARNING: language ids missing from languages table (rows keep NULL language): "
            f"{sorted(orphan_langs)}")

    con.executescript(
        """
        CREATE TABLE lem (
            word TEXT, gloss TEXT, native TEXT, phonemic TEXT, notes TEXT, etymology_rid INTEGER,
            ord INTEGER, lang_rid INTEGER, origin_rid INTEGER, etymon_rid INTEGER,
            link_rid INTEGER, tagset_rid INTEGER, cogset_rid INTEGER, clades_mask INTEGER,
            counts INTEGER, flags INTEGER NOT NULL,
            cites BLOB, children BLOB
        );
        CREATE TABLE ids (data BLOB NOT NULL);
        CREATE TABLE ids_misc (rank INTEGER PRIMARY KEY, id TEXT NOT NULL);
        -- bit i-1 of lem.clades_mask ↔ mask_clades rowid i (the client must use THIS alphabet,
        -- not its own CLADE_ORDER constant, which can drift from the build's).
        CREATE TABLE mask_clades (name TEXT NOT NULL);
        CREATE TABLE tags (txt TEXT NOT NULL);
        CREATE TABLE tagsets (data BLOB NOT NULL);
        CREATE TABLE cogsets (txt TEXT NOT NULL);
        CREATE TABLE etymologies (txt TEXT NOT NULL);
        CREATE TABLE cites (
            ref_rid INTEGER PRIMARY KEY, first_rid INTEGER NOT NULL,
            n INTEGER NOT NULL, locators BLOB NOT NULL
        ) WITHOUT ROWID;
        """
    )
    con.executemany(
        "INSERT INTO lem (rowid, word, gloss, native, phonemic, notes, etymology_rid, ord, lang_rid,"
        " origin_rid, etymon_rid, link_rid, tagset_rid, cogset_rid, clades_mask, counts, flags,"
        " cites, children)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [row[:6] + (etymology_rid.get(row[6]),) + row[7:] for row in lem_rows],
    )
    con.execute("INSERT INTO ids (data) VALUES (?)", (b"".join(recs),))
    con.executemany(
        "INSERT INTO ids_misc (rank, id) VALUES (?,?)",
        [(rank, id_) for id_, rank in misc_index.items()],
    )
    con.executemany(
        "INSERT INTO mask_clades (rowid, name) VALUES (?,?)",
        [(i + 1, c) for i, c in enumerate(mask_alphabet)],
    )
    con.executemany(
        "INSERT INTO tags (rowid, txt) VALUES (?,?)",
        [(i + 1, token) for i, token in enumerate(tag_tokens)],
    )
    con.executemany(
        "INSERT INTO tagsets (rowid, data) VALUES (?,?)",
        [
            (i + 1, varints(tag_rid[token] for token in text.split()))
            for i, text in enumerate(tag_texts)
        ],
    )
    con.executemany("INSERT INTO cogsets (rowid, txt) VALUES (?,?)", [(i + 1, c) for i, c in enumerate(cog_texts)])
    con.executemany(
        "INSERT INTO etymologies (rowid, txt) VALUES (?,?)",
        [(i + 1, t) for i, t in enumerate(etymology_texts)],
    )
    cite_groups: dict[int, list[str]] = defaultdict(list)
    for ref_rid_, locator in cite_keys:
        cite_groups[ref_rid_].append(locator)
    con.executemany(
        "INSERT INTO cites (ref_rid, first_rid, n, locators) VALUES (?,?,?,?)",
        [
            (ref_rid_, cite_rid[(ref_rid_, locators[0])], len(locators), frontcode(locators))
            for ref_rid_, locators in cite_groups.items()
        ],
    )
    # Independently ordered/attributed entry prose.  Keep kind and format as readable strings:
    # their cardinality is tiny and this makes future block types schema-compatible.
    raw_text_rows = [
        (new_rowid_of_old[lemma_rid], pos, kind, fmt, content, ref_rid, locator, also)
        for lemma_rid, pos, kind, fmt, content, ref_rid, locator, also in con.execute(
            "SELECT lemma_rid,pos,kind,format,content,reference_rid,locator,also "
            "FROM lemma_text ORDER BY lemma_rid,pos"
        )
    ]
    text_kinds = sorted({r[2] for r in raw_text_rows})
    text_formats = sorted({r[3] for r in raw_text_rows})
    text_contents = sorted({r[4] for r in raw_text_rows})
    text_locators = sorted({r[6] for r in raw_text_rows if r[6] is not None})
    kind_rid = {v: i + 1 for i, v in enumerate(text_kinds)}
    format_rid = {v: i + 1 for i, v in enumerate(text_formats)}
    content_rid = {v: i + 1 for i, v in enumerate(text_contents)}
    locator_rid = {v: i + 1 for i, v in enumerate(text_locators)}
    con.executescript(
        """
        CREATE TABLE text_kinds (txt TEXT NOT NULL);
        CREATE TABLE text_formats (txt TEXT NOT NULL);
        CREATE TABLE text_contents (txt TEXT NOT NULL);
        CREATE TABLE text_locators (txt TEXT NOT NULL);
        CREATE TABLE texts (
            lemma_rid INTEGER NOT NULL, pos INTEGER NOT NULL,
            kind_rid INTEGER NOT NULL, format_rid INTEGER NOT NULL,
            content_rid INTEGER NOT NULL, ref_rid INTEGER, locator_rid INTEGER, also TEXT,
            PRIMARY KEY (lemma_rid,pos)
        ) WITHOUT ROWID;
        """
    )
    for table, values in (
        ("text_kinds", text_kinds),
        ("text_formats", text_formats),
        ("text_contents", text_contents),
        ("text_locators", text_locators),
    ):
        con.executemany(
            f"INSERT INTO {table} (rowid, txt) VALUES (?,?)",
            [(i + 1, value) for i, value in enumerate(values)],
        )
    con.executemany(
        "INSERT INTO texts VALUES (?,?,?,?,?,?,?,?)",
        [
            (
                lemma_rid, pos, kind_rid[kind], format_rid[fmt], content_rid[content],
                ref_rid, locator_rid.get(locator), also,
            )
            for lemma_rid, pos, kind, fmt, content, ref_rid, locator, also in raw_text_rows
        ],
    )

    # Article-level comparisons are symmetric at query time, so remap both old lemma rowids and
    # retain two narrow endpoint indexes.  This table is intentionally not folded into `edges`:
    # its source can leave both genealogical relationship and loan direction undecided.
    comparison_rows = [
        (
            comparison_id,
            new_rowid_of_old[entry_rid],
            new_rowid_of_old[compared_rid],
            relation,
            direction,
            confidence,
            reference_rid,
            locator,
            evidence,
        )
        for (
            comparison_id,
            entry_rid,
            compared_rid,
            relation,
            direction,
            confidence,
            reference_rid,
            locator,
            evidence,
        ) in con.execute(
            "SELECT id,entry_rid,compared_rid,relation,direction,confidence,"
            "reference_rid,locator,evidence FROM comparisons ORDER BY id"
        )
    ]
    con.execute("DROP TABLE comparisons")
    con.execute(
        "CREATE TABLE comparisons (id TEXT PRIMARY KEY, entry_rid INTEGER NOT NULL, "
        "compared_rid INTEGER NOT NULL, relation TEXT NOT NULL, direction TEXT NOT NULL, "
        "confidence TEXT NOT NULL, reference_rid INTEGER NOT NULL, locator TEXT NOT NULL, "
        "evidence TEXT NOT NULL)"
    )
    con.executemany("INSERT INTO comparisons VALUES (?,?,?,?,?,?,?,?,?)", comparison_rows)
    con.execute("CREATE INDEX idx_comparisons_entry ON comparisons(entry_rid)")
    con.execute("CREATE INDEX idx_comparisons_compared ON comparisons(compared_rid)")
    log(f"built lem ({len(lem_rows)} rows), {len(tag_texts)} tagsets, {len(cog_texts)} cogsets, "
        f"{len(cite_keys)} citations in {len(cite_groups)} groups, "
        f"{len(etymology_texts)} etymologies, {len(comparison_rows)} comparisons")

    # 6. per-language display-order lists (replaces the (language_id, "order") index).
    lex_of: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for row in lem_rows:
        new_rowid, ord_, lang_rid_ = row[0], row[7], row[8]
        if lang_rid_ is not None:
            lex_of[lang_rid_].append((ord_, new_rowid))
    con.execute("ALTER TABLE languages ADD COLUMN lex BLOB")
    con.executemany(
        "UPDATE languages SET lex = ? WHERE rowid = ?",
        [(varints(rid for _, rid in sorted(v)), lang) for lang, v in lex_of.items()],
    )

    # 6b. per-reference lemma lists, the citation mirror of languages.lex. Without these the
    #     reference page had to answer "which forms cite this source?" by scanning the citation
    #     blob of every lem row (three times: count, page, language donut); now the list, its
    #     count and the donut are a blob decode plus a rowid slice. Redirect stubs are excluded,
    #     matching the listing's `link_rid IS NULL`, so donut totals agree with the form count.
    ref_lex_of: dict[int, list[tuple[int, int]]] = defaultdict(list)
    ref_langs_of: dict[int, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    for ref_rid_, ord_, new_rowid, lang_rid_ in cited_forms:
        ref_lex_of[ref_rid_].append((ord_, new_rowid))
        if lang_rid_ is not None:
            ref_langs_of[ref_rid_][lang_rid_] += 1
    con.execute(
        "CREATE TABLE ref_lex (ref_rid INTEGER PRIMARY KEY, lex BLOB NOT NULL, "
        "langs BLOB NOT NULL) WITHOUT ROWID"
    )
    con.executemany(
        "INSERT INTO ref_lex VALUES (?,?,?)",
        [
            (
                ref_rid_,
                varints(rid for _, rid in sorted(forms)),
                varints(
                    value
                    for lang, n in sorted(
                        ref_langs_of[ref_rid_].items(), key=lambda kv: (-kv[1], kv[0])
                    )
                    for value in (lang, n)
                ),
            )
            for ref_rid_, forms in ref_lex_of.items()
        ],
    )
    log(f"built ref_lex for {len(ref_lex_of)} references "
        f"({sum(len(v) for v in ref_lex_of.values())} (form, source) pairs)")

    # 7. aliases → grouped blobs.
    groups: dict[str, list[tuple[int, int]]] = defaultdict(list)
    misc_aliases: list[tuple[str, int]] = []
    n_aliases = 0
    for alias, lemma_rid in con.execute("SELECT alias, lemma_rid FROM lemma_aliases"):
        n_aliases += 1
        new_rid = new_rowid_of_old[lemma_rid]
        if "-" in alias:
            prefix, m = alias.rsplit("-", 1)
            if _NUM.fullmatch(m):
                groups[prefix].append((int(m), new_rid))
                continue
        misc_aliases.append((alias, new_rid))
    con.executescript(
        """
        CREATE TABLE aliases (prefix TEXT PRIMARY KEY, data BLOB NOT NULL) WITHOUT ROWID;
        CREATE TABLE aliases_misc (alias TEXT PRIMARY KEY, lemma_rid INTEGER NOT NULL) WITHOUT ROWID;
        """
    )
    alias_rows = []
    for prefix, pairs in groups.items():
        pairs.sort()
        out = bytearray()
        prev_m = 0
        for m, rid in pairs:
            put_varint(out, m - prev_m)
            put_varint(out, rid)
            prev_m = m
        alias_rows.append((prefix, bytes(out)))
    con.executemany("INSERT INTO aliases (prefix, data) VALUES (?,?)", alias_rows)
    con.executemany("INSERT INTO aliases_misc (alias, lemma_rid) VALUES (?,?)", misc_aliases)
    log(f"packed {n_aliases} aliases into {len(alias_rows)} groups (+{len(misc_aliases)} misc)")

    # 8. concept links → per-concept sorted delta blobs.
    concept_rids: dict[int, list[int]] = defaultdict(list)
    for concept_id, lemma_rid in con.execute("SELECT concept_id, lemma_rid FROM lemma_concept"):
        concept_rids[concept_id].append(new_rowid_of_old[lemma_rid])
    con.execute("ALTER TABLE concepts ADD COLUMN rids BLOB")
    updates = []
    for cid, rids in concept_rids.items():
        rids.sort()
        out = bytearray()
        prev = 0
        for rid in rids:
            put_varint(out, rid - prev)
            prev = rid
        updates.append((bytes(out), cid))
    con.executemany("UPDATE concepts SET rids = ? WHERE id = ?", updates)

    # 8b. the texts that words are cited from keep their table; only the words get new numbers.
    cited = con.execute("SELECT lemma_rid, year_from, year_to, texts FROM attestations").fetchall()
    con.execute("DELETE FROM attestations")
    con.executemany(
        "INSERT INTO attestations VALUES (?,?,?,?)",
        sorted((new_rowid_of_old[rid], *rest) for rid, *rest in cited),
    )

    # 9. typed non-attestation edges → integer rids + kind codes (order: child, kind, rank, pos).
    typed = []
    dropped = 0
    for c, p, kind, rank, pos, note in con.execute(
        "SELECT child_id, parent_id, kind, rank, pos, note FROM edges ORDER BY rowid"
    ):
        crid, prid = new_rowid_of_id.get(c), new_rowid_of_id.get(p)
        if crid is None or prid is None:
            dropped += 1
            continue
        typed.append((crid, prid, KIND_CODE[kind], rank, pos, note))
    con.execute("DROP TABLE edges")
    con.execute(
        """CREATE TABLE edges (
             child_rid INTEGER NOT NULL, parent_rid INTEGER NOT NULL, kind INTEGER NOT NULL,
             rank INTEGER NOT NULL, pos INTEGER, note TEXT
           )"""
    )
    con.executemany("INSERT INTO edges VALUES (?,?,?,?,?,?)", typed)
    if dropped:
        log(f"WARNING: dropped {dropped} typed edges with unresolvable endpoints")

    # 10. alignment → per-form cell blobs.
    if con.execute("SELECT 1 FROM sqlite_master WHERE name='alignment'").fetchone():
        # Cell ids are assigned by descending corpus frequency so the hottest cells get 1-byte
        # varints in the per-form blobs (ties broken by (pair, context) for determinism).
        freq: dict[tuple[int, int], int] = defaultdict(int)
        raw = con.execute("SELECT form_rid, pos, pair_id, context_id FROM alignment").fetchall()
        for _, _, pair_id, context_id in raw:
            freq[(pair_id, context_id)] += 1
        cell_keys = sorted(freq, key=lambda k: (-freq[k], k))
        cell_id = {k: i + 1 for i, k in enumerate(cell_keys)}
        segs_of: dict[int, list[tuple[int, int]]] = defaultdict(list)
        for form_rid, pos, pair_id, context_id in raw:
            segs_of[form_rid].append((pos, cell_id[(pair_id, context_id)]))
        con.execute("DROP TABLE alignment")
        # single-blob cell dictionary: (pair_id, context_id) varint pairs in cell-id order,
        # loaded once by the client (it needs the whole table in JS for blob decoding anyway).
        cells_blob = bytearray()
        for p, c in cell_keys:
            put_varint(cells_blob, p)
            put_varint(cells_blob, c)
        con.execute("CREATE TABLE cells (data BLOB NOT NULL)")
        con.execute("INSERT INTO cells (data) VALUES (?)", (bytes(cells_blob),))
        con.execute("CREATE TABLE alignment (form_rid INTEGER PRIMARY KEY, segs BLOB NOT NULL)")
        align_rows = []
        for form_rid, segs in segs_of.items():
            segs.sort()
            assert segs[0][0] == 0 and segs[-1][0] == len(segs) - 1, "non-contiguous pos"
            align_rows.append((new_rowid_of_old[form_rid], varints(s[1] for s in segs)))
        con.executemany("INSERT INTO alignment (form_rid, segs) VALUES (?,?)", align_rows)
        log(f"packed alignment: {len(align_rows)} forms, {len(cell_keys)} distinct cells")

        # 11. corr_lang → grouped blobs; corr (the clade rollup) is recomputed at query time.
        con.execute(
            """CREATE TABLE corr_lang2 (
                 proto_rid INTEGER NOT NULL, etymon_sid INTEGER NOT NULL, lang_rid INTEGER NOT NULL,
                 data BLOB NOT NULL, PRIMARY KEY (proto_rid, etymon_sid, lang_rid)
               ) WITHOUT ROWID"""
        )
        cl_groups: dict[tuple[int, int, int], list[tuple[int, int, int]]] = defaultdict(list)
        for proto_rid, lang_rid_, etymon_sid, pair_id, context_id, n, example_rid in con.execute(
            "SELECT proto_rid, lang_rid, etymon_sid, pair_id, context_id, n, example_rid FROM corr_lang"
        ):
            cl_groups[(proto_rid, etymon_sid, lang_rid_)].append(
                (cell_id[(pair_id, context_id)], n, new_rowid_of_old[example_rid])
            )
        cl_rows = []
        for key, cells_list in cl_groups.items():
            cells_list.sort()
            out = bytearray()
            for cid, n, ex in cells_list:
                put_varint(out, cid)
                put_varint(out, n)
                put_varint(out, ex)
            cl_rows.append((*key, bytes(out)))
        con.executemany(
            "INSERT INTO corr_lang2 (proto_rid, etymon_sid, lang_rid, data) VALUES (?,?,?,?)",
            cl_rows,
        )
        con.execute("DROP TABLE corr")
        con.execute("DROP TABLE corr_lang")
        con.execute("DROP TABLE clades")
        log(f"packed corr_lang into {len(cl_rows)} groups; dropped corr/clades rollups")

    # 12. retire the v1 tables and build the one remaining index. Entry membership has its own
    # flag because accepted ancestry no longer implies that a source headword stops being listed.
    con.executescript(
        """
        DROP TABLE lemmas;
        DROP TABLE lemma_reference;
        DROP TABLE lemma_text;
        DROP TABLE lemma_aliases;
        DROP TABLE lemma_concept;
        CREATE INDEX idx_entries_ord ON lem(ord) WHERE (flags & 128) != 0;
        UPDATE meta SET value = (
            SELECT COUNT(*) FROM lem WHERE (flags & 128) != 0 AND link_rid IS NULL
        ) WHERE key = 'total_entries';
        """
    )
    con.commit()
    log("compaction complete")
