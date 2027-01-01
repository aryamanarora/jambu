import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

// render.ts imports $app/paths and others without an extension, so load it the way the site does.
const server = await createServer({
	configFile: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
	optimizeDeps: { noDiscovery: true },
	plugins: [{ name: 'paths', resolveId: (id) => (id === '$app/paths' ? '\0paths' : null), load: (id) => (id === '\0paths' ? "export const base = '';" : null) }]
});
after(() => server.close());
const { article, md, openingMeaning, referenceLabel } = await server.ssrLoadModule('/src/lib/render.ts');
const { remarksOn } = await server.ssrLoadModule('/src/lib/scholars.ts');
const label = (short, source) => referenceLabel({ id: 'id', short, source });

test('a source is named after its authors and year', () => {
	assert.equal(label('T1962—1966', 'Ralph Lilley Turner\\.\n*A Comparative Dictionary*\\.\nLondon, 1962–1966\\.'), 'Turner 1962');
	assert.equal(label('M2001', 'Makoto Minegishi and Ganesh Murmu\\.\n*Santali Basic Lexicon*\\.\nTokyo, 2001\\.'), 'Minegishi & Murmu 2001');
	assert.equal(label('LOL', 'G. C. Praharaja, A Lexicon of the Oriya Language. Cuttack, 1931–1940.'), 'Praharaja 1931');
});

test('the year is that of the work and not one in a remark below it', () => {
	assert.equal(label('ND', 'Ralph Lilley Turner\\.\n*Nepali Dictionary*\\.\nKegan Paul, London, 1931\\.\nRead from the reprint of 1980\\.'), 'Turner 1931');
	assert.equal(label('?', "Khageswar Mahapatra\\.\nGta' word list\\.\nUnpublished manuscript, no date; copied 2026-12-31\\."), 'Mahapatra');
});

test('a work without a known author goes by its abbreviation or its title', () => {
	assert.equal(label('CPD', 'A Critical Pāli Dictionary, begun by V. Trenckner. Copenhagen, 1924 ff.'), 'CPD');
	assert.equal(label('AO', 'Acta Orientalia. Leiden.'), 'AO');
	assert.equal(label('?', 'n\\.a\\.\nKhiyal songs\\.\n1886\\.'), 'Khiyal songs 1886');
	assert.equal(label('A2008', 'Gregory D\\. S\\. Anderson, editor\\.\n*The Munda Languages*\\.\nRoutledge, 2008\\.'), 'Anderson 2008');
});

test('an institution is not named after the last word of its name', () => {
	assert.equal(label('L2026', 'Living Tongues Institute for Endangered Languages\\.\nRemo living dictionary\\.\n2026\\.'), 'Living Tongues Institute 2026');
	assert.equal(label('O2023', 'Office of the Registrar General, India, Language Division\\.\nLinguistic survey of india\\.\n2023\\.'), 'Registrar General 2023');
	assert.equal(label('R2026', 'Rekhta Foundation\\.\nRekhta dictionary\\.\n2026\\.'), 'Rekhta Foundation 2026');
	assert.equal(label('A1995', 'M\\. S\\. Andronov and Bible Society of India\\.\nKoya numeral list\\.\n1995\\.'), 'Andronov & India 1995');
});

test('a model is named by its version', () => {
	assert.equal(label('Claude Opus 5.6', 'Claude Opus 5\\.6\\.\nOld forms proposed for Jambu\\.\nPart of the database, 2026\\.'), 'Claude Opus 5.6');
});

test('addresses in a citation show without the backslashes of LaTeX', () => {
	const link = (text) => md(text).match(/<a href="([^"]*)">([^<]*)<\/a>/).slice(1, 3);
	assert.deepEqual(link('URL: [https://a\\.org/x\\\\\\_1754](https://a.org/x\\_1754)\\.'), ['https://a.org/x_1754', 'https://a.org/x_1754']);
	assert.deepEqual(link('[http://b\\.net/s?c=d\\\\&amp;i=j](http://b.net/s?c=d\\&i=j)'), ['http://b.net/s?c=d&i=j', 'http://b.net/s?c=d&amp;i=j']);
	assert.deepEqual(link('Checked at https://c\\.org/d/259\\.html in 2026\\.'), ['https://c.org/d/259.html', 'https://c.org/d/259.html'], 'an address that is written out');
	assert.equal(md('List \\\\\\\\&amp; Francke, Leipzig, 1886\\.').trim(), '<p>List &amp; Francke, Leipzig, 1886.</p>');
});

test('a gloss that is a whole article is cut to its first meaning, and never at an apostrophe', () => {
	assert.equal(openingMeaning("m. 'horse' RV., 'stallion' ŚBr."), 'horse');
	assert.equal(openingMeaning('adj./n. ‘sweet’ PSD'), 'sweet');
	for (const whole of [
		"washing out one's own intestines; washing and purifying one's self generally",
		"'mother's house'",
		'yesterday (but cf. H. ‘tomorrow’)'
	]) assert.equal(openingMeaning(whole), whole);
});

test('no line of an article ends after the hyphen of a suffix', () => {
	const whole = (text) => `<span class="unbroken">${text}</span>`;
	assert.equal(article('with -<i>u</i> (-ā)', 'html'), `with ${whole('-<i>u</i>')} (${whole('-ā)')}`);
	assert.equal(article('<smallcaps>pád</smallcaps>-²]', 'html'), `<smallcaps>pád</smallcaps>${whole('-²')}]`);
	assert.equal(article('6. <b>*muḍḍha-</b>¹ (cf.', 'html'), `6. ${whole('<b>*muḍḍha-</b>¹')} (cf.`);
	assert.equal(article('cf. -ī < a', 'text'), `cf. ${whole('-ī')} &lt; a`);
	for (const other of ['ghara-, aka- n.', 'non-Aryan, 1930-1', 'a - b', '<a href="x (-y)">z</a>']) assert.equal(article(other, 'html'), other);
});

test('an article that only repeats the word, or a mark, is nothing that a scholar says about it', () => {
	const source = { id: 'CDIAL', short: 'Turner 1962' };
	const text = (content) => ({ position: 1, format: 'html', content, sources: [source] });
	const said = (texts, comparisons = []) => remarksOn({ id: '1', word: 'pā́da', texts }, comparisons).map(({ key, content }) => `${key} ${content}`);
	assert.deepEqual(said([text('<b>pā́da</b>-.'), text('14844 <b>pā́da-²</b>'), text('m. foot')]), ['said-1 m. foot']);
	assert.deepEqual(said([text('m. foot')], [{ id: 'a', evidence: 'both mean foot', reference: source }]), ['said-1 m. foot', 'said-2 both mean foot']);
	const noted = (notes) => remarksOn({ id: '1', word: 'pā́da', texts: [], notes }, []).map(({ content }) => content);
	assert.deepEqual([...noted('³'), ...noted('[+]'), ...noted('<sup>2</sup>'), ...noted('?'), ...noted('S. only')], ['?', 'S. only']);
});
