/**
 * Shop floor fixtures by shop kind (#1218, the city upgrade's slice N9): the
 * shop units on a building's street floor (interior.ts `shops`) get what their
 * sign says they sell, from the `shopfit` kit (EH98's Supermarket and Tactical
 * City packs). A MARKET has aisles of gondolas, an end cap, a freezer, baskets
 * and a checkout; a BAKERY a bakery case and a counter; a CAFE a coffee bar and
 * tables; any other shop a counter. The record store and the radio shop keep
 * their own desk (cassette/sites `OWN_DESK`), and nothing else.
 *
 * Each unit is read off the floor's walls: the stretch between its two side
 * walls (`unit` partitions with no doorway), from its shopfront back to its back
 * wall (the `unit` partition with the door through to the lobby). Fixtures
 * stand where the office plan (core/city/office) would put nothing: clear of
 * every wall, column, the stair core and the spine, and of every doorway's
 * keep-clear disc (`siteOf`'s, the street door's 3.5 m included), so the street
 * door and the back door stay joined by open floor. Counters and cases stand
 * against the back wall, facing the street; aisles and tables free, an aisle's
 * width apart. Clear of the office pack's pieces already in the unit, too.
 *
 * Seeded on a stream of its own (`seed * 1218 + floor`), so nothing else moves;
 * the same every visit. On the eye's floor only, drawn with the offices
 * (render/city/officeView), solid to the pilot (core/onfoot/furniture). A floor's
 * fixtures never take it past the furnished-floor line (`FLOOR_TRIANGLES`):
 * past it, the rest are left out.
 *
 * Options > Experimental > Shop fixtures (`?shopfit=off`): layout `plainShops`
 * leaves the Interior without its `shop`, and this furnishes nothing.
 * Taste call (pacing, silhouettes): what each kind gets is a guess, not yet
 * seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import type { Interior, XZ } from './interior';
import { itemSize, SHOP_FIXTURES, type ItemRef, type ShopFixture, type VenuePiece } from './kits';
import {
	AISLE,
	drawnTriangles,
	floorArea,
	FLOOR_TRIANGLES,
	furnishOfficeFloor,
	overlaps,
	siteOf,
	type Footprint
} from './office';

/**
 * A fixture: the `shopfit` kit's, by its name, or a venue piece (#1313, the
 * `venue` kit, cut from River City's cafe and restaurant), by its kit path.
 */
export type Fixture = ShopFixture | `venue/${VenuePiece}`;

/** The venue pieces a shop takes (#1313). */
const VENUE_FIXTURES = ['venue/bistro-set', 'venue/dining-set', 'venue/potted-tree'] as const;

/** Where a fixture stands in its unit. */
type Spot = 'back' | 'free';

/** One line of a kind's fit: a fixture, where, and how many (fewest, most). */
interface Piece {
	readonly item: Fixture;
	readonly at: Spot;
	readonly count: readonly [number, number];
	/** A free piece turned side-on to the street (an aisle running back from the door). */
	readonly across?: boolean;
}

const back = (item: Fixture, n: readonly [number, number] = [1, 1]): Piece => ({
	item,
	at: 'back',
	count: n
});
const free = (item: Fixture, n: readonly [number, number] = [1, 1], across = false): Piece => ({
	item,
	at: 'free',
	count: n,
	across
});

/** The counter every shop without a fit of its own has. */
const COUNTER: readonly Piece[] = [back('counter')];

/** What each shop kind's units get, by its sign's words (layout `SIGN_LABELS`). */
export const SHOP_FITS: Readonly<Record<string, readonly Piece[]>> = {
	MARKET: [
		back('checkout'),
		free('gondola', [2, 4], true),
		free('endcap'),
		back('freezer'),
		free('baskets')
	],
	BAKERY: [back('bakery', [1, 2]), free('counter')],
	DELI: [back('deli', [1, 2]), free('freezer')],
	// A cafe's and a diner's tables are Cafe Rosa's bistro sets, a noodle bar's La
	// Riva's dining sets (#1313): the venues' own, in place of Tactical City's table.
	CAFE: [back('coffeebar'), free('venue/bistro-set', [2, 4]), back('venue/potted-tree', [0, 1])],
	DINER: [back('coffeebar'), free('venue/bistro-set', [2, 4])],
	NOODLES: [back('deli'), free('venue/dining-set', [1, 3])],
	PHARMACY: [back('counter'), free('gondola', [1, 2], true), free('baskets')],
	TOYS: [back('counter'), free('endcap', [1, 2])],
	GAMES: [back('counter'), free('endcap', [1, 2])],
	BOOKS: [back('counter'), free('gondola', [1, 2], true)],
	// A sitter's chair for portraits (Tactical City's barber chair): the nearest the packs have.
	PHOTO: [back('counter'), free('barberchair')],
	TAILOR: [back('counter'), free('barberchair')],
	SHOES: [back('counter'), free('endcap')],
	FLOWERS: [back('counter'), free('baskets', [1, 2]), back('venue/potted-tree', [1, 2])],
	// The record store and the radio shop keep their own dressing (#655): nothing.
	RECORDS: [],
	RADIO: []
};

