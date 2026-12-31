import { globalStats } from '$lib/server/db';
import type { PageServerLoad } from './$types';

// Prerendered (see +page.ts): the totals are baked in at build time, so the front page needs no
// database.
export const load: PageServerLoad = () => {
	return { stats: globalStats() };
};
