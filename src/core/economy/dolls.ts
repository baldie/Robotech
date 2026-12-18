/**
 * The dolls the Endless economy pays in (#1822): what each is worth, how big
 * it stands, and when it is in the city.
 *
 * David (2026-12-16): "I want them to be like when someone sees in the corner
 * of their eye, it needs to be worthwhile breaking off from whatever they're
 * doing to go get it." And on the review's biggest question (2026-12-17):
 * "Appear over time."
 *
 * - **Worth** (`dollWorth`): an indoor doll 2 Protoculture, a rooftop one
 *   (city/roofDolls) or a window one (#1483) 4.
 * - **Size** (`dollScale`, David: "Doll scales according to its protoculture
 *   value"): a worth-4 doll stands 1.5 times a worth-2's height, its glint
 *   with it. Same model (#576), only scaled.
 * - **Arrival**: the city starts with about a third of its dolls (about 30
 *   indoor, about 6 rooftop, and the window dolls: roughly 90 Protoculture),
 *   and each cleared wave brings about 10 Protoculture more, a mix of indoor
 *   and rooftop, about 10 for each active player (`waveDolls`). They come
 *   by building, in a seeded order (`dollOrder`), only to buildings still
 *   standing; uncollected ones stay until taken, and a felled building's lie
 *   on its rubble (core/city/ruinContents) as before.
 *
 * Plain data on the run (`RunDolls`), stepped on the fixed tick when a wave
 * is cleared (core/run): the page's protoculture (core/onfoot/protoculture)
 * only shows and collects the dolls `dollOut` lets through.
 *
 * Every number here is a pacing guess (Scout's, from David's call), tuned
 * only by David playing: Taste.md.
 */
import { seeded } from '../breach/random';
import type { CityLayout } from '../city/layout';
import { protocultureCounts, type Pickup } from '../city/protoculture';
import { isRoofDollId, roofDolls } from '../city/roofDolls';

export const DOLLS = {
	/** Protoculture an indoor doll is worth. */
	indoor: 2,
	/** ...a rooftop or window doll: harder to reach, worth the detour. */
	high: 4,
	/** A worth-`high` doll's height over a worth-`indoor` one's (Scout's call, colour-lighting/silhouettes). */
	highScale: 1.5,
	/** Indoor dolls the city starts with (about a third of today's ~165). */
	startIndoor: 30,
	/** Rooftop dolls it starts with. */
	startRoofs: 6,
	/** Protoculture each cleared wave brings, for each active player. */
	waveWorth: 10,
	/** Rooftop dolls in that, a player; the rest indoor. */
	waveRoofs: 1
} as const;

export type DollTuning = typeof DOLLS;

/** A window doll's id (city/windowDolls): `<building>.w`. */
const isWindowDollId = (id: string): boolean => id.endsWith('.w');

/** What a doll is worth (#1822), by its id: rooftop and window 4, indoor 2. */
export function dollWorth(id: string, t: DollTuning = DOLLS): number {
	return isRoofDollId(id) || isWindowDollId(id) ? t.high : t.indoor;
}

/** A doll's height over the plain one's (#1822): its worth shows. 1 with the economy off. */
export function dollScale(id: string, economy: boolean, t: DollTuning = DOLLS): number {
	return economy && dollWorth(id, t) >= t.high ? t.highScale : 1;
}

/**
 * The order the city's dolls come in (#1822): the buildings that hold indoor
 * dolls (city/protoculture `protocultureCounts`, each with its count) and the
 * roofs that can hold one (city/roofDolls), each shuffled from the city's
 * seed. Plain data, so it rides in the run's rules.
 */
export interface DollOrder {
	readonly indoor: readonly { readonly building: number; readonly count: number }[];
	readonly roofs: readonly number[];
	/** Where each roof's doll stands (city/roofDolls), for a machine set down beside it. */
	readonly spots: readonly {
		readonly id: string;
		readonly building: number;
		readonly x: number;
		readonly y: number;
		readonly z: number;
	}[];
}

function shuffled<T>(list: readonly T[], rnd: () => number): T[] {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[out[i], out[j]] = [out[j]!, out[i]!];
	}
	return out;
}

const orders = new WeakMap<CityLayout, DollOrder>();

