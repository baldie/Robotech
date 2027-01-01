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
import { atHangar, hangarApron, hangarPlan, layHangar } from './alphaHangar';
import { layAlphaWreck } from './alphaWreck';
import { atOfficeStair, pickOffice } from './officeStair';
import { BLOCKS, downtownOf, homeZonesOf, lanesOf, layHomes } from './homeBlocks';
import { layRuins } from './ruinBlocks';
import { layYards } from './yards';
import { LEFT } from './leftStreets';
import { layFlowers, PATCH } from './flowers';
import { atGarage } from './garage';
import { atHive, hiveFlowersOff, hiveRects, layHive, placeHive } from './hive';
import { atMesa, fromMesa, pickMesaStart, YARD_START } from './mesa';
import { layMesa } from './mesaWorld';
import { openingStart } from './opening';
import { OPEN_GROUND } from './openGround';
import { STORM } from './storm';
import { atTruck, layStops } from './trucks';
import { chaseStart } from './invidWaves';

/** The ground reaches this far past where the storm is drawn standing (m), so sand meets its foot. */
const PAST = 40;
const REACH = STORM.wall + PAST;
/** All that is built, felled or planted stands inside this (m): x wider along the spine, z matching the ruins ring (#3815). */
const BUILT = { x: 650, z: 520 } as const;

/** The town's place: flat ground with nothing over it, and a sandstorm round it (./storm). */
export const EARTH_TOWN: Locale = {
	ground: { x0: -REACH - RINGS.spine, x1: REACH + RINGS.spine, z0: -REACH, z1: REACH },
	built: { x0: -BUILT.x, x1: BUILT.x, z0: -BUILT.z, z1: BUILT.z },
	wallBands: [],
	esplanade: 0,
	windowDepth: 0,
	sky: 200,
	// Over a six-storey downtown roof (24 m) and any tank or headhouse on it (#3815).
	castTop: 36,
	shell: false,
	smallTown: true,
	abandoned: true
};

