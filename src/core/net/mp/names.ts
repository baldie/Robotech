/**
 * Name cleaning, basic (#1556, spec section 7.3): Unicode-normalised, control,
 * zero-width and direction-override characters out, whitespace collapsed, cut
 * to 16 characters, and "Pilot" for nothing. Names are only ever set as text.
 */
export const NAME_MAX = 16;
export const NO_NAME = 'Pilot';

export function cleanName(raw: unknown): string {
	if (typeof raw !== 'string') return NO_NAME;
	const clean = raw
		.normalize('NFKC')
		// Control and format characters: zero-width joiners, byte-order marks, direction overrides.
		.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (/\s/.test(c) ? ' ' : ''))
		.replace(/\s+/g, ' ')
		.trim();
	const cut = [...clean].slice(0, NAME_MAX).join('').trim();
	return cut === '' ? NO_NAME : cut;
}
