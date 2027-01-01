# Sound correspondences

`/correspondences` shows what became of an old sound, or of a few beside each other, in every
language. It asks three things, each with fields of its own in the strip at the top:

1. Which old words: their language, the sound or pattern, letters they have, their meaning, and
   properties such as the accent or the place of the sound (“Only where”).
2. Which languages: all, a branch, or single ones.
3. How to divide the answer: a column for each group of old words (“A column for”), and how
   outcomes are told apart (“What became of it”): by the sounds themselves, by place or manner of
   articulation, or by accent, tone or number of syllables of the whole word.

`SoundsView` (`src/lib/soundsView.svelte.ts`) keeps what is asked, for all parts of the page alike,
and everything asked is in the address. What is typed is read from the database after a short pause.
The page opens with the example kṣ, which its address does not name.

- **The table** (`SoundOutcomes.svelte`) has a line for each language with one bar in each column.
  The parts of a bar are as wide as their share, and narrow ones are put together as “+3”. A click on
  the name or the bar opens the words, a click on a part those with that outcome.
- **The map** (`SoundsMap.svelte`) colours the area of each language by its most frequent outcome, or,
  once an outcome is chosen above it, by the share that this one has. With several columns it shows
  one of them, which can be chosen. Languages with fewer than three such words are left out.
- **The words** (`SoundWords.svelte`) of a language, or of all (`detail=*`), stand where the table was,
  each beside its old word with the sound in question in both. The outcomes above them are filters.
  A click on the sounds shows how the two words were matched (`SoundRecord.svelte`). “Download as a
  table” gives all of them with their positions, groups, accents, sources and reading flags.

The fields for the old words use the conditions of the list of headwords (`src/lib/query.ts`), nested in
`entry` so that they cannot collide with the others. They apply to the old word that the alignment goes
back to, not to the descendant. An address can hold more of these conditions than the page has fields for,
such as a source or a tag; they are shown with a × that takes them away. The same goes for the
limits `totalMin`, `totalMax` (all words that Jambu has of a language) and `outcomeMin`, `outcomeMax`
(those that go back to such an old word). “Languages with at least …” sets `outcomeMin`. Addresses of the
earlier pages, `/correspondences/set` among them, lead to the same view.

Columns go by properties of the sound (the sound itself, with or without its neighbours, its shape,
place, manner, voicing and aspiration), of its syllable, or of the whole old word. What cannot be
read stays a group of its own. Weight patterns use H/L (heavy/light), quantity patterns S/L (short/long).

## Sequence matching

`src/lib/soundPattern.ts` accepts compact or spaced literals (`kt`, `k t`),
classes (`VCV`, `V C V`, `[retroflex]`), class conjunctions
(`[retroflex+stop]`), and word boundaries (`#kt`, `VCV#`). One parenthesized
span selects the aligned target: `V (k) V` requires k between vowels but counts
only the descendant sequence aligned to k. `V (kt) V` targets the consonant pair.
Without parentheses, the complete matched sequence is the target. `*` selects the
whole form. Class patterns can be split by actual sound sequence (“A column for:
Each sound”) without changing how descendant outcomes are grouped. In Sanskrit
patterns a plain h after a stop stands for the aspirated one: `kh` is `kʰ`, `k h` is not.

Under “All sounds” the page lists the sounds of the old language in the order of a
grammar, and under “Help” the classes; both can be clicked. `patternInWords` says
below the heading what was asked: “k between vowels” for `V (k) V`.

Matches are contiguous in the ancestor's nonempty alignment columns. All context
must match. Descendant insertions inside the target are part of its outcome;
insertions outside the target's edges are excluded, including those inside the
surrounding context. Whole-form selection includes edge insertions. Overlapping matches
are separate occurrences. Legacy detached modifiers remain a data limitation;
nonsegmental notation aligned to an ancestor sound produces the explicit `?`
outcome. Matching works on stored alignments, not a newly inferred segmentation.

## Features and interpretation

`src/lib/phonology.ts` computes descriptive prosody from alignment tokens. It
preserves positions when legacy columns split combining marks, and distinguishes
syllable count, nucleus quantity, conventional weight/closure, marked accent
position, and barytone/oxytone class. Unmarked forms are unknown. Svarita, multiple
marks, alternatives, ambiguous vowel sequences, and unreadable segments retain
flags. These are citation-form properties, not inferred inflectional accent paradigms.

OIA ai/au are single long nuclei, e/o are long, and syllabic liquids are nuclei.
Syllable division follows V.CV / VC.CV; metrical exceptions need review. No schwa
deletion is inferred from orthography. Segment identities preserve length,
nasalization, and consonantal diacritics such as ś while removing vowel accent.
Matched-syllable properties refer to the start of the aligned target.

Recognized normalized source conventions support mora readings for Liljegren's
Palula and Degener's Gilgit Shina. Mixed or unknown conventions keep the observed
mark without assigning a mora. Tone grouping keeps source conventions distinct;
unmarked data is not a toneless class. The help of the page links the references.

## Query and counts

`getSoundObservations` reads the site database. Variant parents are resolved by the data
aligner's accepted-ancestry rule. The search for old words applies before the alignments
are parsed; property filters reduce the retained cohort.

Only one cohort is cached, with shared ancestor/source objects and cancellation of
obsolete parsing. Display, evidence, facet, and outcome-group navigation reuse it.
Changing the pattern, the search for old words, or a property they must have loads
another cohort; choosing languages does not. Broad selections still require more time and memory.

`src/lib/soundStudy.ts` owns independent input/outcome grouping and matrix cells.
`src/lib/soundExplorer.ts` supplies property filters and counting:

- Matched sequences count individual spans.
- Forms count each stable form ID once per cell.
- Families within languages count each accepted ancestry root once per cell/language.

Each cell has its own denominator. A form or family with several distinct outcomes
splits its vote equally among them. Percentages sum to 100%; supporting counts can
overlap. Forms appearing in several input facets contribute to each relevant cell.

The bars and the words below them go by the same rows, so a number always opens as many
words as it says. The table shows eight columns and the list 120 words at first, each with
a button for more; the download always has all of them.

## Validation

Run the focused checks sequentially from their respective repositories:

```sh
# jambu
node --test tests/soundExplorer.test.mjs
node scripts/check_sound_explorer.mjs static/db k --study
npm run check
BASE_PATH=/jambu PRERENDER_LIMIT=2 PRERENDER_SMOKE=1 npm run build

# data, if changing the aligner
.venv/bin/python -m pytest -q tests/test_alignment_features.py
```

The read-only database check runs the query module of the site. It reconciles `k` with the
summaries in the database, compares the search for old words with the list of headwords, and
checks literal sequences, class conjunctions, language restriction, whole-form selection, and
empty searches. Pure tests cover Unicode, prosody, span boundaries/insertions, overlapping
matches, independent grouping, counting, the words for a pattern, and round trips of addresses.

In a browser, try every field, a click on a bar and on a part of it, the way back from the words
to the same place of the table, the map with and without a chosen outcome, and a narrow screen.
The smoke build does not follow links, so that it cannot pull in the whole dictionary.
