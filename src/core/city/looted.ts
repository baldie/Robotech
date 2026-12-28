/**
 * A house picked over long ago (#2892, the Earth town): its rooms are furnished
 * as any flat's (core/city/rooms) and its shop as any shop's (core/city/shopFit),
 * then put through a few seeded rules, the same every visit:
 *
 * - about half of it is gone. What a room is known by (the bed, the sink) goes
 *   least, what is worth carrying goes most, and what is plumbed in stays;
 * - much of the rest is tipped, onto its front or its back, or shoved askew.
 *   A piece only goes where it fits: off the walls, the hall, the stair and
 *   every doorway's keep-clear disc, and onto nothing else, so every door still
 *   reaches the stair;
 * - a few pieces were dragged out into the room and left there, half of them down;
 * - what nobody wanted is on the floor: papers, books, a carton or two.
 *
 * On a stream of its own (`seed * 2892 + floor`). The view, the pilot's
 * collision and a badly hurt building's wreck (core/city/wreck) all read the
 * one list, so what is drawn is what stops you. Engine-free.
 *
 * Taste call (pacing, silhouettes): every number is a guess, not yet seen by
 * David (Taste.md). The kits have no open drawers to pull out (CutList.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import type { Interior, XZ } from './interior';
import { isShell, itemSize, type ItemRef } from './kits';
import type { FloorSite, Footprint } from './office';
import { overlapsBy, type HomeUse, type Room } from './rooms';

export const LOOTED = {
	/** Metres kept clear past a street door's half width: a house's rooms are small. */
	streetClear: 1.2,
	/** The share of a thing gone, where `GONE` names none. */
	gone: 0.35,
	/** Of what is left and can fall, the share that is down; of the rest, the share shoved. */
	tipped: 0.42,
	shoved: 0.55,
	/** The least height that falls over (m), and a shove's most (m, radians). */
	tips: 0.4,
	shove: 0.5,
	turn: 0.45,
	/** The share of the pictures left that hang crooked, and by how much at most (radians). */
	crooked: 0.7,
	askew: 0.35,
	/** Between two pieces on the floor (m). */
	gap: 0.04,
	/** ...and in a pre-built home, enough to walk between them (m). */
	way: 0.7,
	/** Kept round a piece dragged out (m): between two of them, room to pass. */
	walk: 0.35,
	/** A piece dragged out for each this much floor (m²), and the share of them down. */
	dragged: 9,
	down: 0.5,
	/** Litter for each this much floor (m²), and a room's most. */
	litter: 3.5,
	litterMost: 12
} as const;

/** How often each thing is gone: what is worth taking most, what makes the room what it is least. */
const GONE: Partial<Record<ItemRef, number>> = {
	'rooms/sink': 0,
	'rooms/counter': 0.12,
	'rooms/stove': 0.3,
	'rooms/fridge': 0.35,
	'rooms/wall-cabinet': 0.4,
	'rooms/dining-table': 0.3,
	'rooms/bed': 0.2,
	'rooms/sofa': 0.3,
	'rooms/bookshelf': 0.35,
	'rooms/wardrobe': 0.4,
	'rooms/tv-unit': 0.6,
	'rooms/floor-lamp': 0.6,
	'rooms/plant': 0.75,
	'shopfit/counter': 0.1,
	'shopfit/gondola': 0.25
};

/** Plumbed or screwed down: where it was fitted, if it is there at all. */
const FITTED: ReadonlySet<ItemRef> = new Set<ItemRef>([
	'rooms/sink',
	'rooms/counter',
	'rooms/stove',
	'shopfit/counter'
]);
/** What has a lamp in it: a dead bulb, the power off. */
const LAMPS: ReadonlySet<ItemRef> = new Set<ItemRef>(['rooms/floor-lamp', 'rooms/nightstand']);
/** Too heavy or too flat to go over: shoved at most. */
const STANDS: ReadonlySet<ItemRef> = new Set<ItemRef>(['rooms/bed', 'rooms/rug']);

/** What gets dragged out into a room of each use: from another room as often as its own. */
const DRAGGED: Readonly<Record<HomeUse, readonly ItemRef[]>> = {
	kitchen: ['rooms/dining-chair', 'rooms/dining-chair', 'rooms/nightstand', 'office/carton'],
	living: [
		'rooms/dining-chair',
		'rooms/armchair',
		'rooms/bookshelf',
		'rooms/coffee-table',
		'rooms/dresser',
		'rooms/floor-lamp'
	],
	bedroom: [
		'rooms/nightstand',
		'rooms/dresser',
		'rooms/wardrobe',
		'rooms/dining-chair',
		'rooms/bookshelf',
		'office/carton'
	]
};

