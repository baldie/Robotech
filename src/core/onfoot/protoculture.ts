/**
 * Protoculture on foot (#361): what is in the building the pilot is in, and
 * what they have picked up this run. Collecting is walking within `REACH` of
 * one: it is gone, a `collected` event says which, and it stays gone until the
 * run starts over (`reset`). Nothing counts them: no meter, no effect.
 * Engine-free.
 */
import { pickupsFor, type Pickup, type PickupKind } from '../city/protoculture';
import type { FootWorld } from './world';

/** Metres on plan within which the pilot picks one up. */
export const REACH = 1;
/** And how far over or under the floor (m): the next floor's is not in reach. */
const SAME_FLOOR = 1.5;

export interface Collected {
	readonly id: string;
	readonly kind: PickupKind;
}

export interface Protoculture {
	/** A building's pickups, collected or not. Built the first time it is asked for. */
	in(building: number): readonly Pickup[];
	/** A building's pickups if they are placed already, else null: never places them (#415). */
	known(building: number): readonly Pickup[] | null;
	/** The pickups in a building still to collect. */
	left(building: number): Pickup[];
	/** The pilot (feet at x, y, z) is here: collects what is within reach, and returns it. */
	step(x: number, y: number, z: number): Pickup[];
	/** Called on every `collected` event; returns the way to stop listening. */
	on(event: 'collected', listener: (e: Collected) => void): () => void;
	/** The ids picked up this run. */
	readonly collected: ReadonlySet<string>;
	/** A new run, or a restart pass: they are all back. */
	reset(): void;
}

export function createProtoculture(
	world: Pick<FootWorld, 'at' | 'interior' | 'layout'>,
	options: { readonly offices?: boolean } = {}
): Protoculture {
	const built = new Map<number, readonly Pickup[]>();
	const collected = new Set<string>();
	const listeners = new Set<(e: Collected) => void>();
	const inBuilding = (id: number) => {
		let list = built.get(id);
		if (!list) built.set(id, (list = pickupsFor(world.layout, world.interior(id), options)));
		return list;
	};
	return {
		in: inBuilding,
		known: (id) => built.get(id) ?? null,
		left: (id) => inBuilding(id).filter((p) => !collected.has(p.id)),
		step(x, y, z) {
			const got: Pickup[] = [];
			for (const id of world.at(x, z, 0))
				for (const p of inBuilding(id)) {
					if (collected.has(p.id) || Math.abs(y - p.y) > SAME_FLOOR) continue;
					if (Math.hypot(x - p.x, z - p.z) > REACH) continue;
					collected.add(p.id);
					got.push(p);
				}
			for (const p of got) for (const l of listeners) l({ id: p.id, kind: p.kind });
			return got;
		},
		on(_, listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		collected,
		reset() {
			collected.clear();
		}
	};
}
