/** Row shapes mirroring the SQLite schema (see neojambu/src/neojambu/models.py). */

export interface Language {
	id: string;
	name: string;
	language: string;
	dialect: string;
	glottocode: string;
	long: number;
	lat: number;
	clade: string;
	color: string;
	lemma_count: number;
	entry_count: number;
	order: number;
	map_marker: string;
}

// Same shape as Language (name, language, dialect, glottocode, long, lat, clade, color,
// lemma_count, order, map_marker) plus the dialect linking fields (token, language_id, entry_count).
export interface Dialect {
	token: string;
	language_id: string;
	id: string;
	name: string;
	language: string | null;
	dialect: string | null;
	glottocode: string;
	long: number | null;
	lat: number | null;
	clade: string | null;
	color: string | null;
	location: string | null;
	quality: string | null;
	lemma_count: number;
	order: number | null;
	map_marker: string | null;
	entry_count: number;
}

/** Compact dialect row embedded in the language index for search and navigation. */
export type DialectIndexRow = Pick<
	Dialect,
	| 'token'
	| 'id'
	| 'name'
	| 'language_id'
	| 'location'
	| 'quality'
	| 'lemma_count'
	| 'lat'
	| 'long'
	| 'color'
>;

export interface Reference {
	id: string;
	short: string | null;
	source: string | null;
	progress: string | null;
	provenance: string | null;
	editor: string | null;
	ocr: boolean | number;
	etymology_provenance?: 'source' | 'source-mapped' | 'jambu' | 'mixed' | 'none' | null;
	lemma_count: number;
	unetymologised_count: number;
	locator?: string; // page, entry, or other source-local locator for this lemma's citation
}

export interface Lemma {
	id: string;
	word: string;
	gloss: string;
	native: string;
	phonemic: string;
	notes: string;
	tags: string; // structured source, grammar, era, and dialect tokens; space-separated
	clades: string;
	cognateset: string;
	order: number;
	language_id: string;
	origin_lemma_id: string | null;
	etymology?: string; // free-text etymological header (the CDIAL entry HTML); entries only
	text_blocks?: EntryTextBlock[]; // ordered, typed, independently attributed source prose
	relation?: string | null; // '' for etyma, 'reflex' | 'variant' | 'borrowed' for children
	variant_of?: string | null; // a reflex-variant points at its main reflex (null ⇒ head variant)
	variants?: Lemma[]; // hydrated: same-form alternates of a main reflex (entry page)
	redirect_to?: string | null; // a CDIAL "Add. N" stub redirects to entry N (not listed)
	borrowed_from?: string | null; // a borrowed sub-reflex points at the reflex it was borrowed from
	built?: number; // 1 for a compound or a derived word, which is linked to the words that it is built from
	sub_count?: number; // hydrated: # of borrowed sub-reflexes hanging off this reflex
	reflex_sub_count?: number; // hydrated: # of daughter reflexes hanging off this reflex (it is itself an etymon)
	// per-entry aggregates (materialised columns; populated on headwords)
	reflex_count?: number;
	lang_count?: number;
	derived_count?: number; // # of derived-term etyma built on this headword (entries view)
	concept_match?: number; // # of this entry's reflexes matching the active concept (concepts view)
	secondary?: number; // 1 when shown under an etymon it reaches by an alternate (derivation) edge
	variant_forms?: string | null; // same-language variant word forms, \x1f-separated (entries view)
	ocr_variant_forms?: string | null; // OCR-derived subset of variant_forms, same separator
	ancestry?: AncestorRef[][]; // parsed accepted etymology, nearest ancestors first (entries view)
	comparisons?: CrossFamilyComparison[]; // source-attributed cross-family links (entries view)
	// hydrated relations (optional)
	language?: Language;
	origin_lemma?: LinkedLemma | null;
	references?: Reference[];
	ocr?: boolean | number; // reference-backed query flag for projections without hydrated references
	dates?: TextDates; // hydrated: the texts that its dictionaries cite it from
}

/** When a text was written: the years between which it was, as far as that is known. Years before
 *  the common era are negative, and there is no year 0. */
export interface TextYears {
	from: number | null; // null if the text has no date
	to: number | null;
	circa: number;
}
/** A text that dictionaries cite words from. */
export interface CitedText extends TextYears {
	id: string;
	title: string;
	author: string;
}
/** The texts that a word is cited from, and the years between which it is first cited. */
export interface TextDates {
	from: number | null; // null if none of the texts has a date
	to: number | null;
	texts: CitedText[]; // the earliest first, those without a date last
}

