import { changeList } from '$lib/server/meanings';
import type { PageServerLoad } from './$types';

export const prerender = true;

/** how many changes a topic shows at first */
const FIRST = 9;

export const load: PageServerLoad = () => {
	const { topics, changes } = changeList();
	const byTopic = topics
		.map((name, topic) => ({ topic, name, changes: changes.filter((change) => change[3] === topic) }))
		.filter(({ changes }) => changes.length)
		.sort((a, b) => b.changes.length - a.changes.length)
		.map(({ topic, name, changes }) => ({ topic, name, count: changes.length, first: changes.slice(0, FIRST) }));
	return { topics: byTopic, count: changes.length };
};
