/**
 * Two device tests, kept together so they are chosen on purpose:
 *
 * - `isPhone`: a touch screen as the primary pointer, with no hover. Flight
 *   input picks its touch controls by it.
 * - `isLowPower`: any coarse primary pointer. The performance budget (smaller
 *   shadows, no heat shimmer) uses it, and errs toward cheap: a touch device
 *   that also reports hover (an S-Pen phone, a TV browser) still gets it.
 */
export const PHONE_QUERY = '(hover: none) and (pointer: coarse)';
export const LOW_POWER_QUERY = '(pointer: coarse)';

function matches(query: string): boolean {
	try {
		// Its type spelt out: the tools' typecheck, which reads this through the model previews, has no DOM.
		const page = globalThis as { matchMedia?: (query: string) => { readonly matches: boolean } };
		return page.matchMedia?.(query).matches ?? false;
	} catch {
		return false;
	}
}

export function isPhone(): boolean {
	return matches(PHONE_QUERY);
}

export function isLowPower(): boolean {
	return matches(LOW_POWER_QUERY);
}
