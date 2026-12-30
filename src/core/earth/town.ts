/**
 * The Earth town, step 1 (#2889; the design is #2734 and #2746): a small, low,
 * empty town on open ground, one main street with a few side streets off it.
 * Only this street plan is its own (David's C on #2737). Its rooms, doors,
 * glass, furniture, breakables, cars and collapse are the city's code, which
 * reads this layout as it reads Macross City's and keeps to its `Locale`.
 *
 * Nothing of the ship's is laid here: no hold, tram, tunnel, highway, terrace,
 * depot, sign or billboard. Each seed lays a fresh town on a random stream of
 * its own, so none of the city's draws move.
 *
 * Engine-free. The sizes are Scout's and the builder's guesses, cheap to change.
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
import { COVER, greenAt, RINGS, townLand } from './land';
import { layGarages } from './garage';
import { layAlphaWreck } from './alphaWreck';
import { atOfficeStair, pickOffice } from './officeStair';
import { lanesOf, layHomes, middleOf } from './homeBlocks';
import { layRuins } from './ruinBlocks';
import { layYards } from './yards';
import { LEFT } from './leftStreets';
import { layFlowers } from './flowers';
import { atMesa, fromMesa, pickMesaStart, YARD_START } from './mesa';
import { layMesa } from './mesaWorld';
import { openingStart } from './opening';
import { STORM } from './storm';
import { layTrucks } from './trucks';
import { chaseStart } from './invidWaves';

/** The ground reaches this far past where the storm is drawn standing (m), so sand meets its foot. */
const PAST = 40;
const REACH = STORM.wall + PAST;
/** All that is built, felled or planted stands inside this, each way from the middle (m). */
const BUILT = 600;

/** The town's place: flat ground with nothing over it, and a sandstorm round it (./storm). */
export const EARTH_TOWN: Locale = {
	ground: { x0: -REACH - RINGS.spine, x1: REACH + RINGS.spine, z0: -REACH, z1: REACH },
	built: { x0: -BUILT, x1: BUILT, z0: -BUILT, z1: BUILT },
	wallBands: [],
	esplanade: 0,
	windowDepth: 0,
	sky: 200,
	// Over a three-storey roof and the tank on it.
	castTop: 30,
	shell: false,
	smallTown: true,
	abandoned: true
};

export const TOWN = {
	/** Road widths (m), for a bike and a person on foot: the city's 26 to 52 are for robots. */
	main: 8,
	side: 6,
	/** How far the main street runs each way from the middle, and a side street each way from it. */
	mainReach: 190,
	sideReach: 125,
	/** Where the side streets cross the main one, each moved up to `jitter` along it: a block between each two (#2912, ./homeBlocks). */
	sides: [-112, 0, 112],
	jitter: 6,
	/** Every house in it: the middle's homes (#2912), and the city's own few between them and the ruins. */
	houses: 26,
	/** No two houses stand closer than this (m). */
	gap: 8,
	storey: 4
} as const;

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

/** The palette's creams, greys and ochres, without its lavenders and mints. */
const COLOURS = [2, 3, 6, 8, 9, 11] as const;
/** Windows on every storey, the street's too (#2892): a house is lit, and looked into, through them. */
const FACADES: readonly Facade[] = ['house', 'house', 'housewide'];
/** What a house's roof may carry: its stair's head and rails, a tank, an aerial. None of the city's plant. */
const ROOF_KINDS: ReadonlySet<Prop['kind']> = new Set([
	'headhouse',
	'rail',
	'tank',
	'stilt',
	'aerial',
	'vent'
]);

/** The main street, the side streets from west to east, then the middle's back lanes (#2912). */
function streetsOf(rnd: Rnd): { main: Street; sides: Street[]; streets: [Street, ...Street[]] } {
	const { main, side, mainReach, sideReach, sides, jitter } = TOWN;
	const arm = () => Math.round(sideReach * range(rnd, 0.8, 1));
	const first: Street = {
		axis: 'x',
		at: 0,
		width: main,
		median: 0,
		from: -mainReach,
		to: mainReach
	};
	const across = sides.map((x): Street => ({
		axis: 'z',
		at: Math.round(x + range(rnd, -jitter, jitter)),
		width: side,
		median: 0,
		from: -arm(),
		to: arm()
	}));
	return { main: first, sides: across, streets: [first, ...across, ...lanesOf(across)] };
}

