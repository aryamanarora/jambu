import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';

// The table of old sounds and what became of them has given way to the sound laws, which can be run.
export const prerender = true;
export const entries = () => [{ path: '' }, { path: 'set' }];

export function load() {
	throw redirect(308, `${base}/laws`);
}
