// Offices inside Macross City's buildings (#317), from LAYERLAB's office pack
// (the `office` kit): a city evacuated mid-workday. Engine-free and seeded per
// building and per floor, so the same street is different inside on every
// city seed and the same floor is the same on every visit.
//
// A floor is read as rooms: each side of the stair core's spine, cut by the
// partitions (core/city/interior's plans). Each room takes a use (open-plan
// desks, a private office, a meeting room, a break area, storage, or left
// half-cleared), and its use decides what stands against its walls and what
// stands free in the middle. Things are left as they were dropped: chairs
// pushed out and turned, a drawer pulled open, a cup by the keyboard, papers
// on the desks and the floor. No people.
//
// Walking room comes first, for the on-foot escape (#223). Nothing stands on
// the spine, in a doorway or round it, in front of the stair core's door, by
// a street door, or within an aisle of anything else that stands free. The
// tests walk every floor to prove each door still reaches the stair.
//
// Rooms are laid out in sections (#356): a grid of cells with aisles between,
// each cell stamped with one of the pack's own Group arrangements
// (core/city/officeGroups, read off the prefabs by tools/assets/office-groups.ts)
// picked at random by the room's use and faced toward the spine's aisle.
// Cabinet runs and chair rows stand against the walls. Some sections stay bare.
//
// The pack's plain wall panels clad the partitions on some floors, a finish
// per floor, cut to the storey (tools/assets/kits.ts OFFICE_WALL_HEIGHT).
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { beyond, MAX_BOX_SPOTS, planSpan } from './furnish';
import { TV_EXTRA_CHANCE, TV_EXTRA_USES, TV_ITEM, TV_STAND, tvsIn } from './tvs';
import {
	isShell,
	itemSize,
	itemTriangles,
	type ItemRef,
	type KitId,
	type VenuePiece
} from './kits';
import { OFFICE_GROUPS, type GroupTemplate } from './officeGroups';
import { HOME_USES, isHomeFloor, ownRoomId, planHomeFloorSteps, type HomeUse } from './rooms';
import { inShopUnits, shopZones } from './shopUnits';
import { homeShell } from './roomShell';
import { LOOTED, lootFloor } from './looted';
import {
	SKIN,
	wellFootprints,
	type Floor,
	type Interior,
	type Partition,
	type Plan,
	type XZ
} from './interior';

/** What a room is used for: an office's, or (in a home, #1290, core/city/rooms) a flat's. */
export type RoomUse =
	'desks' | 'private' | 'meeting' | 'break' | 'storage' | 'cleared' | 'lobby' | HomeUse;

type Rnd = () => number;
type Office = `office/${string}`;

/** The office kit's items, by the name its config gives them. */
const O = (id: string): Office => `office/${id}`;
/** The shops' and lobbies' furniture (#1313), cut from River City's venues. */
type Venue = `venue/${VenuePiece}`;
const V = (id: VenuePiece): Venue => `venue/${id}`;

// ---------------------------------------------------------------- tuning

/** Metres kept clear between sections, and round anything that stands free: an aisle to walk. */
export const AISLE = 1.2;
/** Metres a section keeps off a wall or column: a pilot (0.6 m) can pass behind it. */
const WALL_GAP = 0.6;
/** The grid sections sit on: along the spine and across it, centre to centre. */
const SECTION_A = 5.2;
const SECTION_B = 5.0;
/** Walking room round a doorway's middle, past half its width. */
const DOOR_CLEAR = 1.2;
/** Round the stair core's door. */
const CORE_DOOR_CLEAR = 2;
/** Round a street door's middle, on the ground floor. */
const STREET_DOOR_CLEAR = 3.5;
/** The spine in front of the core: 2.4 m wide, the whole floor long (interior.ts SPINE). */
const SPINE_FROM = 0;
const SPINE_TO = 2.4;
/**
 * A floor's triangles at most. One floor is drawn at a time indoors (with what
 * shows through the stair hole), and the frame's 150k on screen must hold the
 * building's skeleton and the street through the windows too.
 */
export const FLOOR_TRIANGLES = 63_000;

/**
 * Detail near the eye (#364). Indoors the whole floor is in reach, but the
 * small things on a desk and the chairs and screens round it are drawn only
 * within a few tens of metres of the eye, dissolving over the last 15% (the
 * props' own fade). A far room is bare desks, tables and cabinets; walk toward
 * it and its detail comes in. A floor's budget counts each at the share of the
 * floor its reach covers. The view draws each out to twice this (#1861,
 * `officeDrawReach`), so a frame draws more than the budget counts: the tests
 * hold that under `DRAWN_FLOOR_TRIANGLES`.
 */
export const OFFICE_REACH_SMALL = 12;

/**
 * The kits an office floor's pieces come from, which the view loads
 * (render/city/officeView): the pack's, the vending machines, with TVs left
 * on (#1059) the living-room kit's TVs and their stands, and where the
 * building has shop units (#1218) their floor fixtures. A piece from any other
 * kit would stand solid in the pilot's way and never be drawn (#1251).
 */
export function officeKits(
	inside: Pick<Interior, 'shop' | 'home' | 'dragon' | 'tvs' | 'abandoned'> & {
		readonly floors?: readonly unknown[];
	}
): readonly KitId[] {
	if (inside.floors && !inside.floors.length) return [];
	return [
		'office',
		'vending',
		...(tvsIn(inside) ? (['furniture'] as const) : []),
		...(inside.shop !== undefined ? (['shopfit'] as const) : []),
		// A home's flats (#1290), and the White Dragon's kitchen and tables (#1318): the flats' furniture.
		...(inside.home || inside.dragon ? (['rooms'] as const) : []),
		// The White Dragon's paper lanterns (#1318): the shotengai's (#1056).
		...(inside.dragon ? (['jsprops'] as const) : []),
		// The Earth town's corporate office holds a server rack from the `salvage` kit (#3444).
		...(inside.abandoned ? (['salvage'] as const) : []),
		// The lobbies' lounges and plants and the shops' table sets (#1313): every
		// building has a lobby or shop floor somewhere, and the kit is 9 KB.
		'venue'
	];
}

/** Metres past its reach an item is still uploaded (the view regathers as the eye moves): counted in the budget too. */
export const OFFICE_SLACK = 3;
export const OFFICE_REACH_MID = 19;
/** Everything else in the office is drawn across the whole floor. */
export const OFFICE_REACH_ALL = 400;
const SMALL_ITEMS = new Set(
	[
		'mouse',
		'cup',
		'mug',
		'takeaway',
		'phone',
		'laptop',
		'files',
		'file',
		'desk-stand',
		'speaker',
		'keyboard',
		'paper',
		'pad',
		'calculator',
		'books',
		'books-stack',
		'notebook',
		'crumple'
	].map(O)
);
const MID_ITEMS = new Set(
	[
		'chair',
		'chair-blue',
		'chair-red',
		'chair-plain',
		'chair-stack',
		'monitor',
		'plant',
		'flower',
		'pedestal',
		'pedestal-drawer',
		'copier',
		'coffee',
		'microwave',
		'counter',
		'cooler',
		'bin'
	].map(O)
);

/**
 * The flats' floor tiles (#1313, core/city/roomShell): drawn as far as the mid
 * pieces. A room's floor shows only through its doorway past that, and a big
 * floor's tiles would overrun its line.
 */
const FLOOR_TILES: ReadonlySet<ItemRef> = new Set(['rooms/floor-wood', 'rooms/floor-tiles']);

/** How far from the eye an item is drawn indoors. */
export function officeReach(item: ItemRef): number {
	return SMALL_ITEMS.has(item as Office)
		? OFFICE_REACH_SMALL
		: MID_ITEMS.has(item as Office) || FLOOR_TILES.has(item)
			? OFFICE_REACH_MID
			: OFFICE_REACH_ALL;
}

/**
 * How much farther than its detail reach an item is drawn indoors (#1861):
 * twice, so a room's far side is furnished when the pilot looks at it rather
 * than filling in as they walk over. The plan still counts each item at its
 * detail reach (`drawnTriangles`), so the floors are furnished as before; on
 * every floor the tests sample, what a frame draws at the doubled reach stays
 * under `DRAWN_FLOOR_TRIANGLES`.
 */
export const INDOOR_DRAW = 2;

/** The most furniture triangles a frame draws on one floor at the doubled reach (#1861, office.test). */
export const DRAWN_FLOOR_TRIANGLES = 2 * FLOOR_TRIANGLES;

/** How far from the eye the view draws an item indoors (#1861): its detail reach, doubled. */
export function officeDrawReach(item: ItemRef): number {
	return Math.min(OFFICE_REACH_ALL, officeReach(item) * INDOOR_DRAW);
}

/** A floor's area in square metres, from its outline. */
export function floorArea(outline: readonly XZ[]): number {
	let a = 0;
	for (let i = 0; i < outline.length; i++) {
		const p = outline[i]!,
			q = outline[(i + 1) % outline.length]!;
		a += p[0] * q[1] - q[0] * p[1];
	}
	return Math.abs(a) / 2;
}

/**
 * An item's share of a floor's budget, on a floor of `area` m2: its own
 * triangles over the share of the floor its detail reach covers. What fills a
 * floor; the frame draws farther (`officeDrawReach`, #1861).
 */