/** A kind's fit: its own, or a counter. */
export function fitOf(kind: string): readonly Piece[] {
	return SHOP_FITS[kind] ?? COUNTER;
}

export const SHOP_FIT = {
	/** Gap between a back and its wall (m). */
	backGap: 0.03,
	/** Free pieces keep an aisle off each other and off the back pieces (m). */
	aisle: AISLE,
	/** Off the office pack's pieces in the unit (m): their pivots are only near their middles. */
	officeGap: 0.4,
	/** The candidates' grid (m). */
	step: 0.25,
	/** A walking lane kept from the street door to the back door, half its width (m). */
	lane: 0.9,
	/** Between two pieces along one wall (m). */
	wallGap: 0.3
} as const;

/** The kit's name for a fixture. */
export const fixtureItem = (f: Fixture): ItemRef =>
	f.startsWith('venue/') ? (f as ItemRef) : `shopfit/${f}`;

/** Every item a shop unit may hold: the `shopfit` kit's and the venue pieces (#1313). */
export const FIXTURE_ITEMS: readonly ItemRef[] = [
	...SHOP_FIXTURES.map(fixtureItem),
	...VENUE_FIXTURES
];

/** One shop unit, on plan: the door's middle, inward and along the front, and its extent. */
export interface ShopUnit {
	/** The street door's middle, on the facade. */
	readonly door: XZ;
	/** Into the shop from the door, and along the shopfront: unit vectors. */
	readonly n: XZ;
	readonly u: XZ;
	/** Its side walls' lines, along `u` from the door (negative and positive), and its back wall's, along `n`. */
	readonly left: number;
	readonly right: number;
	readonly depth: number;
	/** The back door's middle, along `u` from the door. */
	readonly backDoor: number;
}

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

/** A floor's shop units, from its walls and its shop doors (street floor `shops` plans only). */
export function shopUnits(inside: Interior, k: number): ShopUnit[] {
	const floor = inside.floors[k];
	if (!floor || floor.plan !== 'shops' || floor.level !== 0) return [];
	const units = floor.walls.filter((w) => w.kind === 'unit');
	const out: ShopUnit[] = [];
	for (const d of inside.doors) {
		if (!d.shop || !d.street || d.back || d.party !== undefined) continue;
		const door: XZ = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
		const ol = Math.hypot(d.out[0], d.out[1]) || 1;
		const n: XZ = [-d.out[0] / ol, -d.out[1] / ol];
		const u: XZ = [-n[1], n[0]];
		// The back wall: across the door's line, parallel to the front, with a doorway.
		let depth = Infinity;
		let backDoor = 0;
		for (const w of units) {
			if (!w.gaps.length) continue;
			const a = sub(w.a, door),
				b = sub(w.b, door);
			if (Math.abs(dot(a, n) - dot(b, n)) > 0.05) continue;
			const v = dot(a, n);
			const ua = dot(a, u),
				ub = dot(b, u);
			if (v <= 1 || Math.min(ua, ub) > 0 || Math.max(ua, ub) < 0 || v >= depth) continue;
			depth = v;
			const g = w.gaps[0]!;
			const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
			const m = (g.from + g.to) / 2 / l;
			backDoor = ua + (ub - ua) * m;
		}
		if (!Number.isFinite(depth)) continue;
		// The side walls: along the inward line, either side of the door.
		let left = -Infinity,
			right = Infinity;
		for (const w of units) {
			if (w.gaps.length) continue;
			const a = sub(w.a, door),
				b = sub(w.b, door);
			if (Math.abs(dot(a, u) - dot(b, u)) > 0.05) continue;
			const s = dot(a, u);
			if (Math.max(dot(a, n), dot(b, n)) < depth * 0.5) continue;
			if (s < 0 && s > left) left = s;
			if (s > 0 && s < right) right = s;
		}
		if (!Number.isFinite(left) || !Number.isFinite(right)) continue;
		out.push({ door, n, u, left, right, depth, backDoor });
	}
	return out;
}

