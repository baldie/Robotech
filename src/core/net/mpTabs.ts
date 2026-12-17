/**
 * The link a page in a room builds its city from (#1753): the room's world
 * seed pinned as `?cityseed=`, so the city, its dressing and the supplies
 * (#619, which follow a pinned seed) are the same in every window. A tracer
 * page with no room seed (no room heard within the wait, or no pipe at all)
 * passes the city it rolled for itself, pinned the same way (#1770). Null
 * (single player) leaves the link alone: a new city each visit.
 */
export function roomCitySearch(search: string, seed: number | null): string {
	if (seed === null) return search;
	const params = new URLSearchParams(search);
	params.set('cityseed', String(seed));
	return `?${params}`;
}
