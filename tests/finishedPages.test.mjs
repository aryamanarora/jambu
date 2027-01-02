import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'svelte/compiler';
import { compact } from '../src/lib/server/compact.ts';

/** Is an empty text written into this expression as one of its outcomes? */
const canBeEmpty = (e) =>
	e.type === 'Literal'
		? e.value === ''
		: e.type === 'ConditionalExpression'
			? canBeEmpty(e.consequent) || canBeEmpty(e.alternate)
			: e.type === 'LogicalExpression' && canBeEmpty(e.right);

/** The places where texts stand side by side that can all be empty at once. */
function emptyTogether(source) {
	const found = [];
	(function visit(node) {
		if (!node || typeof node !== 'object') return;
		if (node.type === 'Fragment') {
			let run = [];
			for (const next of [...node.nodes, null]) {
				if (next?.type === 'ExpressionTag' || (next?.type === 'Text' && run.length && next !== node.nodes.at(-1))) run.push(next);
				else if (next?.type === 'Text' && next.data.trim()) run.push(next);
				else {
					if (run.length > 1 && run.every((part) => part.type === 'ExpressionTag' && canBeEmpty(part.expression)))
						found.push(source.slice(run[0].start, run.at(-1).end));
					run = [];
				}
			}
		}
		for (const [key, value] of Object.entries(node)) if (key !== 'metadata') visit(value);
	})(parse(source, { modern: true }).fragment);
	return found;
}

// Svelte finds its place in a finished page by the nodes that are there. Where a single text is empty it
// makes the node anew, but not for two in a row: it then throws the whole page away and draws it again.
test('no two texts side by side can both be empty', () => {
	assert.deepEqual(emptyTogether(`<p>{#each a as b, i (b)}{i ? ', ' : ''}{b.note ?? ''}<b>{b}</b>{/each}</p>`), [`{i ? ', ' : ''}{b.note ?? ''}`]);
	assert.deepEqual(emptyTogether(`<p>{i ? ', ' : ''} {b ?? ''}</p><p>{i ? ', ' : ''}{b}</p><p>and{i ? ', ' : ''}{b ?? ''}</p>`), []);
	const files = readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.svelte'));
	assert.ok(files.length > 100);
	for (const file of files) assert.deepEqual(emptyTogether(readFileSync(`src/${file}`, 'utf8')), [], file);
});

test('a finished page loses the quotes that it does not need, and its scripts stay as they are', () => {
	const page = (head, body) => `<html>\n<head>${head}\n</head>\n<body>${body}<script>\nstart("a");\n</script></body></html>`;
	assert.equal(
		compact(page('\n\t\t<link href="../a.css" rel="stylesheet">', '<!--[0--><a class="s1" href="../">Jambu</a><!--]-->')),
		page('\n<link href=../a.css rel=stylesheet>', '<![0><a class=s1 href=../>Jambu</a><!]>')
	);
	for (const body of [
		'<input value=""><p class="a b" title="1 &lt; 2">"c"="d"</p>',
		'<a href="?a=1">b="1"</a>',
		'<path d="M0"/>', // without the quotes the value would be M0/
		`<b title='say ="a"'>a</b>`,
		'<script>if (a <b && c ="d") e("f")</script>'
	])
		assert.equal(compact(page('', body)), page('', body));
});
