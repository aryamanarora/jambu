// What a reader changes: single laws, and the reasons for exceptions. The files stay as they are; the
// changes are kept beside them and applied each time the laws are read.

import { parseFile, writeLaw, type Family, type LawFile } from './laws.ts';
import type { Note } from './verdict.ts';

/** One law that somebody has changed, added or removed. */
export type LawChange = { id: string; text: string; after: string | null; odd: boolean; gone: boolean; date: string };
export type Saved = { laws: LawChange[]; notes: Record<string, Note> };
/** Where changes are kept. */
export type Keeper = {
	/** for the reader: 'in this browser only' */
	place: string;
	saved(): Promise<Saved>;
	saveLaw(id: string, change: LawChange | null): Promise<void>;
	saveNote(form: string, note: Note | null): Promise<void>;
};

/** The file with the changes that somebody has kept. */
export function patch(file: LawFile, changes: LawChange[], fam: Family): LawFile {
	const out = { ...file, laws: [...file.laws], odd: [...file.odd] };
	const later: LawChange[] = [];
	const one = (c: LawChange): boolean => {
		const list = c.odd ? out.odd : out.laws;
		const k = list.findIndex((l) => l.id === c.id);
		if (c.gone) { if (k >= 0) list.splice(k, 1); return true; }
		const read = parseFile((c.odd ? '%irregular\n' : '') + c.text, fam);
		const law = (c.odd ? read.odd : read.laws)[0];
		if (!law) return true;
		if (c.after === null) {
			if (k >= 0) list[k] = { ...law, stage: list[k].stage };
			else list.push({ ...law, stage: list[list.length - 1]?.stage ?? '' });
			return true;
		}
		const at = c.after ? list.findIndex((l) => l.id === c.after) : -1;
		if (c.after && at < 0) return false;
		const old = k >= 0 ? list.splice(k, 1)[0] : null;
		const to = c.after ? list.findIndex((l) => l.id === c.after) + 1 : 0;
		list.splice(to, 0, { ...law, stage: (c.after ? list[to - 1] : list[0])?.stage ?? old?.stage ?? '' });
		return true;
	};
	for (const c of changes) if (!one(c)) later.push(c);
	for (const c of later) if (!one(c)) one({ ...c, after: null });
	return out;
}

/** The changes as they would stand in the files of the data: laws, then rows of exceptions.csv. */
export function changesAsText(changes: LawChange[], notes: Record<string, Note>, original: LawFile): string {
	const known = new Set([...original.laws, ...original.odd].map((l) => l.id));
	const laws = changes.map((c) => {
		const what = c.gone ? 'removed' : (known.has(c.id) ? 'changed' : 'new') + (c.after === null ? '' : c.after ? `, after ${c.after}` : ', before all others');
		return `# ${what}${c.odd ? ', recurring exception' : ''} (${c.date})\n${c.text}\n`;
	});
	const cell = (s = '') => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
	const rows = Object.entries(notes).map(([form, n]) => [form, n.law, n.kind, n.note, n.by, n.date].map(cell).join(','));
	return [...laws, ...(rows.length ? [['Form_ID,Law,Kind,Note,By,Date', ...rows].join('\n') + '\n'] : [])].join('\n');
}

/** Keeps what a reader changes in the browser. */
export function inBrowser(name: string): Keeper {
	const key = 'jambu-laws-' + name;
	const read = (): Saved => {
		try {
			const x = JSON.parse(localStorage.getItem(key) ?? '{}');
			return { laws: x.laws ?? [], notes: x.notes ?? {} };
		} catch {
			return { laws: [], notes: {} };
		}
	};
	const write = (s: Saved) =>
		s.laws.length || Object.keys(s.notes).length ? localStorage.setItem(key, JSON.stringify(s)) : localStorage.removeItem(key);
	return {
		place: 'in this browser only',
		saved: async () => read(),
		async saveLaw(id: string, change: LawChange | null) {
			const s = read();
			write({ ...s, laws: [...s.laws.filter((c) => c.id !== id), ...(change ? [change] : [])] });
		},
		async saveNote(form: string, note: Note | null) {
			const s = read();
			delete s.notes[form];
			write({ ...s, notes: note ? { ...s.notes, [form]: note } : s.notes });
		}
	};
}
