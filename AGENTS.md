# AGENTS.md — jambu-static

Agent-facing notes for the static Jambu site. Read `README.md` first for the architecture
overview; this file is the operational stuff — how the DB flows, dev gotchas, and invariants that
aren't obvious from the tree.

## Stack

SvelteKit 2 + **Svelte 5 runes** (`$state`/`$derived`/`$effect`/`$props`, `{#snippet}`/`{@render}`)
+ `adapter-static`. No server at runtime. Two totally different SQLite paths:

- **Build/prerender + dev SSR**: `src/lib/server/db.ts` opens `.dbwork/site.db` with `better-sqlite3`.
- **Client (browser)**: `src/lib/sqlite.worker.ts` runs sqlite-wasm in a Worker on the packed
  database (`static/db/`), of which it only fetches the blocks a page needs (`engine.ts`, `pack.ts`).

A finished page does without the browser's database wherever it can, because on a slow line its engine
alone takes five seconds. What a page shows at once belongs into the page or into a small file beside it
(`packedFile` and `pageFile` in `src/lib/pageFiles.ts`). The database starts with the first question: for
the pages that cannot do without it already in their head (`NEED_DATABASE` in `src/hooks.server.ts`, with
the addresses that need it; a new page of that kind belongs on that list), otherwise when somebody
searches or opens a word without a finished page, and on a fast line a second after the page is done
(`preloadDb`).

Svelte takes a finished page over by the nodes that it finds there. If something is missing, it says “Failed
to hydrate” in the console, throws the page away and draws it again, and nobody sees more than a flicker. So
open a few finished pages of a build and read the console after a change to them. Two texts side by side that
are both empty do this (`tests/finishedPages.test.mjs`).

The words of each finished word page stand in one of 2,048 files, `/entries/words/<n>.bin`.
`src/lib/wordPage.ts` says what is in them, asks the same of the database where there is no file, and is
what everything on that page reads. To show something new there, add the field to its lists. In the same
way `src/lib/firstWords.ts` has what the list of all words and those of a source or a text show of a word:
the words with which they begin are in a file beside the page (`first.bin`), and a search, another order
and more words come from the database. All these files are made while the site is built by the questions of
`query.ts` themselves, which `src/lib/server/answers.ts` then answers from `.dbwork/site.db`.

A finished page names in its head what it will ask for, so that it is on its way while the scripts load
(`early` in `src/hooks.server.ts`). The page of a meaning gets everything from `/concepts/<id>/words.bin`:
`meaning` in `src/lib/server/meanings.ts` says what is in it, and `src/lib/meaning.ts` unpacks it.

`src/lib/query.ts` is the **single source of query truth** for the client — a port of the old
Flask `search.py` plus the entry/cognate grouping. Change query semantics there, once. Its header
says how to write queries for a database that is mostly not on the device yet: find rids first and
pass them along, ask independent questions together, and never scan a word table in SQL. If a new
page needs something that would take a scan, store it as a list or a count in `scripts/site_db.py`.
To see what a query costs, run it through `scripts/node_query.mjs` and count what `onRead` reports.

## Cross-repository source-ingestion requests

If a request opened from this repository asks to ingest, import, add, OCR, snapshot, re-ingest, or
substantially reparse a lexical/linguistic source, read
`../data/SOURCE_INGESTION_CHECKLIST.md` completely before taking ingestion actions. Follow its
standing editorial policy, definition of done, and relevant source-type addendum. The data-side
pipeline comes first; this repository supplies the browser-database build and visual QA gates.

Releases carry the **compact v3 edge-model schema** (see below): no text ids or tag/relation
strings in `lem`. v3 key facts: `origin_rid` is the rank-1 (accepted) edge target — a variant's
actual target, not its etymon; `etymon_rid` materialises the attestation-tree root; `link_rid`
carries only redirects; the `edges` table holds the typed non-attestation graph (component/derived
+ rank≥2 alternate hypotheses with review notes). The **site database** that both paths read is made
from it without loss and keeps these columns, but its rows are in display order (`rid`) and its
tables are laid out for reading in pieces: the header of `scripts/site_db.py` documents them, and
`src/lib/dbCodec.ts` decodes rows back to the legacy `Lemma` shape.

## The DB, end to end

