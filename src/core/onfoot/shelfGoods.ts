/**
 * Shelves that shake (#1061, Lark's idea, David's A): on foot in a shop, each
 * shake from outside knocks goods off its shelves. The shop units on a
 * building's street floor (interior.ts `shops`) get the Supermarket pack's
 * wall shelf against their side walls, its front rows stocked with tins,
 * bottles and boxes. Every shake that sifts ceiling dust (#806: a ship hit
 * outside, #743; a foot or a round near, #791; the building rumbling, #581)
 * picks one to four goods at the shelf edges within reach: each judders, then
 * falls, bounces on the floor and stays down. Each shake drops a few more.
 *
 * It rides the dust's shakes (main.ts `siftCeiling`), not a second shake
 * system: one felt moment, the dust, the muffled boom and the shelves.
 *
 * State lives here, plain records per shop floor, stepped only on the fixed
 * step (`step`), on its own clock and `seeded()`. The drawing
 * (render/city/shelfGoodsView) only reads it; the sound reacts to `takeFalls`.
 * The shelves are solid to the pilot (core/onfoot/world `shelves`), so the
 * switch is a `sim` one.
 *
 * Options > Experimental > Shelves shake (`?shelves=on`), off by default.
 * Taste call (pacing): every number is a guess, not yet seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from '../city/dressing';
import type { Floor, Interior, XZ } from '../city/interior';
import { itemSize, SHOP_GOODS, type ItemRef } from '../city/kits';
import type { CityLayout } from '../city/layout';
import { furnishOfficeFloor } from '../city/office';
import { shopFitOf } from '../city/shopFit';
import type { Vec3 } from '../math';
import { CEILING_DUST } from './ceilingDust';

/** The Supermarket pack's empty wall shelf (2.46 m wide, 0.53 deep, front +z). */
export const SHELF_ITEM = 'shopgoods/shelf' as const satisfies ItemRef;
/** The goods it holds, by the kit's names. */
export const GOOD_ITEMS: readonly ItemRef[] = SHOP_GOODS.map((g) => `shopgoods/${g}` as const);

export const SHELF = {
	/** The tops of its five boards over its foot (m), as the pack built it. */
	boards: [0.12, 0.5, 0.88, 1.26, 1.64] as const,
	/** The boards stocked: the three at hand and eye height; the top one some of the time. */
	stocked: [1, 2, 3] as const,
	topChance: 0.5,
	/** How far along a board goods stand, either side of its middle (m). */
	half: 1.14,
	/** Where the front row stands, out from the shelf's middle (m): its front lip is at 0.23. */
	front: 0.14,
	/** Gap between goods in a row (m). */
	gap: 0.025,
	/** An evacuated shop (Canon.md, #331): a share of each row's places stand empty. */
	empty: 0.3,
	/** Low power: one board fewer, every other place empty. */
	lowPowerEmpty: 0.5,
	/** Gap between its back and the wall (m). */
	backGap: 0.03,
	/** Clear of each end of the wall it stands against (m). */
	endClear: 0.35,
	/** Walking room kept round a doorway's middle, past half its width (m). */
	doorClear: 1.2,
	/** Most shelves on one shop floor. */
	most: 6
} as const;

export const SHAKE = {
	/** A shake (the graze jolt's metres) under this knocks nothing: the dust's own threshold. */
	least: CEILING_DUST.least,
	/** At this shake or more, the most goods a shake knocks. */
	full: CEILING_DUST.full,
	/** Goods one shake knocks off: from `fewest` at `least` to `most` at `full`. */
	fewest: 1,
	most: 4,
	/** Only goods within this of the pilot (m): the shelves they can see. */
	reach: 8,
	/** Each knocked good starts within this many seconds of the shake, so they go one by one. */
	stagger: 0.35,
	/** Seconds a good judders on its board before it goes. */
	judderS: 0.3,
	/** How far it rocks while it judders (radians), and how fast (cycles a second). */
	judderTip: 0.14,
	judderHz: 9,
	/** Out off the board (m/s): a seeded spread. */
	outSpeed: [0.7, 1.3] as const,
	/** Sideways, either way (m/s). */
	sideSpeed: 0.25,
	/** Up as it leaves (m/s). */
	upSpeed: [0, 0.4] as const,
	/** Its tumble forward (radians a second): a seeded spread. */
	spin: [4, 9] as const,
	gravity: 9.81,
	/** What a bounce keeps of the fall's speed, and of the slide and the tumble. */
	bounce: 0.32,
	slide: 0.55,
	tumble: 0.45,
	/** Under this upward speed after a bounce (m/s), or after `bounces` bounces, it lies still. */
	still: 0.45,
	bounces: 3
} as const;

