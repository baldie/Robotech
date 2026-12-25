/**
 * Scripted remote seats for measuring (#1808, `?mpghosts=N`): debug and test
 * only, a URL word and never in the menu. Boot-safe: the page reads only this.
 */

/** The most seats a room holds besides yours (spec section 10: 8 players). */
export const MAX_GHOSTS = 7;

/** How many scripted remote seats the link asks for: 0 unless it is a whole number, at most 7. */
// `view`: it only draws extra craft; the run is untouched.
export function pickMpGhosts(search: string): number {
	const raw = new URLSearchParams(search).get('mpghosts')?.trim() ?? '';
	if (!/^\d+$/.test(raw)) return 0;
	return Math.min(MAX_GHOSTS, Number(raw));
}

/** Whether the scripted seats stand parked beside you in your form (#2839, `?mpghostpark=on`), not flying round you. */
// `view`: it only places the extra craft; the run is untouched.
export function pickGhostPark(search: string): boolean {
	return new URLSearchParams(search).get('mpghostpark') === 'on';
}

/** Whether the first scripted seat is drawn as one whose page has stalled (#3049, `?mpghoststall=on`). */
// `view`: it only fades that extra craft; the run is untouched.
export function pickGhostStall(search: string): boolean {
	return new URLSearchParams(search).get('mpghoststall') === 'on';
}