```
cldf/*  --(build_static_db.py)-->  .dbwork/jambu.db  --(site_db.py)-->  .dbwork/site.db  --(pack_site_db.mjs)-->  static/db/
           npm run db:build                                  npm run db:stage
        or npm run db:transform
```

- `npm run db:build` fetches the tables of the commit of moli-mandala/data that `data-version.json`
  names into `.dbwork/data` and compiles them. This is the data that is live, and what CI runs.
  Up to version 49 most of it comes from Git LFS, whose downloads are limited to 10 GB a month for all users of
  the data repository together, so keep `.dbwork/data` instead of fetching it again.

- `npm run db:transform` = `python3 scripts/build_static_db.py .dbwork/jambu.db --cldf ../data/cldf`.
  It reads the sibling data repo's `cldf/` **directly** (the README's mention of a `.dbwork/data.db`
  input is stale — the current script takes `--cldf`). It first builds the legacy ("v1") schema in
  full, then `scripts/compact_db.py` rewrites it into the **compact v3 schema** that ships
  (~78.4 MB for the 2026-08-18 corpus, guarded at 80 MB): binary-ranked lemma ids
  (`lem` rowid = id rank; the `ids` blob is
  the only id index), interned tags/cognatesets/citations, bit-flag relations, varint blobs for
  children and citations, and grouped alias blobs. The codecs live in
  `scripts/compact_codec.ts` and MUST stay in sync with `compact_db.py`. After any change to either,
  run `node scripts/parity_check.mjs OLD.db NEW.db` (OLD = a v1 build via
  `JAMBU_SKIP_COMPACT=1`) — it verifies the compaction end to end. For schema-semantics changes,
  `scripts/semantic_parity.mjs` + `scripts/semantic_compare.mjs` prove parity across schema
  generations with enumerated waivers.
- `npm run db:stage` (about 4 minutes) makes the site database, compares every value in it with
  `jambu.db` (`scripts/verify_site_db.mjs`) and cuts it into `static/db/<hash>/`; `static/db/pack.json`
  names the current files and is baked into the build. The codecs in `src/lib/dbCodec.ts` MUST stay in
  sync with `scripts/site_db.py`. Bump `PACK_FORMAT` (`src/lib/pack.ts`, `scripts/pack_site_db.mjs`)
  when pages that are still open could not read the new files.
- It ends with `npm run db:meanings`, which writes `.dbwork/meanings.db` from `jambu.db`: for each
  meaning, the everyday word of every language and the older word that it comes from
  (`scripts/meaning_words.py`), how meanings turned into each other (`scripts/meaning_changes.py`), and
  in which old text the words of each language first stand (`scripts/meaning_times.py`).
  The headers of the three scripts say how they choose. Only the build reads that file
  (`src/lib/server/meanings.ts`); the pages of the meanings carry their part of it. A dev server keeps
  it in memory, so restart it after a new `db:meanings`.
- A false change of meaning on the site mostly has one of two causes. Two English words that say nearly
  the same go into `scripts/same_meanings.tsv`; an English word with two meanings ('fly', 'ass') goes
  into one of the tables at the top of `meaning_changes.py`.
- **CI** builds the DB from the commit in `data-version.json` and keeps it until that file or a build
  script changes. So a data change only reaches prod after the tables in `cldf/` were rebuilt and
  committed in moli-mandala/data, and `data-version.json` names that commit. See "Which data is live"
  in `README.md`, also for going back to an earlier version.

### Dev DB gotcha: stale connection after a rebuild
The Vite dev server pins a `better-sqlite3` handle to the DB's inode. `db:stage` replaces the file
(new inode), so a long-lived dev server keeps serving the **old** data (e.g. stale headwords).
`server/db.ts` reopens when the DB mtime changes — but if you see stale data after `db:stage`,
restart `npm run dev`. The browser reads the current `static/db/pack.json` on every reload.

## Prerender

Canonical pages are prerendered (`prerender = true` in the route), and each route lists its own pages
(`entries`): the build does not follow links, so a page that no list names is not made. This is the slow
part of a full build (41k word pages). While iterating:

```bash
PRERENDER_LIMIT=50 npm run build && npm run preview
```

`fallback` is **`404.html`**, not `200.html` — GitHub Pages ignores a 200 fallback and serves its
own 404 for unknown paths, so 404.html is the only shell it returns for client-rendered deep links.
Until the scripts and the words are there, it shows the head of the site, copied from a finished word page
(`meanwhile` in `src/hooks.server.ts`).

