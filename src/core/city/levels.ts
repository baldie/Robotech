import { seeded } from '../breach/random';
import { withTunnel } from './tunnel';
import { withShopSigns } from '../cassette/shopSigns';
import { withFlatShopRoofs } from '../cassette/shopRoofs';
import { hitsWay, onWay } from './ways';
import { hullCut, inBand } from './hull';
import { flatSpan, takesOpening, wallTopAt } from './stairFrame';
import { BRIDGE_DOOR } from './bridgeDoor';
import {
	AIRSPACE,
	avenueClear,
	CITY,
	cityLayout,
	hitsSpan,
	SIDEWALK,
	type Bridge,
	type Building,
	type CityLayout,
	type CityOptions,
	type Part,
	type Prop,
	type Rect,
	type Street
} from './layout';

/**
 * Macross City built up over itself (#297): ground at different levels, more
 * bridges, and an elevated tram line. The hold's floor is a deck, not land, so
 * every change of level is built structure: terraces behind retaining walls,
 * road ramps and stairs, garden and plaza decks, the cuts between raised
 * blocks and the road bridges across them.
 *
 * A pass over the city `cityLayout` lays out, on a random stream of its own:
 * the same seed is the same city with or without its levels, which is what the
 * Options toggle compares. Nothing goes below the street: the hold's floor is
 * solid (#295), so a "sunken" street is one left at street level between two
 * raised blocks.
 *
 * The rises and grades are mecha-scale, like the streets: a Guardian's legs
 * reach 3.5 m out from its pivot and step 1.2 m, so a flight it can climb rises
 * less than 1.2 m over 3.5 m.
 */
export type Side = 'x0' | 'x1' | 'z0' | 'z1';

/** A raised block or deck: solid from the street up to `y`. */
export interface Terrace extends Rect {
	readonly y: number;
	/** `district`: a whole block, sidewalks and all, its buildings standing on it. `deck`: a park's or plaza's ground. */
	readonly kind: 'district' | 'deck';
}

/** A road ramp or a flight of stairs against a terrace's wall, climbing along it. */
export interface Ramp extends Rect {
	readonly kind: 'road' | 'stairs';
	/** The end that is up, level with the terrace. */
	readonly high: Side;
	/** The side against the terrace's wall. */
	readonly wall: Side;
	readonly y0: number;
	readonly y1: number;
	/** Each step's rise: the collision's, and the stairs' as drawn. */
	readonly riser: number;
}

/** A road bridge across a cut, level with the terraces it joins. */
export interface Overpass extends Rect {
	/** The road's surface. */
	readonly y: number;
	/** The way across it: 'x' spans a street running along z. */
	readonly axis: 'x' | 'z';
}

export interface Station {
	readonly x0: number;
	readonly x1: number;
	/** Its stair from the street (#932): see `stairOf`. */
	readonly stair: StationStair;
}

/**
 * Which way a station's switchback stair (#932) stands off it: past its `x1`
 * end (`dir` 1) or before its `x0` (-1), on the +z (`side` 1) or -z side of
 * the beam. It stays under the platform's own strip of the street, between
 * the beam and the platform's outer edge, so the lanes beyond and the
 * pavement stay clear.
 */
export interface StationStair {
	readonly dir: 1 | -1;
	readonly side: 1 | -1;
}

/**
 * The elevated tram (#297): two parallel beams along a street (#1016), one
 * track each either side of its crown, on pylons, with island stations
 * between them, and a train on each track shuttling between the end stations,
 * the second always running the other way (core/city/trams). Invented for
 * this game (Canon.md): no canon source shows transit in the hold.
 */
export interface Tram {
	/** The street's centre line: the island platforms' middle, between the two tracks. */
	readonly z: number;
	readonly x0: number;
	readonly x1: number;
	/** The beams' top, which the trains run on. */
	readonly y: number;
	/** x of each place for a pylon down the crown, as the line was laid (`tramPylons`: those that stand). */
	readonly pylons: readonly number[];
	/** In order along x. */
	readonly stations: readonly Station[];
}

export interface Levels {
	readonly terraces: readonly Terrace[];
	readonly ramps: readonly Ramp[];
	readonly overpasses: readonly Overpass[];
	readonly tram: Tram | null;
}

/** A district's rise: two storeys, so its facades' storeys line up with the street's. */
export const TERRACE_RISE = 8;
/** A park or plaza deck's: one storey. */
export const DECK_RISE = 4;
/**
 * Road ramps: a gentle grade on a fine collision staircase. 10 m wide, because
 * a Guardian's graze sphere keeps it 7 m off a wall taller than its knees, and
 * its soles must still be over the ramp there.
 */
export const ROAD_RAMP = { width: 10, grade: 1 / 6, riser: 0.25 } as const;
/**
 * Stairs: mecha-scale steps, 0.4 m risers on 2 m treads, as wide as a ramp.
 * Steeper, and the steps within a Guardian's legs' reach (3.5 m) would rise
 * past its 1.2 m step and stop it like a wall.
 */