/** Where a good is in its fall. */
export type GoodPhase = 'shelf' | 'judder' | 'fall' | 'down';

/** One good on a shelf, or knocked off it. */
export interface Good {
	readonly item: ItemRef;
	/** Its place on the board: the placement the drawing keeps for it. */
	readonly rest: Placement;
	/** Out from the shelf's front, on the ground plane: the way it falls. */
	readonly out: XZ;
	/** The floor it falls to: its shelf's. */
	readonly floorY: number;
	phase: GoodPhase;
	/** Seconds until it judders (a shake's stagger), then seconds into its judder. */
	t: number;
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	/** Its turn about the vertical (radians), and its tip forward (core: instanceMatrix's tip). */
	yaw: number;
	tip: number;
	spin: number;
	bounces: number;
}

/** A shop floor's shelves and goods. */
export interface ShopStock {
	readonly building: number;
	readonly floor: number;
	readonly floorY: number;
	readonly shelves: readonly Placement[];
	readonly goods: readonly Good[];
}

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

function insidePolygon(poly: readonly XZ[], p: XZ): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, zi] = poly[i]!;
		const [xj, zj] = poly[j]!;
		if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi)
			inside = !inside;
	}
	return inside;
}

function segmentDistance(p: XZ, a: XZ, b: XZ): number {
	const d = sub(b, a);
	const l2 = dot(d, d);
	const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}

/**
 * The shelves of one floor: on a shop floor (plan `shops`), against each shop
 * unit's side walls (the `unit` partitions with no doorway), backs to them,
 * wherever the whole shelf stands clear of the floor's own furniture
 * (core/city/office), the columns, the stair core, every other wall and the
 * doorways. None on any other floor. The same every visit: no randomness.
 */
export function shelvesOf(inside: Interior, k: number): readonly Placement[] {
	let floors = shelved.get(inside);
	if (!floors) shelved.set(inside, (floors = new Map()));
	let list = floors.get(k);
	if (!list) floors.set(k, (list = planShelves(inside, k)));
	return list;
}
const shelved = new WeakMap<Interior, Map<number, readonly Placement[]>>();

function planShelves(inside: Interior, k: number): Placement[] {
	const floor = inside.floors[k];
	// Nothing left on a shelf where nobody has traded for years (#2892).
	if (!floor || floor.plan !== 'shops' || inside.abandoned) return [];
	const [w, , d] = itemSize(SHELF_ITEM);
	// What already stands on the floor, as circles: its own furniture.
	const taken = [...furnishOfficeFloor(inside, k), ...shopFitOf(inside, k)].map((p) => {
		const [pw, , pd] = itemSize(p.item);
		return { c: [p.x, p.z] as XZ, r: (Math.hypot(pw, pd) * p.scale) / 2 };
	});
	const doors = doorways(floor);
	const core = inside.stair.core;
	const out: Placement[] = [];
	for (const wall of floor.walls) {
		if (wall.kind !== 'unit' || wall.gaps.length) continue;
		const along = sub(wall.b, wall.a);
		const l = Math.hypot(along[0], along[1]);
		if (l < w + 2 * SHELF.endClear) continue;
		const u: XZ = [along[0] / l, along[1] / l];
		for (const n of [
			[-u[1], u[0]],
			[u[1], -u[0]]
		] as XZ[]) {
			const mid: XZ = [
				(wall.a[0] + wall.b[0]) / 2 + n[0] * 0.6,
				(wall.a[1] + wall.b[1]) / 2 + n[1] * 0.6
			];
			if (!insidePolygon(floor.outline, mid)) continue;
			const off = wall.thickness / 2 + SHELF.backGap + d / 2;
			// As many as the wall takes, centred on it.
			const count = Math.floor((l - 2 * SHELF.endClear) / (w + 0.1));
			const first = l / 2 - ((count - 1) * (w + 0.1)) / 2;
			for (let i = 0; i < count && out.length < SHELF.most; i++) {
				const s = first + i * (w + 0.1);
				const c: XZ = [wall.a[0] + u[0] * s + n[0] * off, wall.a[1] + u[1] * s + n[1] * off];
				if (!clear(c, u, n, w, d)) continue;
				out.push({
					item: SHELF_ITEM,
					x: c[0],
					y: floor.y,
					z: c[1],
					yaw: Math.atan2(n[0], n[1]),
					scale: 1,
					prop: -1
				});
				taken.push({ c, r: Math.hypot(w, d) / 2 });
			}
			function clear(c: XZ, u: XZ, n: XZ, w: number, d: number): boolean {
				const pts: XZ[] = [c];
				for (const su of [-1, 0, 1])
					for (const sn of [-1, 1])
						pts.push([
							c[0] + (u[0] * su * w) / 2 + (n[0] * sn * d) / 2,
							c[1] + (u[1] * su * w) / 2 + (n[1] * sn * d) / 2
						]);
				for (const p of pts) {
					if (!insidePolygon(floor!.outline, p)) return false;
					if (
						p[0] > core.x0 - 0.6 &&
						p[0] < core.x1 + 0.6 &&
						p[1] > core.z0 - 0.6 &&
						p[1] < core.z1 + 0.6
					)
						return false;
					if (floor!.floorHole) {
						const h = floor!.floorHole;
						if (p[0] > h.x0 - 0.3 && p[0] < h.x1 + 0.3 && p[1] > h.z0 - 0.3 && p[1] < h.z1 + 0.3)
							return false;
					}
				}
				// In the shelf's own frame: is a point within its footprint grown by `m`?
				const within = (p: XZ, m: number) => {
					const q = sub(p, c);
					return Math.abs(dot(q, u)) < w / 2 + m && Math.abs(dot(q, n)) < d / 2 + m;
				};
				for (const col of floor!.columns) if (within(col, 0.35)) return false;
				for (const t of taken) if (within(t.c, t.r)) return false;
				for (const door of doors) if (within(door.c, door.r + SHELF.doorClear)) return false;
				for (const other of [...floor!.walls, ...perimeterLines(floor!)]) {
					if (other === wall) continue;
					if (pts.some((p) => segmentDistance(p, other.a, other.b) < other.thickness / 2 + 0.03))
						return false;
				}
				return true;
			}
		}
	}
	return out;
}

