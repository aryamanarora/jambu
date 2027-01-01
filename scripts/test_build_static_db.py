import csv
import io
import sqlite3
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import build_static_db


FIELDS = [
    "ID", "Language_ID", "Form", "Gloss", "Native", "Phonemic", "Original",
    "Cognateset", "Description", "Tags", "Source", "Etymology", "Redirect", "Status",
]


class UnlinkedDialectDedupTest(unittest.TestCase):
    def test_database_size_regression_is_only_a_warning(self):
        output = io.StringIO()
        with redirect_stdout(output):
            warned = build_static_db.warn_if_database_large(
                build_static_db.OUTPUT_SIZE_WARNING_BYTES
            )
        self.assertTrue(warned)
        self.assertIn("WARNING: database size regression", output.getvalue())

    def test_external_entry_text_supplements_distinct_legacy_prose(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES (?,?,?,'Full','','',0)",
            [("legacy", "Legacy", "Legacy"), ("external", "External", "External",)],
        )
        con.execute("UPDATE \"references\" SET ocr=1 WHERE id='external'")
        rows = [
            {
                "ID": "entry", "Language_ID": "language", "Form": "*aka", "Gloss": "one",
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "legacy[p. 1]",
                "Etymology": "Legacy dictionary prose.", "Redirect": "", "Status": "entry",
            },
            {
                "ID": "deduplicated", "Language_ID": "language", "Form": "*iki",
                "Gloss": "two", "Native": "", "Phonemic": "", "Original": "",
                "Cognateset": "", "Description": "", "Tags": "", "Source": "legacy[p. 2]",
                "Etymology": "Already explicit.", "Redirect": "", "Status": "entry",
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            forms = directory / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            with (directory / "entry-texts.csv").open(
                "w", encoding="utf-8", newline=""
            ) as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=["Form_ID", "Position", "Kind", "Format", "Content", "Source"],
                )
                writer.writeheader()
                writer.writerows([
                    {
                        "Form_ID": "entry", "Position": "300001", "Kind": "etymology",
                        "Format": "text", "Content": "External source prose.",
                        "Source": "external[p. 9]",
                    },
                    {
                        "Form_ID": "deduplicated", "Position": "0", "Kind": "etymology",
                        "Format": "text", "Content": "Already explicit.",
                        "Source": "legacy[p. 2]",
                    },
                ])
            build_static_db.load_lemmas(con, forms, [], {"language": "Other"})

        entry_texts = con.execute(
            "SELECT pos,content FROM lemma_text WHERE lemma_rid="
            "(SELECT rowid FROM lemmas WHERE id='entry') ORDER BY pos"
        ).fetchall()
        self.assertEqual(
            entry_texts,
            [(0, "Legacy dictionary prose."), (300001, "External source prose.")],
        )
        self.assertEqual(
            con.execute(
                "SELECT COUNT(*) FROM lemma_text WHERE lemma_rid="
                "(SELECT rowid FROM lemmas WHERE id='deduplicated')"
            ).fetchone()[0],
            1,
        )
        # A prose block may be OCR-derived without making the owning dictionary headword OCR.
        self.assertEqual(
            con.execute(
                "SELECT COUNT(*) FROM lemma_reference lr JOIN \"references\" r "
                "ON r.rowid=lr.reference_rid WHERE lr.lemma_rid="
                "(SELECT rowid FROM lemmas WHERE id='entry') AND r.ocr=1"
            ).fetchone()[0],
            0,
        )
        self.assertEqual(
            con.execute(
                "SELECT lemma_count FROM \"references\" WHERE id='external'"
            ).fetchone()[0],
            1,
        )

    def test_an_etymology_is_credited_to_the_book_that_its_row_cites_first(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES (?,?,?,'Full','','',0)",
            [("dedr", "DEDR", "DEDR"), ("lexicon", "Lexicon", "Lexicon")],
        )
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerow({
                    "ID": "word", "Language_ID": "language", "Form": "maram", "Gloss": "tree",
                    "Source": "lexicon[p. 3086];dedr[4711]", "Etymology": "Cognates: Tulu mara.",
                    "Status": "unlinked",
                })
            build_static_db.load_lemmas(con, forms, [], {"language": "Other"})
        self.assertEqual(
            con.execute(
                'SELECT r.id,t.locator FROM lemma_text t JOIN "references" r '
                "ON r.rowid=t.reference_rid"
            ).fetchall(),
            [("lexicon", "p. 3086")],
        )

    def texts_of_joined_rows(self, *texts):
        """The texts of the one word that two rows become which differ in nothing but their text."""
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.execute(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES ('nured','NurED','NurED','Full','','',0)"
        )
        rows = [
            {
                "ID": "entry", "Language_ID": "Indo-Aryan", "Form": "*kura",
                "Gloss": "hoof", "Native": "", "Phonemic": "", "Original": "",
                "Cognateset": "", "Description": "", "Tags": "", "Source": "",
                "Etymology": "", "Redirect": "", "Status": "entry",
            },
            *[
                {
                    "ID": form_id, "Language_ID": "PNur", "Form": "*kur", "Gloss": "",
                    "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                    "Description": "", "Tags": "", "Source": "", "Etymology": "",
                    "Redirect": "", "Status": "",
                }
                for form_id in ("pnur-a", "pnur-b")
            ],
        ]
        edges = [
            {
                "Child_ID": form_id, "Parent_ID": "entry", "Kind": "borrowed", "Rank": "1",
                "Pos": "", "Source": "", "Note": "",
            }
            for form_id in ("pnur-a", "pnur-b")
        ]
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            forms = directory / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            with (directory / "entry-texts.csv").open(
                "w", encoding="utf-8", newline=""
            ) as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=["Form_ID", "Position", "Kind", "Format", "Content", "Source"],
                )
                writer.writeheader()
                for form_id, text in zip(("pnur-a", "pnur-b"), texts):
                    writer.writerow({
                        "Form_ID": form_id, "Position": "10", "Kind": "etymology",
                        "Format": "text", "Content": text, "Source": "nured[page 1435]",
                    })
            aliases = build_static_db.load_lemmas(
                con, forms, edges, {"Indo-Aryan": "Indo-Aryan", "PNur": "Nuristani"}
            )

        self.assertEqual(aliases, {"pnur-b": "pnur-a"})
        return con.execute("SELECT pos, content FROM lemma_text ORDER BY pos").fetchall()

    def test_a_text_that_both_of_two_joined_rows_carry_is_kept_once(self):
        self.assertEqual(self.texts_of_joined_rows("The same.", "The same."), [(10, "The same.")])

    def test_joined_rows_keep_both_of_their_texts(self):
        # Platts has two entries miśi 'fennel' that differ only in the entry to which they refer.
        texts = ["= misi, or misī, q.v.", "corr. of mīshī, q.v."]
        self.assertEqual(self.texts_of_joined_rows(*texts), list(zip((10, 11), texts)))

    def test_iranian_clades_and_historical_registry_style_languages(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            (directory / "languages.csv").write_text(
                "ID,Name,Glottocode,Latitude,Longitude,Clade,Location,Quality\n"
                "Sogd,Sogdian,,,,Middle Iranian,,\nWkh,Wakhi,,,,Pamir,,\n",
                encoding="utf-8",
            )
            (directory / "dialects.csv").write_text(
                "ID,Tag,Language_ID,Name\nman,dialect:Sogd:man:Manichaean,Sogd,Manichaean\n",
                encoding="utf-8",
            )
            (directory / "historical-languages.csv").write_text(
                "ID,Name,Basis,Note\nSogd,Sogdian,attested,\n", encoding="utf-8"
            )
            build_static_db.load_languages(
                con, directory / "languages.csv", directory / "dialects.csv"
            )

        rows = {
            r[0]: r[1:]
            for r in con.execute('SELECT id, color, "order", map_marker FROM languages')
        }
        for language_id, clade in (("Sogd", "Middle Iranian"), ("Wkh", "Pamir")):
            color, order, _ = rows[language_id]
            self.assertEqual(color, build_static_db.CLADE_COLORS[clade])
            self.assertLess(order, build_static_db.CLADE_ORDER.index("Other"))
        self.assertIn("polygon", rows["Sogd"][2])
        self.assertIn("circle", rows["Wkh"][2])
        self.assertIn("polygon", con.execute("SELECT map_marker FROM dialects").fetchone()[0])

    def test_explicit_dialect_registry_loads_without_name_parsing(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            with (directory / "languages.csv").open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=[
                    "ID", "Name", "Glottocode", "Latitude", "Longitude", "Clade",
                    "Location", "Quality",
                ])
                writer.writeheader()
                writer.writerow({"ID": "palula", "Name": "Palula", "Clade": "Shinaic"})
            with (directory / "dialects.csv").open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=[
                    "ID", "Tag", "Language_ID", "Source_Language_ID", "Name", "Glottocode",
                    "Latitude", "Longitude", "Clade", "Location", "Quality",
                ])
                writer.writeheader()
                writer.writerow({
                    "ID": "biori", "Tag": "dialect:palula:biori:Biori",
                    "Language_ID": "palula", "Source_Language_ID": "biori", "Name": "Biori",
                    "Glottocode": "nort2667", "Latitude": "35.46", "Longitude": "71.81",
                    "Clade": "Shinaic", "Location": "Biori", "Quality": "A",
                })
            clades = build_static_db.load_languages(
                con, directory / "languages.csv", directory / "dialects.csv"
            )

        self.assertEqual(clades, {"palula": "Shinaic"})
        self.assertEqual(con.execute("SELECT name FROM languages").fetchone()[0], "Palula")
        self.assertEqual(
            con.execute("SELECT token,language_id,name FROM dialects").fetchone(),
            ("dialect:palula:biori:Biori", "palula", "Biori"),
        )

    def test_unlinked_copies_merge_but_keep_dialects_citations_and_alias(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.execute(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES ('survey','Survey','Survey','Full','','',0)"
        )
        rows = [
            {
                "ID": "entry-a", "Language_ID": "language", "Form": "", "Gloss": "",
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "", "Etymology": "",
                "Redirect": "", "Status": "entry",
            },
            {
                "ID": "entry-b", "Language_ID": "language", "Form": "", "Gloss": "",
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "", "Etymology": "",
                "Redirect": "", "Status": "entry",
            },
            {
                "ID": "form-a", "Language_ID": "language", "Form": "aka", "Gloss": "one",
                "Native": "", "Phonemic": "aka", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "num dialect:language:lect-a:A", "Source": "survey[form a-1]",
                "Etymology": "", "Redirect": "", "Status": "unlinked",
            },
            {
                "ID": "form-b", "Language_ID": "language", "Form": "aka", "Gloss": "one",
                "Native": "", "Phonemic": "aka", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "num dialect:language:lect-b:B", "Source": "survey[form b-1]",
                "Etymology": "", "Redirect": "", "Status": "unlinked",
            },
            {
                "ID": "form-a-homonym", "Language_ID": "language", "Form": "aka",
                "Gloss": "one", "Native": "", "Phonemic": "aka", "Original": "",
                "Cognateset": "", "Description": "", "Tags": "num dialect:language:lect-a:A",
                "Source": "survey[form a-2]", "Etymology": "", "Redirect": "",
                "Status": "unlinked",
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            aliases = build_static_db.load_lemmas(
                con,
                forms,
                [],
                {"language": "Other"},
            )

        self.assertEqual(aliases, {"form-b": "form-a"})
        # Same-lect duplicates remain distinct because they may be homonyms; only the copy in the
        # other lect is folded into the first record.
        self.assertEqual(con.execute("SELECT COUNT(*) FROM lemmas").fetchone()[0], 4)
        tags = con.execute("SELECT tags FROM lemmas WHERE id='form-a'").fetchone()[0].split()
        self.assertEqual(
            set(tags),
            {"num", "dialect:language:lect-a:A", "dialect:language:lect-b:B"},
        )
        citations = con.execute(
            'SELECT locator FROM lemma_reference JOIN "references" '
            'ON reference_rid="references".rowid WHERE lemma_rid='
            "(SELECT rowid FROM lemmas WHERE id='form-a') ORDER BY locator"
        ).fetchall()
        self.assertEqual(citations, [("form a-1",), ("form b-1",)])

    def test_a_variant_is_listed_after_its_word_also_when_the_table_has_the_word_later(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        parents = {"variant": ("word", "variant"), "word": ("second", "borrowed"), "late": ("word", "variant")}
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                for form_id in ("first", "variant", "second", "word", "late", "third"):
                    writer.writerow({
                        "ID": form_id, "Language_ID": "language", "Form": form_id, "Gloss": form_id,
                        "Status": "" if form_id in parents else "entry",
                    })
            edges = [
                {
                    "Child_ID": child, "Parent_ID": parent, "Kind": kind, "Rank": "1",
                    "Pos": "", "Source": "", "Note": "",
                }
                for child, (parent, kind) in parents.items()
            ]
            build_static_db.load_lemmas(con, forms, edges, {"language": "Other"})
        self.assertEqual(
            con.execute('SELECT id,"order" FROM lemmas ORDER BY "order"').fetchall(),
            [("first", 0), ("second", 1000), ("word", 1001), ("variant", 1002), ("late", 1003),
             ("third", 2000)],
        )

    def test_linked_copies_merge_and_union_reference_locators(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES (?,?,?,'Full','','',0)",
            [
                ("dictionary", "Dictionary", "Dictionary"),
                ("survey", "Survey", "Survey"),
            ],
        )
        rows = [
            {
                "ID": "entry", "Language_ID": "language", "Form": "*aka", "Gloss": "one",
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "", "Etymology": "",
                "Redirect": "", "Status": "entry",
            },
            {
                "ID": "form-a", "Language_ID": "language", "Form": "aka", "Gloss": "one",
                "Native": "", "Phonemic": "aka", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "dictionary[p. 10]", "Etymology": "",
                "Redirect": "", "Status": "",
            },
            {
                "ID": "form-b", "Language_ID": "language", "Form": "aka", "Gloss": "one",
                "Native": "", "Phonemic": "aka", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "dictionary[p. 12];survey[p. 9]", "Etymology": "",
                "Redirect": "", "Status": "",
            },
        ]
        edges = [
            {
                "Child_ID": form_id, "Parent_ID": "entry", "Kind": "reflex", "Rank": "1",
                "Pos": "", "Source": "", "Note": "",
            }
            for form_id in ("form-a", "form-b")
        ]
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            aliases = build_static_db.load_lemmas(
                con,
                forms,
                edges,
                {"language": "Other"},
            )

        self.assertEqual(aliases, {"form-b": "form-a"})
        self.assertEqual(con.execute("SELECT COUNT(*) FROM lemmas").fetchone()[0], 2)
        citations = con.execute(
            'SELECT "references".id, locator FROM lemma_reference JOIN "references" '
            'ON reference_rid="references".rowid WHERE lemma_rid='
            "(SELECT rowid FROM lemmas WHERE id='form-a') ORDER BY \"references\".id, locator"
        ).fetchall()
        self.assertEqual(
            citations,
            [("dictionary", "p. 10"), ("dictionary", "p. 12"), ("survey", "p. 9")],
        )

    def test_compound_copies_merge_across_dialects_and_keep_one_edge_set(self):
        """A survey compound is attested only by its component edges; identical copies from
        different sites collapse like reflexes, while a copy built on other members stays."""
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES (?,?,?,'Full','','',0)",
            [("survey", "Survey", "Survey")],
        )
        def entry(i, form):
            return {
                "ID": i, "Language_ID": "proto", "Form": form, "Gloss": form,
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "", "Etymology": "",
                "Redirect": "", "Status": "entry",
            }
        def compound(i, site, locator):
            return {
                "ID": i, "Language_ID": "language", "Form": "bari pen", "Gloss": "older sister",
                "Native": "", "Phonemic": "bari pen", "Original": "", "Cognateset": "",
                "Description": "", "Tags": f"dialect:language:{site}:{site.upper()}",
                "Source": f"survey[{locator}]", "Etymology": "", "Redirect": "", "Status": "",
            }
        rows = [
            entry("big", "*bara"), entry("sister", "*bhagini"), entry("small", "*chotta"),
            compound("c-a", "site-a", "item 109, A"),
            compound("c-b", "site-b", "item 109, B"),
            compound("c-other", "site-c", "item 109, C"),  # same text, different first member
        ]
        def edge(child, parent, pos):
            return {
                "Child_ID": child, "Parent_ID": parent, "Kind": "component", "Rank": "1",
                "Pos": pos, "Source": "", "Note": f"{child} note",
            }
        edges = [
            edge("c-a", "big", "1"), edge("c-a", "sister", "2"),
            edge("c-b", "big", "1"), edge("c-b", "sister", "2"),
            edge("c-other", "small", "1"), edge("c-other", "sister", "2"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            aliases = build_static_db.load_lemmas(
                con, forms, edges, {"language": "Other", "proto": "Other"},
            )
        with redirect_stdout(io.StringIO()):
            build_static_db.load_graph_edges(con, edges)

        self.assertEqual(aliases, {"c-b": "c-a"})
        self.assertEqual(con.execute("SELECT COUNT(*) FROM lemmas").fetchone()[0], 5)
        tags = con.execute("SELECT tags FROM lemmas WHERE id='c-a'").fetchone()[0].split()
        self.assertEqual(
            set(tags), {"dialect:language:site-a:SITE-A", "dialect:language:site-b:SITE-B"}
        )
        citations = con.execute(
            "SELECT locator FROM lemma_reference WHERE lemma_rid="
            "(SELECT rowid FROM lemmas WHERE id='c-a') ORDER BY locator"
        ).fetchall()
        self.assertEqual(citations, [("item 109, A",), ("item 109, B",)])
        shipped = con.execute(
            "SELECT child_id, parent_id, pos FROM edges ORDER BY child_id, pos"
        ).fetchall()
        self.assertEqual(
            shipped,
            [("c-a", "big", 1), ("c-a", "sister", 2), ("c-other", "small", 1), ("c-other", "sister", 2)],
        )
        self.assertEqual(
            con.execute("SELECT note FROM edges WHERE child_id='c-a' ORDER BY pos").fetchall(),
            [("c-a note\n\nc-b note",), ("c-a note\n\nc-b note",)],
        )

    def test_a_compound_is_a_headword_only_if_another_language_has_it(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany(
            "INSERT INTO languages (id,name) VALUES (?,?)",
            [("pii", "Proto-Indo-Iranian"), ("old", "Old Hindi"), ("hindi", "Hindi"), ("awadhi", "Awadhi")],
        )
        rows = [
            {field: "" for field in FIELDS} | {"ID": i, "Language_ID": language, "Form": i, "Status": status}
            for i, language, status in (
                ("jágat", "old", "entry"), ("jī́vana", "old", "entry"),
                ("jaga-jīvana", "old", ""), ("jaga-jīvanu", "old", ""),  # with a variant of its own
                ("mūŋpʰalī", "hindi", ""), ("mūŋpʰarī", "awadhi", ""),  # borrowed from there
                ("Hásti", "pii", ""), ("word", "hindi", "unlinked"),
            )
        ]  # fmt: skip
        edges = [
            {"Child_ID": child, "Parent_ID": parent, "Kind": kind, "Rank": "1", "Pos": "", "Source": "", "Note": ""}
            for child, parent, kind in (
                ("jaga-jīvana", "jágat", "component"), ("jaga-jīvana", "jī́vana", "component"),
                ("jaga-jīvanu", "jaga-jīvana", "variant"), ("mūŋpʰalī", "jágat", "derived"),
                ("mūŋpʰarī", "mūŋpʰalī", "borrowed"), ("Hásti", "jágat", "derived"),
            )
        ]  # fmt: skip
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            build_static_db.load_lemmas(con, forms, edges, {})
        listed = con.execute(f"SELECT id FROM lemmas WHERE {build_static_db.LISTED_HEADWORD}")
        self.assertEqual({i for (i,) in listed}, {"jágat", "jī́vana", "mūŋpʰalī", "Hásti"})

    def test_equivalent_edges_union_notes_and_sources_without_losing_positions(self):
        con = sqlite3.connect(":memory:")
        con.execute("CREATE TABLE lemmas (id TEXT)")
        con.executemany("INSERT INTO lemmas VALUES (?)", [("child",), ("parent",)])
        def edge(note, source, pos="1", kind="component"):
            return dict(Child_ID="child", Parent_ID="parent", Kind=kind, Rank="1",
                        Pos=pos, Note=note, Source=source)
        edges = [edge("", ""), edge("first claim", "source[p. 1; line 2]"),
                 edge("second claim", "other[p. 3]"),
                 edge("first claim", "source[p. 1; line 2]"),
                 edge("position two", "source[p. 4]", pos="2"),
                 edge("", "source[p. 5]", kind="derived")]
        with redirect_stdout(io.StringIO()):
            build_static_db.load_graph_edges(con, edges)
        self.assertEqual(con.execute("SELECT kind, pos, note FROM edges ORDER BY rowid").fetchall(), [
            ("component", 1, "first claim\n\nsecond claim\n\nSources: source[p. 1; line 2];other[p. 3]"),
            ("component", 2, "position two\n\nSources: source[p. 4]"),
            ("derived", 1, "source[p. 5]"),
        ])

    def test_source_defined_reconstruction_records_do_not_merge(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.execute(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES ('merriam2026dravidiandb','M2026','Database','Partial','','',0)"
        )
        rows = [
            {
                "ID": "entry", "Language_ID": "language", "Form": "*aka", "Gloss": "one",
                "Native": "", "Phonemic": "", "Original": "", "Cognateset": "",
                "Description": "", "Tags": "", "Source": "", "Etymology": "",
                "Redirect": "", "Status": "entry",
            },
            *[
                {
                    "ID": f"record-{record}", "Language_ID": "language", "Form": "*aka",
                    "Gloss": "one", "Native": "", "Phonemic": "", "Original": "aka",
                    "Cognateset": "", "Description": "", "Tags": "",
                    "Source": f"merriam2026dravidiandb[record {record}, DEDR 1]",
                    "Etymology": "", "Redirect": "", "Status": "",
                }
                for record in (1, 2)
            ],
        ]
        edges = [
            {
                "Child_ID": f"record-{record}", "Parent_ID": "entry", "Kind": "reflex",
                "Rank": "1", "Pos": "", "Source": "", "Note": "",
            }
            for record in (1, 2)
        ]
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            aliases = build_static_db.load_lemmas(con, forms, edges, {"language": "Other"})

        self.assertEqual(aliases, {})
        self.assertEqual(con.execute("SELECT COUNT(*) FROM lemmas").fetchone()[0], 3)

    def test_a_reconstruction_notes_how_its_author_writes_it(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.executemany("INSERT INTO languages (id, name) VALUES (?, ?)", [("PDr", "Proto-Dravidian"), ("Kui", "Kui")])
        con.executemany(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES (?,'',?,'Full','','',0)",
            [("dedr", "Thomas Burrow and Murray Barnson Emeneau\\.\n*A Dictionary*\\.\nOxford, 2 edition, 1984\\."),
             ("fuls", "Louis L\\. Merriam and Andreas Fuls\\.\nA database\\.\n2026\\."),
             ("starostin", "George Starostin\\.\nA database\\.\n2006–2013\\.\nURL: x\\.")],
        )
        rows = [
            ("PDr", "*jaṟ- (*c-)", "*ǯar_- (*č-)", "dedr[entry 1];fuls[record 2];starostin", "South Dravidian"),
            ("PDr", "*kay", "kaj-", "fuls[record 3]", ""),
            ("PDr", "*teṟ-", "ter_", "fuls[record 4]", ""),  # nothing but the way in which the line is typed
            ("PDr", "*mon-", "", "starostin", ""),
            ("PDr", "*aŋkVl-", "**ankVl-", "dedr[entry 5]", ""),  # not the spelling of Burrow and Emeneau
            ("Kui", "*tān", "*ta·n", "dedr", ""),  # only a form that the dictionary infers
        ]
        with tempfile.TemporaryDirectory() as directory:
            forms = Path(directory) / "forms.csv"
            with forms.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=FIELDS, restval="")
                writer.writeheader()
                for number, (language, form, original, source, note) in enumerate(rows):
                    writer.writerow({"ID": number, "Language_ID": language, "Form": form, "Original": original,
                                     "Source": source, "Description": note, "Status": "entry"})
            build_static_db.load_lemmas(con, forms, [], {"PDr": "Old Dravidian", "Kui": "South Dravidian II"})

        self.assertEqual([note for (note,) in con.execute("SELECT notes FROM lemmas ORDER BY id")], [
            "Starostin (2006) writes \\*ǯaṟ- (\\*č-).\n\nSouth Dravidian",
            "Merriam and Fuls (2026) write \\*kaj-.",
            "", "", "", "",
        ])

    def test_cross_family_comparisons_load_as_source_attributed_article_links(self):
        con = sqlite3.connect(":memory:")
        build_static_db.build_base_schema(con)
        con.execute(
            'INSERT INTO "references" (id,short,source,progress,provenance,editor,ocr) '
            "VALUES ('dedr','DEDR','Dictionary','Full','','',0)"
        )
        con.executemany(
            "INSERT INTO lemmas (id,word,gloss,language_id,relation) VALUES (?,?,?,?,?)",
            [
                ("d50", "*aṭ-", "to wander", "PDr", None),
                ("1347", "aṭati", "wanders", "Indo-Aryan", None),
            ],
        )
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "comparisons.csv"
            with path.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=[
                        "ID", "Entry_ID", "Compared_Entry_ID", "Relation", "Direction",
                        "Confidence", "Source", "Evidence",
                    ],
                )
                writer.writeheader()
                writer.writerow({
                    "ID": "dedr:d50:cdial:1347", "Entry_ID": "d50",
                    "Compared_Entry_ID": "1347", "Relation": "loan",
                    "Direction": "entry-from-compared", "Confidence": "medium",
                    "Source": "dedr[entry 50]", "Evidence": "Probably < IA.",
                })
            build_static_db.load_comparisons(con, Path(directory), {})

        row = con.execute(
            'SELECT c.id,e.id,o.id,c.relation,c.direction,c.confidence,r.id,c.locator,c.evidence '
            'FROM comparisons c JOIN lemmas e ON e.rowid=c.entry_rid '
            'JOIN lemmas o ON o.rowid=c.compared_rid '
            'JOIN "references" r ON r.rowid=c.reference_rid'
        ).fetchone()
        self.assertEqual(
            row,
            (
                "dedr:d50:cdial:1347", "d50", "1347", "loan", "entry-from-compared",
                "medium", "dedr", "entry 50", "Probably < IA.",
            ),
        )


if __name__ == "__main__":
    unittest.main()