export const STAIRS = { width: 10, grade: 0.2, riser: 0.4 } as const;
export const OVERPASS = { width: 16, depth: 1.2 } as const;
/** How high anything spanning an ordinary street keeps its underside (#243's clearance). */
export const CLEARANCE = 24;
export const TRAM = {
	/** The beam's top: its underside clears a fighter at 16 m and the highway's. */
	y: 30,
	beam: 3,
	depth: 2.2,
	pylon: 1.2,
	pylonStep: 40,
	/** A station's length, and its island platform's width between the two tracks (#1016). */
	station: 60,
	platform: 4.5,
	/**
	 * Each track's centre off the street's crown (#1016): the island's half
	 * width, a hand's gap, and half a car. The beams run under the tracks.
	 */
	track: 4.5 / 2 + 0.25 + 3.6 / 2,
	/** The platform's top over the beam's: the cars' floor. */
	floor: 0.8,
	/** The canopy's underside over the beam's top. */
	canopy: 6.5,
	car: { length: 15, width: 3.6, height: 3.8, gap: 1.2, skirt: 1.2 },
	cars: 3,
	/**
	 * The train's top speed (m/s), its acceleration at the height of a ramp
	 * (m/s^2: the ramps are smooth, #1016, so this is their peak, not their
	 * mean), and its wait at each station, doors and all (s). Pacing guesses.
	 */
	speed: 22,
	accel: 2,
	dwell: 9
} as const;

/**
 * The stations' stairs (#932): two flights and a landing between them, the
 * second flight doubling back beside the first, at human scale: a 0.22 m
 * riser (the pilot steps 0.45) on a 0.3 m tread. The first flight climbs
 * away from the station next to the beam, under the pylons' heads; the
 * second comes back on the platform's outer half, over their heads' reach.
 */
export const TRAM_STAIR = {
	riser: 0.22,
	tread: 0.3,
	/** A landing's length along the beam. */
	landing: 2.4,
	/** A step's or a landing's slab under its top. */
	slab: 0.35,
	/** The posts under the landings. */
	post: 0.5,
	/** Every stair's side of the beam: the -z lanes stay clear to fly under it. */
	side: 1
} as const;

/** A step or a landing of a station's stair (#932): its top `y`, its slab under it. */
export interface StairSlab extends Rect {
	readonly y: number;
}

/** A station's stair, laid out (#932): its steps from the street up, the landings, the posts. */
export interface TramStairParts {
	/** The whole stair on plan. */
	readonly rect: Rect;
	/** Every step, from the street up, then the two landings, mid then top. */
	readonly steps: readonly StairSlab[];
	readonly landings: readonly StairSlab[];
	/** The posts from the street up under the landings: plan and top. */
	readonly posts: readonly StairSlab[];
	/** The street at its foot, and its first flight's direction up (+1 along x or -1). */
	readonly foot: { readonly x: number; readonly z: number; readonly up: 1 | -1 };
}

/** The platform's top: the cars' floor (#297). */
export const platformTop = (tram: Tram) => tram.y + TRAM.floor;

/** The island platform's edge either side of the crown (#1016): its half width. */
export const PLATFORM_EDGE = TRAM.platform / 2;

/** The two tracks (#1016): 0 on the -z side of the crown, 1 on the +z. */
export const TRACKS = [0, 1] as const;
export type Track = (typeof TRACKS)[number];

/** Which side of the crown a track runs: -1 or 1. */
export const trackSide = (k: Track): 1 | -1 => (k === 0 ? -1 : 1);

/** A track's centre line: its beam's and its cars' (#1016). */
export const trackZ = (tram: Tram, k: Track) => tram.z + trackSide(k) * TRAM.track;

/**
 * Every pylon on plan: down the street's crown, its head out under both
 * beams (#1016). The stations' stairs stand between the beams, where the
 * pylons do, so none stands in a stair's way.
 */
export function tramPylons(tram: Tram): { x: number; z: number }[] {
	const rects = tram.stations.map((s) => stairOf(tram, s).rect);
	return tram.pylons
		.filter((x) => rects.every((r) => x + TRAM.pylon + 1 < r.x0 || x - TRAM.pylon - 1 > r.x1))
		.map((x) => ({ x, z: tram.z }));
}

/** A pylon's head (#1016): this far either side of the crown, under both beams. */
export const PYLON_HEAD = TRAM.track + TRAM.beam / 2;

/**
 * A station's stair, laid out (#932). From the station's end along the line:
 * the top landing, level with the island platform; then the two flights side
 * by side between the beams (#1016), the first rising away from the station
 * from the street on the island's `-side` half, the second rising back toward
 * it on the `side` half; then the mid landing that joins them.
 */
