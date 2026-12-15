/**
 * The multiplayer tracer's switch (#1556, `?mptabs=on`, Options > Experimental >
 * Multiplayer tracer: two tabs). A `sim` switch: while it is on, each page's
 * own run is a city visit with the waves off (spec section 10), so neither
 * player fights a private wave the other cannot see. The tracer itself
 * (core/net/mp, render/mp) loads only when this says on.
 */

// `sim`: it changes the run (a city visit, no waves) as well as adding the room.
export function pickMpTabs(search: string): boolean {
	// Stub (#1556, test first).
	void search;
	return false;
}

/** The link the page boots with: with the tracer on, a city visit with the waves off. */
export function mpTabsSearch(search: string): string {
	// Stub (#1556, test first).
	void search;
	return '';
}
