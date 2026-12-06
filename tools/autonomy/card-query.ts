/**
 * The query a decision-card shot loads. The launch intro is the default opening
 * (#65), so without `intro=0` every panel would be the same title screen;
 * a query that sets `intro=` itself keeps it.
 */
export function cardQuery(query: string): string {
	const params = new URLSearchParams(query);
	if (!params.has('intro')) params.set('intro', '0');
	return params.toString();
}
