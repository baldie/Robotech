// The biome card (#1756) is on for everyone since #2021: black with the
// place's name until the renderer has drawn everything once, then a fade. A
// check that screenshots or times the game wants the game's own frames, not
// that black, so it opens the page with the card's kill switch
// (`?biomecard=off`, core/biomeCard pickBiomeCard), unless its query names the
// card itself (the biome-card shot scenarios ask for `biomecard=on`).

/** `query` (no leading `?`) with `biomecard=off` added, unless it already says `biomecard=`. */
export function noCard(query: string): string {
	if (/(^|&)biomecard=/.test(query)) return query;
	return query ? `${query}&biomecard=off` : 'biomecard=off';
}