/** The fixtures of one floor: none but on a shop floor whose building has a `shop`. */
export function shopFitOf(inside: Interior, k: number): readonly Placement[] {
	let floors = fitted.get(inside);
	if (!floors) fitted.set(inside, (floors = new Map()));
	let list = floors.get(k);
	if (!list) floors.set(k, (list = planFit(inside, k)));
	return list;
}
const fitted = new WeakMap<Interior, Map<number, readonly Placement[]>>();

/** The seeded stream of a floor's fixtures (#1218): its own, so nothing else moves. */
export const shopFitSeed = (seed: number, k: number): number =>
	(Math.imul(seed, 1218) + 1218 + k) >>> 0;

function planFit(inside: Interior, k: number): Placement[] {
	if (inside.shop === undefined) return [];
	const floor = inside.floors[k];
	if (!floor || floor.plan !== 'shops' || floor.level !== 0) return [];
	const fit = fitOf(inside.shop);
	if (!fit.length) return [];
	const units = shopUnits(inside, k);
	if (!units.length) return [];
	const site = siteOf(inside, floor);
	const rnd = seeded(shopFitSeed(inside.seed, k));
	const office = furnishOfficeFloor(inside, k);
	const area = floorArea(floor.outline);
	// The furnished-floor line: fixtures fill what the office leaves of it.
	let left = FLOOR_TRIANGLES - office.reduce((t, p) => t + drawnTriangles(p.item, area), 0);
	const taken: Footprint[] = office
		.filter((p) => p.y - floor.y < 0.3 && itemSize(p.item)[1] > 0.1)
		.map((p) => footprintOf(p.item, p.x, p.z, p.yaw));
	const out: Placement[] = [];
	const placedFree: Footprint[] = [];
	const placedBack: Footprint[] = [];
	for (const unit of units) {
		// The lane from the street door to the back door: kept open.
		const lane = laneOf(unit);
		// The unit's own walls, by their line: a piece against one may touch it.
		const wallAt = (gaps: boolean, along: XZ, at: number) =>
			site.walls.find((w) => {
				if (w.kind !== 'unit' || !!w.gaps.length !== gaps) return false;
				const a = sub(w.a, unit.door),
					b = sub(w.b, unit.door);
				return Math.abs(dot(a, along) - at) < 0.05 && Math.abs(dot(b, along) - at) < 0.05;
			}) ?? null;
		const walls = {
			back: wallAt(true, unit.n, unit.depth),
			left: wallAt(false, unit.u, unit.left),
			right: wallAt(false, unit.u, unit.right)
		};
		for (const piece of fit) {
			const n = piece.count[0] + Math.floor(rnd() * (piece.count[1] - piece.count[0] + 1));
			const item = fixtureItem(piece.item);
			const tris = drawnTriangles(item, area);
			for (let i = 0; i < n; i++) {
				if (tris > left) break;
				const spot = place(piece, unit, rnd, (f, own) => {
					if (!site.fits(f, own ? walls[own] : null)) return false;
					if (overlaps(lane, f)) return false;
					if (!inUnit(unit, f)) return false;
					if (taken.some((t) => overlaps(t, f, SHOP_FIT.officeGap))) return false;
					const gap = own ? SHOP_FIT.wallGap : SHOP_FIT.aisle;
					if (placedBack.some((t) => overlaps(t, f, gap))) return false;
					if (placedFree.some((t) => overlaps(t, f, SHOP_FIT.aisle))) return false;
					return true;
				});
				if (!spot) break;
				(spot.wall ? placedBack : placedFree).push(spot.f);
				left -= tris;
				out.push({
					item,
					x: spot.f.c[0],
					y: floor.y,
					z: spot.f.c[1],
					yaw: spot.yaw,
					scale: 1,
					prop: -1
				});
			}
		}
	}
	return out;
}