/** A floor's outer walls as thick centre lines, their inside face where the wall's is. */
function perimeterLines(floor: Floor): { a: XZ; b: XZ; thickness: number }[] {
	return floor.perimeter.map((w) => ({ a: w.a, b: w.b, thickness: 0.6 }));
}

/** Every doorway's middle on a floor, and its half width. */
function doorways(floor: Floor): { c: XZ; r: number }[] {
	const out: { c: XZ; r: number }[] = [];
	const at = (a: XZ, b: XZ, m: number): XZ => {
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		return [a[0] + ((b[0] - a[0]) * m) / l, a[1] + ((b[1] - a[1]) * m) / l];
	};
	for (const w of floor.perimeter)
		for (const d of w.doors) out.push({ c: at(w.a, w.b, (d.u0 + d.u1) / 2), r: (d.u1 - d.u0) / 2 });
	for (const w of floor.walls)
		for (const g of w.gaps)
			out.push({ c: at(w.a, w.b, (g.from + g.to) / 2), r: (g.to - g.from) / 2 });
	return out;
}

/**
 * A shelf's goods: the front row of its stocked boards, a run of one product
 * then another along each, with places left empty (the shop was left in a
 * hurry). Seeded from the building's own seed, so a shop is stocked the same
 * every visit.
 */
export function stockShelf(shelf: Placement, rnd: () => number, lowPower = false): Good[] {
	const out: Good[] = [];
	const c = Math.cos(shelf.yaw),
		s = Math.sin(shelf.yaw);
	// The shelf's frame: local x along it, local z out of its front (kitView instanceMatrix).
	const at = (lx: number, lz: number): XZ => [shelf.x + lx * c + lz * s, shelf.z - lx * s + lz * c];
	const outward: XZ = [s, c];
	const boards: number[] = [...SHELF.stocked];
	if (!lowPower && rnd() < SHELF.topChance) boards.push(4);
	if (lowPower) boards.splice(Math.floor(rnd() * boards.length), 1);
	const empty = lowPower ? SHELF.lowPowerEmpty : SHELF.empty;
	for (const b of boards) {
		let x = -SHELF.half;
		let item = GOOD_ITEMS[Math.floor(rnd() * GOOD_ITEMS.length)]!;
		let left = 4 + Math.floor(rnd() * 8);
		for (;;) {
			const [w] = itemSize(item);
			if (x + w > SHELF.half) break;
			if (rnd() >= empty) {
				const [px, pz] = at(x + w / 2, SHELF.front);
				const y = shelf.y + SHELF.boards[b]!;
				const rest: Placement = { item, x: px, y, z: pz, yaw: shelf.yaw, scale: 1, prop: -1 };
				out.push({
					item,
					rest,
					out: outward,
					floorY: shelf.y,
					phase: 'shelf',
					t: 0,
					x: px,
					y,
					z: pz,
					vx: 0,
					vy: 0,
					vz: 0,
					yaw: shelf.yaw,
					tip: 0,
					spin: 0,
					bounces: 0
				});
			}
			x += w + SHELF.gap;
			if (--left <= 0) {
				item = GOOD_ITEMS[Math.floor(rnd() * GOOD_ITEMS.length)]!;
				left = 4 + Math.floor(rnd() * 8);
				x += 0.04;
			}
		}
	}
	return out;
}

