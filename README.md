# Jambu (static)

A static, **GitHub Pages–hostable** rebuild of the [Jambu](https://arxiv.org/abs/2306.02514)
etymological dictionary of South Asian languages (31,058 entries / 462,197 reflexes / 1,795,021
words / 602 languages / 933 references in version 49). No server, no Heroku — the browser runs
SQLite itself and fetches only the parts of the database that a page needs.

## How it works

- **Data**: the source CLDF lives in [`moli-mandala/data`](https://github.com/moli-mandala/data).
  `data-version.json` names the commit of it that the site shows. CI compiles the tables of that
  commit into a database (`scripts/build_static_db.py`) and lays it out for the site
  (`scripts/site_db.py`): a word next to its family, and lists and counts stored that a page would
  otherwise have to search the whole corpus for.
- **Packed database**: `scripts/pack_site_db.mjs` regroups the pages of that file by column and
  cuts them into about 22,400 compressed blocks (162 MB in all for version 49), served as a few static
  files that the browser reads in small ranges. The first question fetches 181 KB of it and the engine
  (0.5 MB); a word without a finished page usually needs 150 to 250 KB more.
- **In-browser SQLite**: SQLite (WASM) runs in a Web Worker on a read-only file whose pages come
  from those blocks. When a query touches one that is missing, it is fetched and the query runs
  again. Lists and searches work on the columns inside the blocks directly. Blocks stay in
  IndexedDB, so nothing is fetched twice, and “Dictionary data” in the “More” menu can save all of
  them at once.
- **Sound laws**: the page `/laws` runs ordered laws, written as text, on every old word and compares
  the outcome with the attested words, and a word's own page shows the same step by step. The laws
  and the reasons for exceptions are in the folder `sound_laws/` of the data repository, whose README
  describes the notation. They run in the browser, so a reader can change a law and see at once what
  it does. The changes stay in that browser, and the page can copy them in the form of those files.
- **Hybrid rendering** (SvelteKit + `adapter-static`):
  - **Prerendered** to static HTML for SEO/citability: home, the list pages, and every
    `/entries/[id]` (41k), `/languages/[id]` (3,233 with dialects), `/references/[id]` (933),
    `/concepts/[id]` (3,450) and `/texts/[id]` (1,736) — each carries its headword, gloss, `<title>`,
    and meta so crawlers see content without JS. The page of a word gets the words that come from it
    from a packed file that it shares with some 20 others (`/entries/words/[n].bin`, 28 KB on average),
    and the page of a meaning its words from one of its own (`/concepts/[id]/words.bin`, 3.7 KB).
    The page of a language reads all its words from one packed file as well,
    `/languages/[id]/words.bin`, and searches them without the database. So
    does the list of the headwords (`/entries/words.bin`, 0.7 MB), and the page of the isoglosses fetches
    one file for each way to compare the languages (`/isoglosses/Indo-Aryan.bin`, 0.14 MB). The lists of all
    words, of a source and of a text have the words with which they begin in a small file
    (`/references/[id]/first.bin`, 3 KB), and take everything else from SQLite.
  - **Client-rendered**, served the `404.html` SPA fallback: the 1.75 million other `/entries/[id]`, from
    SQLite, and `/languages/[one]/[other]`, which compares any two languages from the packed files of
    both.

## Develop

```bash
npm install
npm run db:build       # the data that is live now → .dbwork/jambu.db
npm run db:stage       # → .dbwork/site.db, checked against jambu.db → static/db/, and .dbwork/meanings.db
npm run dev
```

`db:build` downloads about 400 MB and takes 5 minutes. To see the data of a checkout of the data
repository in `../data` instead, run `npm run db:transform` in its place. Node 22.18 or newer and
Python 3 are needed, and up to version 49 of the data Git LFS.

For a fast production build while iterating, cap prerendering:

```bash
PRERENDER_LIMIT=50 npm run build && npm run preview
```

`npm test` runs the tests. `tests/siteDatabase.test.mjs` takes a small made-up dictionary through
every step from CLDF tables to the site's queries. `scripts/node_query.mjs` runs those queries in
Node on any packed database, which is handy for checks on the real one.

## Writing blog posts

The `/blogs` index and `/blogs/[slug]` essays are prerendered HTML, readable without
JavaScript or the browser database. Add a Markdown file under `src/lib/blog/posts/`
and matching metadata in `src/lib/blog/index.ts` (the slug is the filename without `.md`).
Use an ISO publication date and an `authors` array with `{ name, kind: 'human' | 'agent' }`.
Mixed authorship is supported. Only set `reviewedBy` after that person has reviewed it;
set `draft: true` to omit a post from the index, sitemap, and generated routes.

Typed Markdown links resolve against the build database:

```markdown
[](entry:8082)
[](form:f_2rrscalqvlihm)
[](concept:948)
[](language:H)
[](ref:CDIAL)
[Turner’s dictionary](ref:CDIAL)
```

An empty label uses the database's headword, concept, language name, or author–date
citation. A supplied label overrides the visible text. Entries and forms link to the
unified entry route and support existing hover previews. All typed links contribute
to a deduplicated record appendix with database descriptions; lexical records include
language, accepted origin, and source links with locators where available. Labels are
snapshots of the database used for the build. Unknown typed IDs fail rendering instead
of silently publishing broken links. Use stable public IDs, never SQLite row numbers.

Markdown supports headings, tables, quotations, images, code, and ordinary links.
Raw HTML is allowed for reviewed, repository-authored content; this is not an untrusted
submission system. Human and agent submissions use the same file-based workflow.
Run `node --test tests/blog.test.mjs`, `npm run check`, and a production build before publishing.

Research posts can insert a prerendered interactive chart with a fenced `chart` block whose
contents are a registered chart ID. Aggregates include their counting units, scope notes,
categories, and audited source downloads; unknown chart IDs or invalid counts fail rendering.
Each chart can set `sourceBase` to its root-relative evidence directory. These directories are in
`static/research/`, and the posts link to their files on GitHub: 53 MB that the finished site would
otherwise hold a second time (`src/lib/blog/files.ts`, `withoutResearch` in `svelte.config.js`). Old
addresses such as `/research/shinaic-accent/examples.json` lead there. The Telugu metathesis
post is generated by `research/telugu-metathesis/blog-2026-09-09/build.py` from its approved
six-claim template, sixty curated examples and frozen research tables. Run `prepare.py` before
`build.py`, then `verify.py` to independently reconcile every chart with its family memberships.
`BlogChart.svelte` supplies source-scope and count/proportion controls, plus native expandable
tables readable without JavaScript. Site-root Markdown links are prefixed with `BASE_PATH`.

The Shinaic accent post is generated from the sealed research package, a prose template at
`research/shinaic-accent/blog-post-2026-09-09.md`, and individually curated examples in
`scripts/build_shinaic_blog_evidence.py`. Run that script to regenerate its Markdown, chart
aggregates and static evidence exports. It verifies the original archive checksum and never
modifies the research or database. Run `python3 scripts/verify_shinaic_blog.py` to check the
published aggregates against their underlying rows and the example-table requirements.

## Deploy

Push to `main` — `.github/workflows/deploy.yml` gets the database, runs `db:stage`, the checks and
the full build, and deploys the pages with the packed database. It builds the database with
`db:build` when the data or its build scripts have changed, and otherwise uses the one it kept.
Pull requests run the same steps with a sample of the pages and deploy nothing.
**Before first deploy**, set the two env vars at the top of that workflow:

- `BASE_PATH` — `''` for a custom domain / `<user>.github.io` root, or `/<repo>` for a project page.
- `SITE_URL` — your absolute origin (used for `sitemap.xml`).

Also enable **Settings → Pages → Source: GitHub Actions**.

### Which data is live

`data-version.json` decides it:

- `commit` is a commit of [`moli-mandala/data`](https://github.com/moli-mandala/data). The site is
  built from the tables in its `cldf/` folder and the laws in `sound_laws/` as they are there. Sources
  that were added after the tables were last rebuilt are not in them.
- `version` is the number that “Dictionary data” in the site's “More” menu shows. Count it up with
  every new commit: by one after a rebuild of the tables, and from 49 to 49.1 if only the laws in
  `sound_laws/` are new.

**To put new data live**, change both in a pull request, along with the changelog of the About page.
The check of that pull request builds the database and takes about 5 minutes longer than usual.
Merging it deploys the site with the new data.

**To go back to an earlier version**, revert that pull request (the *Revert* button on its page) and
merge the revert, or write an earlier commit and number into the file. The database is built again
from that commit, so nothing has to be kept or uploaded. The earliest that still works is version 44,
with the words of version 41: commits from before it lack the sound laws in `sound_laws/`, and those
from before version 42 also `cldf/tags.csv`, the names of the tags.

Up to version 49, the largest tables are in Git LFS, and GitHub's free plan includes 10 GB of LFS downloads
a month for the whole data repository. So the workflow keeps these tables as well as the database, and a
version with the same tables, or a change of the site, downloads nothing. GitHub deletes both when no run
has asked for them for a week. From the next rebuild on the tables are ordinary files in pieces, without such
a limit (`large_tables.py` in the data repository).

### Google Analytics

The deployed site uses the existing Jambu/Home Google Analytics 4 property and tracks page views,
including client-side navigation. The public Measurement ID is configured in the deploy workflow.
For local development, copy `.env.example` to `.env` and set `PUBLIC_GA_MEASUREMENT_ID`; tracking
is disabled when the variable is absent or invalid.

## Scripts / layout

Reference pages copy canonical BibTeX from `static/bibtex.json`. After updating the data
bibliography, regenerate it with `../data/.venv/bin/python scripts/export_bibtex.py`.
Uncatalogued source abbreviations export as `@misc` with the available citation in a note.

- `scripts/build_static_db.py` — dictionary-codes citations, tags and article prose, compacts indexes,
  writes precomputed `meta` counts, and `VACUUM`s.
- `scripts/build_db.sh` — fetches the tables that `data-version.json` names and runs that script.
- `scripts/site_db.py` — lays it out for the site; its header documents every table.
  `scripts/verify_site_db.mjs` compares each value with the original on every `db:stage`.
- `scripts/pack_site_db.mjs` — cuts the site database into the files in `static/db/`.
- `scripts/meaning_words.py` — chooses the everyday word of each language for each meaning, and the
  older word that it comes from, for the maps of the meanings. Its header says how. It takes topics and
  definitions from `scripts/concepticon.tsv`, a copy of the list of Concepticon.
- `scripts/meaning_changes.py` — finds how meanings turned into each other ('boy' into 'girl' in 57
  languages), for the pages of the meanings and `/changes`. `scripts/same_meanings.tsv` lists the pairs of
  meanings that are too close to count as a change; both are open to correction.
- `scripts/meaning_times.py` — finds the earliest dated text of each language's words for a meaning, old
  word by old word, for the timelines on the pages of the meanings.
- `src/lib/sqlite.worker.ts` — the database thread: gets blocks from the device or the server.
  `engine.ts` runs queries, lists and searches on them, `pack.ts` finds and unpacks blocks,
  `pageCodec.ts` and `dbCodec.ts` read their contents, `blockStore.ts` keeps them on the device.
- `src/lib/query.ts` — the query layer (port of the old Flask `search.py` + entry grouping).
- `src/lib/wordPage.ts` — what the page of a word shows, from its file or from the database.
  `src/lib/server/wordPages.ts` makes the files, and `columns.ts` has the form of JSON that keeps them small.
- `src/lib/laws/` — the sound laws: `laws.ts` reads and runs them, `lab.ts` tests a language,
  `explain.ts` looks for the smallest account of an exception, `source.ts` lists the families, and
  `language.ts` says from which old form a word is tested, with `dravidian.ts` and `munda.ts` for these
  two families. `compared.ts` finds what sets languages apart. All of these also run in Node, but not
  `labState.svelte.ts` and `wordLab.svelte.ts`, which hold what `/laws` and the page of a word show, and
  `site.ts`, which gets their files.
- `scripts/build_laws.mjs` — makes these files, in `static/laws/`: the words that the laws are tested
  on, for each exception the laws that it does not follow, and the comparison of the languages of a family.
  npm runs it after every `db:stage`; `npm run db:laws` runs it alone. `scripts/check_reasons.mjs` then tests
  whether the reasons say anything, on words that are paired with the wrong old word.
- `src/lib/server/db.ts` — build-time `better-sqlite3` access to the site database for prerendering.
- `src/routes/**` — the pages.
- `src/fonts/` — Charis SIL, complete and cut to the letters that occur in Jambu, and Gentium, cut only,
  with the letters that most pages need in smaller files still. `scripts/cut_fonts.py` and
  `scripts/cut_text_font.py` make the cuts; run them again when new data brings new letters.
- `src/lib/coast.json` and `rivers.json` — the coasts and the great rivers on the maps, cut out of Natural
  Earth by `scripts/coast.py`.
- `src/lib/areas.ts` — the land that each language gets on a map, where its word stands, and which
  neighbours form a region. `mapPaint.ts` draws it, for the large maps and for the small ones.
- `src/lib/spelling.ts` — what counts as the same word when somebody types it without Jambu’s letters, in all
  searches; `scripts/site_db.py` lists the words by the same rules. `scripts.ts` reads the scripts of India.
- `src/lib/family.ts` — what the page of a word says about the words that come from it: which are alike, and
  what they mean. `periods.ts` has the years of the old languages, which date the words of its
  timeline that no dictionary cites from a text, and the languages on the timeline of `/languages`.
- `src/lib/server/languages.ts` — collects what the page of a language shows: what its words come from,
  the languages that share most old words with it, and the packed file of its words. `src/lib/language.ts`
  unpacks and sorts them in the browser.
- `src/lib/isoglosses.ts` — how alike languages are, by their sound laws or by the origins of their everyday
  words, a colour for each that says so, and the laws and meanings that draw the clearest lines on the map.
  `scripts/build_laws.mjs` and `src/lib/server/isoglosses.ts` compare them when the site is built.
  `coupling.ts` compares them by the old words that live on in them, and does so in the browser.
- `src/lib/transcription.ts` — the letters in which Jambu writes all languages, each with its IPA. How the
  sources spell them stands in `transcriptionChart.json`, which `scripts/build_transcription_chart.py` makes
  from `conversion/` of the data repository; run it again when spelling tables are added there.
  `src/lib/server/letters.ts` counts the letters in the words of each language.
- `src/lib/server/headwords.ts` and `sources.ts` — do the same for the list of all headwords and for the
  pages of the sources. `src/lib/headwords.ts` and `src/lib/sources.ts` search and sort them in the browser.
- `src/lib/wordSearch.ts` — what can be asked of a word in the list of all words. `findWords` in `query.ts`
  answers it, and `tallyWords` counts the languages, sources and old words of what was found.

## Notes

- No page waits for the whole database, so its size matters little to visitors: with four times the
  words of db-v40, pages opened just as fast. A search in the list of all words looks up what was typed
  in an index of the words, their meanings or their remarks (`word_lex`, `gloss_lex` and `note_lex`), and
  reads 0.4 to 1 MB the first time. Only a word in a script that is not read here, such as that of Urdu, is
  looked for in all that is written beside the words (3 MB), and so is one in a script of India that is found
  fewer than ten times.
- The finished site is 0.65 GB with 1.8 million words (version 49.1), and 100,000 words more add about 30 MB.
  More than two fifths of it are the word pages and the files with their words, nearly a quarter the database,
  and a seventh the pages of the meanings. There are 51,000 pages, so what all of them repeat adds up: 0.3 GB,
  if they named forty small scripts and style sheets each, held the rows of the “More” menu, kept their
  indentation and their quotes and had Svelte’s long names for components. What a word page needs is therefore
  one script and one style sheet (`vite.config.ts`), the menu gets its rows once the page runs
  (`SiteNav.svelte`), indentation and quotes are taken out (`src/lib/server/compact.ts`), and components have
  numbers (`svelte.config.js`).
  GitHub officially supports 1 GB for a Pages site. It published ours at 1.27 GB all the same, but it
  refuses sites over 10 GB and deployments that take longer than 10 minutes. The summary of each deployment
  says how large the site is, part by part, and warns from 900 MB on. If it gets too large, move the database
  (`static/db`) to a repository of its own under the same account. The pages of that one have a limit of their
  own and the same origin, so browsers can read the files from there as they do now.
- Text fields (`word`, `gloss`, `notes`) may contain hand-authored HTML and are rendered as such,
  matching the original site (trusted, curated content).