export function drawnTriangles(item: ItemRef, area: number): number {
	const r = officeReach(item) + OFFICE_SLACK;
	return itemTriangles(item) * Math.min(1, (Math.PI * r * r) / area);
}
/** The share of it the walls' furniture and cladding may take: the sections get the rest. */
const WALL_TRIANGLES = 20_000;
/** Gap between a back and its wall. */
const BACK_GAP = 0.03;
/** A cladding panel's thickness (the pack's, cut to the storey). */
const PANEL = 0.33;
/** Floor-to-ceiling heights cladding fits: the city's storey, not a double-height lobby. */
const CLAD_MIN = 3.55;
const CLAD_MAX = 3.85;
/** The shortest run a panel is stretched (or squeezed) to: shorter is left bare. */
const MIN_RUN = 0.3;

/** Each plan's rooms, by use: weights. */
const USES: Readonly<Record<Plan, Readonly<Partial<Record<RoomUse, number>>>>> = {
	lobby: { lobby: 1 },
	// Behind a shop floor's units, its back of house (#1487): stock, a break room, bare floor; no desks.
	shops: { storage: 3, cleared: 3, break: 1 },
	open: { desks: 12, meeting: 1, break: 1 },
	corridor: { private: 4, meeting: 2, desks: 1, storage: 2, break: 1, cleared: 2 },
	offices: { private: 3, desks: 3, meeting: 2, storage: 1, break: 1, cleared: 1 },
	hall: { meeting: 3, desks: 2, break: 1, storage: 1, cleared: 2 },
	// A depot's bunker (#1074): no offices in it, only its rack.
	bunker: {}
};

/** What stands against a room's walls, by use: item (or a kind of item) and weight. */
type WallPiece =
	Office | Venue | 'files' | 'art' | 'carton' | 'vending/vending' | `run:${TemplateName}`;
const WALL_MENU: Readonly<Record<RoomUse, readonly (readonly [WallPiece, number])[]>> = {
	desks: [
		['files', 3],
		['run:cabinet_01', 2],
		['run:cabinet_02', 2],
		[O('bookshelf'), 2],
		[O('copier'), 1],
		[O('cooler'), 1],
		[O('plant'), 2],
		[O('whiteboard'), 1],
		['art', 2],
		['carton', 1]
	],
	private: [
		['files', 2],
		['run:cabinet_01', 2],
		['run:cabinet_02', 2],
		[O('bookshelf'), 3],
		[O('plant'), 2],
		[O('armchair'), 1],
		['art', 3]
	],
	meeting: [
		['run:chair_01', 2],
		[O('whiteboard'), 3],
		[O('plant'), 2],
		['files', 1],
		['art', 3]
	],
	break: [
		[O('counter'), 2],
		[O('cooler'), 2],
		[O('plant'), 2],
		['vending/vending', 2],
		[O('cabinet-mid'), 2],
		['art', 2]
	],
	storage: [
		['files', 2],
		['run:cabinet_01', 3],
		['run:cabinet_02', 3],
		[O('bookshelf'), 2],
		['carton', 5],
		[O('copier'), 1]
	],
	cleared: [
		['carton', 4],
		['files', 1],
		[O('plant'), 1]
	],
	// A lobby's plants are the venues' (#1313): the tower lobby's planter, the hotel's potted tree.
	lobby: [
		['run:chair_01', 2],
		[V('planter'), 2],
		[V('potted-tree'), 2],
		['vending/vending', 2],
		[O('cooler'), 1],
		[O('armchair-blue'), 1],
		['art', 2]
	],
	// A flat's rooms (#1290) are core/city/rooms': nothing from the office pack.
	living: [],
	kitchen: [],
	bedroom: []
};

/** The chance each spot along a wall takes something, by use. */
const WALL_CHANCE: Readonly<Record<RoomUse, number>> = {
	desks: 0.45,
	private: 0.5,
	meeting: 0.35,
	break: 0.45,
	storage: 0.7,
	cleared: 0.25,
	lobby: 0.4,
	living: 0,
	kitchen: 0,
	bedroom: 0
};

/** The pack's Group prefabs by name (core/city/officeGroups). */
type TemplateName =
	| 'cabinet_01'
	| 'cabinet_02'
	| 'chair_01'
	| 'desk_01'
	| 'desk_02'
	| 'desk_03'
	| 'desk_04'
	| 'desk_05'
	| 'desk_06'
	| 'desk_07'
	| 'sofa_01'
	| 'table_01'
	| 'table_02'
	| 'table_03'
	| 'table_04';
const TEMPLATES = new Map<string, GroupTemplate>(OFFICE_GROUPS.map((t) => [t.name, t]));

/** What stands free in a section: a Group prefab, or one of the few arrangements the pack lacks. */
export type Group = TemplateName | 'cartons' | 'reception' | 'litter' | 'lounge';
/** What a section holds, by room use: a group and its weight. */
const FREE_MENU: Readonly<Record<RoomUse, readonly (readonly [Group, number])[]>> = {
	// Desk banks in rows: four booths, four corner desks, two rows, pairs, a single.
	desks: [
		['desk_01', 1],
		['desk_02', 1],
		['desk_05', 1],
		['desk_03', 2],
		['desk_06', 3],
		['desk_07', 3],
		['desk_04', 3],
		['table_03', 1],
		['table_04', 0.5],
		['litter', 1]
	],
	private: [
		['desk_04', 5],
		['desk_06', 1],
		['desk_07', 1],
		['sofa_01', 1]
	],
	// Table groups.
	meeting: [
		['table_03', 4],
		['table_04', 3],
		['litter', 1]
	],
	break: [
		['table_02', 3],
		['table_01', 3],
		['sofa_01', 2],
		['table_03', 1]
	],
	storage: [
		['cartons', 5],
		['litter', 1]
	],
	cleared: [
		['cartons', 2],
		['litter', 3],
		['desk_04', 1]
	],
	// A front desk, and the venues' lounge (#1313) where the office pack's sofas and high tables stood.
	lobby: [
		['reception', 2],
		['lounge', 4],
		['litter', 1]
	],
	living: [],
	kitchen: [],
	bedroom: []
};

/** A lounge's sofas' middles off its coffee table's (#1313): a knee's room between. */
const LOUNGE_ACROSS = 1.35;

/** Most lounge groups in one room: past it a room reads as a hotel, not an office. */
export const GROUP_CAP = 2;
/** The arrangements that count towards it: the break areas' soft seating and high tables. */
export const LOUNGES: ReadonlySet<string> = new Set(['table_01', 'table_02', 'sofa_01', 'lounge']);
/** What takes a capped spot: a working office's mix, or nothing. */
const OFFICE_MIX: readonly (readonly [Group, number])[] = [
	['desk_01', 2],
	['desk_05', 2],
	['desk_07', 2],
	['table_03', 2],
	['desk_04', 2],
	['litter', 1]
];
/** The chance a capped spot stays open floor. */
const OPEN_FLOOR = 0.3;

/** The share of a room's sections filled, by use: a cleared room keeps most of its floor bare. */
const FREE_CHANCE: Readonly<Record<RoomUse, number>> = {
	desks: 0.97,
	private: 0.95,
	meeting: 0.95,
	break: 0.9,
	storage: 0.8,
	cleared: 0.55,
	lobby: 0.9,
	living: 0,
	kitchen: 0,
	bedroom: 0
};

// ---------------------------------------------------------------- geometry

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];
const len = (p: XZ) => Math.hypot(p[0], p[1]);

/** An oriented rectangle on plan: centre, unit axis `u` (its width), half sizes. */
export interface Footprint {
	readonly c: XZ;
	readonly u: XZ;
	readonly hw: number;
	readonly hd: number;
}

function corners(f: Footprint): XZ[] {
	const [cx, cz] = f.c;
	const ax = f.u[0] * f.hw,
		az = f.u[1] * f.hw;
	const bx = -f.u[1] * f.hd,
		bz = f.u[0] * f.hd;
	return [
		[cx - ax - bx, cz - az - bz],
		[cx + ax - bx, cz + az - bz],
		[cx + ax + bx, cz + az + bz],
		[cx - ax + bx, cz - az + bz]
	];
}

/**
 * Whether `a` (grown by `m`) and `b`, their middles (dx, dz) apart, are clear of each
 * other along (ax, az). A floor asks this some 100,000 times as it is furnished, so it
 * and what follows make no arrays (#4032).
 */
function clearOn(
	ax: number,
	az: number,
	a: Footprint,
	b: Footprint,
	dx: number,
	dz: number,
	m: number
): boolean {
	const [au, aw, bu, bw] = [a.u[0], a.u[1], b.u[0], b.u[1]];
	const ra = Math.abs(au * ax + aw * az) * (a.hw + m) + Math.abs(-aw * ax + au * az) * (a.hd + m);
	const rb = Math.abs(bu * ax + bw * az) * b.hw + Math.abs(-bw * ax + bu * az) * b.hd;
	return Math.abs(dx * ax + dz * az) > ra + rb;
}

/** Separating axes: do two footprints, each grown by `m`, overlap? */
export function overlaps(a: Footprint, b: Footprint, m = 0): boolean {
	const dx = b.c[0] - a.c[0],
		dz = b.c[1] - a.c[1];
	return !(
		clearOn(a.u[0], a.u[1], a, b, dx, dz, m) ||
		clearOn(-a.u[1], a.u[0], a, b, dx, dz, m) ||
		clearOn(b.u[0], b.u[1], a, b, dx, dz, m) ||
		clearOn(-b.u[1], b.u[0], a, b, dx, dz, m)
	);
}

