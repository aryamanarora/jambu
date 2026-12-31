import { headwordsPage } from '$lib/server/headwords';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => headwordsPage();
