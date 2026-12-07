/**
 * The one test for "this is a phone": a touch screen as the primary pointer,
 * with no hover. Flight input picks its touch controls by it, and the scene
 * uses it to keep the costly passes (full shadows, heat shimmer) off phones.
 */
export const PHONE_QUERY = '(hover: none) and (pointer: coarse)';

export function isPhone(): boolean {
	try {
		return globalThis.matchMedia?.(PHONE_QUERY).matches ?? false;
	} catch {
		return false;
	}
}