/** Does segment a-b come within `m` of the footprint? Clipped in its own frame. */
function segmentHits(f: Footprint, a: XZ, b: XZ, m: number): boolean {
	const ux = f.u[0],
		uz = f.u[1];
	const ax = a[0] - f.c[0],
		az = a[1] - f.c[1],
		bx = b[0] - f.c[0],
		bz = b[1] - f.c[1];
	const pu = ax * ux + az * uz,
		pn = ax * -uz + az * ux;
	const du = bx * ux + bz * uz - pu,
		dn = bx * -uz + bz * ux - pn;
	const hx = f.hw + m,
		hz = f.hd + m;
	let t0 = 0,
		t1 = 1;
	for (let k = 0; k < 4; k++) {
		const p = k === 0 ? -du : k === 1 ? du : k === 2 ? -dn : dn;
		const q = k === 0 ? pu + hx : k === 1 ? hx - pu : k === 2 ? pn + hz : hz - pn;
		if (p === 0) {
			if (q < 0) return false;
		} else {
			const r = q / p;
			if (p < 0) t0 = Math.max(t0, r);
			else t1 = Math.min(t1, r);
			if (t0 > t1) return false;
		}
	}
	return true;
}

/** The convex outline's inward half-planes. */
export function halvesOf(poly: readonly XZ[]): { n: XZ; c: number }[] {
	let cx = 0,
		cz = 0;
	for (const p of poly) {
		cx += p[0];
		cz += p[1];
	}
	const mid: XZ = [cx / poly.length, cz / poly.length];
	const out: { n: XZ; c: number }[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const d = sub(b, a);
		const l = len(d);
		if (l < 1e-9) continue;
		let n: XZ = [-d[1] / l, d[0] / l];
		if (dot(n, sub(mid, a)) < 0) n = [-n[0], -n[1]];
		out.push({ n, c: dot(n, a) });
	}
	return out;
}

// ---------------------------------------------------------------- a floor's plan

export interface Wall {
	readonly a: XZ;
	readonly b: XZ;
	readonly thickness: number;
	readonly kind: Partition['kind'] | 'outer';
	/** For outer walls: where windows and doors are cut, metres from a, and how low they come. */
	readonly holes: readonly { u0: number; u1: number; y0: number }[];
	readonly gaps: readonly { from: number; to: number }[];
}

/** What a floor offers to place things in: its walls, its keep-clear zones, and its rooms. */
export interface FloorSite {
	readonly floor: Floor;
	readonly walls: readonly Wall[];
	/** Unit vector along the spine (the building's long side), and out of the core's door. */
	readonly along: XZ;
	readonly out: XZ;
	/** Keep-clear discs: doorways, the core's door, street doors. */
	readonly discs: readonly { c: XZ; r: number }[];
	/** Rooms: the spine's two sides, cut by the partitions across them. */
	roomOf(p: XZ): string;
	/** Is a footprint clear of every wall, column, the core, the spine and the discs (`gap` more off walls and columns)? */
	fits(f: Footprint, own?: Wall | null, gap?: number): boolean;
}