Every one of the 49,000 finished pages repeats `src/app.html`, where a line of 100 letters is 5 MB of the
site. So it holds no remarks. Its script only sets the dark version before the first paint, for readers
who chose it. A class such as `s31` in a finished page is the number of a component (`svelte.config.js`).
What `load` returns in a `+page.server.ts` is stored twice more, in the page and in a `__data.json` beside
it, so words that a page shows come from a packed file instead. GitHub officially serves 1 GB for a site:
add up what something new takes on all pages of its kind.

`static/research/`, the evidence of the blog posts, is not published. The posts link the files on GitHub
(`src/lib/blog/files.ts`), so a picture that a post shows belongs into another folder of `static/`.

## Sound laws

- No page compares words sound by sound. What became of a sound is always said by a law that runs, and where a
  language has no laws yet, the page says so (`lawless` in `src/lib/laws/site.ts`). So the database holds no
  alignments, and the build does not read the `alignments.csv` of the data.
- `/laws`, the pages of words, of languages and of two languages, and `/isoglosses` run the same laws on the same words:
  `src/lib/laws/testWords.ts` decides for all of them which words are tested and how they are spelled.
- A law has no exceptions and knows only sounds. Never let it ask for a word, a meaning or a source.
  What is irregular belongs after `%irregular` or into `exceptions.csv`, in the folder `sound_laws/` of
  the data repository. Where a word continues another form of the old word than the dictionary gives, and no rule
  finds it (*naṣṭa-* beside *náśyati*), `old-forms.csv` there names that form. Outcomes are computed and never stored.
- An exception is also tried from the Pali and Prakrit words of its entry (`addOlder` in `lab.ts`). It stays an
  exception, and the page names the form from which it is regular. `entries.csv` in that folder, which the data may
  lack, says more about an old word, for all that became of it: another form of it, on which several languages agree
  (*cʰappara* beside *cʰattvará*), or a reason for the exceptions among its later words. On the page of the old word
  the words that only this form gives have a table of their own (`columnsByForm` in `derive.ts`, `Forms.svelte`) and a
  colour of their own on the map. Counts take them for exceptions everywhere.
- `account` in `verdict.ts` chooses the reason of an exception, the smallest first. With enough recurring exceptions
  any word could be explained from any other, so `node scripts/check_reasons.mjs static/laws indo-aryan H B` counts
  how often that happens: of Hindi and Bengali words that are two sounds off, 80 in 100 have a reason from their own
  old word and 7 to 9 from an unrelated one. Run it after you have added a way to explain something.
- On the page of a word every law can be reworded, switched off or added (`WordLab` in `wordLab.svelte.ts`,
  `LawCard.svelte`). The laws then run again on the words of that page at each letter typed, and the map and the
  lists follow. What a reader keeps there is kept for `/laws` and the page of the language too (`inBrowser` in
  `changes.ts`).
- Languages are compared by their laws (`compared.ts`): two are as alike as the share of the sound changes of either
  that both have. A law whose id goes on from that of another one with a hyphen (`three`, `three-s`) is the same change
  under other conditions, unless a language has both. Laws marked `? never` only change the notation and do not count.
- `jambu.db` carries the files of that folder in its table `law_files`. After each `db:stage`, npm runs
  `scripts/build_laws.mjs` (about two minutes), which makes `static/laws/<family>-<hash>/` from them, and in it
  `compared.bin`, the comparison of all languages of the family. To try a changed law of a data checkout on all words,
  run `node scripts/build_laws.mjs ../data/sound_laws .dbwork/site.db static/laws`.
- `static/laws/index.json` says which families and languages have laws. The build puts it into the program
  (`__JAMBU_LAWS__`, read only in `src/lib/laws/folder.ts`), so nothing in `src/lib/server` may import that file or
  `site.ts`; a route hands over what it needs from there.
- A new family or language goes into `src/lib/laws/source.ts`, with the same names as in the data. For a modern
  Indo-Aryan language it says how the dictionaries write its verbs, and which old verbal noun their infinitive
  continues (`noun`: Hindi *calnā* from *calanaka-*, Gujarati *karvũ* from *karitavyakam*). Which old ending a noun
  continues follows from the laws, so no list of endings is needed. A language appears on the site when its `%lang`
  line stands in the data's file of laws, and not before.
