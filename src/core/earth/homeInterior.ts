/**
 * The inside of one of the Earth town's homes (#2912), as its model was measured
 * (./homePlans): the same `Interior` every building's inside is, so the pilot,
 * the Invid at its windows, the furniture, the light and the wreck all read it
 * as they read any house. Only how it is planned is its own: its walls, rooms,
 * doorways and stair are where the pack's house has them, its broken windows
 * let sight and light in and its boarded ones do not, and a hurt one's top
 * storey is open to the sky where its roof is gone.
 *
 * No random draw is made here: two visits give the same rooms.
 */
import {
	floorBoxes,
	GROUND,
	INNER_DOOR,
	joinWalls,
	PARTITION,
	RAIL,
	RAIL_OFF,
	railBoxes,
	SLAB,
	stepBoxes,
	type Flight,
	type Floor,
	type FloorRoom,
	type Interior,
	type Partition,
	type PerimeterWall,
	type Rail,
	type Span,
	type StreetDoor
} from '../city/interior';
import type { Pane } from '../city/glass';
import type { Building, Rect } from '../city/layout';
import { placeRect, placeSide } from '../city/prefabs';
import { facetsOf, outlineOf, type Facet, type XZ } from '../city/stairFrame';
import {
	HOME_PLANS,
	HOME_SCALE as S,
	kindOf,
	windowFate,
	type HomeHole,
	type HomeId,
	type HomeStorey
} from './homePlans';
import { homeHole, scaled } from './homePrefabs';
import type { RoofHole } from '../onfoot/openWindows';

/** Its doorways stand this high inside (m): the pack's 2.1 at our scale. */
const DOOR_TOP = 2.9;
/** The hole over the stair stops short of its foot by this share of its run, where a head clears the slab. */
const HOLE_FROM = 0.38;
const RISERS = 14;

/** Where a home stands: the pack's frame turned into the world. */
function frameOf(b: Building) {
	const { x, y, z, yaw } = b.prefab!;
	const rect = (r: Rect): Rect => placeRect(scaled(r), x, z, yaw);
	return {
		rect,
		at: (px: number, pz: number): XZ => {
			const r = rect({ x0: px, x1: px, z0: pz, z1: pz });
			return [r.x0, r.z0];
		},
		side: (s: HomeHole[0]) => placeSide(s, yaw),
		up: (v: number) => y + v * S
	};
}
type Frame = ReturnType<typeof frameOf>;

const OUT = { x0: [-1, 0], x1: [1, 0], z0: [0, -1], z1: [0, 1] } as const;

/** The home's outer walls, by the plan's side. */
function sidesOf(b: Building, frame: Frame) {
	const facets = facetsOf(b.parts.at(-1)!, () => false);
	const facet = (s: HomeHole[0]): Facet => {
		const out = OUT[frame.side(s)];
		return facets.find((f) => f.out[0] * out[0] + f.out[1] * out[1] > 0.9)!;
	};
	return { facets, facet };
}

/** An opening of the plan along its wall's facet, in the world's heights. */
function spanOf(frame: Frame, f: Facet, [side, from, to, y0, y1]: HomeHole, body: Rect): Span {
	const across = body[side];
	const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	const along = (m: number) => {
		const p = side[0] === 'z' ? frame.at(m, across) : frame.at(across, m);
		return ((p[0] - f.a[0]) * (f.b[0] - f.a[0]) + (p[1] - f.a[1]) * (f.b[1] - f.a[1])) / l;
	};
	const [u, v] = [along(from), along(to)];
	return { u0: Math.min(u, v), u1: Math.max(u, v), y0: frame.up(y0), y1: frame.up(y1) };
}

const pointOn = (f: Facet, u: number): XZ => {
	const t = u / Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	return [f.a[0] + (f.b[0] - f.a[0]) * t, f.a[1] + (f.b[1] - f.a[1]) * t];
};

/** One of its openings in the world (#2912): what an eye outside sees in by. */
export interface HomePane {
	/** Its two ends on its wall's face. */
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
	readonly y0: number;
	readonly y1: number;
}

/** What sight passes through in a home's walls: its broken windows and its open doorways, never a boarded one. */
export function homePanes(b: Building, id: HomeId): HomePane[] {
	return panesFor(b, id, [...HOME_PLANS[kindOf(id)].doors, ...brokenWindows(id)]);
}

/** Its broken windows alone: what a hurt one smokes and burns from (#3418). */
export const homeWindows = (b: Building, id: HomeId): HomePane[] =>
	panesFor(b, id, brokenWindows(id));

/**
 * The broken windows of home `id`, building `building`, as the panes a round, a
 * throw and the pilot go through (`RunRules.windows`, #3493): the same openings
 * sight has (`homePanes`), each open from the start. A boarded one is none.
 */
