/**
 * Every building's street doors, seen from the Veritech (#923). David,
 * 2026-12-11: "Right now, when you are in the Veritech, we do not show the
 * doors on the buildings. This makes it difficult to know exactly where to get
 * out so that you're closest to the door." And: "I don't want them to get a
 * highlight. Just a regular door is fine."
 *
 * So each street door the interior plan cuts (core/city/interior
 * streetDoorsOf) stands shut in its doorway at any distance: the same two
 * leaves, in the same place, with the same face, as the shutter a pilot on foot
 * meets there (#420, #529, leafQuads). No marker, no outline, no glow: hazed
 * with the city like any other building detail. Where the on-foot shutter is
 * drawn, it takes over the doorway (and opens), and the far door steps aside;
 * a fallen building's doors go with it.
 *
 * Engine-free: which doors, worked out a slice at a time nearest first, so the
 * city's load never stalls on planning seven hundred ground floors, and which
 * of their triangles to draw.
 */
import type { CityLayout, Rect } from './layout';
import { streetDoorsOf, walkDoor, type StreetDoor } from './interior';
import { shutterKey } from './shutters';

/**
 * Milliseconds a frame planning doors may take, until every building's are in:
 * about 0.2 ms a building on a desktop, so the city's ~700 take a second or
 * two from arrival, nearest first. A slice always runs while any wait.
 */
export const FAR_DOORS = {
	sliceMs: 2,
	sliceMsLowPower: 1.5,
	/** Two leaves, a quad each: as the near shutters (SHUTTERS.triangles). */
	triangles: 4
} as const;

/** A street door of a building, to draw from afar. */
export interface FarDoor {
	/** shutterKey(door): the near shutter in the same doorway has the same one. */
	readonly key: string;
	/** The building it opens into. */
	readonly id: number;
	readonly door: StreetDoor;
}

export interface FarDoorPlan {
	/**
	 * Plans buildings' doors, nearest (x, z) first, until `budgetMs` is spent
	 * (by `now`); at least one building runs while any wait. Returns the doors
	 * found this call, in the order planned.
	 */
	step(x: number, z: number, budgetMs: number, now?: () => number): FarDoor[];
	/** Buildings still to plan. */
	readonly pending: number;
}

/** Metres on plan from (x, z) to a lot: 0 on it. */
function toLot(l: Rect, x: number, z: number): number {
	return Math.hypot(Math.max(l.x0 - x, 0, x - l.x1), Math.max(l.z0 - z, 0, z - l.z1));
}

/** Every building's street doors, planned a slice at a time (`doorsOf` for a test). */
export function createFarDoorPlan(
	layout: CityLayout,
	doorsOf: (layout: CityLayout, id: number) => readonly StreetDoor[] = streetDoorsOf
): FarDoorPlan {
	let waiting = layout.buildings.map((_, id) => id);
	return {
		get pending() {
			return waiting.length;
		},
		// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is built per frame
		step(x, z, budgetMs, now = () => performance.now()) {
			const out: FarDoor[] = [];
			if (!waiting.length) return out;
			const t0 = now();
			const away = (id: number) => toLot(layout.buildings[id]!.lot, x, z);
			waiting = waiting
				.map((id) => ({ id, d: away(id) }))
				.sort((p, q) => p.d - q.d)
				.map((w) => w.id);
			let i = 0;
			do {
				const id = waiting[i++]!;
				for (const door of doorsOf(layout, id))
					if (walkDoor(door)) out.push({ key: shutterKey(door), id, door });
			} while (i < waiting.length && now() - t0 < budgetMs);
			waiting = waiting.slice(i);
			return out;
		}
	};
}

/**
 * The far doors' index buffer: door `i` is quads 2i and 2i + 1 (vertices
 * 8i..8i+7), drawn unless `hidden` says so; a hidden door's triangles are
 * degenerate, so the buffer's length never changes.
 */
export function farDoorIndices(
	doors: readonly FarDoor[],
	hidden: (door: FarDoor) => boolean
): Uint32Array {
	const out = new Uint32Array(doors.length * 12);
	doors.forEach((d, i) => {
		if (hidden(d)) return;
		for (let q = 0; q < 2; q++) {
			const v = i * 8 + q * 4;
			out.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 12 + q * 6);
		}
	});
	return out;
}
