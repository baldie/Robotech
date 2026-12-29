import { matchesMedia } from './media';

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

export function isPhone(): boolean {
	return matchesMedia(PHONE_QUERY);
}

export function isLowPower(): boolean {
	return matchesMedia(LOW_POWER_QUERY);
}
