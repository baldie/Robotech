/**
 * The query a decision-card shot loads. The launch intro is the default opening
 * (#65), so without `intro=0` every panel would be the same title screen;
 * a query that sets `intro=` itself keeps it. The biome card's black is off
 * the same way (`biomecard=off`, #2021).
 */
export function cardQuery(query: string): string {
	const params = new URLSearchParams(query);
	if (!params.has('intro')) params.set('intro', '0');
	// Nor the biome card's black (#2021), unless the query names it.
	if (!params.has('biomecard')) params.set('biomecard', 'off');
	return params.toString();
}