export function stairOf(tram: Tram, station: Station): TramStairParts {
	const { dir, side } = station.stair;
	const { riser, tread, landing, slab, post } = TRAM_STAIR;
	const top = platformTop(tram);
	const n = Math.ceil(top / 2 / riser - 1e-9);
	const rise = top / 2 / n;
	const run = n * tread;
	const end = dir > 0 ? station.x1 : station.x0;
	const at = (d: number) => end + dir * d;
	const xr = (a: number, b: number) => ({ x0: Math.min(at(a), at(b)), x1: Math.max(at(a), at(b)) });
	const zr = (a: number, b: number) => {
		const p = tram.z + side * a,
			q = tram.z + side * b;
		return { z0: Math.min(p, q), z1: Math.max(p, q) };
	};
	const inner = -PLATFORM_EDGE;
	const outer = PLATFORM_EDGE;
	const mid = (inner + outer) / 2;
	const steps: StairSlab[] = [];
	// The first flight: up away from the station.
	for (let k = 0; k < n; k++)
		steps.push({
			...xr(landing + k * tread, landing + (k + 1) * tread),
			...zr(inner, mid),
			y: (k + 1) * rise
		});
	// The second, beside it: up back toward the station.
	for (let k = 0; k < n; k++)
		steps.push({
			...xr(landing + run - (k + 1) * tread, landing + run - k * tread),
			...zr(mid, outer),
			y: top / 2 + (k + 1) * rise
		});
	const landings: StairSlab[] = [
		{ ...xr(landing + run, 2 * landing + run), ...zr(inner, outer), y: top / 2 },
		{ ...xr(0, landing), ...zr(inner, outer), y: top }
	];
	const posts: StairSlab[] = [
		// Under the mid landing's far edge, both sides.
		{
			...xr(2 * landing + run - post, 2 * landing + run),
			...zr(inner, inner + post),
			y: top / 2 - slab
		},
		{
			...xr(2 * landing + run - post, 2 * landing + run),
			...zr(outer - post, outer),
			y: top / 2 - slab
		},
		// Under the top landing's outer corner: its inner side is the platform's.
		{ ...xr(landing - post, landing), ...zr(outer - post, outer), y: top - slab }
	];
	return {
		rect: { ...xr(0, 2 * landing + run), ...zr(inner, outer) },
		steps,
		landings,
		posts,
		foot: { x: at(landing), z: tram.z + side * ((inner + mid) / 2), up: dir }
	};
}

/** Every station's stair on plan (#932), each grown by `by`: what the street's dressing keeps off. */
export const tramStairRects = (tram: Tram | null, by = 0): Rect[] =>
	tram ? tram.stations.map((s) => grow(stairOf(tram, s).rect, by)) : [];

export const NO_LEVELS: Levels = { terraces: [], ramps: [], overpasses: [], tram: null };

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();

/**
 * Macross City for `seed`: the street grid built up with its levels (#297), its
 * avenue and superblocks (#664), its two cassette shops signed for their trade
 * (#784) and flat-roofed under their billboards (#893), and with `tunnel` its
 * road tunnel (#671).
 */
export function macrossCity(seed: number, options: CityOptions = {}): CityLayout {
	const city = withFlatShopRoofs(withShopSigns(withLevels(cityLayout(seed, options), options)));
	// The road tunnel (#671): after the levels, so its mouths keep off the tram and the ramps.
	return options.tunnel ? withTunnel(city) : city;
}

/** The levels of a city: none on a flat one. */
export function levelsOf(layout: CityLayout): Levels {
	return layout.levels ?? NO_LEVELS;
}

/** The ground's height at (x, z): the street, or the terrace or deck standing there. */
export function groundAt(layout: CityLayout, x: number, z: number): number {
	let y = 0;
	for (const t of levelsOf(layout).terraces)
		if (x >= t.x0 && x <= t.x1 && z >= t.z0 && z <= t.z1) y = Math.max(y, t.y);
	return y;
}

/**
 * The top of a road ramp or a flight of stairs at (x, z), as drawn
 * (render/city/build `ramp`): a road ramp smooth from its foot to its top, a
 * flight's treads each a riser over the one below (world/structure `steps`).
 * Null off its plan. What a loose thing lies on there (#4491, the brass).
 */
export function rampTopAt(r: Ramp, x: number, z: number): number | null {
	if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return null;
	const [a, b, s] = r.high[0] === 'x' ? [r.x0, r.x1, x] : [r.z0, r.z1, z];
	const t = Math.min(1, Math.max(0, r.high[1] === '1' ? (s - a) / (b - a) : (b - s) / (b - a)));
	if (r.kind === 'road') return r.y0 + (r.y1 - r.y0) * t;
	const n = Math.max(1, Math.ceil((r.y1 - r.y0) / r.riser - 1e-9));
	const k = Math.min(n - 1, Math.floor(t * n));
	return r.y0 + ((k + 1) * (r.y1 - r.y0)) / n;
}

