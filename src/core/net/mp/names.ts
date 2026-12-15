/**
 * Name cleaning, basic (#1556, spec section 7.3): Unicode-normalised, control,
 * zero-width and direction-override characters out, whitespace collapsed, cut
 * to 16 characters, and "Pilot" for nothing. Names are only ever set as text.
 */
export const NAME_MAX = 16;
export const NO_NAME = 'Pilot';

export function cleanName(raw: unknown): string {
	// Stub (#1556, test first).
	void raw;
	return '';
}
