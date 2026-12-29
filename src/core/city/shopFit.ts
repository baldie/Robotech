/**
 * Shop floor fixtures by shop kind (#1218, the city upgrade's slice N9): the
 * shop units on a building's street floor (interior.ts `shops`) get what their
 * sign says they sell, from the `shopfit` kit (EH98's Supermarket and Tactical
 * City packs). A MARKET has aisles of gondolas, an end cap, a freezer, baskets
 * and a checkout; a BAKERY a bakery case and a counter; a CAFE a coffee bar and
 * tables; any other shop a counter. Where a unit has room, a cafe's, a diner's
 * and a bakery's counter is the River City venues' own long one (#1313). The record store and the radio shop keep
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
 * Standard: David kept it (#1385); the `?shopfit=off` switch went with the verdict.
 * What each kind gets was a guess (pacing, silhouettes) he has now seen (Taste.md).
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
	type Footprint,
	type Wall
} from './office';
import { LOOTED, lootFloor } from './looted';
import { whiteDragonFit } from './whiteDragon';
import { inShopUnits, shopUnits, shopZones, type ShopUnit } from './shopUnits';

export { shopUnits, shopZones, type ShopUnit };

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

/**
 * A fixture: the `shopfit` kit's, by its name, or a venue piece (#1313, the
 * `venue` kit, cut from River City's cafe and restaurant), by its kit path.
 */
export type Fixture = ShopFixture | `venue/${VenuePiece}`;

/** The venue pieces a shop takes (#1313). */
const VENUE_FIXTURES = [
	'venue/bistro-set',
	'venue/dining-set',
	'venue/potted-tree',
	'venue/cafe-counter',
	'venue/cup-shelf',
	'venue/bar',
	'venue/bakery-display'
] as const;

/**
 * The venues' long pieces (#1313): Cafe Rosa's counter, La Riva's bar with its
 * stools, the bakery's display, each 5.8 to 7.7 m, wider than a 6 m unit. They
 * stand against a 12 or 18 m unit's back wall, beside its back door; where none
 * fits, the shopfit kit's piece (`Piece.or`) stands instead.
 */
export const LONG_FIXTURES: ReadonlySet<Fixture> = new Set([
	'venue/cafe-counter',
	'venue/bar',
	'venue/bakery-display'
]);

/** The cup shelf over Cafe Rosa's counter (#1313): on the wall behind it, its lowest board this high (m). */
export const CUP_SHELF = {
	item: 'venue/cup-shelf',
	over: 'venue/cafe-counter',
	hang: 1.6,
	/** The farthest its counter's back stands off the wall (m): room for the staff, no more. */
	reach: 2.5,
	/** Kept off the back doorway's jambs (m). */
	doorGap: 0.15
} as const;

/** Where a fixture stands in its unit. */
type Spot = 'back' | 'free';

/** One line of a kind's fit: a fixture, where, and how many (fewest, most). */
interface Piece {
	readonly item: Fixture;
	readonly at: Spot;
	readonly count: readonly [number, number];
	/** A free piece turned side-on to the street (an aisle running back from the door). */
	readonly across?: boolean;
	/** What stands instead where this will not fit (#1313: a long venue piece's shorter stand-in). */
	readonly or?: Fixture;
}

