/**
 * Name cleaning, word list, and duplicate numbering (#1556, #2217, spec section 7.3):
 * Unicode-normalised (NFKC), control, zero-width and direction-override characters
 * removed, whitespace collapsed, cut to 16 characters, listed whole words starred
 * out, and "Pilot" for nothing (or only listed words). Duplicates in a room get
 * numbered ("Rick", "Rick 2", "Rick 3") using a look-alike skeleton so Cyrillic
 * or Greek twins cannot spoof a taken name. Names are only ever set as text.
 */
import { WORD_LIST } from './wordList';

export const NAME_MAX = 16;
export const NO_NAME = 'Pilot';

/** Latin, Cyrillic and Greek look-alike twins folded to lowercase Latin. */
const HOMOGLYPHS: Readonly<Record<string, string>> = {
	// Cyrillic
	а: 'a',
	А: 'a',
	в: 'b',
	В: 'b',
	с: 'c',
	С: 'c',
	е: 'e',
	Е: 'e',
	н: 'h',
	Н: 'h',
	і: 'i',
	І: 'i',
	ї: 'i',
	Ї: 'i',
	ј: 'j',
	Ј: 'j',
	к: 'k',
	К: 'k',
	м: 'm',
	М: 'm',
	о: 'o',
	О: 'o',
	р: 'p',
	Р: 'p',
	ѕ: 's',
	Ѕ: 's',
	т: 't',
	Т: 't',
	х: 'x',
	Х: 'x',
	у: 'y',
	У: 'y',
	ӏ: 'l',
	Ӏ: 'l',
	// Greek
	α: 'a',
	Α: 'a',
	β: 'b',
	Β: 'b',
	ε: 'e',
	Ε: 'e',
	ζ: 'z',
	Ζ: 'z',
	η: 'n',
	Η: 'n',
	ι: 'i',
	Ι: 'i',
	κ: 'k',
	Κ: 'k',
	μ: 'm',
	Μ: 'm',
	ν: 'v',
	Ν: 'v',
	ο: 'o',
	Ο: 'o',
	ρ: 'p',
	Ρ: 'p',
	τ: 't',
	Τ: 't',
	υ: 'u',
	Υ: 'u',
	χ: 'x',
	Χ: 'x'
};

/** Common digit/symbol look-alikes folded when checking whole words against WORD_LIST. */
const LEET: Readonly<Record<string, string>> = {
	'0': 'o',
	'1': 'i',
	'3': 'e',
	'4': 'a',
	'5': 's',
	'7': 't',
	'@': 'a',
	$: 's',
	'!': 'i'
};

/** Look-alike skeleton for duplicate comparison: NFKC, Cyrillic/Greek twins folded, lowercased. */
export function nameSkeleton(name: string): string {
	let out = '';
	for (const ch of name.normalize('NFKC')) {
		out += HOMOGLYPHS[ch] ?? ch.toLowerCase();
	}
	return out.replace(/\s+/g, ' ').trim();
}

function foldWord(word: string): string {
	let out = '';
	for (const ch of word) {
		const mapped = HOMOGLYPHS[ch] ?? LEET[ch] ?? ch.toLowerCase();
		out += mapped;
	}
	return out;
}

/** Listed whole words starred out, after folding case and look-alikes (#2217): names and chat (#2239). */
export function starWords(text: string): string {
	return text.replace(/[\p{L}\p{N}@$!]+/gu, (word) =>
		WORD_LIST.has(foldWord(word)) ? '*'.repeat([...word].length) : word
	);
}

/**
 * The character rules names and chat share (#2217, #2239): NFKC, control and
 * format characters (zero-width joiners, byte-order marks, direction
 * overrides) removed, whitespace collapsed, cut to `max` characters.
 */
export function cleanText(raw: string, max: number): string {
	const clean = raw
		.normalize('NFKC')
		.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (/\s/.test(c) ? ' ' : ''))
		.replace(/\s+/g, ' ')
		.trim();
	return [...clean].slice(0, max).join('').trim();
}

export function cleanName(raw: unknown): string {
	if (typeof raw !== 'string') return NO_NAME;
	const cut = cleanText(raw, NAME_MAX);
	if (cut === '') return NO_NAME;
	const filtered = starWords(cut);
	return /^[\s*]*$/.test(filtered) ? NO_NAME : filtered;
}

/**
 * Assign a unique name within a room (#2217): cleans the raw name, compares
 * against `taken` by look-alike skeleton, and appends " 2", " 3", ... (reusing
 * the lowest freed number) while staying within NAME_MAX characters.
 */
export function assignName(raw: unknown, taken: readonly string[]): string {
	const base = cleanName(raw);
	const baseSkel = nameSkeleton(base);
	const takenSkels = new Set<string>();
	let matchedBase: string | null = null;
	for (const t of taken) {
		const skel = nameSkeleton(t);
		takenSkels.add(skel);
		if (skel === baseSkel && matchedBase === null) matchedBase = t;
	}
	if (!takenSkels.has(baseSkel)) return base;

	const displayBase = matchedBase ?? base;
	for (let n = 2; ; n++) {
		const suffix = ` ${n}`;
		const head = [...displayBase]
			.slice(0, NAME_MAX - suffix.length)
			.join('')
			.trimEnd();
		const candidate = `${head}${suffix}`;
		if (!takenSkels.has(nameSkeleton(candidate))) return candidate;
	}
}