const inside = (r: Rect, x: number, z: number, slack = 0) =>
	x >= r.x0 - slack && x <= r.x1 + slack && z >= r.z0 - slack && z <= r.z1 + slack;
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const grow = (r: Rect, by: number): Rect => ({
	x0: r.x0 - by,
	x1: r.x1 + by,
	z0: r.z0 - by,
	z1: r.z1 + by
});

interface Block extends Rect {
	readonly i: number;
	readonly j: number;
}

interface Grid {
	/** Streets along z (x = at), west to east, and along x (z = at), south to north. */
	readonly across: readonly Street[];
	readonly along: readonly Street[];
	readonly blocks: readonly Block[];
	readonly at: (i: number, j: number) => Block | undefined;
}

function gridOf(layout: CityLayout): Grid {
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const blocks: Block[] = [];
	for (let i = 0; i + 1 < across.length; i++)
		for (let j = 0; j + 1 < along.length; j++)
			blocks.push({
				i,
				j,
				x0: across[i]!.at + across[i]!.width / 2,
				x1: across[i + 1]!.at - across[i + 1]!.width / 2,
				z0: along[j]!.at + along[j]!.width / 2,
				z1: along[j + 1]!.at - along[j + 1]!.width / 2
			});
	const n = along.length - 1;
	return { across, along, blocks, at: (i, j) => (j >= 0 && j < n ? blocks[i * n + j] : undefined) };
}

/** The city with its levels: terraces, ramps, decks, cuts and their bridges, footbridges, the tram. */
export function withLevels(
	layout: CityLayout,
	{ landings = true }: Pick<CityOptions, 'landings'> = {}
): CityLayout {
	const rnd = seeded((layout.seed ^ 0x2970a5e1) >>> 0);
	const grid = gridOf(layout);
	const hw = layout.highway;
	const nearHighway = (r: Rect, by: number) =>
		!!hw &&
		(hw.spans.some((s) => hitsSpan(s, hw.width + by * 2, r)) ||
			hw.pylons.some((p) => inside(r, p.x, p.z, by)));

	// Off the avenue and the superblocks (#664): its road, its sidewalks and the streets round them.
	const shaped = (r: Rect) =>
		(layout.ways ?? []).some((w) => hitsWay(w, grow(r, 50), avenueClear(w))) ||
		(layout.superblocks ?? []).some((m) => overlaps(grow(m, 1), r)) ||
		(!!layout.square && inside(r, layout.square.x, layout.square.z, layout.square.radius + 40)) ||
		// Off the hull and its bent road (#672), as off the avenue.
		(!!layout.hull && hullCut(layout.hull, grow(r, 50)) !== 'keep');
	const line = tramLine(rnd, layout, grid);
	const districts = pickDistricts(rnd, grid, (r, by) => nearHighway(r, by) || shaped(r));
	const terraces: Terrace[] = [];
	const ramps: Ramp[] = [];
	const overpasses: Overpass[] = [];
	const raised = new Set<Block>(districts.flat());
	for (const d of districts) {
		for (const b of d)
			terraces.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y: TERRACE_RISE, kind: 'district' });
		overpasses.push(...cutBridges(rnd, d, grid));
		ramps.push(...districtRamps(rnd, d, grid));
	}
	// The parks and plazas outside the districts stand on decks, stairs down to the sidewalk.
	const decks: Terrace[] = [];
	const decked = new Set<Block>();
	for (const o of layout.open) {
		// The whole block, sidewalks and all, as a district's: its stairs stand in the street.
		const block = grid.blocks.find((b) => overlaps(b, o));
		if (!block || raised.has(block)) continue;
		if (nearHighway(block, 20) || shaped(block)) continue;
		const sides = (['x0', 'x1', 'z0', 'z1'] as const).filter(
			(s) => streetOn(grid, block, s).median === 0
		);
		if (sides.length < 4) continue;
		decks.push({
			x0: block.x0,
			x1: block.x1,
			z0: block.z0,
			z1: block.z1,
			y: DECK_RISE,
			kind: 'deck'
		});
		decked.add(block);
		ramps.push(...deckStairs(rnd, block));
	}
	terraces.push(...decks);
	const tram = line && stairsClearOf(line, ramps);

	const lift = (x: number, z: number) => {
		for (const b of raised) if (inside(b, x, z, 0.01)) return TERRACE_RISE;
		for (const d of decked) if (inside(d, x, z, 0.01)) return DECK_RISE;
		return 0;
	};
	const buildings = layout.buildings.map((b) =>
		liftBuilding(b, lift((b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2))
	);
	const maxTop = CITY.ceiling - CITY.girderDepth - AIRSPACE;
	const blocked = ramps.map((r) => grow(r, 1));
	const stairs = tramStairRects(tram, 2);
	const clearOfTram = (p: Prop) =>
		!tram ||
		p.y > 0 ||
		((Math.abs(p.z - tram.z) > TRAM.track + 2 || tram.pylons.every((x) => Math.abs(p.x - x) > 5)) &&
			!stairs.some((r) => inside(r, p.x, p.z)));
	const props = layout.props
		.filter((p) => p.y > 0 || !blocked.some((r) => inside(r, p.x, p.z)))
		.filter(clearOfTram)
		.map((p) => {
			// Ground props stand on whatever is under them; roof props rise with their roof.
			const dy = lift(p.x, p.z);
			return dy ? { ...p, y: p.y + dy } : p;
		})
		.filter((p) => p.y + p.height <= maxTop);
	const signs = layout.signs
		.map((s) => {
			const dy = lift(s.x, s.z);
			return dy ? { ...s, y: s.y + dy } : s;
		})
		.filter((s) => s.y + s.height <= maxTop);
	const awnings = layout.awnings.map((a) => {
		const dy = lift(a.x, a.z);
		return dy ? { ...a, y: a.y + dy } : a;
	});
	const bridges = footbridges(rnd, buildings, layout.streets, landings).filter(
		(b) =>
			!nearHighway(b, 2) &&
			!(tram && b.z0 < tram.z + 8 && b.z1 > tram.z - 8 && b.x1 > tram.x0 && b.x0 < tram.x1)
	);
	return {
		...layout,
		buildings,
		props,
		signs,
		awnings,
		bridges,
		levels: { terraces, ramps, overpasses, tram }
	};
}

