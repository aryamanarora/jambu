import { allEntryIds, allLanguageIds, allReferenceIds, allTextIds } from '$lib/server/db';
import { meaningIds } from '$lib/server/meanings';
import { base } from '$app/paths';
import { publishedPosts } from '$lib/blog';

// Prerendered sitemap covering the citable canonical pages (entries, meanings, languages, texts, references)
// plus the top-level list pages. Set SITE_URL in CI to your deployed origin.
export const prerender = true;

const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, '');

export function GET() {
	const urls: string[] = [
		'/',
		'/entries',
		'/reflexes',
		'/concepts',
		'/changes',
		'/languages',
		'/texts',
		'/references',
		'/blogs',
		'/laws',
		'/correspondences',
		'/isoglosses',
		'/transcription',
		'/about',
		...publishedPosts().map((post) => `/blogs/${post.slug}`),
		...allEntryIds().map((e) => `/entries/${e.entry}`),
		...meaningIds().map((id) => `/concepts/${id}`),
		...allLanguageIds().map((l) => `/languages/${l.lang1}`),
		...allTextIds().map((t) => `/texts/${t.text}`),
		...allReferenceIds().map((r) => `/references/${r.ref}`)
	];

	const body =
		`<?xml version="1.0" encoding="UTF-8"?>\n` +
		`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
		urls
			.map((u) => `  <loc>${SITE_URL}${base}${u}</loc>`)
			.map((loc) => `  <url>\n  ${loc}\n  </url>`)
			.join('\n') +
		`\n</urlset>\n`;

	return new Response(body, {
		headers: { 'Content-Type': 'application/xml' }
	});
}