- A verb runs in the 3rd person singular, *cálati* to *cale*, although the dictionaries give *calnā*. The infinitive, from its
  verbal noun, stands beside it (`beside` in a `Reading`, both together in `Lab.forms`). One of the two is enough for a
  regular verb, and then `levelled` says that the other follows it by analogy. Exceptions are judged in the 3rd person.
- Where a family needs more than that, it has a file of its own: `dravidian.ts` cuts words to their roots, the
  only part that is compared there, and `munda.ts` brings the spellings of its sources into one. Both also say
  which suffix or spelling keeps a word from coming out right (`because`).
- `burushaski.ts` tests three dialects like languages: `dialect` names the language that their words stand under and the
  tags that count. A word that only hangs on another dialect's as a variant is tested as well (`variants`), a long vowel
  counts as two, because the accent can stand on either half (`halves`), and "-" is a sign that is not compared (`signs`).
- Two close Munda languages are also tested from an old form of their own (`MUNDA_PAIRS` in `munda.ts`), for words that no
  other Munda language has. Sora then belongs to two families, so its id there is `PSG-so`, and `code` keeps the one that
  the dictionary and the file of laws use. A compound such as *or-el* runs through the laws as one word, and where only its
  parts are regular one by one, `because` says so.
- `bodoGaro.ts` tests thirteen varieties, each known from the word lists of some villages (`VARIETIES`, which has to agree with
  the head of `bodo-garo.laws`). Many varieties lack a prefix or a part of a compound, so a word is also tested from the old
  word without its first or last part, as the hyphens set them off.
- `indoIranian.ts` bridges the ways in which the books cite a word. A noun of a branch is put into the nominative, in which
  the old words stand; `as` in its `Reading` says so, and the pages show the dictionary's word beside it in brackets. A
  root is tried in each grade that a book may have chosen (`grades`). Proto-Iranian words are reconstructions themselves,
  so they keep their star (`starred` in `language.ts`).
- The old word of a Dravidian entry can be the reconstruction of a branch (`branches` in `dravidian.ts`). All laws
  run on it too, so the build reads it as the Proto-Dravidian root that it would come from: `oldDravidian.ts` lists
  the ways to read its letters, and `build_laws.mjs` keeps the one with which the laws give a word of the most
  languages. A row in the data's `dravidian-roots.csv` comes before that and is the place to correct a reading.
- Only roots are compared there, so `DerivationTable` has another form for these entries: a row for each outcome of the root
  with the languages in which the laws lead to it (`outcomesOf` in `derive.ts`), which says each law and each reason once.

## Page model invariants

- **Unified entry page.** `/entries/[id]` renders **any node** in the etymon graph — an etymon, a
  section form, a reflex, or a borrowed form (ancestry chain + its children).
  `/reflexes/[id]` is a **308 redirect** to `/entries/[id]`; don't add logic to the reflex route.
- Children of a node = `origin_lemma_id = ? AND relation IN ('reflex','borrowed')`.
- Its page is a row of components that each show nothing if they have nothing. First the word itself
  (`WordHead`) and the map (`FamilyMap`), whose key is the only list of the meanings. Then what only some
  readers need, each a closed line (`Fold`): what scholars say (`WordNotes`), the old texts (`Timeline`),
  the words built from it (`BuiltWords`) and the sources (`WordSources`). Then all words that come from it
  (`FamilyWords`), open, and in the same place, by one switch, the sound laws that made them (`FamilyLaws`).
  A word that nothing comes from has the map of its relatives, and the laws that lead to it in a closed line
  (`Derivation`).
- What a visitor chooses there is kept in one place, `FamilyView` (`src/lib/familyView.svelte.ts`), so that
  the letters of the headword, the map and the lists always agree. Which lines are open, and the switch, go
  on to the next page (`folds` in `prefs.svelte.ts`).
- **Page of a language.** `src/lib/server/languages.ts` collects it when the site is built. A small part is
  written into the page, and all words are one packed file (`words.bin`, 35 MB for all languages
  together). `LanguageView` (`src/lib/languageView.svelte.ts`) keeps what a visitor chooses, for the map
  and the list alike. Every search there has an address (`/languages/H?meaning=water`, `?dialect=…`), so a
  number that lists words is a link and not a button.