function liftBuilding(b: Building, dy: number): Building {
	if (!dy) return b;
	return { ...b, parts: b.parts.map((p) => ({ ...p, y0: p.y0 + dy, y1: p.y1 + dy })) };
}

/**
 * One or two raised districts: two blocks side by side, two deep, or a square
 * of four, kept off the boulevard (its gantries, the arrival's run), the
 * highway and the end of the hold the arrival comes in at, and never touching
 * each other.
 */
function pickDistricts(
	rnd: Rnd,
	grid: Grid,
	nearHighway: (r: Rect, by: number) => boolean
): Block[][] {
	const busy = (s: Street | undefined) => !s || s.median > 0;
	const ok = (b: Block | undefined): b is Block =>
		!!b &&
		b.i >= 1 &&
		b.i + 1 < grid.across.length - 1 &&
		b.j >= 1 &&
		b.j + 1 < grid.along.length - 1 &&
		b.x0 > CITY.x0 + 350 &&
		!busy(grid.along[b.j]) &&
		!busy(grid.along[b.j + 1]) &&
		!nearHighway(b, 40);
	const taken = new Set<Block>();
	const near = (b: Block) =>
		[...taken].some((t) => Math.abs(t.i - b.i) <= 1 && Math.abs(t.j - b.j) <= 1);
	const out: Block[][] = [];
	const starts = grid.blocks.filter(ok);
	const want = 2;
	for (let tries = 0; tries < 60 && out.length < want && starts.length; tries++) {
		const s = starts[Math.floor(rnd() * starts.length)]!;
		const shapes: [number, number][] =
			rnd() < 0.4
				? [
						[2, 2],
						[2, 1],
						[1, 2]
					]
				: rnd() < 0.5
					? [
							[2, 1],
							[1, 2]
						]
					: [
							[1, 2],
							[2, 1]
						];
		for (const [w, d] of shapes) {
			const cells: Block[] = [];
			for (let a = 0; a < w; a++)
				for (let c = 0; c < d; c++) {
					const b = grid.at(s.i + a, s.j + c);
					if (ok(b) && !near(b)) cells.push(b);
				}
			if (cells.length !== w * d) continue;
			cells.forEach((b) => taken.add(b));
			out.push(cells);
			break;
		}
	}
	return out;
}

/** Across each street between two of a district's blocks, a road bridge level with them. */
function cutBridges(rnd: Rnd, district: readonly Block[], grid: Grid): Overpass[] {
	const out: Overpass[] = [];
	const has = (i: number, j: number) => district.some((b) => b.i === i && b.j === j);
	for (const b of district) {
		// East neighbour: the cut runs along z between them, the bridge spans it along x.
		if (has(b.i + 1, b.j)) {
			const e = grid.at(b.i + 1, b.j)!;
			const w = OVERPASS.width / 2;
			const z = range(rnd, b.z0 + 12 + w, b.z1 - 12 - w);
			out.push({ x0: b.x1, x1: e.x0, z0: z - w, z1: z + w, y: TERRACE_RISE, axis: 'x' });
		}
		if (has(b.i, b.j + 1)) {
			const n = grid.at(b.i, b.j + 1)!;
			const w = OVERPASS.width / 2;
			const x = range(rnd, b.x0 + 12 + w, b.x1 - 12 - w);
			out.push({ x0: x - w, x1: x + w, z0: b.z1, z1: n.z0, y: TERRACE_RISE, axis: 'z' });
		}
	}
	return out;
}

/** The streets either side of a block, by side, from the grid. */
function streetOn(grid: Grid, b: Block, side: Side): Street {
	return side === 'x0'
		? grid.across[b.i]!
		: side === 'x1'
			? grid.across[b.i + 1]!
			: side === 'z0'
				? grid.along[b.j]!
				: grid.along[b.j + 1]!;
}

