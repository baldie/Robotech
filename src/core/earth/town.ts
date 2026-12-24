/**
 * The Earth town, step 1 (#2889; its design is #2734 and #2746): a small, low,
 * empty town, one main street and a few side streets, then open ground. Only
 * the street plan is its own (David's C on #2737): its rooms, doors, glass,
 * furniture, breakables and collapse are the city's code, which reads this
 * layout as it reads Macross City's and keeps to its place (`Locale`).
 *
 * Nothing of the ship's is laid here: no hold, tram, tunnel, highway, terrace,
 * depot, sign or billboard. Laid out fresh for each seed, on streams of its
 * own, so no draw of the city's moves.
 *
 * Engine-free. Its sizes are Scout's and the builder's guesses, cheap to change.
 */
import { seeded } from '../breach/random';
import {
	PALETTE,
	SIDEWALK,
	type Building,
	type CityLayout,
	type Facade,
	type Part,
	type Prop,
	type Rect,
	type Street
} from '../city/layout';
import { roofDressing, type RoofMemory } from '../city/roofs';
import type { SpawnPose } from '../sdf1';
import type { Locale } from '../world/locale';

/** Open ground this far out from the town's middle each way (m): the town is the middle third of it. */
const REACH = 600;

/** The town's place: flat open ground, nothing round it and nothing over it. */
export const EARTH_TOWN: Locale = {
	ground: { x0: -REACH, x1: REACH, z0: -REACH, z1: REACH },
	wallBands: [],
	esplanade: 0,
	windowDepth: 0,
	sky: 200,
	// Over a three-storey roof and the tank on it.
	castTop: 30,
	shell: false,
	smallTown: true
};

export const TOWN = {
	/** Road widths (m): the city's are 26 to 52, for robots. These are for a bike and a person on foot. */
	main: 8,
	side: 6,
	/** The main street runs this far each way from the middle, the side streets this far each way from it. */
	mainReach: 190,
	sideReach: 120,
	/** Where the side streets cross the main one, each moved up to `jitter` along it. */
	sides: [-105, 0, 105],
	jitter: 18,
	/** About this many houses (Scout's pick). */
	houses: 25,
	/** No two houses closer than this (m): they stand alone. */
	gap: 8,
	storey: 4
} as const;

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

/** The palette's creams, greys and ochres: none of its lavenders or mints. */
const COLOURS = [2, 3, 6, 8, 9, 11] as const;
const FACADES: readonly Facade[] = ['plain', 'panel', 'panel', 'banded', 'grid'];
/** What a house's roof may carry: its stair's head and rails, and a tank or an aerial. None of the city's plant. */
const ROOF_KINDS: ReadonlySet<Prop['kind']> = new Set([
	'headhouse',
	'rail',
	'tank',
	'stilt',
	'aerial',
	'vent'
]);

function streetsOf(rnd: Rnd): Street[] {
	const main: Street = {
		axis: 'x',
		at: 0,
		width: TOWN.main,
		median: 0,
		from: -TOWN.mainReach,
		to: TOWN.mainReach
	};
	return [
		main,
		...TOWN.sides.map((x): Street => ({
			axis: 'z',
			at: Math.round(x + range(rnd, -TOWN.jitter, TOWN.jitter)),
			width: TOWN.side,
			median: 0,
			from: -Math.round(TOWN.sideReach * range(rnd, 0.7, 1)),
			to: Math.round(TOWN.sideReach * range(rnd, 0.7, 1))
		}))
	];
}

/** Two rects closer than `by` on plan. */
const close = (a: Rect, b: Rect, by: number) =>
	a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.z0 < b.z1 + by && a.z1 > b.z0 - by;

/** A street's road and its verges: no house stands on it. */
const corridor = (s: Street): Rect => {
	const half = s.width / 2 + SIDEWALK - 0.01;
	return s.axis === 'x'
		? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
		: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
};

/** A lot fronting `s` on one side, somewhere along it. */
function lotOn(rnd: Rnd, s: Street): Rect {
	// No smaller: the stair in the middle (core/city/stairFrame) would stand in the way of the doors.
	const deep = Math.round(range(rnd, 16, 20));
	const wide = Math.round(range(rnd, deep < 18 ? 17 : 14, 21));
	const along = Math.round(range(rnd, s.from + 4, s.to - 4 - wide));
	const side = rnd() < 0.5 ? -1 : 1;
	const near = s.at + side * (s.width / 2 + SIDEWALK);
	const [c0, c1] = side > 0 ? [near, near + deep] : [near - deep, near];
	return s.axis === 'x'
		? { x0: along, x1: along + wide, z0: c0, z1: c1 }
		: { x0: c0, x1: c1, z0: along, z1: along + wide };
}

function house(rnd: Rnd, lot: Rect, shops: boolean): Building {
	const roll = rnd();
	const storeys = roll < 0.45 ? 1 : roll < 0.85 ? 2 : 3;
	const y1 = storeys * TOWN.storey;
	// A lean-to roof on some of the taller ones: a single storey has no room under one for its doors.
	const leans = storeys > 1 && rnd() < 0.4;
	const part: Part = {
		...lot,
		shape: leans ? 'wedge' : 'box',
		y0: 0,
		y1,
		facade: pick(rnd, FACADES),
		color: pick(rnd, COLOURS),
		shops,
		...(leans
			? { slope: { side: pick(rnd, ['x0', 'x1', 'z0', 'z1'] as const), drop: range(rnd, 1, 1.6) } }
			: {})
	};
	return {
		lot,
		archetype: leans ? 'wedge' : 'block',
		roof: 'bare',
		parts: [part],
		parapet: !leans && rnd() < 0.5
	};
}