export const homeGaps = (b: Building, id: HomeId, building: number): Pane[] =>
	gapsOf(b, homeWindows(b, id), `${building}.home`);

/**
 * Its doorways, front and back, as a round goes in at them from out in the
 * street (`PaneIndex.doors`, #3498): from the ground up, as its inside has them.
 */
export const homeDoorGaps = (b: Building, id: HomeId, building: number): Pane[] =>
	gapsOf(
		b,
		panesFor(b, id, HOME_PLANS[kindOf(id)].doors).map((d) => ({ ...d, y0: GROUND })),
		`${building}.door`
	);

/** Openings of the home `b` as panes that never had glass, named after `name`. */
const gapsOf = (b: Building, openings: readonly HomePane[], name: string): Pane[] =>
	openings.map(({ a, b: end, out, y0, y1 }, i) => {
		const width = Math.hypot(end[0] - a[0], end[1] - a[1]);
		return {
			id: `${name}.${i}`,
			x: (a[0] + end[0]) / 2,
			y: (y0 + y1) / 2,
			z: (a[1] + end[1]) / 2,
			along: [(end[0] - a[0]) / width, (end[1] - a[1]) / width],
			out,
			width,
			height: y1 - y0,
			shop: false,
			ground: b.parts[0]!.y0,
			variant: 0,
			seed: 0,
			open: true
		};
	});

const brokenWindows = (id: HomeId): HomeHole[] =>
	HOME_PLANS[kindOf(id)].storeys.flatMap((s) =>
		s.windows.filter((w) => windowFate(id, w) === 'broken')
	);

function panesFor(b: Building, id: HomeId, holes: readonly HomeHole[]): HomePane[] {
	const plan = HOME_PLANS[kindOf(id)];
	const frame = frameOf(b);
	const { facet } = sidesOf(b, frame);
	return holes.map((h) => {
		const f = facet(h[0]);
		const s = spanOf(frame, f, h, plan.body);
		return { a: pointOn(f, s.u0), b: pointOn(f, s.u1), out: f.out, y0: s.y0, y1: s.y1 };
	});
}

/** The hole in a home's roof and top ceiling, in the world; null where it has a whole one. */
export function homeOpening(b: Building, id: HomeId): Rect | null {
	const r = homeHole(id);
	const { x, z, yaw } = b.prefab!;
	return r && placeRect(r, x, z, yaw);
}

/**
 * That hole as a round goes in at it from out in the street (`PaneIndex.roofs`,
 * #3544), in the flat top of its walls' box. None in the ruin's: its rafters stand over it.
 */
export function homeRoofGaps(b: Building, id: HomeId): RoofHole[] {
	const r = id === 'ruin' ? null : homeOpening(b, id);
	return r ? [{ ...r, y: b.parts.at(-1)!.y1 }] : [];
}

/** How high the floor of a home's top storey is, in the world: what is under the hole in its roof. */
export const openFloor = (b: Building, id: HomeId): number =>
	frameOf(b).up(HOME_PLANS[kindOf(id)].storeys.at(-1)!.y);

/** A storey's inside walls, each with its doorways. */
function wallsOf(frame: Frame, storey: HomeStorey, y: number, ceiling: number): Partition[] {
	return joinWalls(
		storey.walls.map((w): Partition => ({
			kind: 'partition',
			a: w.on === 'x' ? frame.at(w.at, w.from) : frame.at(w.from, w.at),
			b: w.on === 'x' ? frame.at(w.at, w.to) : frame.at(w.to, w.at),
			y0: y,
			y1: ceiling,
			thickness: PARTITION,
			gaps: w.gaps.map(([from, to]) => ({
				from: (from - w.from) * S,
				to: (to - w.from) * S,
				top: Math.min(y + Math.max(INNER_DOOR.height, DOOR_TOP), ceiling - 0.2)
			}))
		}))
	);
}