/**
 * A ramp or a flight against side `side` of `r`, outside it, `width` out from
 * the wall and `length` along it, starting `from` along the side; the high end
 * toward `+` (up the side's own axis) or not.
 */
function against(
	r: Rect,
	side: Side,
	from: number,
	length: number,
	width: number,
	up: boolean,
	y1: number,
	kind: Ramp['kind'],
	riser: number
): Ramp {
	const alongX = side === 'z0' || side === 'z1';
	const foot: Rect =
		side === 'z0'
			? { x0: from, x1: from + length, z0: r.z0 - width, z1: r.z0 }
			: side === 'z1'
				? { x0: from, x1: from + length, z0: r.z1, z1: r.z1 + width }
				: side === 'x0'
					? { x0: r.x0 - width, x1: r.x0, z0: from, z1: from + length }
					: { x0: r.x1, x1: r.x1 + width, z0: from, z1: from + length };
	const high: Side = alongX ? (up ? 'x1' : 'x0') : up ? 'z1' : 'z0';
	return { ...foot, kind, high, wall: opposite(side), y0: 0, y1, riser };
}

const opposite = (s: Side): Side =>
	s === 'x0' ? 'x1' : s === 'x1' ? 'x0' : s === 'z0' ? 'z1' : 'z0';

/** A district's way up: one road ramp and two flights of stairs, out in the streets round it. */
function districtRamps(rnd: Rnd, district: readonly Block[], grid: Grid): Ramp[] {
	const has = (i: number, j: number) => district.some((b) => b.i === i && b.j === j);
	const edges: { b: Block; side: Side; length: number; street: Street }[] = [];
	for (const b of district)
		for (const side of ['x0', 'x1', 'z0', 'z1'] as const) {
			const [di, dj] =
				side === 'x0' ? [-1, 0] : side === 'x1' ? [1, 0] : side === 'z0' ? [0, -1] : [0, 1];
			if (has(b.i + di, b.j + dj)) continue;
			const length = side[0] === 'z' ? b.x1 - b.x0 : b.z1 - b.z0;
			edges.push({ b, side, length, street: streetOn(grid, b, side) });
		}
	// Shuffled, so which sides get which differs per city.
	for (let i = edges.length - 1; i > 0; i--) {
		const k = Math.floor(rnd() * (i + 1));
		[edges[i], edges[k]] = [edges[k]!, edges[i]!];
	}
	const out: Ramp[] = [];
	const used = new Set<(typeof edges)[number]>();
	const place = (kind: Ramp['kind']) => {
		const { width, grade, riser } = kind === 'road' ? ROAD_RAMP : STAIRS;
		const length = TERRACE_RISE / grade;
		const margin = 10;
		const e = edges.find(
			(e) => !used.has(e) && e.length >= length + margin * 2 && e.street.width - width >= 14
		);
		if (!e) return;
		used.add(e);
		const lo = e.side[0] === 'z' ? e.b.x0 : e.b.z0;
		const from = range(rnd, lo + margin, lo + e.length - margin - length);
		out.push(against(e.b, e.side, from, length, width, rnd() < 0.5, TERRACE_RISE, kind, riser));
	};
	place('road');
	place('stairs');
	place('stairs');
	return out;
}

/** Two flights up onto a park's or plaza's deck, in the streets against two of its sides. */
function deckStairs(rnd: Rnd, deck: Rect): Ramp[] {
	const sides: Side[] = ['x0', 'x1', 'z0', 'z1'];
	const first = Math.floor(rnd() * 4);
	const second = (first + 1 + Math.floor(rnd() * 3)) % 4;
	const length = DECK_RISE / STAIRS.grade;
	const out: Ramp[] = [];
	for (const side of [sides[first]!, sides[second]!]) {
		const lo = side[0] === 'z' ? deck.x0 : deck.z0;
		const span = side[0] === 'z' ? deck.x1 - deck.x0 : deck.z1 - deck.z0;
		if (span < length + 16) continue;
		const from = range(rnd, lo + 8, lo + span - 8 - length);
		out.push(
			against(
				deck,
				side,
				from,
				length,
				STAIRS.width,
				rnd() < 0.5,
				DECK_RISE,
				'stairs',
				STAIRS.riser
			)
		);
	}
	return out;
}

/**
 * Footbridges between buildings facing across a street, over every kind of
 * street but the perimeter, the boulevard included: more of them than the
 * flat city's walkways, and every one at #243's clearance, underside at
 * CLEARANCE or higher, so a Guardian walks under and a fighter flying the
 * street at 16 m passes under.
 */