const back = (item: Fixture, n: readonly [number, number] = [1, 1], or?: Fixture): Piece => ({
	item,
	at: 'back',
	count: n,
	...(or ? { or } : {})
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
	// The bakery's own display (#1313) along a long back wall, else the market's case.
	BAKERY: [back('venue/bakery-display', [1, 1], 'bakery'), back('bakery', [0, 1]), free('counter')],
	DELI: [back('deli', [1, 2]), free('freezer')],
	// A cafe's and a diner's tables are Cafe Rosa's bistro sets, a noodle bar's La
	// Riva's dining sets (#1313): the venues' own, in place of Tactical City's table.
	// Cafe Rosa's counter and cup shelf (#1313), and La Riva's bar and stools for a
	// diner, each along a long back wall; else Tactical City's coffee bar.
	CAFE: [
		back('venue/cafe-counter', [1, 1], 'coffeebar'),
		free('venue/bistro-set', [2, 4]),
		back('venue/potted-tree', [0, 1])
	],
	DINER: [back('venue/bar', [1, 1], 'coffeebar'), free('venue/bistro-set', [2, 4])],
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

/** The fixtures of one floor: none but on a signed street floor (a building with a `shop`). */
export function shopFitOf(inside: Interior, k: number): readonly Placement[] {
	let floors = fitted.get(inside);
	if (!floors) fitted.set(inside, (floors = new Map()));
	let list = floors.get(k);
	if (!list) {
		// Begun a slice at a time (planShopFitWithin): finished here, the same layout.
		const plan = begun.get(inside)?.get(k) ?? planFit(inside, k);
		let step = plan.next();
		while (!step.done) step = plan.next();
		floors.set(k, (list = step.value));
		begun.get(inside)?.delete(k);
	}
	return list;
}
const fitted = new WeakMap<Interior, Map<number, readonly Placement[]>>();
const begun = new WeakMap<Interior, Map<number, FitPlan>>();
type FitPlan = Generator<void, Placement[], void>;

/** Are this floor's fixtures laid out already (#3800)? Then `shopFitOf` costs nothing. */
export const shopFitPlanned = (inside: Interior, k: number): boolean =>
	fitted.get(inside)?.has(k) ?? false;

/**
 * Lays a floor's fixtures out a slice at a time (#3162), as `planOfficeWithin`
 * plans its offices: a fixture a slice or less, until `deadline` (a `now()` time)
 * passes, at least one slice a call. True once it is laid out; then
 * `shopFitOf` costs nothing, and gives what it gives at once.
 */
export function planShopFitWithin(
	inside: Interior,
	k: number,
	deadline: number,
	// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design, as planOfficeWithin's
	now: () => number = () => performance.now()
): boolean {
	let floors = fitted.get(inside);
	if (!floors) fitted.set(inside, (floors = new Map()));
	if (floors.has(k)) return true;
	let plans = begun.get(inside);
	if (!plans) begun.set(inside, (plans = new Map()));
	let plan = plans.get(k);
	if (!plan) plans.set(k, (plan = planFit(inside, k)));
	do {
		const step = plan.next();
		if (step.done) {
			floors.set(k, step.value);
			plans.delete(k);
			return true;
		}
	} while (now() < deadline);
	return false;
}

/** The seeded stream of a floor's fixtures (#1218): its own, so nothing else moves. */
export const shopFitSeed = (seed: number, k: number): number =>
	(Math.imul(seed, 1218) + 1218 + k) >>> 0;

/** A floor's fixtures, yielding between slices: after the office's pieces are read, each few tries of a fixture (#3569), and each fixture. */
function* planFit(inside: Interior, k: number): FitPlan {
	if (inside.shop === undefined) return [];
	// The White Dragon as its restaurant (#1318): its own room, not a counter.
	if (inside.dragon) return whiteDragonFit(inside, k);
	const floor = inside.floors[k];
	if (!floor || floor.level !== 0 || (floor.plan !== 'shops' && floor.plan !== 'lobby')) return [];
	const fit = fitOf(inside.shop);
	if (!fit.length) return [];
	// Its units, and the floor behind every other signed side (#1487): the sign wins.
	const units = shopZones(inside, k);
	if (!units.length) return [];
	const walled = units.filter((x) => !x.open);
	const lanes = units.map(laneOf);
	const site = siteOf(inside, floor, inside.abandoned ? LOOTED.streetClear : undefined);
	const rnd = seeded(shopFitSeed(inside.seed, k));
	const office = furnishOfficeFloor(inside, k);
	const area = floorArea(floor.outline);
	// The furnished-floor line: fixtures fill what the office leaves of it.
	let left = FLOOR_TRIANGLES - office.reduce((t, p) => t + drawnTriangles(p.item, area), 0);
	const taken: Footprint[] = office
		.filter((p) => p.y - floor.y < 0.3 && itemSize(p.item)[1] > 0.1)
		.map((p) => footprintOf(p.item, p.x, p.z, p.yaw));
	// What of the office's reaches the cup shelf's height (a tall cabinet, one
	// stacked on another, what hangs on the walls): the shelf keeps off it.
	const hung: Footprint[] = office
		.filter(
			(p) =>
				p.item.startsWith('office/wall-') ||
				p.y - floor.y + itemSize(p.item)[1] * p.scale > CUP_SHELF.hang - 0.05
		)
		.map((p) => footprintOf(p.item, p.x, p.z, p.yaw));
	const out: Placement[] = [];
	const placedFree: Footprint[] = [];
	const placedBack: Footprint[] = [];
	yield;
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
		for (const asked of fit) {
			const n = asked.count[0] + Math.floor(rnd() * (asked.count[1] - asked.count[0] + 1));
			for (let i = 0; i < n; i++) {
				// A long venue piece where it fits (#1313), else its stand-in.
				const options = asked.or ? [asked, { ...asked, item: asked.or }] : [asked];
				let spot: Placed | null = null;
				let piece = asked;
				for (const option of options) {
					if (drawnTriangles(fixtureItem(option.item), area) > left) continue;
					piece = option;
					spot = yield* place(option, unit, rnd, fits);
					if (spot) break;
				}
				yield;
				if (!spot) break;
				const item = fixtureItem(piece.item);
				(spot.wall ? placedBack : placedFree).push(spot.f);
				left -= drawnTriangles(item, area);
				out.push({
					item,
					x: spot.f.c[0],
					y: floor.y,
					z: spot.f.c[1],
					yaw: spot.yaw,
					scale: 1,
					prop: -1
				});
				// Cafe Rosa's cup shelf on the back wall behind its counter (#1313): an open front has none.
				if (item === CUP_SHELF.over && !unit.open) {
					const shelf = cupShelf(unit, walls.back, spot, floor.y, hung);
					const tris = drawnTriangles(CUP_SHELF.item, area);
					if (shelf && tris <= left) {
						left -= tris;
						out.push(shelf);
					}
				}
			}
		}
		function fits(f: Footprint, own: Against | null): boolean {
			if (!site.fits(f, own ? walls[own] : null)) return false;
			if (overlaps(lane, f)) return false;
			// An open front's pieces keep out of every lane on the floor: two fronts meet at a corner.
			if (unit.open && lanes.some((l) => overlaps(l, f))) return false;
			if (!inUnit(unit, f)) return false;
			// An open stretch's pieces keep out of the walled units it meets at a corner.
			if (unit.open && cornersOf(f).some((c) => inShopUnits(walled, c[0], c[1]))) return false;
			if (taken.some((t) => overlaps(t, f, SHOP_FIT.officeGap))) return false;
			const gap = own ? SHOP_FIT.wallGap : SHOP_FIT.aisle;
			if (placedBack.some((t) => overlaps(t, f, gap))) return false;
			if (placedFree.some((t) => overlaps(t, f, SHOP_FIT.aisle))) return false;
			return true;
		}
	}
	// Picked over with the rest of the house (#2892).
	return inside.abandoned ? lootFloor(inside, k, site, out, [], new Map(), office) : out;
}

/** An item's footprint at (x, z), turned `yaw` (kitView: its local x is (cos, -sin), its front (sin, cos)). */
export function footprintOf(item: ItemRef, x: number, z: number, yaw: number): Footprint {
	const [w, , d] = itemSize(item);
	return { c: [x, z], u: [Math.cos(yaw), -Math.sin(yaw)], hw: w / 2, hd: d / 2 };
}

/** A footprint's four corners. */
function cornersOf(f: Footprint): XZ[] {
	const n: XZ = [-f.u[1], f.u[0]];
	const out: XZ[] = [];
	for (const su of [-1, 1])
		for (const sn of [-1, 1])
			out.push([
				f.c[0] + f.u[0] * su * f.hw + n[0] * sn * f.hd,
				f.c[1] + f.u[1] * su * f.hw + n[1] * sn * f.hd
			]);
	return out;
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
export function inUnit(unit: ShopUnit, f: Footprint): boolean {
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

/** Where a fixture went, and whether against a wall. */
interface Placed {
	readonly f: Footprint;
	readonly yaw: number;
	readonly wall: boolean;
}

/**
 * The first spot a piece fits in its unit. A wall piece: against the back wall
 * facing the street, else against a side wall facing across, else free. A free
 * piece: facing the street (or side-on, an aisle running back from the door).
 * Deepest first, from a seeded side, so a unit fills from the back.
 */
function* place(
	piece: Piece,
	unit: ShopUnit,
	rnd: () => number,
	ok: (f: Footprint, own: Against | null) => boolean
): Generator<void, Placed | null, void> {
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
	for (const [n, t] of tries.entries()) {
		if (n % 32 === 31) yield;
		const c = at(t.s, t.v);
		const f = footprintOf(item, c[0], c[1], t.yaw);
		if (ok(f, t.own)) return { f, yaw: t.yaw, wall: t.own !== null };
	}
	return null;
}

/**
 * Cafe Rosa's cup shelf (#1313) for a counter standing square to its unit's
 * back wall within `CUP_SHELF.reach` of it: on that wall, its lowest board at
 * `CUP_SHELF.hang`, as near behind the counter as the wall allows, clear of
 * the back doorway, the side walls and what the office hangs there. Null
 * where the wall has no run long enough.
 */
function cupShelf(
	unit: ShopUnit,
	backWall: Wall | null,
	spot: { f: Footprint; yaw: number },
	y: number,
	hung: readonly Footprint[]
): Placement | null {
	const item = CUP_SHELF.item;
	const [w, , d] = itemSize(item);
	const facing = Math.atan2(-unit.n[0], -unit.n[1]);
	const turn = Math.atan2(Math.sin(spot.yaw - facing), Math.cos(spot.yaw - facing));
	if (Math.abs(turn) > 1e-6) return null;
	const q = sub(spot.f.c, unit.door);
	const s0 = dot(q, unit.u),
		v0 = dot(q, unit.n);
	// The counter's back edge to the wall: room to work, no farther.
	if (unit.depth - PARTITION_HALF - (v0 + spot.f.hd) > CUP_SHELF.reach) return null;
	// The wall's doorways, along u from the street door, kept clear.
	const gaps = backWall
		? backWall.gaps.map((g) => {
				const l = Math.hypot(backWall.b[0] - backWall.a[0], backWall.b[1] - backWall.a[1]) || 1;
				const ua = dot(sub(backWall.a, unit.door), unit.u),
					ub = dot(sub(backWall.b, unit.door), unit.u);
				const a = ua + ((ub - ua) * g.from) / l,
					b = ua + ((ub - ua) * g.to) / l;
				return [Math.min(a, b) - CUP_SHELF.doorGap, Math.max(a, b) + CUP_SHELF.doorGap] as const;
			})
		: [];
	const lo = unit.left + PARTITION_HALF + 0.05,
		hi = unit.right - PARTITION_HALF - 0.05;
	// The runs of wall between them, and the shelf's spot nearest behind the counter.
	const runs: (readonly [number, number])[] = [];
	let from = lo;
	for (const [a, b] of [...gaps].sort((g, h) => g[0] - h[0])) {
		runs.push([from, Math.min(a, hi)]);
		from = Math.max(from, b);
	}
	runs.push([from, hi]);
	let best: number | null = null;
	for (const [a, b] of runs) {
		if (b - a < w) continue;
		const s = Math.min(Math.max(s0, a + w / 2), b - w / 2);
		if (best === null || Math.abs(s - s0) < Math.abs(best - s0)) best = s;
	}
	if (best === null) return null;
	const v = unit.depth - PARTITION_HALF - SHOP_FIT.backGap - d / 2;
	const x = unit.door[0] + unit.u[0] * best + unit.n[0] * v,
		z = unit.door[1] + unit.u[1] * best + unit.n[1] * v;
	if (hung.some((t) => overlaps(t, footprintOf(item, x, z, spot.yaw), SHOP_FIT.wallGap)))
		return null;
	return { item, x, y: y + CUP_SHELF.hang, z, yaw: spot.yaw, scale: 1, prop: -1 };
}

/** Half a unit partition's thickness (interior.ts PARTITION). */
export const PARTITION_HALF = 0.075;