- It is built like the page of a word: the map, then a closed line each for where its words come from, its
  dialects, texts, sources and codes (`LanguageRecord`), then its words (`LanguageWords`). Both pages have
  the same frame for them (`WordsOrLaws`), whose switch leads to the sound laws: those that lead to the language,
  or for an old one those that begin with it (`LanguageLaws`, `lawsAbout` in `src/lib/laws/site.ts`).
- **Page of two languages.** `/languages/[lang1]/[lang2]` is worked out in the browser, because there are
  180,000 pairs. It takes the `words.bin` of both, their words for each meaning (`meanings.bin`) and the
  origins of the 150 commonest meanings in every language (`/languages/everyday.bin`, 18 KB), which say
  which of the two each other language is closer to. `src/lib/pair.ts` compares, `PairView`
  (`src/lib/pairView.svelte.ts`) keeps what is searched. What sets the two apart in sound are their laws
  (`PairLaws.svelte`, `lawsOfTwo` in `src/lib/laws/site.ts`): those that only one has and those that both have,
  each with the old words on which both languages show it.
- **Page of a meaning.** The map with its key and how the meaning changed (`MeaningChanges`) are always open.
  Since when its words are written down (`MeaningTimes`) is a closed line. In the list of the words (`MeaningWords`)
  each branch is a closed line too, with the words of its largest languages, because all languages together would
  take three quarters of the page. Below 45 languages the rows are no longer than such lines, so they all stand open.
  `MeaningView` (`src/lib/meaningView.svelte.ts`) keeps what is chosen and searched, for the map, the key and the list.
- The origin of a word for a meaning is often only a guess from a similar word nearby, right in 92 of 100
  cases. Say so where it decides something: the page of two languages marks such words with “?”.
- **Isoglosses.** `/isoglosses` gives alike colours to alike languages, or groups of them, and compares
  them in one of three ways: by their sound laws (`compared.bin`, one file for each family that has laws for
  enough languages), by the origins of their everyday words (one file for all languages), or by the old words that
  live on in them, with Aryaman's coupling model (`src/lib/coupling.ts`, in the browser). `IsoglossView`
  (`src/lib/isoglossView.svelte.ts`) keeps what is chosen, for the large map, the small maps, the table of
  the laws and the lists alike.
- A law counts once there, however many words show it, so a short word list does not make a language look close
  to others with one. But the map only shows languages that have laws, and is only as good as these are.
- The small maps begin with the clearest lines: neighbours mostly have the same, any two languages often
  do not (`clearest`).
- `/correspondences` was a table of old sounds and what became of them. Its addresses lead to `/laws`.
- **Transcription.** `/transcription` shows each letter with its IPA, the spellings of it in the sources and
  a map of how often it occurs. A letter that is new in the data has to be added to the tables in
  `src/lib/transcription.ts`, or it stays out of the page without a word.
- **Lists.** `/entries` lists the headwords (one packed file), `/reflexes` all words and `/references/[ref]`
  those of a source (both through `AllWords.svelte`, see above), `/references` the sources. Each has a
  view that keeps what is searched (`HeadwordView`, `WordsView`, `SourcesView`), for the list, the map
  beside it and the counts below the map alike, and `addressedSearch` keeps that in the address and brings
  a reader back to the place they left.
- What is found by a word comes in families: the old word with the most fitting words first, then the
  words that fit best and have no known origin (`byFamily` in `query.ts`, with the column `families` of the
  site database). A typed word fits as in the search box (`src/lib/spelling.ts`), also in the scripts of
  India, which `src/lib/scripts.ts` reads as they are spoken; in any other script, such as that of Urdu, it
  has to be spelled exactly. Words, meanings and remarks are found by their beginning in an index
  (`word_lex`, `gloss_lex`, `note_lex`), so a filter for anything else reads the text of every word.
- A typed name of a language means that language, or else all of a branch or family (`namedLanguages` in
  `src/lib/branches.ts`). A few languages, such as ‘Dardic’, only hold words of which no more is known; their
  names mean the branch, and a link to one of them alone uses `languageAlone`.
- `relation` is about older words, so a compound or a derived word that is only linked to the words that it is
  built from is `unlinked` there, like a word without any link. `FLAG_BUILT` tells the two apart. Only a word
  without it counts as “not linked yet” (`ANY_LINK` in `src/lib/dbCodec.ts`); the others are “Built from other
  words”. They are headwords only if they are reconstructed or if another language has the word from there
  (`relation_of` in `scripts/build_static_db.py`). The variants of a word that comes from nothing have no
  older word either, so the lists put them beside it (`family_of` in `scripts/site_db.py`).
