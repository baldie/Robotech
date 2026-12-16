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

/** Stub (#1753): the link a page in a room builds its city from. */
export function roomCitySearch(search: string, _seed: number | null): string {
	return search;
}
