import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';

// The list of all meanings now stands beside each of them.
export const prerender = true;

export function load() {
	throw redirect(308, `${base}/concepts`);
}