/** Whether two rects stand closer than `by` on plan. */
const close = (a: Rect, b: Rect, by: number) =>
	a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.z0 < b.z1 + by && a.z1 > b.z0 - by;

/** A street's road and pavements, which every house keeps off. */
function roadOf(s: Street): Rect {
	const half = s.width / 2 + SIDEWALK - 0.01;
	return s.axis === 'x'
		? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
		: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
}

/** A lot somewhere along `s`, fronting it on one side or the other. */
function lotOn(rnd: Rnd, s: Street): Rect {
	// Any smaller and the stair in a house's middle (core/city/stairFrame) stands in the way of its doors.
	const deep = Math.round(range(rnd, 16, 20));
	const wide = Math.round(range(rnd, deep < 18 ? 17 : 14, 21));
	const along = Math.round(range(rnd, s.from + 4, s.to - 4 - wide));
	const side = rnd() < 0.5 ? -1 : 1;
	const front = s.at + side * (s.width / 2 + SIDEWALK);
	const [c0, c1] = side > 0 ? [front, front + deep] : [front - deep, front];
	return s.axis === 'x'
		? { x0: along, x1: along + wide, z0: c0, z1: c1 }
		: { x0: c0, x1: c1, z0: along, z1: along + wide };
}

function houseOn(rnd: Rnd, lot: Rect, shops: boolean): Building {
	const roll = rnd();
	const storeys = roll < 0.45 ? 1 : roll < 0.85 ? 2 : 3;
	// A slanted roof on some of the taller ones: under one, a single storey has no room for its doors.
	const slanted = storeys > 1 && rnd() < 0.4;
	const facade = pick(rnd, FACADES);
	const part: Part = {
		...lot,
		shape: slanted ? 'wedge' : 'box',
		y0: 0,
		y1: storeys * TOWN.storey,
		// A shop's piers are the wide windows' own (core/city/facade).
		facade: shops ? 'housewide' : facade,
		color: pick(rnd, COLOURS),
		shops,
		...(slanted && {
			slope: { side: pick(rnd, ['x0', 'x1', 'z0', 'z1'] as const), drop: range(rnd, 1, 1.6) }
		})
	};
	return {
		lot,
		archetype: slanted ? 'wedge' : 'block',
		roof: 'bare',
		parts: [part],
		parapet: !slanted && rnd() < 0.5
	};
}

/** Every house: the city's own, on the main street and the outer side streets, off the middle; then the middle's `homes`. */
function housesOf(
	rnd: Rnd,
	{ main, sides, streets }: ReturnType<typeof streetsOf>,
	homes: readonly Building[]
): Building[] {
	const roads = streets.map(roadOf);
	const middle = middleOf(sides);
	const outer = [sides[0]!, sides.at(-1)!];
	const out: Building[] = [];
	// Turn about: the main street, then a side street. Enough tries that every seed fills up.
	for (let k = 0; out.length < TOWN.houses - homes.length && k < 4000; k++) {
		const street = k % 2 ? main : outer[(k / 2) % outer.length]!;
		const lot = lotOn(rnd, street);
		const shops = street === main && rnd() < 0.35;
		if (close(lot, middle, 0) || roads.some((r) => close(lot, r, 0))) continue;
		if (out.some((b) => close(lot, b.lot, TOWN.gap))) continue;
		out.push(houseOn(rnd, lot, shops));
	}
	return [...out, ...homes];
}