/** What lies about, by weight. */
const LITTER: readonly (readonly [ItemRef, number])[] = [
	['office/paper', 5],
	['office/crumple', 3],
	['office/books', 3],
	['office/file', 1],
	['office/carton-small', 1],
	['office/carton', 1]
];

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();

/** The seeded stream of a floor's looting (#2892): its own, so nothing else moves. */
export const lootSeed = (seed: number, k: number, shop: boolean): number =>
	(Math.imul(seed, 2892) + (shop ? 97 : 0) + k) >>> 0;

/** A piece's middle, its turn and its size on plan. */
const foot = (c: XZ, yaw: number, w: number, d: number): Footprint => ({
	c,
	u: [Math.cos(yaw), -Math.sin(yaw)],
	hw: w / 2,
	hd: d / 2
});

/**
 * What the looters left of `standing` on floor `k`. `rooms` take
 * litter and what was dragged about, by their `uses`; `others` is what else stands there, kept off.
 */
export function lootFloor(
	inside: Interior,
	k: number,
	site: FloorSite,
	standing: readonly Placement[],
	rooms: readonly Room[],
	uses: ReadonlyMap<string, HomeUse>,
	others: readonly Placement[] = []
): Placement[] {
	const floor = inside.floors[k]!;
	const rnd = seeded(lootSeed(inside.seed, k, !rooms.length));
	const onFloor = (p: Placement) => p.y - floor.y < 0.3;
	/** Its footprint as it lies: a piece on its front or back is as deep as it was tall. */
	const lies = (p: Placement): Footprint => {
		const [w, h, d] = itemSize(p.item);
		if (!p.tip) return foot([p.x, p.z], p.yaw, w, d);
		const on = (Math.sign(p.tip) * h) / 2;
		return foot([p.x + Math.sin(p.yaw) * on, p.z + Math.cos(p.yaw) * on], p.yaw, w, h);
	};
	const flat = (p: Placement) => itemSize(p.item)[1] < 0.1;
	const left = standing.filter((p) => rnd() >= (GONE[p.item] ?? LOOTED.gone));
	const down = left.filter(onFloor);
	const solid = new Map<Placement, Footprint>();
	for (const p of [...down, ...others.filter((q) => onFloor(q) && !isShell(q.item))])
		if (!flat(p)) solid.set(p, lies(p));
	const rugs = down.filter(flat).map(lies);
	// A pre-built home's rooms (#2912) are small: what is thrown about in them leaves a way by.
	const gap = floor.rooms ? LOOTED.way : LOOTED.gap;
	/** Is `f` clear of the floor's walls and ways, and of everything but `own`? */
	const clear = (f: Footprint, own: Placement | null) =>
		site.fits(f) && [...solid].every(([p, g]) => p === own || !overlapsBy(g, f, gap));

	const out: Placement[] = [];
	for (const p of left) {
		if (!onFloor(p)) {
			// Hung: a picture knocked crooked on its nail, a cabinet as it was.
			const askew = p.item === 'rooms/wall-art' && rnd() < LOOTED.crooked;
			out.push(askew ? { ...p, roll: range(rnd, -LOOTED.askew, LOOTED.askew) } : p);
			continue;
		}
		const moved = FITTED.has(p.item) ? null : (tipOver(p) ?? shove(p));
		if (moved && !flat(p)) {
			solid.delete(p);
			solid.set(moved, lies(moved));
		}
		// The power is off: a lamp's shade is a dead one (render/city/propShader LAMP_OUT).
		const now = moved ?? p;
		out.push(LAMPS.has(p.item) ? { ...now, char: -1 } : now);
	}
	for (const r of rooms) out.push(...dragged(r), ...litter(r));
	return out;

	/** `p` on its front or its back, the first spot out from where it stood that takes it; null to leave it up. */
	function tipOver(p: Placement): Placement | null {
		const [w, h, d] = itemSize(p.item);
		if (h < LOOTED.tips || STANDS.has(p.item) || rnd() >= LOOTED.tipped) return null;
		const tip = rnd() < 0.7 ? Math.PI / 2 : -Math.PI / 2;
		const turn = range(rnd, -LOOTED.turn, LOOTED.turn);
		for (const yaw of [p.yaw + turn, p.yaw])
			for (let on = 0; on <= h; on += 0.2) {
				const c: XZ = [p.x + Math.sin(p.yaw) * on, p.z + Math.cos(p.yaw) * on];
				if (!clear(foot(c, yaw, w, h), p)) continue;
				// Its body runs from its origin toward the way it fell (dressing bodyMiddle).
				const back = (Math.sign(tip) * h) / 2;
				return {
					...p,
					x: c[0] - Math.sin(yaw) * back,
					z: c[1] - Math.cos(yaw) * back,
					yaw,
					tip,
					rise: d / 2
				};
			}
		return null;
	}

	/** `p` pushed askew where it stands, or a little out from there; null to leave it. */
	function shove(p: Placement): Placement | null {
		if (rnd() >= LOOTED.shoved) return null;
		const [w, , d] = itemSize(p.item);
		const turn = range(rnd, -LOOTED.turn, LOOTED.turn);
		const slide = range(rnd, -LOOTED.shove, LOOTED.shove);
		for (const share of [1, 0.6, 0.3])
			for (let on = 0; on <= LOOTED.shove; on += 0.1) {
				const yaw = p.yaw + turn * share;
				const c: XZ = [
					p.x + Math.sin(p.yaw) * on + Math.cos(p.yaw) * slide * share,
					p.z + Math.cos(p.yaw) * on - Math.sin(p.yaw) * slide * share
				];
				const f = foot(c, yaw, w, d);
				if (flat(p)) {
					// Two rugs in one plane fight for the floor (#1515).
					const own = lies(p);
					if (!site.fits(f) || rugs.some((r) => dist(r, own) > 0.01 && overlapsBy(r, f, 0.1)))
						continue;
					rugs.splice(
						rugs.findIndex((r) => dist(r, own) <= 0.01),
						1,
						f
					);
				} else if (!clear(f, p)) continue;
				return { ...p, x: c[0], z: c[1], yaw };
			}
		return null;
	}

	/** A room's floor (m²). */
	function area(r: Room): number {
		return (r.a1 - r.a0) * (r.b1 - r.b0);
	}

	/** Anywhere in a room. */
	function somewhere(r: Room): XZ {
		const { along, out: across } = site;
		const a = range(rnd, r.a0, r.a1),
			b = range(rnd, r.b0, r.b1);
		return [along[0] * a + across[0] * b, along[1] * a + across[1] * b];
	}

	/** Pieces hauled out and left, standing or down, wherever they fit with room to walk round. */
	function dragged(r: Room): Placement[] {
		const menu = DRAGGED[uses.get(r.id) ?? 'living'];
		const hauled: Placement[] = [];
		for (let n = Math.floor(area(r) / LOOTED.dragged + rnd()); n > 0; n--) {
			const item = menu[Math.floor(rnd() * menu.length)]!;
			const [w, h, d] = itemSize(item);
			const over = item.startsWith('rooms/') && rnd() < LOOTED.down;
			for (let tries = 0; tries < 8; tries++) {
				const c = somewhere(r);
				const yaw = rnd() * Math.PI * 2;
				const f = foot(c, yaw, w, over ? h : d);
				if (!clear({ ...f, hw: f.hw + LOOTED.walk, hd: f.hd + LOOTED.walk }, null)) continue;
				const back = over ? h / 2 : 0;
				const p: Placement = {
					item,
					x: c[0] - Math.sin(yaw) * back,
					y: floor.y,
					z: c[1] - Math.cos(yaw) * back,
					yaw,
					scale: 1,
					prop: -1,
					...(over ? { tip: Math.PI / 2, rise: d / 2 } : {}),
					...(LAMPS.has(item) ? { char: -1 } : {})
				};
				solid.set(p, f);
				hauled.push(p);
				break;
			}
		}
		return hauled;
	}

	/** What is strewn over a room's floor. */
	function litter(r: Room): Placement[] {
		const total = LITTER.reduce((n, [, w]) => n + w, 0);
		const n = Math.min(
			LOOTED.litterMost,
			Math.floor((area(r) / LOOTED.litter) * (0.6 + 0.8 * rnd()))
		);
		const strewn: Placement[] = [];
		for (let i = 0; i < n; i++) {
			let roll = rnd() * total;
			const item = LITTER.find(([, w]) => (roll -= w) < 0)?.[0] ?? LITTER[0]![0];
			const c = somewhere(r);
			const [w, , d] = itemSize(item);
			const p: Placement = {
				item,
				x: c[0],
				y: floor.y,
				z: c[1],
				yaw: rnd() * Math.PI * 2,
				scale: 1,
				prop: -1
			};
			const f = foot(c, p.yaw, w, d);
			// Sheets lie on the bare floor, never in one plane with a rug or each other (#1515).
			if (!clear(f, null) || rugs.some((g) => overlapsBy(g, f, 0.02))) continue;
			if (flat(p)) rugs.push(f);
			else solid.set(p, f);
			strewn.push(p);
		}
		return strewn;
	}
}

const dist = (a: Footprint, b: Footprint) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]);