export function dollOrder(layout: CityLayout): DollOrder {
	let out = orders.get(layout);
	if (out) return out;
	const rnd = seeded(((layout.seed * 31 + 1822) ^ 0x68e31da4) >>> 0);
	const indoor = shuffled(
		[...protocultureCounts(layout)].map(([building, count]) => ({ building, count })),
		rnd
	);
	const roofs = shuffled(
		roofDolls(layout).map((d) => d.building),
		rnd
	);
	const spots = roofDolls(layout).map(({ id, building, x, y, z }) => ({ id, building, x, y, z }));
	out = { indoor, roofs, spots };
	orders.set(layout, out);
	return out;
}

/** The run's dolls (#1822): which buildings' dolls are in the city, and which came last. */
export interface RunDolls {
	/** Buildings whose indoor dolls have come. */
	readonly indoor: readonly number[];
	/** Buildings whose rooftop doll has come. */
	readonly roofs: readonly number[];
	/** Buildings down this run (core/run `buildingFell`): no new doll comes to them. */
	readonly down: readonly number[];
	/**
	 * What the last cleared wave brought, to glint as it appears: `<b>.r` a
	 * building's rooftop doll, `<b>.i` its indoor ones.
	 */
	readonly fresh: readonly string[];
	/** The clock (ms) they came at; null before any wave was cleared (#1979: JSON-safe). */
	readonly freshAt: number | null;
}

/** The dolls the city starts with (#1822): the first indoor buildings up to `startIndoor` dolls, and `startRoofs` roofs. */
export function startDolls(order: DollOrder, t: DollTuning = DOLLS): RunDolls {
	const indoor: number[] = [];
	let n = 0;
	for (const h of order.indoor) {
		if (n >= t.startIndoor) break;
		indoor.push(h.building);
		n += h.count;
	}
	return {
		indoor,
		roofs: order.roofs.slice(0, t.startRoofs),
		down: [],
		fresh: [],
		freshAt: null
	};
}

/**
 * A wave cleared at `clock` (#1822): about `waveWorth` Protoculture more for
 * each of `players`, `waveRoofs` rooftop dolls each and indoor buildings for
 * the rest, the next in the order that still stand. When the roofs run out
 * indoor dolls make up the worth, and the other way round; with both gone,
 * nothing new comes.
 */
export function waveDolls(
	dolls: RunDolls,
	order: DollOrder,
	clock: number,
	players = 1,
	t: DollTuning = DOLLS
): RunDolls {
	const seats = Math.max(1, Math.floor(players));
	const down = new Set(dolls.down);
	const have = { indoor: new Set(dolls.indoor), roofs: new Set(dolls.roofs) };
	const nextRoof = () => order.roofs.find((b) => !have.roofs.has(b) && !down.has(b));
	const nextIndoor = () =>
		order.indoor.find((h) => !have.indoor.has(h.building) && !down.has(h.building));
	const fresh: string[] = [];
	let owed = t.waveWorth * seats;
	for (let k = 0; k < t.waveRoofs * seats && owed > 0; k++) {
		const b = nextRoof();
		if (b === undefined) break;
		have.roofs.add(b);
		fresh.push(`${b}.r`);
		owed -= t.high;
	}
	while (owed > 0) {
		const h = nextIndoor();
		if (h) {
			have.indoor.add(h.building);
			fresh.push(`${h.building}.i`);
			owed -= h.count * t.indoor;
			continue;
		}
		// The indoor dolls all came: roofs make up the rest.
		const b = nextRoof();
		if (b === undefined) break;
		have.roofs.add(b);
		fresh.push(`${b}.r`);
		owed -= t.high;
	}
	return {
		...dolls,
		indoor: [...have.indoor],
		roofs: [...have.roofs],
		fresh,
		freshAt: clock
	};
}

/** A building came down (#1822 review 5): no new doll comes to it. */
export function dollsDown(dolls: RunDolls, building: number): RunDolls {
	return dolls.down.includes(building) ? dolls : { ...dolls, down: [...dolls.down, building] };
}

/**
 * Whether `p` is in the city now (#1822): a window doll always (#1483), a
 * rooftop doll once its roof's has come, an indoor one once its building's.
 */
export function dollOut(dolls: RunDolls, p: Pick<Pickup, 'id' | 'building'>): boolean {
	if (isWindowDollId(p.id)) return true;
	if (isRoofDollId(p.id)) return dolls.roofs.includes(p.building);
	return dolls.indoor.includes(p.building);
}

/** Whether `p` came with the last cleared wave (its building's, #1822): it glints as it appears. */
export function dollFresh(dolls: RunDolls, p: Pick<Pickup, 'id' | 'building'>): boolean {
	if (!dolls.fresh.length || isWindowDollId(p.id)) return false;
	return dolls.fresh.includes(isRoofDollId(p.id) ? p.id : `${p.building}.i`);
}
