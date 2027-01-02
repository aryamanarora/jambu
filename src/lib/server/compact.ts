/** The quotes around a value that has neither a space nor one of " ' = < > ` in it. */
const QUOTES = /(\s[^\s"'=<>/]+=)(?:"([^\s"'=<>`]+)"|"[^"]*"|'[^']*')(?!\/)/g;

/**
 * Takes out of a finished page what no browser needs: the indentation of its head and of its last script,
 * which starts SvelteKit, two thirds of the comments by which Svelte finds its place when it takes the page
 * over, and most quotes. <!--[--> and <![> are the same comment. Together some 50 MB in 51,000 pages.
 */
export function compact(html: string): string {
	const body = html.indexOf('<body');
	const last = html.lastIndexOf('<script>');
	if (body < 0 || last < body) return html;
	const flat = (part: string) => part.replace(/\n\s+/g, '\n');
	const comments = html.slice(body, last).replace(/<!--(\[(?:-?\d+|!)?|\]|)-->/g, '<!$1>');
	return (flat(html.slice(0, body)) + comments + flat(html.slice(last))).replace(/<script[^]*?<\/script>|<[a-z][^<>]*>/g, (tag) =>
		tag.startsWith('<script') ? tag : tag.replace(QUOTES, (attribute, name, value) => (value ? name + value : attribute))
	);
}
