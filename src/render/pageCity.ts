/**
 * The city the page is in (#2265): the one every frame's city work reads (the
 * U.N. Spacy hangars' doors and lifts, the glass, the depots, the ruins, the
 * pilot's stage). A page reaches a city three ways, and each is its own:
 *
 * - `boot`: the page opened in it (`?biome=city`), built once at boot;
 * - `arrival`: the space run's arrival entered it (#215);
 * - `joined`: a multiplayer world's join built it (#2213), from the world's seed.
 *
 * Null in space. Plain data in, no engine: main.ts keeps the three and asks this.
 */
export interface PageCities<C> {
	readonly boot: C | null;
	readonly arrival: C | null;
	readonly joined: C | null;
	/**
	 * Whether the arrival's city is the page's now (#3192): it is while a run is
	 * arriving or plays on the city's rules, not after Restart pass has put the
	 * page back in space with the (hidden) city still held for the next arrival.
	 * Omitted: yes.
	 */
	readonly arrived?: boolean;
}

/**
 * The city the page draws and plays in now, or null in space. A joined world's
 * first: its run plays there, whatever city the page booted in (#2265: it was
 * left out, so no U.N. Spacy site in a world had its lift, only the hole).
 */
export function pageCity<C>(c: PageCities<C>): C | null {
	return c.joined ?? (c.arrived === false ? null : c.arrival) ?? c.boot;
}

/**
 * The query a multiplayer world's city is built from (#2213): the page's own,
 * in the city, no waves, on the world's seed when it names one.
 */
export function joinSearch(search: string, seed: number | null): string {
	const params = new URLSearchParams(search);
	params.set('biome', 'city');
	params.set('waves', 'off');
	if (seed !== null) params.set('cityseed', String(seed));
	return `?${params.toString()}`;
}