/** Its stair, straight up the hall against a wall on its x0 side, its other side and the hole over it railed. */
function stairOf(frame: Frame, id: HomeId, levels: readonly number[], door: XZ): Interior['stair'] {
	const plan = HOME_PLANS[kindOf(id)];
	const st = plan.stair;
	const [y0, y1] = levels;
	if (!st || y1 === undefined) {
		// None: a spot by its door, where nothing stands.
		const none = { x0: door[0], x1: door[0], z0: door[1], z1: door[1] };
		return {
			core: none,
			door,
			levels,
			flights: [],
			landings: [],
			rails: [],
			hole: none,
			holes: [],
			shaft: null,
			boxes: []
		};
	}
	const mid = (st.x0 + st.x1) / 2;
	const flight: Flight = {
		from: frame.at(mid, st.foot),
		to: frame.at(mid, st.head),
		width: (st.x1 - st.x0) * S,
		y0: y0!,
		y1,
		steps: RISERS,
		open: true
	};
	const start = st.foot + (st.head - st.foot) * HOLE_FROM;
	const hole = frame.rect({
		x0: st.x0,
		x1: st.x1,
		z0: Math.min(start, st.head),
		z1: Math.max(start, st.head)
	});
	// Which side of the way up is its free one, x1's.
	const [dx, dz] = [flight.to[0] - flight.from[0], flight.to[1] - flight.from[1]];
	const free = frame.at(st.x1, st.foot);
	const right =
		-dz * (free[0] - flight.from[0]) + dx * (free[1] - flight.from[1]) > 0 ? (1 as const) : -1;
	const off = RAIL_OFF / S;
	const rail = (a: XZ, b: XZ, from: number, to: number): Rail => ({
		a,
		b,
		y0: from,
		y1: to,
		height: RAIL
	});
	const round = [
		// Beside the hole, and across its low end, where the floor stops over the stair's foot.
		rail(frame.at(st.x1 + off, start + off), frame.at(st.x1 + off, st.head), y1, y1),
		rail(frame.at(st.x0, start + off), frame.at(st.x1 + off, start + off), y1, y1)
	];
	const beside = rail(
		frame.at(st.x1 - off, st.foot),
		frame.at(st.x1 - off, st.head),
		y0! + (y1 - y0!) / RISERS,
		y1
	);
	return {
		core: frame.rect({ x0: st.x0, x1: st.x1, z0: st.head, z1: st.foot }),
		door: frame.at(mid + 1, st.foot + 0.4),
		levels,
		flights: [flight],
		landings: [],
		rails: [beside, ...round],
		hole,
		holes: [{ y: y1, rect: hole }],
		shaft: null,
		boxes: [...stepBoxes(flight, [right]), ...round.flatMap(railBoxes)]
	};
}

/** The inside of home `id`, building `b` of its town. */
export function homeInterior(b: Building, id: HomeId, building: number, seed: number): Interior {
	const plan = HOME_PLANS[kindOf(id)];
	const frame = frameOf(b);
	const { facets, facet } = sidesOf(b, frame);
	const outline = outlineOf(facets);
	const part = b.parts.length - 1;
	const levels = plan.storeys.map((s, k) => (k ? frame.up(s.y) : GROUND));
	const doors = plan.doors.map((d, i): StreetDoor => {
		const f = facet(d[0]);
		const s = spanOf(frame, f, d, plan.body);
		return {
			a: pointOn(f, s.u0),
			b: pointOn(f, s.u1),
			out: f.out,
			y0: GROUND,
			y1: s.y1,
			shop: false,
			street: true,
			bare: true,
			...(i ? { back: true as const } : {})
		};
	});
	const front = doors[0]!;
	const stair = stairOf(frame, id, levels, [
		(front.a[0] + front.b[0]) / 2 - front.out[0] * 1.2,
		(front.a[1] + front.b[1]) / 2 - front.out[1] * 1.2
	]);
	const opening = homeOpening(b, id);
	const floors = plan.storeys.map((storey, k): Floor => {
		const y = levels[k]!;
		const top = k === plan.storeys.length - 1;
		const ceiling = top ? frame.up(storey.ceiling) : levels[k + 1]! - SLAB;
		const perimeter = facets.map((f): PerimeterWall => {
			const mine = (h: HomeHole) => facet(h[0]) === f;
			const windows = storey.windows.filter(mine);
			const ways = k ? [] : plan.doors.filter(mine);
			const span = (h: HomeHole) => spanOf(frame, f, h, plan.body);
			const doorways = ways.map((d) => ({ ...span(d), y0: GROUND }));
			return {
				...f,
				y0: y,
				y1: ceiling,
				holes: [...windows.map(span), ...doorways],
				glass: windows.filter((w) => windowFate(id, w) === 'broken').map(span),
				doors: doorways
			};
		});
		const floor: Omit<Floor, 'boxes'> = {
			level: k,
			part,
			y,
			ceiling,
			plan: 'corridor',
			outline,
			floorHole: k ? stair.hole : null,
			ceilingHole: top ? opening : stair.hole,
			perimeter,
			walls: wallsOf(frame, storey, y, ceiling),
			columns: [],
			lights: [],
			rooms: storey.rooms.map((r): FloorRoom => ({
				...frame.rect(r),
				...(r.use ? { use: r.use } : {})
			}))
		};
		return { ...floor, boxes: floorBoxes(floor, top, { floor: [], ceiling: [] }) };
	});
	return {
		id: building,
		seed,
		floors,
		stair,
		doors,
		wells: [],
		roof: null,
		home: true,
		abandoned: true,
		tvs: false
	};
}
