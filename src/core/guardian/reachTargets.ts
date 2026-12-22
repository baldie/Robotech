/**
 * What a Battloid can reach in for (#701, ./reach), and where its hand goes:
 *
 * - **A building's protoculture** (#361): on a floor low enough to reach
 *   (the street to the third floor's sill), the hand goes in through the
 *   facade at the point of that floor's outline nearest the machine: a
 *   window, or on the ground floor a street door if one is that near. The
 *   floors are the building's own once its pickups are placed (on foot,
 *   core/onfoot/protoculture), else the radar's guess from the roll alone
 *   (city/protoculture pickupFloors, #415): the same floors unless a floor had
 *   no clear spot. The Battloid feels about the floor for it; where on the
 *   floor it lies does not matter from the street.
 * - **Protoculture thrown out onto a fallen building's rubble** (#531): the
 *   hand goes to it on the pile, the doll's middle (#2272).
 * - **Minmei's tape** (#450) is core/run's, through the record store's door.
 * - **A window doll** (#1483, city/windowDolls): the hand goes through its
 *   own pane, which the fist breaks on the way in, to the doll (#2272).
 *
 * Not a building that has fallen: its pickups are on the rubble or buried.
 * Engine-free.
 */
import { interiorFor, type StreetDoor, type XZ } from '../city/interior';
import type { CityLayout } from '../city/layout';
import {
	PICKUP_HOVER,
	PICKUP_KINDS,
	pickupFloors,
	protocultureCounts,
	type Pickup
} from '../city/protoculture';
import type { WindowDoll } from '../city/windowDolls';
import type { Vec3 } from '../math';
import { rubbleNear } from '../onfoot/pickupReach';
import type { DollOpen } from '../onfoot/protoculture';
import { REACH_AT, type ReachTarget } from './reach';

/** The protoculture a finder reads (core/onfoot/protoculture). */
/**
 * Where the dolls lie, taken or not (#2425): which are still to take is the
 * run's word, handed to the finder as `open` (core/run `dollShown`).
 */
export interface ReachSource {
	/** A building's pickups if placed already, else null. */
	placed(building: number): readonly Pickup[] | null;
	/** The window dolls (#1483); absent: none. */
	windows?(): readonly WindowDoll[];
}

/** A doll's middle, where the hand closes on it (#2272): over its spot, half its height over its hover. */
export const dollMiddle = (p: Pickup): Vec3 => ({
	x: p.x,
	y: p.y + PICKUP_HOVER + PICKUP_KINDS[p.kind].height / 2,
	z: p.z
});

/**
 * What a Battloid reaches in for to take window doll `d` (#1483): the doll
 * itself, through its pane: the doll's middle (#2272: aimed at the pane's
 * middle, it passed well over the doll, by the sill).
 */
export function windowTarget(d: WindowDoll): ReachTarget {
	return {
		id: d.id,
		kind: 'protoculture',
		through: 'window',
		hand: dollMiddle(d),
		building: d.building,
		window: d.window
	};
}

/** The point of a closed outline nearest (x, z), on plan. */
export function nearestOnOutline(outline: readonly XZ[], x: number, z: number): XZ | null {
	let best: XZ | null = null;
	let bestD = Infinity;
	for (let i = 0; i < outline.length; i++) {
		const a = outline[i]!;
		const b = outline[(i + 1) % outline.length]!;
		const ex = b[0] - a[0];
		const ez = b[1] - a[1];
		const len2 = ex * ex + ez * ez;
		const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / len2)) : 0;
		const p: XZ = [a[0] + ex * t, a[1] + ez * t];
		const d = Math.hypot(p[0] - x, p[1] - z);
		if (d < bestD) {
			bestD = d;
			best = p;
		}
	}
	return best;
}

/** `at` moved `by` metres on plan away from `from`: in past the facade. */
function inward(at: XZ, from: Vec3, by: number): XZ {
	const dx = at[0] - from.x;
	const dz = at[1] - from.z;
	const d = Math.hypot(dx, dz);
	if (d < 1e-6) return at;
	return [at[0] + (dx / d) * by, at[1] + (dz / d) * by];
}