function footbridges(
	rnd: Rnd,
	buildings: readonly Building[],
	streets: readonly Street[],
	/** Only where both ends land on a floor (#996). */
	landings = true
): Bridge[] {
	const out: Bridge[] = [];
	const deck = 1.2;
	for (const s of streets) {
		const odds = s.median > 0 ? 0.4 : 0.65;
		const edgeA = s.at - s.width / 2 - SIDEWALK;
		const edgeB = s.at + s.width / 2 + SIDEWALK;
		const lo = s.axis === 'x' ? 'z1' : 'x1';
		const hi = s.axis === 'x' ? 'z0' : 'x0';
		const a0 = s.axis === 'x' ? 'x0' : 'z0';
		const a1 = s.axis === 'x' ? 'x1' : 'z1';
		// The tallest flat-faced part facing the street, at most a podium's step back from it.
		const faceOf = (b: Building, side: 'a' | 'b') =>
			b.parts
				.filter(
					(p) =>
						(p.shape !== 'cylinder' || p.flush) &&
						(side === 'a' ? p[lo] > edgeA - 10 : p[hi] < edgeB + 10)
				)
				.reduce<Part | null>((best, p) => (!best || p.y1 > best.y1 ? p : best), null);
		const sideA = buildings.filter((b) => Math.abs(b.parts[0]![lo] - edgeA) < 0.01);
		const sideB = buildings.filter((b) => Math.abs(b.parts[0]![hi] - edgeB) < 0.01);
		for (const a of sideA) {
			if (rnd() > odds) continue;
			const pa = faceOf(a, 'a');
			if (!pa) continue;
			const pb = sideB
				.map((c) => faceOf(c, 'b'))
				.find((p) => !!p && Math.min(p[a1], pa[a1]) - Math.max(p[a0], pa[a0]) > 10);
			if (!pb) continue;
			const top = Math.min(pa.y1, pb.y1) - 3;
			const low = Math.max(CLEARANCE + deck, pa.y0 + 6, pb.y0 + 6);
			if (top < low) continue;
			// On a storey line, the lowest that clears.
			const y = Math.ceil(range(rnd, low, Math.min(top, low + 12)) / 4) * 4;
			if (y > top) continue;
			let mid = (Math.max(pa[a0], pb[a0]) + Math.min(pa[a1], pb[a1])) / 2;
			const half = s.width > 30 ? 4 : 3;
			const axis = s.axis === 'x' ? 'z' : 'x';
			// Both doors on flat wall (#996): slid along the street off a chamfer's cut
			// corner, as little as it takes. No draw: the stream stays as it was.
			if (landings) {
				const fa = flatSpan(pa, axis, pa[lo], 1),
					fb = flatSpan(pb, axis, pb[hi], -1);
				const m = half + BRIDGE_DOOR.jamb;
				if (fa && fb) {
					const l = Math.max(fa[0], fb[0]) + m,
						h = Math.min(fa[1], fb[1]) - m;
					if (l <= h) mid = Math.min(h, Math.max(l, mid));
				}
			}
			// A wedge's wall drops with its roof (#866): the door each end needs
			// (bridgeDoor.ts) stands under the wall's top where the bridge meets it,
			// not only under the part's highest corner. Checked after the draws, so
			// the stream stays as it was.
			const reach = (p: Part, at: number) =>
				Math.min(
					...[mid - half - 1, mid + half + 1].map((c) =>
						s.axis === 'x' ? wallTopAt(p, c, at) : wallTopAt(p, at, c)
					)
				);
			if (y > reach(pa, pa[lo]) - 3 || y > reach(pb, pb[hi]) - 3) continue;
			// A working door at each end (#996, core/city/openings): the wall flat across the
			// door and its frame, and a floor inside on the deck's storey line. Checked after
			// the draws too, so the stream stays as it was and no other bridge moves.
			const c0 = mid - half - BRIDGE_DOOR.jamb,
				c1 = mid + half + BRIDGE_DOOR.jamb;
			const cb = sideB.find((c) => c.parts.includes(pb))!;
			if (
				landings &&
				(!takesOpening(a, a.parts.indexOf(pa), axis, pa[lo], 1, c0, c1, y) ||
					!takesOpening(cb, cb.parts.indexOf(pb), axis, pb[hi], -1, c0, c1, y))
			)
				continue;
			out.push(
				s.axis === 'x'
					? { axis: 'z', x0: mid - half, x1: mid + half, z0: pa.z1, z1: pb.z0, y }
					: { axis: 'x', x0: pa.x1, x1: pb.x0, z0: mid - half, z1: mid + half, y }
			);
		}
	}
	return out;
}

/**
 * The tram's street: the longest run along an x street, off the boulevard,
 * that no part of the highway crosses or comes near, if it is long enough to
 * cross a good part of the city.
 */
