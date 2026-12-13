/**
 * The roofed rooms standing on the city's roofs (#1096): each building's
 * headhouse, where the stair comes up and the lift stops at R (#409, #465).
 * At roof level, inside one, the pilot has a ceiling overhead, not the open
 * sky: the beacon will not plant there (core/beacon roofUnder). There are no
 * other roofed rooms up there: no ladders or canopies, and a roof's plant
 * (roofs.ts) is solid boxes the pilot walks round, not under.
 *
 * Engine-free: from the layout alone, as roofs.ts and the interiors place the
 * headhouse (stairFrame roofAccess).
 */
import type { CityLayout } from './layout';
import { HEADHOUSE, roofAccess } from './stairFrame';

/** A roofed room on a roof: its outer walls on plan, and from under its floor to its roof (m). */
export interface RoofRoom {
	readonly building: number;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	readonly y1: number;
	/** The roof it stands on (m): the top of the building's part under it. */
	readonly on: number;
}

/** Every headhouse in `layout`: from a storey under the roof it stands on (the stair's head) to its own roof. */
export function roofRooms(layout: CityLayout): RoofRoom[] {
	const out: RoofRoom[] = [];
	layout.buildings.forEach((b, building) => {
		const a = roofAccess(layout.seed, building, b);
		if (!a) return;
		const { x0, x1, z0, z1 } = a.house;
		out.push({ building, x0, x1, z0, z1, y0: a.y - HEADHOUSE, y1: a.y + HEADHOUSE, on: a.y });
	});
	return out;
}

/** Is the point (soles) inside one of `rooms`: within its walls on plan, between its floor and roof? */
export function inRoofRoom(
	rooms: readonly RoofRoom[],
	p: { readonly x: number; readonly y: number; readonly z: number }
): boolean {
	return rooms.some(
		(r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y >= r.y0 && p.y < r.y1
	);
}
