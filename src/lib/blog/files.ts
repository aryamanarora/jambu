/**
 * blog/files.ts — the files with the evidence of the posts.
 *
 * They stand in static/research/ of the repository, and the finished site leaves them out
 * (svelte.config.js): they would take 53 MB of the 1 GB that GitHub Pages serves. So the posts link
 * them on GitHub, which shows a table as a table and sends a picture or an archive as it is.
 */
const REPOSITORY = 'https://github.com/aryamanarora/jambu';

/** Where the file is that had an address such as /research/dardic-plains/map-points.csv on this site. */
export const researchFile = (address: string): string | null =>
	/^\/research\/./.test(address) ? `${REPOSITORY}/${/\.(gz|png|svg|zip)$/.test(address) ? 'raw' : 'blob'}/main/static${address}` : null;
