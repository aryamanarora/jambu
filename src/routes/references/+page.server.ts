import { sourcesPage } from '$lib/server/sources';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => sourcesPage();