/**
 * How far up from its origin a good's lowest point is when tipped by `tip`
 * (radians about its own x, top toward +z): the lift that keeps it on the floor.
 */
export function liftOf(item: ItemRef, tip: number): number {
	const [, h, d] = itemSize(item);
	return -(Math.min(0, h * Math.cos(tip)) - (d / 2) * Math.abs(Math.sin(tip)));
}

/** How many goods a shake of `amp` knocks: none under the dust's threshold. */
export function knockedBy(amp: number): number {
	if (!(amp >= SHAKE.least)) return 0;
	const k = Math.min(1, (amp - SHAKE.least) / (SHAKE.full - SHAKE.least));
	return Math.round(SHAKE.fewest + (SHAKE.most - SHAKE.fewest) * k);
}

/**
 * Every shop floor's goods the pilot has been near, for the run. Stocked the
 * first time the pilot comes to a shop floor (`visit`); knocked by `shake`;
 * moved on by `step`, the fixed step's, on its own clock.
 */
export class ShelfGoods {
	private readonly stocks = new Map<string, ShopStock>();
	private readonly rnd: () => number;
	private readonly moving = new Set<Good>();
	private falls: Vec3[] = [];
	/** Bumped whenever a shop is stocked: the drawing gathers its placements again. */
	stocked = 0;

	constructor(
		private readonly layout: CityLayout,
		/** A building's inside if it is built and held (the foot world's stream), else null. */
		private readonly inside: (id: number) => Interior | null,
		seed: number,
		private readonly lowPower = false
	) {
		this.rnd = seeded(seed * 61 + 1061);
	}

	/** Every shop floor stocked so far. */
	all(): Iterable<ShopStock> {
		return this.stocks.values();
	}

	/** Goods off their boards now: the only ones the drawing has to write. */
	falling(): ReadonlySet<Good> {
		return this.moving;
	}

	/**
	 * The pilot's feet at `feet`: stocks the shop floor of every building whose
	 * lot (grown by `margin`) holds them, on the storey they stand on, so the
	 * shelves are in before the pilot is through the door.
	 */
	visit(
		feet: Vec3,
		margin = 3,
		/** A building's inside: the held one by default; a check may build it. */
		inside: (id: number) => Interior | null = this.inside
	): void {
		const buildings = this.layout.buildings;
		for (let id = 0; id < buildings.length; id++) {
			const l = buildings[id]!.lot;
			if (feet.x < l.x0 - margin || feet.x > l.x1 + margin) continue;
			if (feet.z < l.z0 - margin || feet.z > l.z1 + margin) continue;
			const held = inside(id);
			if (!held) continue;
			held.floors.forEach((f, k) => {
				if (f.plan !== 'shops' || feet.y < f.y - 1 || feet.y >= f.ceiling) return;
				this.stock(id, k, held);
			});
		}
	}

	private stock(id: number, k: number, inside: Interior): ShopStock {
		const key = `${id}:${k}`;
		let s = this.stocks.get(key);
		if (s) return s;
		const shelves = shelvesOf(inside, k);
		const rnd = seeded(inside.seed * 67 + 1061 + k);
		const goods = shelves.flatMap((p) => stockShelf(p, rnd, this.lowPower));
		s = { building: id, floor: k, floorY: inside.floors[k]!.y, shelves, goods };
		this.stocks.set(key, s);
		this.stocked++;
		return s;
	}