/** A doorway's middle on the facade. */
const doorMiddle = (d: StreetDoor): XZ => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];

interface Held {
	/** The floors guessed to hold one (the radar's guess). */
	readonly guess: readonly number[];
	readonly doors: readonly StreetDoor[];
	/** Every floor's top and outline. */
	readonly floors: readonly { readonly y: number; readonly outline: readonly XZ[] }[];
}

/**
 * What a machine at `from` could reach in for within `radius` m on plan, of
 * the dolls `open` says are still to take (#2425), `rubble` those the run's
 * falls threw out (`Run.ruins`).
 */
export type ReachFinder = (
	from: Vec3,
	radius: number,
	open: DollOpen,
	rubble?: readonly Pickup[]
) => ReachTarget[];

const lotDistance = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/**
 * The finder for a city: `(at, radius)` lists what a machine at `at` could
 * reach in for within `radius` m on plan (./reach's offer picks among them).
 * A building's inside is worked out once, the first time one with
 * protoculture comes within reach (a few ms), and kept.
 */
export function createReachFinder(
	layout: CityLayout,
	source: () => ReachSource | null,
	fallen: (building: number) => boolean = () => false,
	at = REACH_AT
): ReachFinder {
	const held = new Map<number, Held>();
	const counts = protocultureCounts(layout);
	const holdersOf = () => [...counts.keys()];
	let holders: number[] | null = null;
	const inside = (id: number): Held => {
		let h = held.get(id);
		if (!h) {
			const built = interiorFor(layout, id);
			h = {
				guess: pickupFloors(layout, built),
				doors: built.doors.filter((d) => d.street),
				floors: built.floors.map((f) => ({ y: f.y, outline: f.outline }))
			};
			held.set(id, h);
		}
		return h;
	};
	return (from, radius, open, rubble = []) => {
		const found = source();
		if (!found) return [];
		const out: ReachTarget[] = [];
		holders ??= holdersOf();
		for (const id of holders) {
			const b = layout.buildings[id];
			if (!b || lotDistance(b.lot, from.x, from.z) > radius || fallen(id)) continue;
			const h = inside(id);
			// Its own floors once placed, else the guess.
			const placed = found.placed(id);
			const floors = placed
				? placed.map((p) => ({ id: p.id, floor: p.floor }))
				: h.guess.map((floor) => ({ id: `${id}.${floor}`, floor }));
			for (const { id: pid, floor } of floors) {
				// Taken, not come yet (#1822), or a rooftop doll (`floor` -1): taken by setting down beside it.
				if (floor < 0 || !open({ id: pid, building: id })) continue;
				const f = h.floors[floor];
				if (!f) continue;
				const wall = nearestOnOutline(f.outline, from.x, from.z);
				if (!wall) continue;
				let through: ReachTarget['through'] = 'window';
				let hand: XZ = inward(wall, from, at.inset);
				if (floor === 0) {
					const door = h.doors
						.map(doorMiddle)
						.map((m) => ({ m, d: Math.hypot(m[0] - wall[0], m[1] - wall[1]) }))
						.filter(({ d }) => d <= at.door)
						.sort((p, q) => p.d - q.d)[0];
					if (door) {
						through = 'door';
						hand = inward(door.m, from, at.inset);
					}
				}
				out.push({
					id: pid,
					kind: 'protoculture',
					through,
					hand: { x: hand[0], y: f.y + (floor === 0 ? at.head : at.sill), z: hand[1] },
					building: id
				});
			}
		}
		for (const d of found.windows?.() ?? []) {
			if (!open(d) || fallen(d.building)) continue;
			const b = layout.buildings[d.building];
			if (!b || lotDistance(b.lot, from.x, from.z) > radius) continue;
			out.push(windowTarget(d));
		}
		for (const p of rubbleNear(rubble, from.x, from.z, radius))
			if (open(p))
				out.push({
					id: p.id,
					kind: 'protoculture',
					through: 'rubble',
					hand: dollMiddle(p),
					building: p.building
				});
		return out;
	};
}