/** What was left in the streets and yards: a dead lamp here and there, a few cars, some trees. */
function propsOf(
	seed: number,
	rnd: Rnd,
	streets: readonly Street[],
	houses: readonly Building[]
): Prop[] {
	// Which cars are still there (#2893): a stream of its own, so nothing else moves.
	const kept = seeded((seed ^ 0x28930c) >>> 0);
	const out: Prop[] = [];
	const roads = streets.map(roadOf);
	const on = (s: Street, along: number, across: number) =>
		s.axis === 'x' ? { x: along, z: s.at + across } : { x: s.at + across, z: along };
	/** `by` clear of every house and of every road but `own`, the one it stands on. */
	const clear = (p: { x: number; z: number }, own: Street | null, by: number) => {
		const spot = { x0: p.x, x1: p.x, z0: p.z, z1: p.z };
		return (
			roads.every((r, i) => streets[i] === own || !close(spot, r, by)) &&
			houses.every((b) => !close(spot, b.lot, by))
		);
	};
	const side = () => (rnd() < 0.5 ? -1 : 1);
	for (const s of streets) {
		const along = s.axis === 'x' ? Math.PI / 2 : 0;
		for (let a = s.from + range(rnd, 10, 30); a < s.to - 8; a += range(rnd, 45, 70)) {
			const p = on(s, a, side() * (s.width / 2 + 1.2));
			if (clear(p, s, 1))
				out.push({
					kind: 'lamp',
					...p,
					y: 0,
					yaw: Math.PI / 2 - along,
					size: 1,
					height: 7.5,
					color: 9
				});
		}
		const cars: Prop[] = [];
		for (let a = s.from + range(rnd, 15, 60); a < s.to - 12; a += range(rnd, 60, 130)) {
			const lane = side();
			const p = on(s, a, lane * (s.width / 4));
			const roll = rnd();
			const kind = roll < 0.5 ? 'car' : roll < 0.75 ? 'sedan' : 'van';
			// Left askew, facing the way its lane runs.
			const yaw = along + (lane > 0 ? 0 : Math.PI) + range(rnd, -0.2, 0.2);
			if (clear(p, s, 3))
				cars.push({ kind, ...p, y: 0, yaw, size: 1, height: 2, color: pick(rnd, COLOURS) });
		}
		for (let n = s === streets[0] ? LEFT.mainCars : 1; n > 0 && cars.length; n--)
			out.push(...cars.splice(Math.floor(kept() * cars.length), 1));
	}
	for (let k = 0; k < COVER.trees; k++) {
		const p = {
			x: range(rnd, -TOWN.mainReach, TOWN.mainReach),
			z: range(rnd, -TOWN.sideReach, TOWN.sideReach)
		};
		const size = range(rnd, 0.8, 1.2);
		const yaw = rnd() * Math.PI * 2;
		if (clear(p, null, 4)) out.push({ kind: 'tree', ...p, y: 0, yaw, size, height: 9, color: 10 });
	}
	// Bushy young trees gone wild in the yards (#2891), thinning out from the middle, on a stream of their own.
	const wild = seeded((seed ^ 0x28910c) >>> 0);
	for (let k = 0, left = COVER.saplings; left > 0 && k < 600; k++) {
		const p = {
			x: range(wild, -TOWN.mainReach, TOWN.mainReach),
			z: range(wild, -TOWN.sideReach, TOWN.sideReach)
		};
		const size = range(wild, 0.32, 0.5);
		const yaw = wild() * Math.PI * 2;
		if (wild() > greenAt(p.x, p.z) || !clear(p, null, 1.6)) continue;
		if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 3)) continue;
		out.push({ kind: 'tree', ...p, y: 0, yaw, size, height: 9 * size, color: 10 });
		left--;
	}
	return out;
}