/** The town for `seed`: the same seed, the same town. */
export function townLayout(seed: number): CityLayout {
	const rnd = seeded((seed ^ 0x2889ea27) >>> 0);
	const streets = streetsOf(rnd);
	const roads = streets.map(corridor);
	const buildings: Building[] = [];
	// The main street takes about half, the side streets the rest. Tries enough that every seed fills up.
	for (let tries = 0; buildings.length < TOWN.houses && tries < 4000; tries++) {
		const s = tries % 2 ? streets[0]! : streets[1 + (Math.floor(tries / 2) % TOWN.sides.length)]!;
		const lot = lotOn(rnd, s);
		const shops = s === streets[0] && rnd() < 0.35;
		if (roads.some((r) => close(lot, r, 0))) continue;
		if (buildings.some((b) => close(lot, b.lot, TOWN.gap))) continue;
		buildings.push(house(rnd, lot, shops));
	}
	const props: Prop[] = [];
	const memory: RoofMemory = [];
	buildings.forEach((b, i) =>
		props.push(
			...roofDressing(seed, i, b, EARTH_TOWN.castTop, memory, PALETTE.length).filter((p) =>
				ROOF_KINDS.has(p.kind)
			)
		)
	);
	props.push(...streetProps(rnd, streets, roads, buildings));
	return {
		seed,
		streets,
		buildings,
		open: [],
		props,
		bridges: [],
		signs: [],
		// It has no window wall: its locale says so, and nothing draws this.
		windowWall: { x: EARTH_TOWN.ground.x1, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		locale: EARTH_TOWN
	};
}

/** What is left about the streets: a lamp here and there, a few cars, trees in the yards. */
function streetProps(
	rnd: Rnd,
	streets: readonly Street[],
	roads: readonly Rect[],
	buildings: readonly Building[]
): Prop[] {
	const out: Prop[] = [];
	const on = (s: Street, along: number, across: number) =>
		s.axis === 'x' ? { x: along, z: s.at + across } : { x: s.at + across, z: along };
	/** Clear of every road but `own`, whose verge or lane it stands on. */
	const clear = (p: { x: number; z: number }, own: Street | null, by: number) =>
		streets.every(
			(s, i) => s === own || !close({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, roads[i]!, by)
		) && buildings.every((b) => !close({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, b.lot, by));
	for (const s of streets) {
		const lane = s.axis === 'x' ? 0 : Math.PI / 2;
		for (let a = s.from + range(rnd, 10, 30); a < s.to - 8; a += range(rnd, 45, 70)) {
			const p = on(s, a, (rnd() < 0.5 ? -1 : 1) * (s.width / 2 + 1.2));
			const lamp: Prop = { kind: 'lamp', ...p, y: 0, yaw: lane, size: 1, height: 7.5, color: 9 };
			if (clear(p, s, 1)) out.push(lamp);
		}
		for (let a = s.from + range(rnd, 15, 60); a < s.to - 12; a += range(rnd, 60, 130)) {
			const side = rnd() < 0.5 ? -1 : 1;
			const p = on(s, a, side * (s.width / 4));
			const roll = rnd();
			const kind = roll < 0.5 ? 'car' : roll < 0.75 ? 'sedan' : 'van';
			const yaw =
				(s.axis === 'x' ? Math.PI / 2 : 0) + (side > 0 ? 0 : Math.PI) + range(rnd, -0.2, 0.2);
			if (clear(p, s, 3))
				out.push({ kind, ...p, y: 0, yaw, size: 1, height: 2, color: pick(rnd, COLOURS) });
		}
	}
	const edge = { x: TOWN.mainReach, z: TOWN.sideReach };
	for (let k = 0; k < 60; k++) {
		const p = { x: range(rnd, -edge.x, edge.x), z: range(rnd, -edge.z, edge.z) };
		const size = range(rnd, 0.8, 1.2);
		const yaw = rnd() * Math.PI * 2;
		if (clear(p, null, 4)) out.push({ kind: 'tree', ...p, y: 0, yaw, size, height: 9, color: 10 });
	}
	return out;
}

/** Yaw about +y (0 faces +z) as a quaternion. */
const turned = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** Everyone on Earth starts on foot (core/run `Run.noMachine`): the pilot's soles here, looking along +z turned. */
const onFootAt = (x: number, z: number, yaw: number): SpawnPose => ({
	position: { x, y: 0, z },
	orientation: turned(yaw)
});

/**
 * Where the pilot starts: at the west end of the main street, looking down it.
 * `?at=` picks a debug pose: `edge` (Mach's, #2889) at the town's edge facing
 * the longest open ground, out east with the town behind; `outside` out on the
 * open ground looking back at the town.
 */
export function townSpawn(search = ''): SpawnPose {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	if (at === 'edge') return onFootAt(TOWN.mainReach + 5, 0, Math.PI / 2);
	if (at === 'outside') return onFootAt(-TOWN.mainReach - 150, -120, Math.PI / 2 - 0.35);
	return onFootAt(-TOWN.mainReach + 4, 0, Math.PI / 2);
}
