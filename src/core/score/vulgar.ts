/**
 * The vulgarity filter for high-score names (#1589): run on the page, so the
 * player sees why a name is refused, and (Slice 3) again on the relay, the
 * real gate. It refuses; it never rewrites a name.
 *
 * A name is folded before it is read: accents off (`fück`), lower case,
 * leetspeak read as letters (`a$$`, `sh1t`), and spacing and punctuation
 * squeezed out (`f u c k`, `f.u.c.k`); repeated letters are read once too
 * (`fuuuck`). The words are core/score/vulgar.words (LDNOOBW, CC BY 4.0).
 */
import { ALONE, ANYWHERE } from './vulgar.words';

/**
 * A board name's length at most: the multiplayer name's (core/net/mp/names
 * `NAME_MAX`), kept here so the first load holds no multiplayer module (#1559).
 */
export const NAME_MAX = 16;

/** Why a name is refused: nothing typed, too long, or a vulgar word in it. */
export type NameRefusal = 'empty' | 'long' | 'vulgar';

/** What the page says for each refusal. */
export const REFUSAL_TEXT: Readonly<Record<NameRefusal, string>> = {
	empty: 'Type a name, or Skip',
	long: `${NAME_MAX} characters at most`,
	vulgar: 'That name is not allowed. Try another'
};

/** Leetspeak, as letters. `1` and `|` read as both `i` and `l`. */
const LEET: Readonly<Record<string, string>> = {
	'0': 'o',
	'3': 'e',
	'4': 'a',
	'5': 's',
	'7': 't',
	'8': 'b',
	'9': 'g',
	'@': 'a',
	$: 's',
	'!': 'i',
	'+': 't',
	'€': 'e',
	'(': 'c',
	'<': 'c'
};

const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');

/** The name's readings: each its words and the whole squeezed, as is and with repeats read once. */
function readings(raw: string): { words: string[]; squeezed: string }[] {
	const base = raw
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[0-9@$!+€(<]/g, (c) => LEET[c] ?? c);
	const out: { words: string[]; squeezed: string }[] = [];
	for (const one of ['i', 'l']) {
		const text = base.replace(/[1|]/g, one);
		const words = text.split(/[^a-z]+/).filter(Boolean);
		const squeezed = words.join('');
		out.push({ words, squeezed }, { words: words.map(collapse), squeezed: collapse(squeezed) });
	}
	return out;
}

/** Whether a vulgar word is in the name, however it is spelt or spaced. */
export function isVulgar(raw: string): boolean {
	const all = readings(raw);
	return all.some(
		({ words, squeezed }) =>
			ANYWHERE.some((w) => squeezed.includes(w) || squeezed.includes(collapse(w))) ||
			ALONE.some((w) => squeezed === w || words.includes(w))
	);
}

/** Why `raw` cannot go on the board, or null if it can. */
export function nameRefusal(raw: string): NameRefusal | null {
	const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
	if (name === '') return 'empty';
	if ([...name].length > NAME_MAX) return 'long';
	return isVulgar(name) ? 'vulgar' : null;
}
