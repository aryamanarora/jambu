// The classes a law can name. Every family has these; a family may add its own.
import { Inventory } from './segments.ts';
import { Family } from './laws.ts';

export function family(inv: Inventory, extra: [string, string, string][] = []): Family {
	const fam = new Family(inv);
	const by = (name: string, about: string, is: (id: number) => boolean) => {
		fam.classes.set(name, { t: 'set', src: name, mask: new Int8Array(4096), is });
		fam.about.push({ name, about, def: '' });
	};
	const F = inv.feats;
	by('V', 'any vowel', (i) => F[i].v);
	by('C', 'any consonant', (i) => !F[i].v && F[i].kind !== 'other');
	by('T', 'stops: k g c j ṭ ḍ t d p b, aspirated or not', (i) => F[i].kind === 'stop');
	by('N', 'nasals: ŋ ñ ṇ n m ṁ', (i) => F[i].kind === 'nasal');
	by('S', 'sibilants: ś ṣ s', (i) => F[i].kind === 'sibilant');
	by('R', 'r, l, y, v and the nasals', (i) => F[i].kind === 'liquid' || F[i].kind === 'glide' || F[i].kind === 'nasal');
	by('L', 'liquids: r l ḷ', (i) => F[i].kind === 'liquid');
	by('G', 'glides: y v', (i) => F[i].kind === 'glide');
	fam.classes.set('Stop', fam.classes.get('T')!);
	fam.classes.set('Nasal', fam.classes.get('N')!);
	fam.classes.set('Sib', fam.classes.get('S')!);
	fam.classes.set('Son', fam.classes.get('R')!);
	by('Long', 'long vowels', (i) => F[i].v && F[i].long);
	by('Short', 'short vowels', (i) => F[i].v && !F[i].long);
	for (const [n, def, about] of extra) fam.define(n, def, about);
	return fam;
}