/** What lists show of a word that another one comes from. */
export type LinkedLemma = Pick<
	Lemma,
	'id' | 'word' | 'gloss' | 'language_id' | 'language' | 'relation' | 'reflex_count' | 'lang_count' | 'ocr'
>;

/** One parsed ancestor in the accepted etymology graph. */
export interface AncestorRef {
	id: string;
	word: string;
	lang?: string | null;
	kind: 'entry' | 'reflex';
	ocr: boolean;
}

export interface EntryTextBlock {
	position: number;
	kind: string;
	format: 'html' | 'markdown' | 'text';
	content: string;
	source_id: string | null;
	source_label: string | null;
	source_citation: string | null;
	source_progress: string | null;
	source_provenance: string | null;
	source_editor: string | null;
	source_ocr: boolean | number | null;
	source_lemma_count: number | null;
	source_unetymologised_count: number | null;
	locator: string | null;
}

/** A source-attributed comparison between dictionary articles in different language families. */
export interface CrossFamilyComparison {
	id: string;
	entry_id: string; // article in which the claim is printed
	compared_entry_id: string;
	other_id: string; // endpoint opposite the entry currently being viewed
	other_word: string;
	other_gloss: string;
	other_language_id: string | null;
	other_language: string | null;
	relation: 'loan' | 'influence' | 'related';
	direction: 'entry-from-compared' | 'compared-from-entry' | 'undetermined';
	confidence: 'high' | 'medium' | 'low';
	evidence: string;
	reference: Reference;
}

/** Query params shared by the list views, mirroring the old URL keys (search.py). */
export interface ListParams {
	lang?: string;
	word?: string;
	form?: string; // column-level form/headword filter; `word` is the all-visible-columns search
	relaxed?: boolean; // compatibility-fold Unicode and ignore diacritics in text searches
	gloss?: string;
	etymology?: string;
	notes?: string;
	source?: string;
	origin_lang?: string;
	origin?: string;
	etymon_lang?: string; // filter reflexes by the language of their origin (etymon/source)
	etymon_langs?: string; // comma-separated exact origin-language ids (grouped donut slice)
	source_ids?: string; // comma-separated exact reference ids (grouped donut slice)
	unetymologised?: boolean; // forms with no linked etymon (unetymologised donut slice)
	dialect?: string; // exact dialect tag, used by the per-language lexicon picker
	clade?: string;
	tags?: string; // space-separated tags; a row must carry ALL of them
	rootsOnly?: boolean; // entries with no ancestor (not derived from any other etymon)
	sectionsOnly?: boolean; // CDIAL promoted section-forms (ids like 3643-2)
	loanSourcesOnly?: boolean; // reflexes that are the source of borrowings into other languages
	crossFamilyOnly?: boolean; // entries participating in at least one cross-family comparison
	earliestOnly?: boolean; // of the words of a cited text, those that no earlier text is cited for
	sort?: string; // "asc-<col>" | "desc-<col>"
	page?: number;
}

export const PAGE_SIZE = 50;

/** Minimum characters before a substring lemma filter activates (1 = any non-empty input). */
export const MIN_SEARCH_CHARS = 1;

/** A cognate-set group on the entry page: [groupKey, [ [language, reflexes[]], ... ] ]. */
export type CognateGroup = [string | null, Array<[Language, Lemma[]]>];

/** A Leaflet marker built from a language row. */
export interface MapMarker {
	lat: number;
	long: number;
	svg: string; // inline SVG string (languages.map_marker)
	tooltip?: string;
	label?: string; // plain accessible name for keyboard and screen-reader navigation
	popupHtml?: string;
	onClick?: () => void;
	// pointer moved onto / off the point; the hovered element is handed over so the caller can
	// anchor its own popover (Tooltip.svelte) to it in place of the Leaflet `tooltip`
	onHover?: (el: Element) => void;
	onLeave?: () => void;
	color?: string; // when set, drawn as a filled circle in this colour instead of the SVG icon
	radius?: number;
	size?: number; // px the SVG icon is drawn at (default 16, or 14 when raised to the foreground)
	dim?: boolean; // draw faded (e.g. languages with no reflex at the selected position)
	ring?: boolean; // draw a bold outline (e.g. the selected point on the isogloss map)
	foreground?: boolean; // keep this marker above surrounding context points
	tooltipOpen?: boolean; // show this marker's tooltip without waiting to be hovered
	focus?: boolean; // the frame follows these points: when any are present the map fits them alone
}