/** An item's footprint at (x, z), turned `yaw` (kitView: its local x is (cos, -sin), its front (sin, cos)). */
export function footprintOf(item: ItemRef, x: number, z: number, yaw: number): Footprint {
	const [w, , d] = itemSize(item);
	return { c: [x, z], u: [Math.cos(yaw), -Math.sin(yaw)], hw: w / 2, hd: d / 2 };
}

/** The lane kept open from a unit's street door to its back door. */
export function laneOf(unit: ShopUnit): Footprint {
	const a = unit.door;
	const b: XZ = [
		unit.door[0] + unit.n[0] * unit.depth + unit.u[0] * unit.backDoor,
		unit.door[1] + unit.n[1] * unit.depth + unit.u[1] * unit.backDoor
	];
	const d = sub(b, a);
	const l = Math.hypot(d[0], d[1]) || 1;
	return {
		c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
		u: [d[0] / l, d[1] / l],
		hw: l / 2,
		hd: SHOP_FIT.lane
	};
}

/** Is a footprint inside its unit, between its side walls, the shopfront and the back wall? */
function inUnit(unit: ShopUnit, f: Footprint): boolean {
	const nAx: XZ = [-f.u[1], f.u[0]];
	for (const su of [-1, 1])
		for (const sn of [-1, 1]) {
			const p: XZ = [
				f.c[0] + f.u[0] * su * f.hw + nAx[0] * sn * f.hd,
				f.c[1] + f.u[1] * su * f.hw + nAx[1] * sn * f.hd
			];
			const q = sub(p, unit.door);
			const s = dot(q, unit.u),
				v = dot(q, unit.n);
			if (s < unit.left + 0.1 || s > unit.right - 0.1 || v < 0.4 || v > unit.depth - 0.05)
				return false;
		}
	return true;
}

/** Which of its unit's walls a piece stands against. */
type Against = 'back' | 'left' | 'right';

/**
 * The first spot a piece fits in its unit. A wall piece: against the back wall
 * facing the street, else against a side wall facing across, else free. A free
 * piece: facing the street (or side-on, an aisle running back from the door).
 * Deepest first, from a seeded side, so a unit fills from the back.
 */
function place(
	piece: Piece,
	unit: ShopUnit,
	rnd: () => number,
	ok: (f: Footprint, own: Against | null) => boolean
): { f: Footprint; yaw: number; wall: boolean } | null {
	const item = fixtureItem(piece.item);
	const [w, , d] = itemSize(item);
	// Facing the street: its front (sin yaw, cos yaw) is -n.
	const facing = Math.atan2(-unit.n[0], -unit.n[1]);
	const at = (s: number, v: number): XZ => [
		unit.door[0] + unit.u[0] * s + unit.n[0] * v,
		unit.door[1] + unit.u[1] * s + unit.n[1] * v
	];
	const step = SHOP_FIT.step;
	const ss: number[] = [];
	for (let s = unit.left; s <= unit.right; s += step) ss.push(s);
	if (rnd() < 0.5) ss.reverse();
	const vs: number[] = [];
	for (let v = unit.depth - 1; v >= 0.5; v -= step) vs.push(v);
	const sides: Against[] = rnd() < 0.5 ? ['left', 'right'] : ['right', 'left'];
	const off = PARTITION_HALF + SHOP_FIT.backGap + d / 2;
	const tries: { s: number; v: number; yaw: number; own: Against | null }[] = [];
	if (piece.at === 'back') {
		for (const s of ss) tries.push({ s, v: unit.depth - off, yaw: facing, own: 'back' });
		for (const side of sides) {
			// Its back to the side wall, its front across the unit.
			const s = side === 'left' ? unit.left + off : unit.right - off;
			const yaw = facing + (side === 'left' ? -Math.PI / 2 : Math.PI / 2);
			for (let v = unit.depth - 0.1 - w / 2; v >= 0.5; v -= step)
				tries.push({ s, v, yaw, own: side });
		}
	}
	const freeYaw = piece.at === 'free' && piece.across ? facing + Math.PI / 2 : facing;
	for (const v of vs) for (const s of ss) tries.push({ s, v, yaw: freeYaw, own: null });
	for (const t of tries) {
		const c = at(t.s, t.v);
		const f = footprintOf(item, c[0], c[1], t.yaw);
		if (ok(f, t.own)) return { f, yaw: t.yaw, wall: t.own !== null };
	}
	return null;
}

/** Half a unit partition's thickness (interior.ts PARTITION). */
const PARTITION_HALF = 0.075;
