/**
 * The multiplayer tracer's switch (#1556, `?mptabs=on`, Options > Experimental >
 * Multiplayer tracer: two tabs). A `sim` switch: while it is on, each page's
 * own run is a city visit with the waves off (spec section 10), so neither
 * player fights a private wave the other cannot see. The tracer itself
 * (core/net/mp, render/mp) loads only when this says on.
 */

// `sim`: it changes the run (a city visit, no waves) as well as adding the room.
export function pickMpTabs(search: string): boolean {
	return new URLSearchParams(search).get('mptabs')?.trim().toLowerCase() === 'on';
}

/** The link the page boots with: with the tracer on, a city visit with the waves off. */
export function mpTabsSearch(search: string): string {
	if (!pickMpTabs(search)) return search;
	const params = new URLSearchParams(search);
	params.set('biome', 'city');
	params.set('waves', 'off');
	return `?${params}`;
}

/**
 * The link a page in a room builds its city from (#1753): the room's world
 * seed pinned as `?cityseed=`, so the city, its dressing and the supplies
 * (#619, which follow a pinned seed) are the same in every window. With no
 * room seed (single player, or a room that answered none) the link is left
 * alone: a new city each visit.
 */
export function roomCitySearch(search: string, seed: number | null): string {
	if (seed === null) return search;
	const params = new URLSearchParams(search);
	params.set('cityseed', String(seed));
	return `?${params}`;
}