// ---- concepts (Concepticon) -----------------------------------------------

export interface ConceptBarSeg {
	etymon: string;
	n: number; // number of forms of this etymon expressing the concept (segment size)
}

export type ConceptReflexFamily = 'Indo-Iranian' | 'Dravidian' | 'Other';

export interface ConceptBarGroup {
	family: ConceptReflexFamily;
	bars: ConceptBarSeg[];
	rest: number;
	unetym_count: number;
}

export interface ConceptRow {
	id: number;
	name: string;
	category: string;
	etyma_count: number;
	unetym_count: number;
	lang_count: number;
	form_count: number;
	bars?: ConceptBarSeg[]; // top etyma for the stacked bar (index page)
	rest?: number; // forms from etyma beyond the shown segments
	reflex_family_bars?: ConceptBarGroup[]; // same distribution, grouped by reflex language family
}

/** A point a form is plotted at: a located dialect it is tagged with, else its language. */
export interface AttestationPlace {
	key: string; // dialect token, or `language:<name>`
	name: string; // "Marathi: Konkani", or just "Marathi" for the language fallback
	lat: number;
	long: number;
}

export interface ConceptAttestation {
	form_id: string;
	word: string;
	gloss: string;
	language_id: string | null;
	language: string | null;
	clade: string | null;
	color: string | null;
	lat: number | null;
	long: number | null;
	places: AttestationPlace[];
	ocr?: boolean | number;
	historical?: boolean; // a historical/reconstructed language rather than a living one
	best_guess?: {
		etymon: string;
		similarity: number; // normalized 0–1 phonological similarity
		matched_word: string;
	};
}

export interface ConceptEtymon {
	etymon: string;
	word: string; // headword of the immediate entry (falls back to the id)
	gloss: string;
	source: string; // the dictionary it comes from (CDIAL, DEDR, …)
	language: string | null; // the language the etymon itself is reconstructed/attested in
	clade: string | null;
	languages: string[];
	forms: ConceptAttestation[];
	ocr?: boolean | number;
}

export interface ConceptDetail {
	concept: ConceptRow;
	etyma: ConceptEtymon[];
	unetym: ConceptAttestation[];
}

/** Headline corpus totals shown on the homepage (built by `globalStats()` at prerender time). */
export interface GlobalStats {
	entries: number;
	forms: number;
	languages: number;
	dialects: number;
}

/** One dot of the map on the front page. Family and language are indices into `Coverage`. */
export type CoveragePlace = [
	long: number,
	lat: number,
	family: number,
	words: number,
	language: number,
	...dialect: string[] // name and id, if it is a dialect
];

/** What the map on the front page shows (/coverage.json). */
export interface Coverage {
	families: { name: string; languages: number; words: number }[];
	languages: [id: string, name: string][];
	places: CoveragePlace[];
}

/** A language in the list of them all. */
export type LanguageListRow = [
	id: string,
	name: string,
	clade: string,
	long: number | null,
	lat: number | null,
	words: number,
	/** 0 spoken today, 1 old and known from texts, 2 reconstructed */
	time: 0 | 1 | 2,
	dialects: number
];

/** A text in the list of them all. */
export type TextListRow = [
	id: string,
	title: string,
	author: string,
	/** index in `TextList.languages` */
	language: number,
	kind: string,
	from: number | null,
	to: number | null,
	circa: number,
	words: number
];
export interface TextList {
	/** how many different words are cited from them all */
	words: number;
	languages: string[];
	/** in the order of their dates, those without one last */
	texts: TextListRow[];
}

/** What the page of a text says about it. */
export interface TextPage extends CitedText {
	kind: string;
	note: string;
	language: { id: string; name: string } | null;
	/** how many words are cited from it, and how many of them from no earlier text */
	words: number;
	firsts: number;
	/** the works that its date comes from, with the place in each */
	datedBy: { reference: Reference | null; id: string; pages: string }[];
	/** the words by language and by the dictionaries that they are from, the most first */
	languages: { id: string; name: string; words: number }[];
	sources: { reference: Reference; words: number }[];
	/** the texts before and after it, itself among them */
	near: (CitedText & { language: string; words: number })[];
}
