// What the tests of a house's map being worked out share (#3569): a town whose houses nobody has been in, and how much work a step is.
import { createInteriors } from '../city/interior';
import { STEP_MS } from '../loop';
import { furnitureBoxes, planFurniture } from '../onfoot/furniture';
import { houseIndoors, INDOORS } from './indoors';
import type { Scout, ScoutWorld } from './scout';
import { townOf } from './scout.checks';
import { openTown, sentIn, waysOf } from './soldierIndoors.checks';
import { stepSoldier, type SoldierSenses } from './soldier';

export const SEED = 5;
/** Its largest built one, a multi-storey shop, a home, and a two-storey home with a stair. */
export const SAMPLE: readonly number[] = (() => {
	const { buildings } = townOf(SEED).sim.layout;
	const largest = buildings
		.map((b, id) => ({ b, id }))
		.filter(({ b }) => !b.prefab)
		.sort((a, b) => b.b.parts[0]!.y1 - a.b.parts[0]!.y1)[0]!.id;
	const shop = buildings.findIndex((b) => !b.prefab && b.parts[0]!.shops && b.parts[0]!.y1 >= 12);
	const smallHome = buildings.findIndex(
		(b) => !b.prefab && !b.parts[0]!.shops && b.parts[0]!.y1 >= 12
	);
	const stairHome = buildings.findIndex((b) => b.prefab?.id === 'colonial-a');
	return [largest, shop, smallHome, stairHome];
})();

/** `seed`'s town with nothing of its houses' insides worked out yet. */
export function coldTown(seed: number): ScoutWorld {
	const { world: shut } = townOf(seed);
	const insides = createInteriors(shut.layout, shut.layout.buildings.length);
	return {
		...shut,
		indoors: houseIndoors(
			shut.layout,
			shut.world,
			(id) => insides.interiorFor(id),
			furnitureBoxes,
			planFurniture
		)
	};
}

const COUNTED = ['hypot', 'floor', 'abs', 'min', 'max', 'cos'] as const;
/** How much work `f` is, in calls of Math: the same on every machine, as its milliseconds are not. */
export function workOf(f: () => void): number {
	const own = COUNTED.map((name) => [name, Math[name]] as const);
	let n = 0;
	// Nearly every call has one number or two: those are passed straight on, as gathering them up
	// cost more than the work counted (#4032).
	for (const [name, as] of own) {
		const does = as as (...v: number[]) => number;
		Math[name] = (a: number, b?: number, ...more: number[]) => {
			n++;
			return b === undefined ? does(a) : more.length ? does(a, b, ...more) : does(a, b);
		};
	}
	try {
		f();
	} finally {
		for (const [name, as] of own) Math[name] = as as (...v: number[]) => number;
	}
	return n;
}

/** Each step of a Soldier that hears somebody in `house` of `w`, for `seconds`, and the work it was. */
export function hears(
	w: ScoutWorld,
	seed: number,
	house: number,
	seconds: number,
	senses: SoldierSenses = {}
): { readonly states: readonly Scout[]; readonly work: readonly number[] } {
	const open = openTown(seed);
	let s = sentIn(open, house, waysOf(open, house).lookouts[0]!);
	const states: Scout[] = [];
	const work: number[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		work.push(workOf(() => (s = stepSoldier(s, null, w, STEP_MS, senses).scout)));
		states.push(s);
	}
	return { states, work };
}

/** The largest share of `house`'s map that is worked out in one step, the first time it is heard in; NaN for no work at all. */
export function largestShare(seed: number, house: number, wrecked: boolean): number {
	const w = coldTown(seed);
	const senses = { wrecked: () => wrecked };
	const cold = hears(w, seed, house, 4, senses);
	const warm = hears(w, seed, house, 4, senses);
	// What is left of each step without what a second time does as well is the map.
	const map = cold.work.map((n, t) => n - warm.work[t]!);
	return Math.max(...map) / map.reduce((a, b) => a + b, 0);
}

/**
 * How `house`'s map goes, worked out by nothing but its ticks: the most of it in any one,
 * as a share, and what is left at the end, in calls of Math.
 */
export function studied(
	w: ScoutWorld,
	house: number,
	wrecked: boolean
): { readonly share: number; readonly left: number } {
	const { indoors } = w;
	const work: number[] = [];
	for (let t = 1; t <= INDOORS.study.ticks; t++)
		work.push(workOf(() => indoors!.study(house, wrecked, t)));
	const left = workOf(() => indoors!.house(house, wrecked));
	return { share: Math.max(...work) / work.reduce((a, b) => a + b, 0), left };
}
