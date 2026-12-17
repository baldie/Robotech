/**
 * Protoculture on foot (#361): what is in the building the pilot is in, and
 * what they have picked up this run. Collecting is walking within `REACH` of
 * one: it is gone, a `collected` event says which, and it stays gone until the
 * run starts over (`reset`). Nothing counts them: no meter, no effect.
 * Engine-free.
 */
import type { Interior } from '../city/interior';
import { pickupsSteps, type Pickup, type PickupKind } from '../city/protoculture';
import {
	warmWindowDolls,
	windowDolls,
	windowDollsKnown,
	type WindowDoll
} from '../city/windowDolls';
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
	/**
	 * Places a building's pickups ahead of need, a slice at a time (#675),
	 * until `budgetMs` is spent by `now`: at least one slice. True once they
	 * are placed. `inside` is the building's, held already: never builds it.
	 */
	warm(building: number, inside: Interior, budgetMs: number, now?: () => number): boolean;
	/** The pickups in a building still to collect. */
	left(building: number): Pickup[];
	/** The pilot (feet at x, y, z) is here: collects what is within reach, and returns it. */
	step(x: number, y: number, z: number): Pickup[];
	/**
	 * Taken by its id from outside the building (#701): a Battloid's hand
	 * through a window or a door, or off the rubble. Collected, and its
	 * `collected` event fired; false if it was collected already.
	 */
	take(id: string): boolean;
	/** Called on every `collected` event; returns the way to stop listening. */
	on(event: 'collected', listener: (e: Collected) => void): () => void;
	/** The ids picked up this run. */
	readonly collected: ReadonlySet<string>;
	/**
	 * A building fell (#531): these of its pickups lie out on its rubble now
	 * (core/city/ruinContents scatterPickups), to be seen and picked up there.
	 */
	scatter(pickups: readonly Pickup[]): void;
	/** Those on the rubble still to collect within `reach` m on plan of (x, z), nearest first. */
	loose(x: number, z: number, reach: number): Pickup[];
	/** A new run, or a restart pass: they are all back, and the buildings stand. */
	reset(): void;
	/**
	 * The window dolls (#1483, city/windowDolls), collected or not: on foot
	 * each is one of its building's pickups too. Empty without `windows`.
	 */
	windows(): readonly WindowDoll[];
	/** The window dolls if placed already, else null: never places them (#1619). */
	windowsKnown(): readonly WindowDoll[] | null;
	/** Places the window dolls ahead of need, a slice at a time within `budgetMs` (#1619). True once placed. */
	warmWindows(budgetMs: number, now?: () => number): boolean;
}

export function createProtoculture(
	world: Pick<FootWorld, 'at' | 'interior' | 'layout'>,
	options: {
		readonly offices?: boolean;
		/**
		 * Window dolls (#1483): one or two behind second-floor windows. The game
		 * always asks for them (#1778, #1863); tests leave them out to compare.
		 */
		readonly windows?: boolean;
	} = {}
): Protoculture {
	// Worked out the first time they are asked for: the city's, seeded, the same every visit.
	let windowList: readonly WindowDoll[] | null = null;
	const windows = (): readonly WindowDoll[] =>
		(windowList ??= options.windows
			? windowDolls(world.layout, { offices: !!options.offices })
			: []);
	const ownWindows = (id: number): readonly Pickup[] =>
		options.windows ? windows().filter((d) => d.building === id) : [];
	const built = new Map<number, readonly Pickup[]>();
	const collected = new Set<string>();
	const listeners = new Set<(e: Collected) => void>();
	/** Out on the rubble (#531). */
	const thrown: Pickup[] = [];
	/** Placed in part, ahead of need (#675): finished where they are wanted. */
	const placing = new Map<number, Generator<void, Pickup[], void>>();
	const inBuilding = (id: number) => {
		let list = built.get(id);
		if (!list) {
			const steps = placing.get(id) ?? pickupsSteps(world.layout, world.interior(id), options);
			placing.delete(id);
			for (let r = steps.next(); ; r = steps.next())
				if (r.done) {
					built.set(id, (list = [...r.value, ...ownWindows(id)]));
					break;
				}
		}
		return list;
	};
	return {
		in: inBuilding,
		known: (id) => built.get(id) ?? null,
		// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is built per frame
		warm(id, inside, budgetMs, now = () => performance.now()) {
			if (built.has(id)) return true;
			const t0 = now();
			// The window dolls first, in the same budget (#1619): a building's list names its own.
			if (
				options.windows &&
				windowList === null &&
				!warmWindowDolls(world.layout, { offices: !!options.offices }, budgetMs, now)
			)
				return false;
			let steps = placing.get(id);
			if (!steps) placing.set(id, (steps = pickupsSteps(world.layout, inside, options)));
			do {
				const r = steps.next();
				if (r.done) {
					placing.delete(id);
					built.set(id, [...r.value, ...ownWindows(id)]);
					return true;
				}
			} while (now() - t0 < budgetMs);
			return false;
		},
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
			for (const p of thrown) {
				if (collected.has(p.id) || Math.abs(y - p.y) > SAME_FLOOR) continue;
				if (Math.hypot(x - p.x, z - p.z) > REACH) continue;
				collected.add(p.id);
				got.push(p);
			}
			for (const p of got) for (const l of listeners) l({ id: p.id, kind: p.kind });
			return got;
		},
		take(id) {
			if (collected.has(id)) return false;
			collected.add(id);
			const kind =
				thrown.find((p) => p.id === id)?.kind ??
				windowList?.find((p) => p.id === id)?.kind ??
				[...built.values()].flat().find((p) => p.id === id)?.kind ??
				'crystal';
			for (const l of listeners) l({ id, kind });
			return true;
		},
		on(_, listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		collected,
		scatter(pickups) {
			for (const p of pickups) if (!thrown.some((t) => t.id === p.id)) thrown.push(p);
		},
		loose(x, z, reach) {
			return thrown
				.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) }))
				.filter(({ p, d }) => d <= reach && !collected.has(p.id))
				.sort((a, b) => a.d - b.d)
				.map(({ p }) => p);
		},
		reset() {
			collected.clear();
			thrown.length = 0;
		},
		windows,
		windowsKnown: () =>
			windowList ??
			(options.windows ? windowDollsKnown(world.layout, { offices: !!options.offices }) : []),
		warmWindows: (budgetMs, now) =>
			!options.windows ||
			windowList !== null ||
			warmWindowDolls(world.layout, { offices: !!options.offices }, budgetMs, now)
	};
}
