import { wordsPage } from '$lib/server/words';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => wordsPage();
