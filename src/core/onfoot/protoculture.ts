/**
 * Protoculture on foot (#361): where it lies, in the buildings, behind their
 * windows, on their roofs and out on rubble. Collecting is walking within
 * `REACH` of one, and since #2425 that is the run's step (core/run
 * `pickedUp`, `Run.collected`): this says only where they are, and mirrors
 * the run's picks for the views. Engine-free.
 */
import type { Interior } from '../city/interior';
import { pickupsSteps, type Pickup, type PickupKind } from '../city/protoculture';
import {
	warmWindowDolls,
	windowDolls,
	windowDollsKnown,
	type WindowDoll
} from '../city/windowDolls';
import { roofDolls, type RoofDoll } from '../city/roofDolls';
import { inReach, rubbleNear } from './pickupReach';
import type { FootWorld } from './world';

export { REACH } from './pickupReach';

/** Whether a doll is still to take (#2425): the run's word (core/run `dollShown`). */
export type DollOpen = (p: Pick<Pickup, 'id' | 'building'>) => boolean;

/** Where the pickups lie (#2425): what the step reads. What is taken is the run's. */
export type PickupSource = Pick<
	Protoculture,
	'in' | 'within' | 'kindOf' | 'placed' | 'windows' | 'roofs' | 'economy'
>;

export interface Protoculture {
	/** A building's pickups, collected or not. Built the first time it is asked for. */
	in(building: number): readonly Pickup[];
	/**
	 * Every placed pickup within reach of feet at (x, y, z) (#2425): in the
	 * building they stand in, on its floor. Placement only: whether one is taken
	 * is the run's (`Run.collected`, core/run `pickedUp`), and so are those out
	 * on rubble (`Run.ruins`).
	 */
	within(x: number, y: number, z: number): Pickup[];
	/** A building's pickups if placed already, else null, taken or not (#2425): for the step and reach. */
	placed(building: number): readonly Pickup[] | null;
	/** What pickup `id` is (#2425): a crystal unless placed as something else. */
	kindOf(id: string): PickupKind;
	/**
	 * The run's picked-up ids, and what its falls threw out onto the rubble
	 * (#531), mirrored for the views (#2425): the page hands in `Run.collected`
	 * and `Run.ruins`' after each step; `collected`, `left`, `loose` and `high`
	 * read them. The sim never does.
	 */
	mirror(ids: readonly string[], rubble?: readonly Pickup[]): void;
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
	/** The ids picked up this run, as last mirrored from the run (`mirror`): for the views. */
	readonly collected: ReadonlySet<string>;
	/** Those on the rubble still to collect within `reach` m on plan of (x, z), nearest first. */
	loose(x: number, z: number, reach: number): Pickup[];
	/** A new run, or a restart pass: the rubble's are gone, the buildings stand, the mirror empties. */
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
	/**
	 * The rooftop dolls (#1822, city/roofDolls), out or not, collected or not:
	 * each is one of its building's pickups too. Empty with them off.
	 */
	roofs(): readonly RoofDoll[];
	/** Rooftop dolls out, still on their roofs, within `reach` m on plan of (x, z), nearest first: to draw. */
	high(x: number, z: number, reach: number): RoofDoll[];
	/**
	 * Which dolls are in the city now (#1822, core/economy/dolls): the page
	 * hands in the run's word (core/run `dollShown`); null, every one. A doll
	 * not shown is neither listed, collected nor taken.
	 */
	gate(shown: ((p: Pick<Pickup, 'id' | 'building'>) => boolean) | null): void;
	/** Whether `p` is in the city now, by the gate. */
	shown(p: Pick<Pickup, 'id' | 'building'>): boolean;
	/**
	 * The Endless economy's dolls (#1822, with its rooftop dolls on): a
	 * fallen building's all lie on its rubble, none buried (review 5: the
	 * destruction never burns the money supply), and each doll's size shows
	 * its worth (core/economy/dolls `dollScale`).
	 */
	readonly economy: boolean;
}

export function createProtoculture(
	world: Pick<FootWorld, 'at' | 'interior' | 'layout'>,
	options: {
		readonly offices?: boolean;
		/**
		 * Window dolls (#1483): one or two behind third-floor windows (#2008). The game
		 * always asks for them (#1778, #1863); tests leave them out to compare.
		 */
		readonly windows?: boolean;
		/** Rooftop dolls (#1822, with the Endless economy): on roofs a stair comes out on. */
		readonly roofs?: boolean;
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
	let roofList: readonly RoofDoll[] | null = null;
	const roofs = (): readonly RoofDoll[] =>
		(roofList ??= options.roofs ? roofDolls(world.layout) : []);
	const ownRoof = (id: number): readonly Pickup[] =>
		options.roofs ? roofs().filter((d) => d.building === id) : [];
	let gate: ((p: Pick<Pickup, 'id' | 'building'>) => boolean) | null = null;
	const shown = (p: Pick<Pickup, 'id' | 'building'>) => !gate || gate(p);
	const built = new Map<number, readonly Pickup[]>();
	/** The run's picks, mirrored for the views (#2425). */
	const collected = new Set<string>();
	/** Out on the rubble (#531): the run's, mirrored for the views (#2425). */
	let thrown: readonly Pickup[] = [];
	/** Placed in part, ahead of need (#675): finished where they are wanted. */
	const placing = new Map<number, Generator<void, Pickup[], void>>();
	const inBuilding = (id: number) => {
		let list = built.get(id);
		if (!list) {
			const steps = placing.get(id) ?? pickupsSteps(world.layout, world.interior(id), options);
			placing.delete(id);
			for (let r = steps.next(); ; r = steps.next())
				if (r.done) {
					built.set(id, (list = [...r.value, ...ownWindows(id), ...ownRoof(id)]));
					break;
				}
		}
		return list;
	};
	return {
		in: inBuilding,
		known: (id) => {
			const list = built.get(id);
			return list ? (gate ? list.filter(shown) : list) : null;
		},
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
					built.set(id, [...r.value, ...ownWindows(id), ...ownRoof(id)]);
					return true;
				}
			} while (now() - t0 < budgetMs);
			return false;
		},
		within(x, y, z) {
			return world.at(x, z, 0).flatMap((id) => inBuilding(id).filter((p) => inReach(p, x, y, z)));
		},
		kindOf: (id) =>
			windowList?.find((p) => p.id === id)?.kind ??
			roofList?.find((p) => p.id === id)?.kind ??
			[...built.values()].flat().find((p) => p.id === id)?.kind ??
			'crystal',
		mirror(ids, rubble = []) {
			thrown = rubble;
			if (ids.length === collected.size && ids.every((id) => collected.has(id))) return;
			collected.clear();
			for (const id of ids) collected.add(id);
		},
		left: (id) => inBuilding(id).filter((p) => !collected.has(p.id) && shown(p)),
		collected,
		placed: (id) => built.get(id) ?? null,
		loose: (x, z, reach) =>
			rubbleNear(thrown, x, z, reach).filter((p) => !collected.has(p.id) && shown(p)),
		reset() {
			collected.clear();
			thrown = [];
		},
		roofs,
		high(x, z, reach) {
			if (!options.roofs) return [];
			return roofs()
				.filter((p) => !collected.has(p.id) && shown(p) && !thrown.some((t) => t.id === p.id))
				.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) }))
				.filter(({ d }) => d <= reach)
				.sort((a, b) => a.d - b.d)
				.map(({ p }) => p);
		},
		gate(next) {
			gate = next;
		},
		shown,
		economy: !!options.roofs,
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