export const TOWN = {
	/** Road widths (m), for a bike and a person on foot: the city's 26 to 52 are for robots. */
	main: 8,
	downtown: 7,
	side: 6,
	/** How far the main street runs each way from the middle, and a side street each way from it (~2.5x ground footprint, #3815). */
	mainReach: 300,
	sideReach: 200,
	/** Where the side streets cross the main one (west to east): outer dirt avenues, downtown edge streets, and the central avenue (#3815). */
	sides: [-208, -98, 0, 98, 208],
	jitter: 4,
	/** Every house/building in it (excluding standing ruins): 19 suburban prefab homes, 22 downtown buildings, and 23 transition/outskirts houses (#3815). */
	houses: 64,
	/** How many generated buildings fill the four central downtown blocks. */
	downtownCount: 22,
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

/** The main street, the five side streets from west to east, then the inner and outer east-west cross streets (#2912, #3815). */
function streetsOf(rnd: Rnd): { main: Street; sides: Street[]; streets: [Street, ...Street[]] } {
	const { main, downtown, side, mainReach, sideReach, sides, jitter } = TOWN;
	// Every side street reaches past the outer dirt lanes so every intersection connects.
	const arm = () => Math.round(sideReach * range(rnd, 0.9, 1));
	const across = sides.map((x, i): Street => {
		const isCenter = i === 2;
		const isDowntown = i >= 1 && i <= 3;
		const width = isCenter ? main : isDowntown ? downtown : side;
		const at = Math.round(x + range(rnd, -jitter, jitter));
		const paved: readonly [number, number] | null = isDowntown
			? [-(BLOCKS.lane + BLOCKS.pavedPad), BLOCKS.lane + BLOCKS.pavedPad]
			: null;
		return {
			axis: 'z',
			at,
			width,
			median: 0,
			from: -arm(),
			to: arm(),
			paved
		};
	});
	const first: Street = {
		axis: 'x',
		at: 0,
		width: main,
		median: 0,
		from: -mainReach,
		to: mainReach,
		paved: [across[1]!.at - BLOCKS.pavedPad, across[3]!.at + BLOCKS.pavedPad]
	};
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

/** A lot somewhere along `s` (within `[from, to]`), fronting it on `side` (or random if 0). */
function lotOn(
	rnd: Rnd,
	s: Street,
	span?: readonly [number, number],
	forcedSide: -1 | 0 | 1 = 0,
	commercial = false
): Rect {
	// Any smaller and the stair in a house's middle (core/city/stairFrame) stands in the way of its doors.
	const deep = Math.round(range(rnd, commercial ? 17 : 16, commercial ? 21 : 20));
	const wide = Math.round(range(rnd, deep < 18 ? 17 : 15, commercial ? 22 : 21));
	const lo = (span ? span[0] : s.from) + 4;
	const hi = (span ? span[1] : s.to) - 4 - wide;
	const along = Math.round(hi > lo ? range(rnd, lo, hi) : lo);
	const side = forcedSide || (rnd() < 0.5 ? -1 : 1);
	const front = s.at + side * (s.width / 2 + SIDEWALK);
	const [c0, c1] = side > 0 ? [front, front + deep] : [front - deep, front];
	return s.axis === 'x'
		? { x0: along, x1: along + wide, z0: c0, z1: c1 }
		: { x0: c0, x1: c1, z0: along, z1: along + wide };
}

function buildingOn(
	rnd: Rnd,
	lot: Rect,
	storeys: number,
	shops: boolean,
	downtown: boolean
): Building {
	// Taller downtown blocks stay crisp flat-roofed commercial/apartment buildings with parapets;
	// 2–3 storey outer houses keep a mix of slanted and flat roofs.
	const slanted = !downtown && storeys > 1 && storeys <= 3 && rnd() < 0.4;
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
		parapet: !slanted && (downtown && storeys >= 4 ? rnd() < 0.8 : rnd() < 0.5)
	};
}

/** Storeys for a downtown building by its distance from the central crossing (0, 0): tallest right at the center. */
function downtownStoreys(rnd: Rnd, lot: Rect): number {
	const d = Math.hypot((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2);
	const roll = rnd();
	if (d < 62) return roll < 0.3 ? 4 : roll < 0.72 ? 5 : 6;
	if (d < 92) return roll < 0.45 ? 3 : roll < 0.85 ? 4 : 5;
	return roll < 0.65 ? 3 : 4;
}

/** Storeys for a transition/outskirts house by its distance from the center: stepping down to 1-storey outskirts. */
function outskirtsStoreys(rnd: Rnd, lot: Rect): number {
	const d = Math.hypot((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2);
	const roll = rnd();
	if (d < 165) return roll < 0.25 ? 1 : roll < 0.8 ? 2 : 3;
	if (d < 215) return roll < 0.6 ? 1 : 2;
	return roll < 0.85 ? 1 : 2;
}

/**
 * Every building in town (excluding standing ruins):
 * 1. Taller downtown buildings (3–6 storeys) concentrated across the 4 central paved blocks.
 * 2. Lower transition & outskirts houses (1–3 storeys, mostly 1–2 toward the edge) across the
 *    north/south blocks, outer corners, and outer street arms.
 * 3. The 19 worn suburban prefab homes (`homes`) in the west & east blocks flanking downtown.
 */
function housesOf(
	rnd: Rnd,
	{ main, sides, streets }: ReturnType<typeof streetsOf>,
	homes: readonly Building[]
): Building[] {
	const roads = streets.map(roadOf);
	const downtown = downtownOf(sides);
	const homeZones = homeZonesOf(sides);
	const [westOut, westDt, center, eastDt, eastOut] = sides as [
		Street,
		Street,
		Street,
		Street,
		Street
	];
	const innerSouth = streets[6]!;
	const innerNorth = streets[7]!;
	const outerSouth = streets[8]!;
	const outerNorth = streets[9]!;
	const dtOut: Building[] = [];
	const outerOut: Building[] = [];

	const insideDowntown = (lot: Rect) =>
		lot.x0 >= downtown.x0 &&
		lot.x1 <= downtown.x1 &&
		lot.z0 >= downtown.z0 &&
		lot.z1 <= downtown.z1;

	const clearOf = (lot: Rect) =>
		!roads.some((r) => close(lot, r, 0)) &&
		!dtOut.some((b) => close(lot, b.lot, TOWN.gap)) &&
		!outerOut.some((b) => close(lot, b.lot, TOWN.gap));

	// 1a. Four skyline anchor buildings framing the central intersection (0, 0), 5–6 storeys tall.
	const anchorHeights = rnd() < 0.5 ? [6, 5, 5, 6] : [5, 6, 6, 5];
	let aIdx = 0;
	for (const sx of [-1, 1] as const) {
		for (const sz of [-1, 1] as const) {
			const storeys = anchorHeights[aIdx++]!;
			const deep = Math.round(range(rnd, 18, 21));
			const wide = Math.round(range(rnd, 18, 22));
			const pad = Math.round(range(rnd, 1, 5));
			const xEdge = center.at + sx * (center.width / 2 + SIDEWALK + pad);
			const [x0, x1] = sx > 0 ? [xEdge, xEdge + wide] : [xEdge - wide, xEdge];
			const zEdge = main.at + sz * (main.width / 2 + SIDEWALK);
			const [z0, z1] = sz > 0 ? [zEdge, zEdge + deep] : [zEdge - deep, zEdge];
			const lot: Rect = { x0, x1, z0, z1 };
			if (insideDowntown(lot) && clearOf(lot)) {
				dtOut.push(buildingOn(rnd, lot, storeys, true, true));
			}
		}
	}

	// 1b. Fill the four central downtown blocks along their paved streets.
	const dtFronts: readonly {
		readonly s: Street;
		readonly span: readonly [number, number];
		readonly side: -1 | 0 | 1;
		readonly shopRate: number;
	}[] = [
		{ s: main, span: [westDt.at, eastDt.at], side: 0, shopRate: 0.65 },
		{ s: center, span: [innerSouth.at, innerNorth.at], side: 0, shopRate: 0.55 },
		{ s: innerSouth, span: [westDt.at, eastDt.at], side: 1, shopRate: 0.35 },
		{ s: innerNorth, span: [westDt.at, eastDt.at], side: -1, shopRate: 0.35 },
		{ s: westDt, span: [innerSouth.at, innerNorth.at], side: 1, shopRate: 0.35 },
		{ s: eastDt, span: [innerSouth.at, innerNorth.at], side: -1, shopRate: 0.35 }
	];
	for (let k = 0; dtOut.length < TOWN.downtownCount && k < 5000; k++) {
		const f = dtFronts[k % dtFronts.length]!;
		const lot = lotOn(rnd, f.s, f.span, f.side, true);
		const shops = rnd() < f.shopRate;
		if (!insideDowntown(lot) || !clearOf(lot)) continue;
		dtOut.push(buildingOn(rnd, lot, downtownStoreys(rnd, lot), shops, true));
	}

	// 2a. An outskirts house near the west approach so the edge reads inhabited right beside spawn
	// and the starting Cyclone's engine startles the nearest roof flock (#3239).
	{
		const side = rnd() < 0.5 ? -1 : 1;
		const deep = Math.round(range(rnd, 16, 18));
		const wide = Math.round(range(rnd, 17, 19));
		const x0 = Math.round(range(rnd, -TOWN.mainReach + 12, -TOWN.mainReach + 20));
		const zEdge = main.at + side * (main.width / 2 + SIDEWALK);
		const [z0, z1] = side > 0 ? [zEdge, zEdge + deep] : [zEdge - deep, zEdge];
		const lot: Rect = { x0, x1: x0 + wide, z0, z1 };
		if (clearOf(lot)) outerOut.push(buildingOn(rnd, lot, 1, false, false));
	}

	// 2b. Transition & outskirts houses across the north/south blocks, outer corners, and outer street arms.
	const outerFronts: readonly {
		readonly s: Street;
		readonly span: readonly [number, number];
		readonly side: -1 | 0 | 1;
	}[] = [
		{ s: innerSouth, span: [westOut.at, eastOut.at], side: -1 },
		{ s: innerNorth, span: [westOut.at, eastOut.at], side: 1 },
		{ s: outerSouth, span: [westOut.at, eastOut.at], side: 0 },
		{ s: outerNorth, span: [westOut.at, eastOut.at], side: 0 },
		{ s: main, span: [main.from + 24, westOut.at], side: 0 },
		{ s: main, span: [eastOut.at, main.to - 24], side: 0 },
		{ s: westOut, span: [westOut.from, westOut.to], side: 0 },
		{ s: eastOut, span: [eastOut.from, eastOut.to], side: 0 },
		{ s: center, span: [center.from, innerSouth.at], side: 0 },
		{ s: center, span: [innerNorth.at, center.to], side: 0 },
		{ s: westDt, span: [westDt.from, innerSouth.at], side: 0 },
		{ s: eastDt, span: [innerNorth.at, eastDt.to], side: 0 }
	];
	const outerTarget = TOWN.houses - homes.length - dtOut.length;
	for (let k = 0; outerOut.length < outerTarget && k < 8000; k++) {
		const f = outerFronts[k % outerFronts.length]!;
		const lot = lotOn(rnd, f.s, f.span, f.side, false);
		const shops = f.s === main && rnd() < 0.2;
		if (
			close(lot, downtown, 0) ||
			homeZones.some((z) => close(lot, z, 0)) ||
			// Keep the west & east main street spawn/edge ends open.
			((lot.x0 < -TOWN.mainReach + 26 || lot.x1 > TOWN.mainReach - 26) &&
				lot.z0 < 18 &&
				lot.z1 > -18) ||
			!clearOf(lot)
		)
			continue;
		outerOut.push(buildingOn(rnd, lot, outskirtsStoreys(rnd, lot), shops, false));
	}
	return [...outerOut, ...dtOut, ...homes];
}

/** An Invid's own width and a grown trunk's half (m): room to go by between a tree and a wall. */
const PASSES = 2 * (OPEN_GROUND.body + OPEN_GROUND.clear) + 0.45;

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
	/** Whether a trunk at `p` leaves an Invid no way between it and a home, whose back door may be there (#3815). */
	const shutsIn = (p: { x: number; z: number }) =>
		houses.some((b) => b.prefab && close({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, b.lot, PASSES));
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
			const kind = roll < 0.4 ? 'car' : roll < 0.7 ? 'sedan' : 'van';
			// Left askew, facing the way its lane runs.
			const yaw = along + (lane > 0 ? 0 : Math.PI) + range(rnd, -0.2, 0.2);
			if (clear(p, s, 3))
				cars.push({ kind, ...p, y: 0, yaw, size: 1, height: 2, color: pick(rnd, COLOURS) });
		}
		for (let n = s === streets[0] ? LEFT.mainCars : 1; n > 0 && cars.length; n--)
			out.push(...cars.splice(Math.floor(kept() * cars.length), 1));
	}
	if (!out.some((p) => p.kind === 'van')) {
		const idx = out.findIndex((p) => p.kind === 'car' || p.kind === 'sedan');
		if (idx >= 0) out[idx] = { ...out[idx]!, kind: 'van' };
	}
	for (let k = 0; k < COVER.trees; k++) {
		const p = {
			x: range(rnd, -TOWN.mainReach, TOWN.mainReach),
			z: range(rnd, -TOWN.sideReach, TOWN.sideReach)
		};
		const size = range(rnd, 0.8, 1.2);
		const yaw = rnd() * Math.PI * 2;
		if (!clear(p, null, 4) || shutsIn(p)) continue;
		// Two trunks grown into one are a perch to stand on (#3815).
		if (out.some((o) => o.kind === 'tree' && Math.hypot(o.x - p.x, o.z - p.z) < 3)) continue;
		out.push({ kind: 'tree', ...p, y: 0, yaw, size, height: 9, color: 10 });
	}
	// Bushy young trees gone wild in the yards (#2891), thinning out from the middle, on a stream of their own.
	const wild = seeded((seed ^ 0x28910c) >>> 0);
	for (let k = 0, left = COVER.saplings; left > 0 && k < 1200; k++) {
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

/** The town for `seed`: the same seed, the same town. `yard`: with the yard beyond the mesa (#2905), for a run that starts there, or with the `opening` (#2913). `flowers` false: no Flower of Life in it (#3227); `barricades` false: none in its streets (#3270). `wholeGas`: its gas stations stand whole (#4019), for pumps that blow. `alphaHives`: with the Alpha Fighter's hangar (#4362). With it, the Invid hive in its crater too (#4365). */
export function townLayout(
	seed: number,
	yard: boolean | 'opening' = false,
	flowers = true,
	barricades = true,
	wholeGas = false,
	alphaHives = false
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
	// The hive (#4365) before them, so that they fill in round its crater.
	const start = townSpawn().position;
	const lots = withOffice.map((b) => b.lot);
	const crater = alphaHives ? placeHive(seed, [...roads, ...lots], start) : null;
	const laid = crater && layHive(seed, crater, [...roads, ...lots]);
	const ruins = layRuins(seed, plan.main, plan.sides, roads, withOffice, wholeGas, laid?.hive);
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
	const houses = buildings.map((b) => b.lot);
	const hiveGround = laid ? hiveRects(laid.hive) : [];
	// The hangar with the Alpha Fighter in it (#4362): off all that is built, and everything from here on off it.
	const hangar = alphaHives
		? layHangar({
				seed,
				streets,
				roads,
				built: [...houses, officeStair.rect, ...hiveGround]
			})
		: undefined;
	const left = propsOf(seed, rnd, streets, buildings).filter(
		(p) =>
			!atOfficeStair(officeStair, p.x, p.z, 1.5) &&
			!atHangar(hangar, p.x, p.z, 1.5) &&
			// Nothing of the town's stands in the crater, but what is up on a roof.
			!atHive(laid?.hive, p.x, p.z, 2)
	);
	const built = [
		...houses,
		officeStair.rect,
		...(hangar ? [hangarPlan(hangar), hangarApron(hangar)] : [])
	];
	const occupied = [...built, ...hiveGround];
	const ground = townLand(seed, EARTH_TOWN.ground, roads, occupied, left).filter(
		// No dune in the mesa, nor before its mouth (#2905).
		({ kind, box: { center: c, half } }) => kind !== 'dune' || !atMesa(c.x, c.z, half.x)
	);
	const land = laid ? [...ground, ...laid.land] : ground;
	const town = {
		streets,
		roads,
		houses: occupied,
		props: left,
		land,
		pavement: SIDEWALK,
		start
	};
	// Last of all (#2902, #2903, #3435), off everything else in it: three shared stops (garage + truck + kit), and the flowers (#3227) off them.
	const { garages, trucks } = layStops(town);
	const own = layFlowers({ ...town, seed, garages, trucks });
	// The hive's after the town's own, which keep their places in `Flowers.torn`.
	const wild = laid
		? hiveFlowersOff(laid, [...roads, ...built]).filter(
				(p) =>
					!atGarage(garages, p.x, p.z, PATCH.spread) && !atTruck(trucks, p.x, p.z, PATCH.spread)
			)
		: [];
	const grown = [...own, ...wild];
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
		...(hangar ? { hangar } : {}),
		...(flowers ? { flowers: grown } : {}),
		...(barricades ? { barricades: true as const } : {}),
		mesa: layMesa(!!yard, yard === 'opening'),
		...(laid ? { hive: laid.hive } : {}),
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