	/**
	 * The building round the pilot whose feet are at `feet` shook by `amp`
	 * (the graze jolt's metres, the dust's): a few goods at the shelf edges
	 * within reach start to judder, each a beat after the last. Returns how many.
	 */
	shake(feet: Vec3, amp: number): number {
		const n = knockedBy(amp);
		if (!n) return 0;
		this.visit(feet);
		const near: Good[] = [];
		const r2 = SHAKE.reach * SHAKE.reach;
		for (const s of this.stocks.values())
			for (const g of s.goods) {
				if (g.phase !== 'shelf') continue;
				const dx = g.x - feet.x,
					dy = g.y - feet.y,
					dz = g.z - feet.z;
				if (dx * dx + dy * dy + dz * dz <= r2) near.push(g);
			}
		let knocked = 0;
		for (; knocked < n && near.length; knocked++) {
			const g = near.splice(Math.floor(this.rnd() * near.length), 1)[0]!;
			g.phase = 'judder';
			g.t = -this.rnd() * SHAKE.stagger;
			this.moving.add(g);
		}
		return knocked;
	}

	/** Where goods hit the floor since the last call, first bounce each: for the sound. */
	takeFalls(): Vec3[] {
		const out = this.falls;
		this.falls = [];
		return out;
	}

	/** `dtS` seconds of the game on (0 while paused): every knocked good moves on. */
	step(dtS: number): void {
		if (!(dtS > 0) || !this.moving.size) return;
		for (const g of this.moving) {
			if (g.phase === 'judder') {
				g.t += dtS;
				if (g.t < 0) continue;
				if (g.t < SHAKE.judderS) {
					// Rocking on its board, a little further each beat.
					const k = g.t / SHAKE.judderS;
					g.tip = SHAKE.judderTip * k * Math.sin(2 * Math.PI * SHAKE.judderHz * g.t);
					g.yaw = g.rest.yaw + 0.5 * g.tip;
					continue;
				}
				this.launch(g);
			}
			if (g.phase === 'fall') this.fall(g, dtS);
		}
	}

	private launch(g: Good) {
		const r = this.rnd;
		const [o0, o1] = SHAKE.outSpeed;
		const [u0, u1] = SHAKE.upSpeed;
		const [s0, s1] = SHAKE.spin;
		const out = o0 + (o1 - o0) * r();
		const side = (r() * 2 - 1) * SHAKE.sideSpeed;
		// Sideways: along the shelf, its local x (kitView instanceMatrix: (cos, 0, -sin)).
		const sx = g.out[1],
			sz = -g.out[0];
		g.vx = g.out[0] * out + sx * side;
		g.vz = g.out[1] * out + sz * side;
		g.vy = u0 + (u1 - u0) * r();
		g.spin = s0 + (s1 - s0) * r();
		g.phase = 'fall';
		g.t = 0;
	}

	private fall(g: Good, dtS: number) {
		const floorY = g.floorY;
		g.vy -= SHAKE.gravity * dtS;
		g.x += g.vx * dtS;
		g.y += g.vy * dtS;
		g.z += g.vz * dtS;
		g.tip += g.spin * dtS;
		const ground = floorY + liftOf(g.item, g.tip);
		if (g.y > ground) return;
		g.y = ground;
		if (g.vy >= 0) return;
		if (g.bounces === 0) this.falls.push({ x: g.x, y: floorY, z: g.z });
		g.bounces++;
		g.vy = -g.vy * SHAKE.bounce;
		g.vx *= SHAKE.slide;
		g.vz *= SHAKE.slide;
		g.spin *= SHAKE.tumble;
		if (g.vy < SHAKE.still || g.bounces >= SHAKE.bounces) {
			// Down: lying on a face, the nearest to how it landed.
			g.tip = Math.round(g.tip / (Math.PI / 2)) * (Math.PI / 2);
			g.y = floorY + liftOf(g.item, g.tip);
			g.vx = g.vy = g.vz = g.spin = 0;
			g.phase = 'down';
			this.moving.delete(g);
		}
	}

	/** A new run: every shop stocked again when the pilot comes to it. */
	reset(): void {
		this.stocks.clear();
		this.moving.clear();
		this.falls = [];
		this.stocked++;
	}
}

/**
 * The kill switch (sim: the shelves are solid to the pilot). Standard since David
 * kept them (#1305, 2026-12-13); `?shelves=off` is a debug switch to compare. An
 * old stored `shelves=on` from the menu is harmless.
 */
export function pickShelves(search: string): boolean {
	const raw = new URLSearchParams(search).get('shelves')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