/** The town for `seed`: the same seed, the same town. `yard`: with the yard beyond the mesa (#2905), for a run that starts there, or with the `opening` (#2913). `flowers` false: no Flower of Life in it (#3227); `barricades` false: none in its streets (#3270). */
export function townLayout(
	seed: number,
	yard: boolean | 'opening' = false,
	flowers = true,
	barricades = true
): CityLayout {
	const rnd = seeded((seed ^ 0x2889ea27) >>> 0);
	const plan = streetsOf(rnd);
	const { streets } = plan;
	const plots = layHomes(seed, plan.main, plan.sides);
	const roads = streets.map(roadOf);
	const residential = housesOf(
		rnd,
		plan,
		plots.map((p) => p.building)
	);
	// One small corporate office among the generated houses, with an exterior metal stair to its roof (#3444).
	const { buildings: withOffice, officeStair } = pickOffice(seed, residential, roads);
	// Standing ruins further out (#3405): appended after the houses so house indices stay intact,
	// and laid before props, land, garages, trucks, flowers and yards so all keep clear of them.
	const ruins = layRuins(seed, plan.main, plan.sides, roads, withOffice);
	const buildings = [...withOffice, ...ruins];
	const memory: RoofMemory = [];
	const roofs = buildings
		.flatMap((b, i) =>
			// A pre-built home or ruin's roof is its model's own (#2912, #3405); the office roof holds AC units (#3444).
			b.prefab || b.office
				? []
				: roofDressing(seed, i, b, EARTH_TOWN.castTop, memory, PALETTE.length)
		)
		.filter((p) => ROOF_KINDS.has(p.kind));
	const left = propsOf(seed, rnd, streets, buildings).filter(
		(p) => !atOfficeStair(officeStair, p.x, p.z, 1.5)
	);
	const houses = buildings.map((b) => b.lot);
	const occupied = [...houses, officeStair.rect];
	const land = townLand(seed, EARTH_TOWN.ground, roads, occupied, left).filter(
		// No dune in the mesa, nor before its mouth (#2905).
		({ kind, box: { center: c, half } }) => kind !== 'dune' || !atMesa(c.x, c.z, half.x)
	);
	const town = {
		streets,
		roads,
		houses: occupied,
		props: left,
		land,
		pavement: SIDEWALK,
		start: townSpawn().position
	};
	// Last of all (#2902), off everything else in it, then the trucks (#2903) off those, and the flowers (#3227) off both.
	const garages = layGarages(town);
	const trucks = layTrucks({ ...town, garages });
	const grown = layFlowers({ ...town, seed, garages, trucks });
	const base: CityLayout = {
		seed,
		streets,
		buildings,
		open: [],
		props: [...roofs, ...left],
		land,
		garages,
		trucks,
		officeStair,
		...(flowers ? { flowers: grown } : {}),
		...(barricades ? { barricades: true as const } : {}),
		mesa: layMesa(!!yard, yard === 'opening'),
		bridges: [],
		signs: [],
		// The type wants one; the locale says there is none, and nothing draws it.
		windowWall: { x: EARTH_TOWN.ground.x1, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		locale: EARTH_TOWN
	};
	const alpha = layAlphaWreck(base);
	const layout: CityLayout = { ...base, alpha };
	// The yards (#2912) off all of that, and off the flowers' ground whether they grow or not.
	return { ...layout, yards: layYards({ ...layout, flowers: grown }, plots) };
}

/** The Cyclone from where the pilot starts (m): this far ahead, and this far to their right (#2894). */
const CYCLONE_SPOT = { ahead: 4.5, right: 1.5 } as const;

/** Where the Cyclone stands as a run starts (#2894): in the pilot's view from `spawn`, facing as they do. */
export function cycloneSpot(spawn: SpawnPose): {
	x: number;
	y: number;
	z: number;
	heading: number;
} {
	const { x, y, z } = spawn.position;
	const { y: s, w: c } = spawn.orientation;
	const heading = 2 * Math.atan2(s, c);
	const { ahead, right } = CYCLONE_SPOT;
	return {
		x: x + Math.sin(heading) * ahead + Math.cos(heading) * right,
		y,
		z: z + Math.cos(heading) * ahead - Math.sin(heading) * right,
		heading
	};
}

/** The pilot's soles at (x, z), looking along `yaw` (radians, 0 = +z). */
const standing = (x: number, z: number, yaw: number): SpawnPose => ({
	position: { x, y: 0, z },
	orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
});

/**
 * Where the pilot starts: the west end of the main street, looking down it.
 * `?at=` (capture and bench only) picks a pose instead: `edge` (Mach's, #2889)
 * at the east end facing out over the longest open ground, `outside` on the
 * open ground to the west, looking back at the town, `mouth` just inside the
 * mesa's tunnel, looking out. `?at=chase` (#2906, `sim`) is the menu's start: riding in
 * from just outside the ruins, hunted (./invidWaves). `?at=yard` (#2905, `sim`) is the yard beyond the mesa,
 * `?at=opening` (#2913, `sim`) the opening there.
 */
export function townSpawn(search = ''): SpawnPose {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	const mesa = pickMesaStart(search);
	if (mesa === 'yard') return standing(YARD_START.x, YARD_START.z, Math.PI / 2);
	if (mesa === 'opening') {
		const { x, z, heading } = openingStart();
		return standing(x, z, heading);
	}
	if (mesa === 'mouth') {
		const { x, z } = fromMesa('town', -22, 0);
		return standing(x, z, Math.PI / 2);
	}
	if (at === 'chase') {
		const { x, z } = chaseStart();
		return standing(x, z, Math.PI / 2);
	}
	if (at === 'edge') return standing(TOWN.mainReach + 5, 0, Math.PI / 2);
	if (at === 'outside') return standing(-TOWN.mainReach - 150, -120, Math.PI / 2 - 0.35);
	return standing(-TOWN.mainReach + 4, 0, Math.PI / 2);
}