- Jambu's own sets of cognates are headwords like those of Turner and the DEDR, and have the numbers j1, j2 and so
  on. A headword with the tag `not-reconstructed`, in whichever list, is a word of today that heads its entry
  because no old form is known (`older(rid).modern` in `src/lib/server/languages.ts`, `is_modern` in
  `scripts/meaning_words.py`). No sound law starts from it, and it must not be called Sanskrit or written like it.
- Several sources can have the same short name: eleven word lists are “Bailey 1908”. Where sources stand
  without their titles, `tellApart` in `query.ts` says what tells one from the others, the end of its title
  or its language. `SourceName.svelte` cuts a long name before its year and not after it.
- A source shows the words that its list has (`ref_stats`). `lemma_count` in the table of references is
  higher: it also counts retired entries, and words of other sources that only have an article from it.
- Ancestry recurses via plain `origin_rid` (the rank-1 edge target) — uniform for reflexes,
  variants, and loans. Rank≥2 alternate etymologies are excluded from the chain and surfaced
  as the "also proposed" line (`getAlternates`).
- **Texts.** `/texts` lists the texts that dictionaries cite words from, `/texts/[text]` the words of
  one. A word has the date of the earliest text that it is cited from (`getTextDates` in `query.ts`,
  `EarliestText.svelte`). Say “earliest text cited”, never “first attested”: the word may be older,
  and the dictionaries did not read everything. A text's years are the range in which it was written,
  so the text that dates a word is the one with the earliest *last* year. Texts without words are
  left out everywhere, and undated ones come last.
- **Words without a finished page** (1.75 million) open from `404.html`, and their page then asks the
  browser's database. Check one of them too when you touch that route.

## Files that MUST stay in sync with `../data`

These mirror data-side categories; if the pipeline adds/renames one, update here too:

- `src/lib/clades.ts` (`CLADE_COLORS`, `CLADE_ORDER`) + `src/lib/cladeTree.ts` (GROUP/SUPER
  hierarchy) + `src/lib/branches.ts` (families and branches on the maps and in lists)
  ↔ `../data/cldf/languages.csv` Clade column.
- `src/lib/texts.ts` (`KINDS`) ↔ the kinds of texts in `../data/cldf/texts.csv`.

Tags have no copy here: `vite.config.ts` builds their names and groups into the site from the table
`tag_names` of `.dbwork/jambu.db`, which holds `../data/cldf/tags.csv`. A new tag is a new row there.

## Conventions

- Run `npm run check` (svelte-check) and `npm test` before considering a change done; keep the check
  at **0 errors** (there are 4 pre-existing warnings).
- Text fields (`word`, `gloss`, `notes`, etymology) may contain **hand-authored HTML** and are
  rendered as such — this is intentional (trusted, curated content), matches the original site.

## Look

- White page and one accent, purple (`--accent`), for links, the current choice and the focused
  field. It is a colour of text and lines, never a background. Other colours only carry data
  (branches of languages, groups on a map). All of them are variables at the top of `src/app.css`,
  with a second set for the dark page, which is only shown when somebody chooses it.
- Words of any language are set in Charis (`word-text`, `lemma-word`, `phon`, or `--font-serif`),
  everything else in Gentium, which is the default. Meanings stand in ‘single quotes’.
- No text under 12px, no labels in capitals, no shadows except below an open menu, and no badges:
  tags and sources are plain text. The number of an entry stands beside its word only if a printed
  dictionary gave it (`EntryNumber.svelte`).
- A page says each thing once. What most readers come for is open, set further in than the lines around it
  and with room between its groups. What only some need is one line that opens on a tap (`Fold.svelte`),
  with a few words of what is in it. Two views of the same data share one place and a switch
  (`WordsOrLaws.svelte`).
- `SiteNav.svelte` holds the pages of the top line and the More menu, `Find.svelte` the search box
  of every page (what it finds comes from `src/lib/suggest.ts`).
- A search inside a page stands apart from its contents, in a strip with one field for each part of
  an entry (`FieldSearch.svelte`). A field that says what the page is about, such as the two languages of
  a comparison, is `always` filled in and stays when the search is cleared.