export function siteOf(
	inside: Interior,
	floor: Floor,
	/** Metres kept clear past a street door's half-width (the White Dragon's tables sit by the window, #1318). */
	streetClear = STREET_DOOR_CLEAR
): FloorSite {
	const walls: Wall[] = [
		...floor.perimeter.map((w) => {
			const off: XZ = [(-w.out[0] * SKIN) / 2, (-w.out[1] * SKIN) / 2];
			return {
				a: [w.a[0] + off[0], w.a[1] + off[1]] as XZ,
				b: [w.b[0] + off[0], w.b[1] + off[1]] as XZ,
				thickness: SKIN,
				kind: 'outer' as const,
				holes: w.holes.map((h) => ({ u0: h.u0, u1: h.u1, y0: h.y0 })),
				gaps: w.doors.map((d) => ({ from: d.u0, to: d.u1 }))
			};
		}),
		...floor.walls.map((w) => ({
			a: w.a,
			b: w.b,
			thickness: w.thickness,
			kind: w.kind,
			holes: [],
			gaps: w.gaps.map((g) => ({ from: g.from, to: g.to }))
		}))
	];
	const core = inside.stair.core;
	const wells = wellFootprints(inside, inside.floors.indexOf(floor));
	const coreMid: XZ = [(core.x0 + core.x1) / 2, (core.z0 + core.z1) / 2];
	const toDoor = sub(inside.stair.door, coreMid);
	// The core's door faces along x or z: snap.
	const out: XZ =
		Math.abs(toDoor[0]) > Math.abs(toDoor[1])
			? [Math.sign(toDoor[0]), 0]
			: // (A home of one storey, #2912, has no stair: any way will do.)
				[0, Math.sign(toDoor[1]) || 1];
	const along: XZ = [-out[1], out[0]];
	// The core's face the door is in: the spine runs in front of it.
	const face = Math.max(dot([core.x0, core.z0], out), dot([core.x1, core.z1], out));
	const discs: { c: XZ; r: number }[] = [{ c: inside.stair.door, r: CORE_DOOR_CLEAR }];
	const at = (w: { a: XZ; b: XZ }, m: number): XZ => {
		const l = len(sub(w.b, w.a)) || 1;
		return [w.a[0] + ((w.b[0] - w.a[0]) * m) / l, w.a[1] + ((w.b[1] - w.a[1]) * m) / l];
	};
	for (const w of walls)
		for (const g of w.gaps)
			discs.push({
				c: at(w, (g.from + g.to) / 2),
				r: (g.to - g.from) / 2 + (w.kind === 'outer' ? streetClear : DOOR_CLEAR)
			});
	const halves = halvesOf(floor.outline);
	const inner = SKIN + 0.05;
	// Walls bucketed on a 4 m grid, for the many footprints a floor tries.
	const CELL = 4;
	const buckets = new Map<number, number[]>();
	const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
	// The last asking each wall was looked at in: it may be in more than one bucket.
	const asked = new Uint32Array(walls.length);
	const spans = walls.map(planSpan);
	let asking = 0;
	for (const [n, w] of walls.entries()) {
		const r = w.thickness / 2 + 0.1;
		const i0 = Math.floor((Math.min(w.a[0], w.b[0]) - r) / CELL),
			i1 = Math.floor((Math.max(w.a[0], w.b[0]) + r) / CELL);
		const j0 = Math.floor((Math.min(w.a[1], w.b[1]) - r) / CELL),
			j1 = Math.floor((Math.max(w.a[1], w.b[1]) + r) / CELL);
		for (let i = i0; i <= i1; i++)
			for (let j = j0; j <= j1; j++) {
				const list = buckets.get(key(i, j));
				if (list) list.push(n);
				else buckets.set(key(i, j), [n]);
			}
	}
	// Partitions across the spine, by where they cross it: the rooms' edges.
	const cuts = walls
		.filter((w) => w.kind === 'partition' || w.kind === 'unit')
		.filter((w) => Math.abs(dot(sub(w.b, w.a), along)) < 0.2 * len(sub(w.b, w.a)))
		.map((w) => ({ at: dot(w.a, along), lo: Math.min(dot(w.a, out), dot(w.b, out)) }));
	const spineBack = face + SPINE_FROM;
	const spineFront = face + SPINE_TO;
	// A measured house's (#2912): its own rooms, each by its place in the list, and no spine.
	const measured = floor.rooms;
	const inRoom = ([x, z]: XZ) => {
		for (let k = 0; k < measured!.length; k++) {
			const r = measured![k]!;
			if (r.use && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return k;
		}
		return -1;
	};
	// What nothing may stand on, whatever is asked: the core and the stair hole, the open wells
	// (#409: their flights, the holes and the rails round them), and the columns.
	const boxed = (r: { x0: number; x1: number; z0: number; z1: number }, by = 0): Footprint => ({
		c: [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2],
		u: [1, 0],
		hw: (r.x1 - r.x0) / 2 + by,
		hd: (r.z1 - r.z0) / 2 + by
	});
	const coreBox = boxed(core, 0.5);
	const wellBoxes = wells.map((r) => boxed(r));
	const columnBoxes = floor.columns.map((c): Footprint => ({ c, u: [1, 0], hw: 0.3, hd: 0.3 }));
	const side = (p: XZ) => (dot(p, out) > spineFront ? 'front' : 'back');
	return {
		floor,
		walls,
		along,
		out,
		discs,
		roomOf(p) {
			if (measured) return ownRoomId(inRoom(p));
			const s = side(p);
			const a = dot(p, along);
			const n = cuts.filter((c) => c.at < a && (s === 'front' ? c.lo > face : c.lo <= face)).length;
			return `${s}${n}`;
		},
		fits(f, own = null, gap = 0) {
			const cs = corners(f);
			if (measured) {
				const room = inRoom(f.c);
				if (room < 0 || cs.some((p) => inRoom(p) !== room)) return false;
			}
			for (const p of cs) for (const h of halves) if (dot(h.n, p) - h.c < inner + gap) return false;
			// The core, the stair hole, and the spine before the core's door.
			if (!measured && overlaps(coreBox, f)) return false;
			for (const r of wellBoxes) if (overlaps(r, f)) return false;
			if (!measured) {
				const mid = dot(f.c, out);
				if (mid > spineBack - 0.1 && mid < spineFront + 0.15) return false;
				let lo = Infinity,
					hi = -Infinity;
				for (const p of cs) {
					const o = dot(p, out);
					if (o > spineBack - 0.1 && o < spineFront + 0.15) return false;
					lo = Math.min(lo, o);
					hi = Math.max(hi, o);
				}
				// The spine band, even where no corner falls in it (a long table across it).
				if (lo < spineFront && hi > spineBack) return false;
			}
			for (const col of columnBoxes) if (overlaps(col, f, 0.15 + Math.min(gap, 0.25))) return false;
			for (const d of discs) {
				const px = d.c[0] - f.c[0],
					pz = d.c[1] - f.c[1];
				const qx = Math.max(0, Math.abs(px * f.u[0] + pz * f.u[1]) - f.hw),
					qz = Math.max(0, Math.abs(px * -f.u[1] + pz * f.u[0]) - f.hd);
				if (Math.hypot(qx, qz) < d.r) return false;
			}
			const r = Math.hypot(f.hw, f.hd);
			const i0 = Math.floor((f.c[0] - r) / CELL),
				i1 = Math.floor((f.c[0] + r) / CELL);
			const j0 = Math.floor((f.c[1] - r) / CELL),
				j1 = Math.floor((f.c[1] + r) / CELL);
			asking++;
			for (let i = i0; i <= i1; i++)
				for (let j = j0; j <= j1; j++) {
					const list = buckets.get(key(i, j));
					if (!list) continue;
					for (const n of list) {
						const w = walls[n]!;
						if (w === own || asked[n] === asking) continue;
						asked[n] = asking;
						const m = w.thickness / 2 + 0.04 + gap;
						// (Grown by `m` each way, its corners reach half as far again.)
						if (beyond(spans[n]!, f.c, r + 1.5 * m)) continue;
						if (segmentHits(f, w.a, w.b, m)) return false;
					}
				}
			return true;
		}
	};
}

// ---------------------------------------------------------------- placing

/** A part of a group, in the group's own frame: x right, z toward its front. */
interface Part {
	readonly item: ItemRef;
	readonly x: number;
	readonly z: number;
	/** Over the floor. */
	readonly y?: number;
	/** Radians, in the group's frame. */
	readonly yaw?: number;
	readonly scale?: number;
}

interface Built {
	readonly parts: Part[];
	/** The group's footprint, its own frame: x from x0 to x1, z from z0 to z1. */
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
const jitter = (rnd: Rnd, s: number) => (rnd() - 0.5) * 2 * s;

/** Desktop things a stamped desk may be missing: left in the rush, or never there. */
const CLUTTER: ReadonlySet<ItemRef> = new Set([
	O('calculator'),
	O('file'),
	O('files'),
	O('books'),
	O('takeaway'),
	O('cup'),
	O('mug'),
	O('phone'),
	O('notebook'),
	O('laptop')
]);

/** A Group prefab as a stamp: its pieces as the pack set them, a little left as it was dropped. */
function fromTemplate(name: string, rnd: Rnd): Built {
	const t = TEMPLATES.get(name);
	if (!t) throw new Error(`no office group '${name}'`);
	const parts: Part[] = [];
	for (const p of t.pieces) {
		// A desktop's clutter now and then missing.
		if (p.y > 0.5 && CLUTTER.has(p.item) && rnd() < 0.2) continue;
		// A chair pushed out and turned, as people leave them.
		const chair = p.item.startsWith('office/chair') && !name.startsWith('chair');
		parts.push({
			item: p.item,
			x: p.x,
			z: p.z,
			y: Math.max(0, p.y),
			yaw: p.yaw + (chair ? jitter(rnd, 0.4) : 0),
			...(p.scale ? { scale: p.scale } : {})
		});
	}
	return { parts, x0: t.x0 - 0.05, x1: t.x1 + 0.05, z0: t.z0 - 0.05, z1: t.z1 + 0.05 };
}

/**
 * A lobby's front desk from the venues (#1313): the tower lobby's curved oak
 * desk or the Grand Hotel's long one, each about 8 m, wider than a section. A
 * lobby tries one first and takes the office pack's 2.8 m desk where it will not fit.
 */
const VENUE_DESKS: readonly Venue[] = [V('desk-curved'), V('desk-long')];

/**
 * The venue desk's group (#1313): as the pack sets it, visitors on +z (toward
 * the spine's aisle, where the group faces), the receptionist's chair behind on -z.
 */
function venueDesk(rnd: Rnd): Built {
	const desk = pick(rnd, VENUE_DESKS);
	const [w, , d] = itemSize(desk);
	const curved = desk === V('desk-curved');
	const parts: Part[] = [{ item: desk, x: 0, z: 0, yaw: 0 }];
	// In the curved desk's hollow, or behind the long one.
	parts.push({
		item: O('chair'),
		x: jitter(rnd, curved ? 0.5 : 1.2),
		z: curved ? -0.2 - rnd() * 0.3 : -d / 2 - 0.5 - rnd() * 0.3,
		yaw: jitter(rnd, 0.8)
	});
	const hw = w / 2 + 0.05;
	return curved
		? { parts, x0: -hw, x1: hw, z0: -d / 2 - 0.05, z1: d / 2 + 0.05 }
		: { parts, x0: -hw, x1: hw, z0: -d / 2 - 1.2, z1: d / 2 + 0.05 };
}

/** A group: its parts in its own frame and its footprint. The reception, from the venues unless `plain`. */
function build(group: Group, rnd: Rnd, plain = false): Built {
	const parts: Part[] = [];
	switch (group) {
		case 'cartons': {
			// Packed and never taken: one spot, a carton and now and then another on top.
			const big = rnd() < 0.7;
			parts.push({
				item: big ? O('carton') : O('carton-small'),
				x: 0,
				z: 0,
				yaw: jitter(rnd, 0.6)
			});
			if (big && rnd() < 0.4)
				parts.push({
					item: O('carton-small'),
					x: 0,
					z: 0,
					y: itemSize(O('carton'))[1],
					yaw: jitter(rnd, 1)
				});
			return { parts, x0: -0.8, x1: 0.8, z0: -0.7, z1: 0.7 };
		}
		case 'reception': {
			if (!plain) return venueDesk(rnd);
			// The pack's information desk: its low working side on +z, the counter
			// on -z where visitors stood. The receptionist's chair pushed back.
			parts.push({ item: O('reception'), x: 0, z: 0 });
			parts.push({
				item: O('chair'),
				x: jitter(rnd, 0.6),
				z: 0.95 + rnd() * 0.35,
				yaw: Math.PI + jitter(rnd, 0.8)
			});
			if (rnd() < 0.6)
				parts.push({ item: O('phone'), x: jitter(rnd, 0.8), z: 0.2, y: 0.76, yaw: Math.PI });
			return { parts, x0: -1.5, x1: 1.5, z0: -0.5, z1: 1.55 };
		}
		case 'lounge': {
			// A lobby's lounge (#1313): the hotel's two velvet sofas facing across its
			// marble coffee table, as the venues set them, a little left as they were.
			const across = LOUNGE_ACROSS;
			parts.push({ item: V('sofa'), x: jitter(rnd, 0.1), z: -across, yaw: jitter(rnd, 0.06) });
			parts.push({
				item: V('sofa'),
				x: jitter(rnd, 0.1),
				z: across,
				yaw: Math.PI + jitter(rnd, 0.06)
			});
			parts.push({ item: V('coffee-table'), x: jitter(rnd, 0.1), z: 0, yaw: jitter(rnd, 0.08) });
			const [sw, , sd] = itemSize(V('sofa'));
			const hw = sw / 2 + 0.1,
				hd = across + sd / 2 + 0.05;
			return { parts, x0: -hw, x1: hw, z0: -hd, z1: hd };
		}
		case 'litter': {
			// What fell in the rush: papers, a dropped cup, a chair left in the open.
			const n = 2 + Math.floor(rnd() * 4);
			for (let i = 0; i < n; i++)
				parts.push({
					item: pick(rnd, [
						O('paper'),
						O('paper'),
						O('crumple'),
						O('takeaway'),
						O('file'),
						O('notebook')
					]),
					x: jitter(rnd, 0.8),
					z: jitter(rnd, 0.8),
					yaw: rnd() * 6.28
				});
			if (rnd() < 0.4)
				parts.push({
					item: pick(rnd, [O('chair'), O('chair-plain')]),
					x: jitter(rnd, 0.4),
					z: jitter(rnd, 0.4),
					yaw: rnd() * 6.28
				});
			return { parts, x0: -1, x1: 1, z0: -1, z1: 1 };
		}
		default:
			return fromTemplate(group, rnd);
	}
}

/** Where a stamp's origin goes so its footprint's middle lands on `c`, turned by `yaw`. */
function originFor(b: Built, c: XZ, yaw: number): { o: XZ; f: Footprint } {
	const ux: XZ = [Math.cos(yaw), -Math.sin(yaw)];
	const uz: XZ = [Math.sin(yaw), Math.cos(yaw)];
	const mx = (b.x0 + b.x1) / 2,
		mz = (b.z0 + b.z1) / 2;
	return {
		o: [c[0] - ux[0] * mx - uz[0] * mz, c[1] - ux[1] * mx - uz[1] * mz],
		f: { c, u: ux, hw: (b.x1 - b.x0) / 2, hd: (b.z1 - b.z0) / 2 }
	};
}

/** The tallest a stamp stands over the floor. */
function stampHeight(b: Built): number {
	return b.parts.reduce((m, p) => Math.max(m, (p.y ?? 0) + itemSize(p.item)[1]), 0);
}

/** One stamped Group prefab or loose arrangement on a floor, for tests and the sweep. */
export interface Stamp {
	readonly group: Group;
	/** Its footprint on plan, and the room it stands in. */
	readonly f: Footprint;
	readonly room: string;
	/** Against a wall (a cabinet run, a row of chairs), not in a section. */
	readonly wall: boolean;
}

/** One floor of offices: every placement, in world space. */
export function furnishOfficeFloor(inside: Interior, k: number, forceUse?: RoomUse): Placement[] {
	if (forceUse) return planOfficeFloor(inside, k, forceUse).placements;
	// The same floor is asked for by the view, the pilot's collision and the pickups (#374): plan it once.
	let placements = planned.get(inside)?.get(k);
	if (!placements) {
		// Begun a slice at a time (planOfficeWithin): finished here, the same plan.
		const plan = begun.get(inside)?.get(k) ?? officeFloorPlan(inside, k);
		let step = plan.next();
		while (!step.done) step = plan.next();
		placements = keep(inside, k, step.value.placements);
	}
	return placements;
}
const planned = new WeakMap<Interior, Map<number, Placement[]>>();
const begun = new WeakMap<Interior, Map<number, OfficePlan>>();
type OfficePlan = Generator<void, PlannedFloor, void>;

/** A floor's plan: its placements, the groups stamped, and what each room is for. */
export interface PlannedFloor {
	readonly placements: Placement[];
	readonly stamps: Stamp[];
	readonly uses: ReadonlyMap<string, RoomUse>;
}

function keep(inside: Interior, k: number, plannedFloor: Placement[]): Placement[] {
	const placements = clearShops(inside, k, plannedFloor);
	let floors = planned.get(inside);
	if (!floors) planned.set(inside, (floors = new Map()));
	floors.set(k, placements);
	begun.get(inside)?.delete(k);
	return placements;
}

/**
 * The shop's floor its own (#1487, core/city/shopUnits `shopZones`): the
 * office pack's pieces left out of a signed street floor's shop units and of
 * the stretch behind every other signed side, so what a passer-by sees
 * through the glass is the shop's (core/city/shopFit), never an office. The
 * White Dragon's room (#1318) its units the same. Every other floor as planned.
 */
function clearShops(inside: Interior, k: number, placements: Placement[]): Placement[] {
	if (inside.shop === undefined || inside.floors[k]?.level !== 0) return placements;
	const zones = shopZones(inside, k);
	if (!zones.length) return placements;
	const y = inside.floors[k]!.y;
	const out = placements.map((p) => inShopUnits(zones, p.x, p.z));
	// What rests on a piece goes with it, and it with what rests on it (a TV and
	// its stand, a screen and its desk), so nothing is left floating or bare at a
	// zone's edge. Only near a zone: the rest of the floor is as planned.
	const near = placements
		.map((_, i) => i)
		.filter((i) => {
			const p = placements[i]!;
			return zones.some((z) => {
				const q: XZ = [p.x - z.door[0], p.z - z.door[1]];
				const s = dot(q, z.u),
					v = dot(q, z.n);
				return s > z.left - 3 && s < z.right + 3 && v > -3 && v < z.depth + 3;
			});
		});
	const raised = near.filter((i) => placements[i]!.y > y + 0.05);
	const ground = near.filter((i) => placements[i]!.y <= y + 0.05);
	for (let pass = 0; pass < 2; pass++)
		for (const r of raised) {
			const top = placements[r]!;
			for (const g of ground) {
				if (out[r] === out[g]) continue;
				const b = placements[g]!;
				const [w, , d] = itemSize(b.item);
				const c = Math.cos(b.yaw),
					sn = Math.sin(b.yaw);
				const dx = top.x - b.x,
					dz = top.z - b.z;
				// Under it: its centre within the piece's footprint (local x is (cos, -sin), front (sin, cos)).
				if (
					Math.abs(dx * c - dz * sn) <= (w * b.scale) / 2 &&
					Math.abs(dx * sn + dz * c) <= (d * b.scale) / 2
				)
					out[r] = out[g] = true;
			}
		}
	return placements.filter((_, i) => !out[i]);
}

/** Is this floor's office planned already (#675)? Then `furnishOfficeFloor` costs nothing. */
export const officePlanned = (inside: Interior, k: number): boolean =>
	planned.get(inside)?.has(k) ?? false;

/**
 * Plans a floor's offices a slice at a time (#795): a wall or a section cell
 * a slice, until `deadline` (a `now()` time) passes, at least one slice a
 * call. True once the floor is planned; then `furnishOfficeFloor` costs
 * nothing. The plan is the one `furnishOfficeFloor` makes at once: the same
 * slices in the same order, from the same seed.
 */
export function planOfficeWithin(
	inside: Interior,
	k: number,
	deadline: number,
	// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is built per frame
	now: () => number = () => performance.now()
): boolean {
	if (officePlanned(inside, k)) return true;
	let floors = begun.get(inside);
	if (!floors) begun.set(inside, (floors = new Map()));
	let plan = floors.get(k);
	if (!plan) floors.set(k, (plan = officeFloorPlan(inside, k)));
	do {
		const step = plan.next();
		if (step.done) {
			keep(inside, k, step.value.placements);
			return true;
		}
	} while (now() < deadline);
	return false;
}

/** One floor of offices: its placements and the groups stamped. */
export function planOfficeFloor(inside: Interior, k: number, forceUse?: RoomUse): PlannedFloor {
	const plan = officeFloorPlan(inside, k, forceUse);
	let step = plan.next();
	while (!step.done) step = plan.next();
	return step.value;
}

/** `planOfficeFloor`, yielding between slices: after the cladding, each wall, each section cell. */
function* officeFloorPlan(inside: Interior, k: number, forceUse?: RoomUse): OfficePlan {
	const floor = inside.floors[k];
	// A floor the inside does not have (#1380: a sealed prefab's, which has none): nothing on it.
	// A depot's bunker (#1074): bare, no office in it.
	if (!floor || (floor.plan === 'bunker' && !forceUse))
		return { placements: [], stamps: [], uses: new Map() };
	// A home's flats (#1290, core/city/rooms): furnished by room use, no offices. Forced
	// to a flat's use, any floor is laid out as flats (the tests' every plan times every use).
	const homeUse = forceUse && (HOME_USES as readonly RoomUse[]).includes(forceUse);
	if (homeUse || (!forceUse && isHomeFloor(inside, floor))) {
		yield;
		const site = siteOf(inside, floor, inside.abandoned ? LOOTED.streetClear : undefined);
		// A room a slice (#1619): a floor of flats was one slice of up to 190 ms.
		const home = yield* planHomeFloorSteps(
			inside,
			k,
			site,
			homeUse ? (forceUse as HomeUse) : undefined
		);
		// Its finish (#1313, core/city/roomShell): the walls clad, the rooms' floors, the sills.
		const shell = homeShell(inside, k, site, home);
		if (inside.abandoned)
			// Picked over (#2892), and its walls bare plaster: no panel, no skirting.
			return {
				placements: [
					...lootFloor(inside, k, site, home.placements, home.rooms, home.uses),
					...shell.filter((p) => p.item !== 'rooms/wall' && p.item !== 'rooms/skirting')
				],
				stamps: [],
				uses: home.uses
			};
		return { placements: [...home.placements, ...shell], stamps: [], uses: home.uses };
	}
	const rnd = seeded(((inside.seed * 31 + 317) ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
	const site = siteOf(inside, floor, inside.abandoned ? LOOTED.streetClear : undefined);
	const out: Placement[] = [];
	const stamps: Stamp[] = [];
	const taken: Footprint[] = [];
	const y = floor.y;
	const uses = new Map<string, RoomUse>();
	const useOf = (p: XZ): RoomUse => {
		const room = site.roomOf(p);
		let use = uses.get(room);
		if (!use && forceUse) {
			use = forceUse;
			uses.set(room, use);
		}
		if (!use) {
			const menu = USES[floor.plan];
			const total = Object.values(menu).reduce((n, w) => n + w, 0);
			let r = rnd() * total;
			use = 'cleared';
			for (const [u, w] of Object.entries(menu) as [RoomUse, number][])
				if ((r -= w) < 0) {
					use = u;
					break;
				}
			uses.set(room, use);
		}
		return use;
	};
	let triangles = 0;
	let boxSpots = 0;
	const area = floorArea(floor.outline);
	const cost = (item: ItemRef) => drawnTriangles(item, area);
	const placeWorld = (item: ItemRef, c: XZ, yaw: number, dy = 0, scale = 1) => {
		out.push({ item, x: c[0], y: y + dy, z: c[1], yaw, scale, prop: -1 });
		triangles += cost(item);
	};
	/** Stamp a group with its origin at `o`, turned by `yaw`. */
	const stampAt = (built: Built, o: XZ, yaw: number) => {
		const ux: XZ = [Math.cos(yaw), -Math.sin(yaw)];
		const uz: XZ = [Math.sin(yaw), Math.cos(yaw)];
		for (const p of built.parts) {
			const wc: XZ = [o[0] + ux[0] * p.x + uz[0] * p.z, o[1] + ux[1] * p.x + uz[1] * p.z];
			placeWorld(p.item, wc, yaw + (p.yaw ?? 0), p.y ?? 0, p.scale ?? 1);
		}
	};
	const costOf = (built: Built) => built.parts.reduce((n, p) => n + cost(p.item), 0);

	// Cladding first: what stands against a clad wall stands off its panels.
	const clad = cladding(rnd, site);
	for (const p of clad.placements) {
		out.push({ ...p, y });
		triangles += cost(p.item);
	}
	// Earth's abandoned corporate office (#3444): reserve prime clear wall spots for the
	// server rack (upper floor) and copier (ground floor) before stamping desks and shelves.
	const pinnedOffice: Placement[] = [];
	if (inside.abandoned && !forceUse) {
		const want: ItemRef[] = k === 1 ? ['salvage/server-rack'] : k === 0 ? [O('copier')] : [];
		for (const item of want) {
			const placed = placePinnedWallItem(item, inside, k, site, clad.walls, taken, out);
			if (placed) {
				pinnedOffice.push(placed.p);
				taken.push(placed.f, placed.front);
				triangles += cost(item);
			}
		}
	}

	// Against the walls.
	for (const w of site.walls) {
		yield;
		const d = sub(w.b, w.a);
		const l = len(d);
		if (l < 1.5 || w.kind === 'lift') continue;
		const u: XZ = [d[0] / l, d[1] / l];
		const left: XZ = [-u[1], u[0]];
		for (const n of [left, [-left[0], -left[1]] as XZ]) {
			const mid: XZ = [(w.a[0] + w.b[0]) / 2 + n[0] * 0.6, (w.a[1] + w.b[1]) / 2 + n[1] * 0.6];
			if (!insideOutline(floor.outline, mid)) continue;
			const half = clad.walls.has(w) ? Math.max(w.thickness, PANEL) / 2 : w.thickness / 2;
			for (let s = 0.7 + rnd() * 1.2; s < l - 0.7; s += 1.1 + rnd() * 1.1) {
				const spot: XZ = [w.a[0] + u[0] * s + n[0] * 1, w.a[1] + u[1] * s + n[1] * 1];
				const use = useOf(spot);
				if (rnd() > WALL_CHANCE[use]) continue;
				const choice = weighted(rnd, WALL_MENU[use]);
				if (choice.startsWith('run:')) {
					// A cabinet run or a row of chairs, its back to the wall (a Group prefab).
					const group = choice.slice(4) as Group;
					const built = build(group, rnd);
					const run = built.x1 - built.x0;
					if (s - run / 2 < 0.4 || s + run / 2 > l - 0.4) continue;
					if (
						w.holes.some(
							(h) =>
								h.u0 < s + run / 2 && h.u1 > s - run / 2 && h.y0 < y + stampHeight(built) + 0.05
						)
					)
						continue;
					const depth = built.z1 - built.z0;
					const yaw = Math.atan2(n[0], n[1]);
					const at: XZ = [
						w.a[0] + u[0] * s + n[0] * (half + BACK_GAP + depth / 2),
						w.a[1] + u[1] * s + n[1] * (half + BACK_GAP + depth / 2)
					];
					const { o, f } = originFor(built, at, yaw);
					if (!site.fits(f, w)) continue;
					if (taken.some((t) => overlaps(t, f, 0.05))) continue;
					if (triangles + costOf(built) > WALL_TRIANGLES) continue;
					taken.push(f);
					stampAt(built, o, yaw);
					stamps.push({ group, f, room: site.roomOf(f.c), wall: true });
					continue;
				}
				// Boxes are rationed (David, #354): a floor holds MAX_BOX_SPOTS of them.
				if (choice === 'carton' && boxSpots >= MAX_BOX_SPOTS) continue;
				const item = wallItem(rnd, choice as WallPiece);
				if (!item) continue;
				if (triangles + cost(item) > WALL_TRIANGLES) continue;
				const hung = choice === 'art';
				// Under a window only what is lower than its sill.
				const [iw, ih, id] = itemSize(item);
				if (
					!hung &&
					w.holes.some((h) => h.u0 < s + iw / 2 && h.u1 > s - iw / 2 && h.y0 < y + ih + 0.05)
				)
					continue;
				if (hung && w.kind === 'outer') continue;
				const off = half + BACK_GAP + id / 2;
				const c: XZ = [w.a[0] + u[0] * s + n[0] * off, w.a[1] + u[1] * s + n[1] * off];
				const f: Footprint = { c, u, hw: iw / 2, hd: hung ? 0.05 : id / 2 };
				if (!site.fits(f, w)) continue;
				if (taken.some((t) => overlaps(t, f, hung ? 0 : 0.05))) continue;
				const yaw = Math.atan2(n[0], n[1]);
				if (hung) {
					// Pivots mid-frame: hung at eye height; a clock higher.
					const h = item === O('clock') ? 2.3 : 1.65 + rnd() * 0.15;
					placeWorld(item, c, yaw, h);
					continue;
				}
				placeWorld(item, c, yaw);
				taken.push(f);
				if (choice === 'carton') boxSpots++;
				// A drink, a cup or a coffee machine on what has a top.
				if (item === O('cabinet-mid') && rnd() < 0.7) {
					placeWorld(pick(rnd, [O('coffee'), O('microwave'), O('takeaway')]), c, yaw, ih);
				} else if (item === O('cabinet-low') && rnd() < 0.5) {
					placeWorld(
						pick(rnd, [O('files'), O('books-stack'), O('phone')]),
						c,
						yaw + jitter(rnd, 0.3),
						ih
					);
				} else if (item === O('carton') && rnd() < 0.35) {
					placeWorld(O('carton-small'), c, yaw + jitter(rnd, 0.6), ih);
				}
			}
		}
	}

	// Sections: a grid of cells with aisles between them (AISLE), each one a Group
	// prefab its room's use takes, faced toward the spine's aisle, in rows.
	const a0 = Math.min(...floor.outline.map((p) => dot(p, site.along)));
	const a1 = Math.max(...floor.outline.map((p) => dot(p, site.along)));
	const b0 = Math.min(...floor.outline.map((p) => dot(p, site.out)));
	const b1 = Math.max(...floor.outline.map((p) => dot(p, site.out)));
	let reception = false;
	const grouped = new Map<string, number>();
	const turns = new Map<string, number>();
	/** A room's rows: facing the aisle, or now and then a quarter turn off it. */
	const turnOf = (room: string) => {
		let t = turns.get(room);
		if (t === undefined) {
			const r = rnd();
			t = r < 0.7 ? 0 : r < 0.85 ? Math.PI / 2 : -Math.PI / 2;
			turns.set(room, t);
		}
		return t;
	};
	const yaw0 = Math.atan2(site.out[0], site.out[1]);
	// Where else in the cell a group that does not fit its middle is tried, along and across.
	const SHIFTS: readonly (readonly [number, number])[] = [
		[0, 0],
		...[0.9, 1.8, 2.7].flatMap((r) =>
			Array.from(
				{ length: 8 },
				(_, i) =>
					[
						Math.round(Math.cos((i * Math.PI) / 4) * r * 10) / 10,
						Math.round(Math.sin((i * Math.PI) / 4) * r * 10) / 10
					] as const
			)
		)
	];
	for (let b = b0 + 2.6 + rnd() * 0.8; b < b1 - 2.4; b += SECTION_B)
		for (let a = a0 + 2.6 + rnd() * 0.8; a < a1 - 2.4; a += SECTION_A) {
			yield;
			const cell: XZ = [site.along[0] * a + site.out[0] * b, site.along[1] * a + site.out[1] * b];
			const use = useOf(cell);
			if (rnd() > FREE_CHANCE[use]) continue;
			const room = site.roomOf(cell);
			for (let attempt = 0; attempt < 3; attempt++) {
				let group = weighted(rnd, FREE_MENU[use]);
				// A big break room or hall: a lounge or two, then desks, tables and bare floor.
				if (LOUNGES.has(group) && (grouped.get(room) ?? 0) >= GROUP_CAP) {
					if (rnd() < OPEN_FLOOR) break;
					group = weighted(rnd, OFFICE_MIX);
				}
				// One front desk to a lobby.
				if (group === 'reception' && reception) group = 'lounge';
				// Boxes are rationed: past the floor's spots a carton section becomes litter.
				if (group === 'cartons' && boxSpots >= MAX_BOX_SPOTS) group = weighted(rnd, OFFICE_MIX);
				if (LOUNGES.has(group) && (grouped.get(room) ?? 0) >= GROUP_CAP) continue;
				let built = build(group, rnd);
				// Desks and tables square to the building and facing the aisle (the front
				// side's rooms look back toward the spine); litter and cartons any way.
				const loose = group === 'litter' || group === 'cartons';
				const facing = room.startsWith('front') ? yaw0 + Math.PI : yaw0;
				const yaw = loose ? facing + jitter(rnd, 3) : facing + turnOf(room);
				// The floor's triangles held under its budget: past it, the rest stays bare.
				if (triangles + costOf(built) > FLOOR_TRIANGLES) break;
				let done = false;
				// A venue's front desk (#1313) where it fits, else the office pack's.
				const tries = group === 'reception' ? [SHIFTS, SHIFTS] : [SHIFTS];
				for (const [n, shifts] of tries.entries()) {
					if (n > 0) {
						if (done) break;
						built = build(group, rnd, true);
					}
					for (const [sa, sb] of shifts) {
						const c: XZ = [
							cell[0] + site.along[0] * sa + site.out[0] * sb,
							cell[1] + site.along[1] * sa + site.out[1] * sb
						];
						const at = site.roomOf(c);
						if (LOUNGES.has(group) && (grouped.get(at) ?? 0) >= GROUP_CAP) continue;
						const { o, f } = originFor(built, c, yaw);
						if (!site.fits(f, null, WALL_GAP)) continue;
						if (taken.some((t) => overlaps(t, f, AISLE))) continue;
						taken.push(f);
						if (group === 'reception') reception = true;
						if (group === 'cartons') boxSpots++;
						if (LOUNGES.has(group)) grouped.set(at, (grouped.get(at) ?? 0) + 1);
						stampAt(built, o, yaw);
						stamps.push({ group, f, room: at, wall: false });
						done = true;
						break;
					}
				}
				if (done) break;
			}
		}
	// TVs left on (#1059, standard since #1139): last, so the rest of the floor is as it was.
	if (tvsIn(inside)) out.push(...tvUnits(inside, k, site, clad.walls, uses, taken, out));
	// Earth's abandoned corporate office (#3444): drop vending machines and pick it over
	// like the houses while keeping the pinned server rack and copier upright.
	if (inside.abandoned && !forceUse) {
		const clean = out.filter((p) => !p.item.startsWith('vending/'));
		return {
			placements: pickOverOffice(inside, k, site, clean, pinnedOffice),
			stamps,
			uses
		};
	}
	return { placements: out, stamps, uses };
}

/** Places a required wall-backed salvage fixture (`salvage/server-rack` or `office/copier`) with walking room in front. */
function placePinnedWallItem(
	item: ItemRef,
	inside: Interior,
	k: number,
	site: FloorSite,
	clad: ReadonlySet<Wall>,
	taken: readonly Footprint[],
	placed: readonly Placement[]
): { readonly p: Placement; readonly f: Footprint; readonly front: Footprint } | null {
	const floor = inside.floors[k]!;
	const y = floor.y;
	const [iw, ih, id] = itemSize(item);
	const others: Footprint[] = [
		...taken,
		...placed
			.filter((p) => !isShell(p.item) && p.y - y < 0.4)
			.map((p): Footprint => {
				const [w, , d] = itemSize(p.item);
				return { c: [p.x, p.z], u: [Math.cos(p.yaw), -Math.sin(p.yaw)], hw: w / 2, hd: d / 2 };
			})
	];
	const candidates: {
		readonly p: Placement;
		readonly f: Footprint;
		readonly front: Footprint;
		readonly open: boolean;
	}[] = [];
	const doorDot = dot(inside.stair.door, site.out);
	for (const w of site.walls) {
		const d = sub(w.b, w.a);
		const l = len(d);
		if (l < iw + 0.8 || w.kind === 'lift') continue;
		const u: XZ = [d[0] / l, d[1] / l];
		const left: XZ = [-u[1], u[0]];
		const half = clad.has(w) ? Math.max(w.thickness, PANEL) / 2 : w.thickness / 2;
		for (const n of [left, [-left[0], -left[1]] as XZ]) {
			const mid: XZ = [(w.a[0] + w.b[0]) / 2 + n[0] * 0.6, (w.a[1] + w.b[1]) / 2 + n[1] * 0.6];
			if (!insideOutline(floor.outline, mid)) continue;
			for (let s = iw / 2 + 0.4; s <= l - iw / 2 - 0.4; s += 0.45) {
				// Skip only doorways and ground-floor full-height openings; a wall beside a window pier is fine.
				if (
					w.holes.some(
						(h) =>
							h.u0 < s + iw / 2 + 0.15 &&
							h.u1 > s - iw / 2 - 0.15 &&
							h.y0 < y + ih + 0.05 &&
							(w.kind !== 'outer' || h.y0 < y + 0.5)
					)
				)
					continue;
				const off = half + (w.kind === 'outer' ? 0.06 : BACK_GAP) + id / 2;
				const c: XZ = [w.a[0] + u[0] * s + n[0] * off, w.a[1] + u[1] * s + n[1] * off];
				const f: Footprint = { c, u, hw: iw / 2, hd: id / 2 };
				const front: Footprint = {
					c: [c[0] + n[0] * (id / 2 + 0.72), c[1] + n[1] * (id / 2 + 0.72)],
					u,
					hw: Math.max(iw / 2, 0.55),
					hd: 0.72
				};
				if (!site.fits(f, w) || !site.fits(front, null)) continue;
				if (others.some((o) => overlaps(o, f, 0.15) || overlaps(o, front, 0.12))) continue;
				const open = dot(front.c, site.out) <= doorDot + 2.4;
				const hit = {
					p: { item, x: c[0], y, z: c[1], yaw: Math.atan2(n[0], n[1]), scale: 1, prop: -1 },
					f,
					front,
					open
				};
				if (open) return hit;
				candidates.push(hit);
			}
		}
	}
	return candidates[0] ?? null;
}

/** Picks over Earth's corporate office like the houses (#3444): drops loose clutter, tips chairs/bins/cartons where clear, keeps pinned salvage upright. */
function pickOverOffice(
	inside: Interior,
	k: number,
	site: FloorSite,
	standing: readonly Placement[],
	pinned: readonly Placement[]
): Placement[] {
	const floor = inside.floors[k]!;
	const rnd = seeded(((inside.seed * 3444 + 71) ^ Math.imul(k + 3, 0x9e3779b1)) >>> 0);
	const onFloor = (p: Placement) => p.y - floor.y < 0.25;
	const keep = (item: ItemRef) =>
		isShell(item) || item === O('copier') || item === 'salvage/server-rack';
	const tippable = (item: ItemRef) =>
		/^office\/(chair|bin|carton|plant|cooler|pedestal|cabinet|bookshelf|armchair)/.test(item);
	const hung = (item: ItemRef) => /^office\/(board|canvas|frame|clock)$/.test(item);
	const solid = new Map<Placement, Footprint>();
	const fpOf = (p: Placement): Footprint => {
		const [w, h, d] = itemSize(p.item);
		if (!p.tip)
			return { c: [p.x, p.z], u: [Math.cos(p.yaw), -Math.sin(p.yaw)], hw: w / 2, hd: d / 2 };
		const on = (Math.sign(p.tip) * h) / 2;
		return {
			c: [p.x + Math.sin(p.yaw) * on, p.z + Math.cos(p.yaw) * on],
			u: [Math.cos(p.yaw), -Math.sin(p.yaw)],
			hw: w / 2,
			hd: h / 2
		};
	};
	const kept = standing.filter(
		(p) => keep(p.item) || (onFloor(p) && rnd() >= 0.4) || (!onFloor(p) && rnd() >= 0.45)
	);
	for (const p of [...kept, ...pinned]) if (!isShell(p.item) && onFloor(p)) solid.set(p, fpOf(p));
	const out: Placement[] = [];
	const upright: Placement[] = [];
	for (const p of kept) {
		if (!onFloor(p)) continue;
		if (!tippable(p.item) || rnd() >= 0.78) {
			out.push(p);
			if (!isShell(p.item)) upright.push(p);
			continue;
		}
		const [w, h, d] = itemSize(p.item);
		const tip = Math.PI / 2;
		const baseYaw = p.yaw + (rnd() * 2 - 1) * 0.4;
		let tipped: Placement | null = null;
		for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
			const yaw = baseYaw + turn;
			for (let on = 0; on <= h + 0.4 && !tipped; on += 0.2) {
				const c: XZ = [p.x + Math.sin(yaw) * on, p.z + Math.cos(yaw) * on];
				const f: Footprint = { c, u: [Math.cos(yaw), -Math.sin(yaw)], hw: w / 2, hd: h / 2 };
				const clear =
					site.fits(f) && [...solid].every(([o, g]) => o === p || !overlaps(g, f, 0.06));
				if (!clear) continue;
				const back = h / 2;
				tipped = {
					...p,
					x: c[0] - Math.sin(yaw) * back,
					z: c[1] - Math.cos(yaw) * back,
					yaw,
					tip,
					rise: d / 2
				};
				solid.set(p, f);
			}
			if (tipped) break;
		}
		out.push(tipped ?? p);
		if (!tipped && !isShell(p.item)) upright.push(p);
	}
	// Keep wall art and raised tabletop clutter only where its supporting furniture is still upright.
	for (const p of kept) {
		if (onFloor(p)) continue;
		if (hung(p.item)) {
			out.push(p);
			continue;
		}
		const supported = upright.some((b) => {
			const [bw, , bd] = itemSize(b.item);
			const c = Math.cos(b.yaw),
				sn = Math.sin(b.yaw);
			const dx = p.x - b.x,
				dz = p.z - b.z;
			return (
				Math.abs(dx * c - dz * sn) <= (bw * b.scale) / 2 + 0.08 &&
				Math.abs(dx * sn + dz * c) <= (bd * b.scale) / 2 + 0.08
			);
		});
		if (supported) out.push(p);
	}
	out.push(...pinned);
	return out;
}

/** Walking room kept in front of a TV unit (m): somewhere to stand and watch. */
const TV_FRONT = 1;

/**
 * One TV on a sideboard in each break room (#1059), its back to a wall,
 * clear of the doors, the windows, and everything already on the floor
 * (what hangs on the walls too), with walking room in front. Then, made
 * standard 1.5x as common (#1139), one in some of the floor's other
 * rooms where a set would stand (tvs `TV_EXTRA_USES`), each room drawn
 * at `TV_EXTRA_CHANCE`. At most one to a room. Its own seeds, so the
 * floor's other draws are untouched, and the break rooms' TVs stand where
 * they stood before the extras.
 */
function tvUnits(
	inside: Interior,
	k: number,
	site: FloorSite,
	clad: ReadonlySet<Wall>,
	uses: ReadonlyMap<string, RoomUse>,
	taken: readonly Footprint[],
	placed: readonly Placement[]
): Placement[] {
	const floor = inside.floors[k]!;
	const y = floor.y;
	const [sw, sh, sd] = itemSize(TV_STAND);
	const [, th, td] = itemSize(TV_ITEM);
	const out: Placement[] = [];
	const done = new Set<string>();
	// Everything standing or hanging on the floor now, on plan.
	const others: Footprint[] = [
		...taken,
		...placed
			.filter((p) => !p.item.startsWith('office/wall-'))
			.map((p) => {
				const [w, , d] = itemSize(p.item);
				return {
					c: [p.x, p.z] as XZ,
					u: [Math.cos(p.yaw), -Math.sin(p.yaw)] as XZ,
					hw: (w * p.scale) / 2,
					hd: (d * p.scale) / 2
				};
			})
	];
	/**
	 * One TV in each room `wanted` says, where one fits, drawing its spots from
	 * `rnd`. What it stands takes room from the next pass, not its own: so the
	 * break rooms' TVs are where they were before the extras (#1139).
	 */
	const pass = (rnd: () => number, wanted: (room: string) => boolean) => {
		const stood: Footprint[] = [];
		for (const w of site.walls) {
			if (w.kind === 'lift') continue;
			const d = sub(w.b, w.a);
			const l = len(d);
			if (l < sw + 1.4) continue;
			const u: XZ = [d[0] / l, d[1] / l];
			const left: XZ = [-u[1], u[0]];
			for (const n of [left, [-left[0], -left[1]] as XZ]) {
				const mid: XZ = [(w.a[0] + w.b[0]) / 2 + n[0] * 0.6, (w.a[1] + w.b[1]) / 2 + n[1] * 0.6];
				if (!insideOutline(floor.outline, mid)) continue;
				const half = clad.has(w) ? Math.max(w.thickness, PANEL) / 2 : w.thickness / 2;
				for (let s = 0.7 + sw / 2 + rnd() * 0.6; s < l - 0.7 - sw / 2; s += 0.8) {
					const spot: XZ = [w.a[0] + u[0] * s + n[0] * 1, w.a[1] + u[1] * s + n[1] * 1];
					const room = site.roomOf(spot);
					if (done.has(room) || !wanted(room)) continue;
					// Under a window only if the TV's top is under its sill.
					if (
						w.holes.some((h) => h.u0 < s + sw / 2 && h.u1 > s - sw / 2 && h.y0 < y + sh + th + 0.05)
					)
						continue;
					const off = half + BACK_GAP + sd / 2;
					const c: XZ = [w.a[0] + u[0] * s + n[0] * off, w.a[1] + u[1] * s + n[1] * off];
					const f: Footprint = { c, u, hw: sw / 2, hd: sd / 2 };
					const fc: XZ = [
						c[0] + n[0] * (sd / 2 + TV_FRONT / 2),
						c[1] + n[1] * (sd / 2 + TV_FRONT / 2)
					];
					const front: Footprint = { c: fc, u, hw: sw / 2, hd: TV_FRONT / 2 };
					if (!site.fits(f, w) || !site.fits(front, null)) continue;
					if (others.some((t) => overlaps(t, f, 0.05) || overlaps(t, front, 0))) continue;
					const yaw = Math.atan2(n[0], n[1]);
					out.push({ item: TV_STAND, x: c[0], y, z: c[1], yaw, scale: 1, prop: -1 });
					// The set against the wall, on the sideboard's top.
					const back = half + BACK_GAP + td / 2;
					out.push({
						item: TV_ITEM,
						x: w.a[0] + u[0] * s + n[0] * back,
						y: y + sh,
						z: w.a[1] + u[1] * s + n[1] * back,
						yaw,
						scale: 1,
						prop: -1
					});
					stood.push(f, front);
					done.add(room);
					break;
				}
			}
		}
		others.push(...stood);
	};
	const seed = ((inside.seed * 41 + 1059) ^ Math.imul(k + 3, 0x85ebca6b)) >>> 0;
	pass(seeded(seed), (room) => uses.get(room) === 'break');
	// The extras (#1139): which rooms, drawn in the floor's own room order, then where.
	const pick = seeded((seed ^ 0x1139) >>> 0);
	const extra = new Set<string>();
	for (const [room, use] of uses)
		if (TV_EXTRA_USES.has(use) && pick() < TV_EXTRA_CHANCE) extra.add(room);
	if (extra.size) pass(pick, (room) => extra.has(room));
	return out;
}

function insideOutline(poly: readonly XZ[], p: XZ): boolean {
	return halvesOf(poly).every((h) => dot(h.n, p) - h.c > SKIN);
}

function weighted<T>(rnd: Rnd, menu: readonly (readonly [T, number])[]): T {
	const total = menu.reduce((n, [, w]) => n + w, 0);
	let r = rnd() * total;
	for (const [it, w] of menu) if ((r -= w) < 0) return it;
	return menu[0]![0];
}

function wallItem(rnd: Rnd, choice: WallPiece): ItemRef | null {
	switch (choice) {
		case 'files':
			return pick(rnd, [O('cabinet-tall'), O('cabinet-mid'), O('cabinet-low'), O('cabinet-tall')]);
		case 'art':
			return pick(rnd, [O('board'), O('canvas'), O('frame'), O('clock')]);
		case 'carton':
			return pick(rnd, [O('carton'), O('carton-small'), O('carton')]);
		default:
			return choice.startsWith('run:') ? null : (choice as ItemRef);
	}
}

/**
 * A floor's finish: one panel family on its partitions and spine walls, or
 * none. Each run between doorways is one whole panel stretched to fit (#417),
 * from the face of the wall it starts at to the face of the wall it ends at,
 * so its skirting runs unbroken: a joint only at a doorway, a corner or a
 * column. The pack's panels are plain boxes on a palette texture, so a
 * stretch along the wall shows no seam and costs one panel's triangles.
 */
function cladding(
	rnd: Rnd,
	site: FloorSite
): { placements: Omit<Placement, 'y'>[]; walls: Set<Wall> } {
	const floor = site.floor;
	const walls = new Set<Wall>();
	const placements: Omit<Placement, 'y'>[] = [];
	const height = floor.ceiling - floor.y;
	const family = pick(rnd, ['none', 'none', 'a', 'b', 'c'] as const);
	if (family === 'none' || height < CLAD_MIN || height > CLAD_MAX) return { placements, walls };
	const item = O(`wall-${family}-4`);
	const length = itemSize(item)[0];
	for (const run of cladRuns(site, PANEL)) {
		const m = (run.from + run.to) / 2;
		placements.push({
			item,
			x: run.wall.a[0] + run.u[0] * m,
			z: run.wall.a[1] + run.u[1] * m,
			yaw: run.yaw,
			scale: 1,
			stretch: (run.to - run.from) / length,
			prop: -1
		});
		walls.add(run.wall);
	}
	return { placements, walls };
}

/** A stretch of a partition or spine wall a panel covers: metres from its `a`, along `u`. */
export interface CladRun {
	readonly wall: Wall;
	readonly u: XZ;
	readonly from: number;
	readonly to: number;
	/** The yaw that lays a panel's own x along `u`. */
	readonly yaw: number;
}

/** Floor-to-ceiling heights a storey's panels fit (#417, #1313): not a double-height lobby. */
export const cladFits = (floor: Floor): boolean =>
	floor.ceiling - floor.y >= CLAD_MIN && floor.ceiling - floor.y <= CLAD_MAX;

/**
 * The runs a floor's partitions and spine walls are clad in (#417; the flats'
 * kit walls, #1313): between doorways and round columns, each from the face of
 * the wall it starts at to the face of the wall it ends at (`panel` thick where
 * that wall is clad too), clipped to the outer walls' inner face.
 */
export function cladRuns(site: FloorSite, panel: number): CladRun[] {
	const floor = site.floor;
	const out: CladRun[] = [];
	const clads = (w: Wall) => w.kind === 'partition' || w.kind === 'spine';
	const halves = halvesOf(floor.outline);
	for (const w of site.walls) {
		if (!clads(w)) continue;
		const d = sub(w.b, w.a);
		const l = len(d);
		const u: XZ = [d[0] / l, d[1] / l];
		const left: XZ = [-u[1], u[0]];
		// Each end stops at the face of the wall it runs into (that wall's
		// panels, if it is clad), not at its centre line, nor short of it.
		let from = 0,
			to = l;
		for (const v of site.walls) {
			if (v === w) continue;
			const dv = sub(v.b, v.a);
			const lv = len(dv);
			if (lv < 1e-6) continue;
			const nv: XZ = [-dv[1] / lv, dv[0] / lv];
			const across = dot(u, nv);
			if (Math.abs(across) < 0.7) continue;
			// Where w's line crosses v's, metres from w.a, and is it on v?
			const t = dot(sub(v.a, w.a), nv) / across;
			const on = dot(sub([w.a[0] + u[0] * t, w.a[1] + u[1] * t], v.a), dv) / lv;
			if (on < -0.4 || on > lv + 0.4) continue;
			const face = (clads(v) ? Math.max(v.thickness, panel) : v.thickness) / 2 / Math.abs(across);
			if (Math.abs(t) < 0.6) from = Math.max(from, t + face);
			if (Math.abs(t - l) < 0.6) to = Math.min(to, t - face);
		}
		// Runs between the doorways, then round the columns.
		const runs: [number, number][] = [];
		let s0 = from;
		for (const g of [...w.gaps].sort((p, q) => p.from - q.from)) {
			runs.push([s0, Math.min(g.from, to)]);
			s0 = Math.max(s0, g.to);
		}
		runs.push([s0, to]);
		for (const col of floor.columns) {
			const rel = sub(col, w.a);
			// Columns stand square: 0.3 m each side of their centre.
			const reach = 0.3 * (Math.abs(u[0]) + Math.abs(u[1]));
			if (Math.abs(dot(rel, left)) > reach + panel / 2) continue;
			const at = dot(rel, u);
			for (let i = runs.length - 1; i >= 0; i--) {
				const [a, b] = runs[i]!;
				if (at + reach <= a || at - reach >= b) continue;
				runs.splice(i, 1, [a, at - reach], [at + reach, b]);
			}
		}
		// The panel's length along the wall: its x on u.
		const yaw = Math.atan2(-u[1], u[0]);
		for (let [a, b] of runs) {
			// Clip to the floor's inside: the outer walls' inner face.
			const inA = (s: number) => {
				const q: XZ = [w.a[0] + u[0] * s, w.a[1] + u[1] * s];
				return halves.every((h) => dot(h.n, q) - h.c > SKIN - 0.01);
			};
			while (a < b && !inA(a)) a += 0.05;
			while (b > a && !inA(b)) b -= 0.05;
			if (b - a < MIN_RUN) continue;
			out.push({ wall: w, u, from: a, to: b, yaw });
		}
	}
	return out;
}

/** Every floor of a building, as offices. */
export function furnishOffices(inside: Interior): Placement[] {
	return inside.floors.flatMap((_, k) => furnishOfficeFloor(inside, k));
}
