import { textList } from '$lib/server/db';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => textList();