- A page with a list has a map beside it that stays in sight, and on a phone the choice between the two
  (`ListAndMap.svelte`). Lists are either short lines in columns (`WordColumns.svelte`: headwords, the
  words of a language) or a table in which the parts of the entries stand below each other
  (`WordTable.svelte`). What a list is sorted by is chosen in `SortedBy.svelte`.
- `AreaMap.svelte` draws the maps of the meanings and of the languages: a pale area for each language
  in the colour of its group, and its word or name in it. It is a canvas, so the page has to list the
  same as text. No more than six groups get a colour (`groupColours`); the rest are grey. A dark line
  stands only where neighbours differ in what the map shows (`border`). `SmallMap.svelte` shows the same areas
  and lines without words, for many maps in a row, with a legend below each. The frame
  around such a map (`.page-strip`, `.map-head`, `.map-key` …) is in `src/app.css`. `CountMap.svelte` puts
  a number for each language on it, with darker land for higher ones. The map of a source moves in on its
  main languages (`focus`), and their neighbours are light dots with small names (`aside`). The map of
  two languages goes from purple for those closer to the first to orange (`--o2` to `--o4`) for the second.
- Time lines (`/texts` and its pages) are thin grey lines on an axis with round years, purple only for
  the text that is chosen. On a phone they scroll sideways below names that stay in place. Words and old
  languages stand on one of their own (`Timeline.svelte`), where each keeps its name in sight along its line.
- `MeaningChanges.svelte` draws how a meaning changed: bands as wide as the number of languages, from
  what its words used to mean, through the meaning, to what its old words mean now. Only the chosen band
  has a colour (`--band`). `src/lib/stream.ts` works out the bands. The address of a meaning names one
  change by one of its old words (`/concepts/1646?was=5070`), and the map then shows that change alone.

## Changelog (required for every push)

- **Every push to this repository must update `src/lib/changelog.ts`** with a concise,
  user-facing account of what changed. If an entry for the same date already exists, extend that
  entry instead of adding a second entry with the same date (the About page keys entries by date).
- Keep entries newest-first, keep the ISO `date` and human-readable `label` in sync, and describe
  outcomes rather than commit mechanics or internal implementation details.
- Whenever a push ingests lexical data, populate the entry's `ingested.languages` and
  `ingested.sources` arrays. Use real IDs that resolve at `/languages/{id}` and
  `/references/{id}`; verify them against the staged/static DB or the sibling `../data/cldf`
  tables. Do not guess IDs or claim an ingestion that is not present in the data.
- Group dialect-heavy surveys under useful parent-language links where appropriate, while linking
  the exact bibliographic source. Keep the labels short: the About page lists them all
  in one paragraph.

## Shipping to prod (only when the user asks)

Run `$jambu-release` from `.agents/skills/jambu-release/SKILL.md` and use its complete
checklist as the release definition of done. This includes source/changelog coverage,
publishing source provenance and compiled data, exact database assets, cache versioning,
full CI build, and live verification. Reuse the user's existing publication authorization.

## Local resource budget (8 GB RAM laptop)

- Default to focused tests and small smoke checks locally. Run required full data builds,
  full test suites, production prerendering, and maximum-compression packaging in existing
  CI or an authorized remote environment. Relocate required gates; do not silently skip them.
- Before starting expensive work, inspect existing jobs and reuse verified artifacts/checks
  when their inputs are unchanged. Batch source changes into one full rebuild.
- Run at most one heavy local job at a time across this workspace. Do not overlap database
  generation, full tests, compression, and production builds. Do not stop another task's jobs
  without establishing ownership or authorization.
- If a heavy local run is necessary, explain why and run it sequentially with one worker/thread
  where supported. Avoid automatic all-core compression and high-memory compression settings
  locally. If required asset size/codec gates need those settings, package remotely instead.
- Prefer streaming reads, scoped SQL queries and bounded samples over loading multiple complete
  datasets into memory. Reuse one dev server and browser tab; avoid duplicate database loads.
- CPU priority (`nice`) does not limit RAM, and Node heap limits do not cap total process memory.
  Do not promise a memory ceiling without measuring and enforcing it.
- Use existing authorized CI for remote work; do not invent a cluster destination, incur new
  paid infrastructure, or publish unfinished changes merely to offload a check. If no suitable
  runner is available, report the deferred full gate and continue lightweight work.