function tramLine(rnd: Rnd, layout: CityLayout, grid: Grid): Tram | null {
	const hw = layout.highway;
	const blockEnd = CITY.x1 - CITY.esplanade;
	const mid = grid.along.find((s) => s.median > 0);
	const candidates: { s: Street; a: number; b: number }[] = [];
	for (const s of grid.along.slice(1, -1)) {
		if (s.median > 0 || (mid && Math.abs(s.at - mid.at) < 100)) continue;
		// Free stretches, sampled every 10 m.
		let best: [number, number] | null = null;
		let start: number | null = null;
		for (let x = CITY.x0; x <= blockEnd + 10; x += 10) {
			const r = { x0: x - 5, x1: x + 5, z0: s.at - 12, z1: s.at + 12 };
			const free =
				x <= blockEnd &&
				// Clear of the hull and its bent road (#672): where they stand, the beam cannot.
				!(
					layout.hull &&
					(inBand(layout.hull, x, s.at - 12, 4) || inBand(layout.hull, x, s.at + 12, 4))
				) &&
				(!hw ||
					(!hw.spans.some((sp) => hitsSpan(sp, hw.width + 16, r)) &&
						hw.pylons.every((p) => !inside(r, p.x, p.z, 4))));
			if (free && start === null) start = x;
			if (!free && start !== null) {
				if (!best || x - start > best[1] - best[0]) best = [start, x - 10];
				start = null;
			}
		}
		if (best && best[1] - best[0] >= 800) candidates.push({ s, a: best[0], b: best[1] });
	}
	if (!candidates.length) return null;
	candidates.sort((p, q) => q.b - q.a - (p.b - p.a));
	// The longest, or now and then the next.
	const pick = candidates[candidates.length > 1 && rnd() < 0.35 ? 1 : 0]!;
	const z = pick.s.at;
	// Out of the far wall when its run starts there; otherwise a buffer short of the highway.
	const x0 = pick.a <= CITY.x0 ? CITY.x0 : pick.a + 30;
	const x1 = pick.b >= blockEnd ? blockEnd + 40 : pick.b - 30;
	// Out of a crossing, and out of the avenue's road (#664): the beam spans it.
	const crossing = (x: number) =>
		grid.across.some((c) => Math.abs(x - c.at) < c.width / 2 + 3) ||
		(layout.ways ?? []).some((w) => onWay(w, x, z, 4));
	const pylons: number[] = [];
	for (let x = x0 + 20; x < Math.min(x1, blockEnd) - 5; x += TRAM.pylonStep) {
		let p = x;
		// Out of a crossing: along to its far side.
		while (crossing(p) && p < x1) p += 4;
		if (p < Math.min(x1, blockEnd) - 5 && (!pylons.length || p - pylons.at(-1)! > 20))
			pylons.push(p);
	}
	const len = x1 - x0;
	const at = [0.1, 0.5, 0.9].map((f) => x0 + len * f);
	if (x0 <= CITY.x0) at[0] = Math.max(at[0]!, x0 + 90);
	const line = { z, x0, x1, y: TRAM.y, pylons, stations: [] as Station[] };
	// Each station's stair (#932): off whichever end keeps it on the line and
	// out of a crossing, the outer ends first; all on the +z side, so the lane
	// on the far side stays clear for a fighter under the beam end to end.
	// No draw on `rnd`, so nothing the levels lay after it moves.
	const stations = at.map((c, i): Station => {
		const x = { x0: c - TRAM.station / 2, x1: c + TRAM.station / 2 };
		const side = TRAM_STAIR.side;
		const first: 1 | -1 = i === 0 && at.length > 1 ? -1 : 1;
		const fits = (dir: 1 | -1) => {
			const r = stairOf(line, { ...x, stair: { dir, side } }).rect;
			if (r.x0 < x0 + 2 || r.x1 > Math.min(x1, blockEnd) - 2) return 0;
			let free = 1;
			for (let p = r.x0; p <= r.x1; p += 2) if (crossing(p)) free = 0.5;
			return free;
		};
		const dirs: (1 | -1)[] = [first, first === 1 ? -1 : 1];
		const dir = dirs.reduce((a, b) => (fits(b) > fits(a) ? b : a));
		return { ...x, stair: { dir, side } };
	});
	return { ...line, stations };
}

/**
 * The stations' stairs clear of the levels' flights and ramps (#992): the line
 * is laid before them, so a stair whose end stands on one goes off the
 * station's other end, if that one is clear and on the line. No draw on
 * `rnd`: nothing else moves.
 */
function stairsClearOf(tram: Tram, ramps: readonly Ramp[]): Tram {
	const rect = (s: Station) => stairOf(tram, s).rect;
	const hits = (s: Station) => ramps.some((r) => overlaps(grow(rect(s), 1), r));
	const onLine = (s: Station) => rect(s).x0 >= tram.x0 + 2 && rect(s).x1 <= tram.x1 - 2;
	const stations = tram.stations.map((s) => {
		if (!hits(s)) return s;
		const other: Station = { ...s, stair: { ...s.stair, dir: s.stair.dir === 1 ? -1 : 1 } };
		return onLine(other) && !hits(other) ? other : s;
	});
	return { ...tram, stations };
}

/** The train's length: its cars and the gaps between them. */
export const TRAIN_LENGTH = TRAM.cars * TRAM.car.length + (TRAM.cars - 1) * TRAM.car.gap;
