/**
 * Furnished flats (#1290, the city upgrade's slice 7): the upper `open` and
 * `corridor` floors of a home (core/city/homes) are laid out as rooms by use,
 * from the `rooms` kit (EH98's Mega Kit `interiors/`), in place of offices.
 *
 * David's brief: rooms that "look correct and not scattered". So each room is
 * a designed room, never a scatter:
 * - **kitchen**: one fitted run along a solid wall, fridge, counters, sink and
 *   stove touching end to end, wall cabinets over them where no window is;
 *   a table and its chairs in the floor that is left;
 * - **living**: a TV unit against a wall, a sofa facing it across the room
 *   (against the far wall, or at a viewing distance in a big room), a coffee
 *   table and a rug between, an armchair at the table's side, a lamp by the
 *   sofa, a bookcase against another wall;
 * - **bedroom**: a bed with its headboard to a wall, nightstands each side, a
 *   wardrobe and a dresser against the other walls.
 * What stands against a wall stands snug to it, square to it; nothing tall
 * stands before a window; nothing at all in a doorway, its keep-clear disc,
 * the spine, the stair core or round a column (office `siteOf`, the same rules
 * the offices keep, so every door still reaches the stair).
 *
 * A corridor floor's rooms are the plan's own (core/city/interior roomBand):
 * the spine's two sides cut by the partitions. An open floor's two sides are
 * split into zones about `ROOMS.zone` long, one use each: a loft.
 *
 * Seeded on a stream of its own (`seed * 1290 + floor`), so nothing else moves;
 * the same every visit. Planned with the offices (core/city/office
 * furnishOfficeFloor), so the view, the pilot's collision, the pickups and the
 * wreck all read it unchanged.
 *
 * Taste call (pacing, silhouettes): the recipes are a guess, not yet seen by
 * David (Taste.md). The kit's colours are the pack's: a materials call for him.
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import type { Floor, Interior, XZ } from './interior';
import { itemSize, type ItemRef, type RoomPiece } from './kits';
import type { Footprint, FloorSite, Wall } from './office';

/** What a flat's room is for. */
export type HomeUse = 'living' | 'kitchen' | 'bedroom';
export const HOME_USES: readonly HomeUse[] = ['living', 'kitchen', 'bedroom'];

export const ROOMS = {
	/** An open floor's side is cut into zones about this long (m), one use each. */
	zone: 7,
	/** The grid rooms are read off (m). */
	sample: 0.25,
	/** How far a piece is slid in from its wall's line to find the wall's face (m). */
	slide: 0.75,
	/** The slide's step (m). */
	step: 0.03,
	/** Between pieces that stand apart (m): room to walk between them. */
	walk: 0.7,
	/** From a sofa's front to its TV's (m), in a room deep enough to float the sofa. */
	viewing: 2.6,
	/** Wall cabinets hang from this height (m). */
	cabinet: 1.45,
	/** A print hangs from this height (m). */
	art: 1.35,
	/** A wall piece's back stands this near its wall's face at most (m). */
	backed: 0.15,
	/** A pilot's width (m), kept free round a dining table to pull a chair out. */
	pull: 0.55
} as const;

/** The kit's name for a piece. */
export const roomItem = (p: RoomPiece): ItemRef => `rooms/${p}`;

/**
 * Is floor `floor` of `inside` a flat (#1290)? A home's upper `corridor` floors:
 * rooms either side of a corridor, each walled, each with its own door. A
 * home's open, office and hall floors stay offices (a shop or a practice below
 * the flats): an open floor has no walls to stand a kitchen or a bed against.
 */
export function isHomeFloor(inside: Pick<Interior, 'home' | 'abandoned'>, floor: Floor): boolean {
	// A house left for years (#2892) is lived in from the street up, behind its shop too.
	if (inside.abandoned) return !!inside.home;
	return !!inside.home && floor.level > 0 && floor.plan === 'corridor';
}

/** The seeded stream of a floor's flats (#1290): its own, so nothing else moves. */
export const roomsSeed = (seed: number, k: number): number => (Math.imul(seed, 1290) + 7 + k) >>> 0;

type Side = 'lo' | 'hi' | 'near' | 'far';

/** A room on plan: its extent along the spine (`a`) and across it (`b`), and which way is in. */
export interface Room {
	readonly id: string;
	readonly a0: number;
	readonly a1: number;
	readonly b0: number;
	readonly b1: number;
	/** The spine's side of the room: `b0` on the front side, `b1` on the back. */
	readonly spineAt: 'b0' | 'b1';
	/** Which of its sides have a wall to stand things against. */
	readonly solid: Readonly<Record<Side, boolean>>;
}

type Rnd = () => number;

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];
const len = (p: XZ) => Math.hypot(p[0], p[1]);

/** What `roomOf` calls the `k`th room of a floor that names its own (#2912). */
export const ownRoomId = (k: number): string => `front${k}`;

/** A floor's rooms, read off its site: each the box of the floor `roomOf` gives that name. */
export function roomsOf(site: FloorSite): Room[] {
	const steps = roomsOfSteps(site);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/** `roomsOf` a strip of the floor's samples a `next()` (#1619): the same rooms. */
function* roomsOfSteps(site: FloorSite): Generator<void, Room[], void> {
	const { floor, along, out } = site;
	const as = floor.outline.map((p) => dot(p, along));
	const bs = floor.outline.map((p) => dot(p, out));
	const at = (a: number, b: number): XZ => [along[0] * a + out[0] * b, along[1] * a + out[1] * b];
	const boxes = new Map<string, { a0: number; a1: number; b0: number; b1: number; n: number }>();
	const s = ROOMS.sample;
	const probe = (c: XZ): Footprint => ({ c, u: [1, 0], hw: 0.05, hd: 0.05 });
	for (let a = Math.min(...as) + s / 2; a < Math.max(...as); a += s) {
		for (let b = Math.min(...bs) + s / 2; b < Math.max(...bs); b += s) {
			const c = at(a, b);
			if (!site.fits(probe(c))) continue;
			const id = site.roomOf(c);
			const box = boxes.get(id);
			if (!box) boxes.set(id, { a0: a, a1: a, b0: b, b1: b, n: 1 });
			else {
				box.a0 = Math.min(box.a0, a);
				box.a1 = Math.max(box.a1, a);
				box.b0 = Math.min(box.b0, b);
				box.b1 = Math.max(box.b1, b);
				box.n++;
			}
		}
		yield;
	}
	const rooms: Room[] = [];
	const open = floor.plan === 'open';
	for (const [id, box] of [...boxes].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
		// Too small to furnish: a sliver beside the core.
		if (box.n * s * s < 6) continue;
		const front = id.startsWith('front');
		const spineAt = front ? 'b0' : 'b1';
		// An open floor's side, cut into zones: the zones' own ends have no wall.
		const pieces = open ? Math.max(1, Math.round((box.a1 - box.a0) / ROOMS.zone)) : 1;
		const span = (box.a1 - box.a0) / pieces;
		for (let i = 0; i < pieces; i++) {
			const a0 = box.a0 + span * i,
				a1 = i === pieces - 1 ? box.a1 : box.a0 + span * (i + 1);
			const room = { a0, a1, b0: box.b0, b1: box.b1 };
			rooms.push({
				id: pieces > 1 ? `${id}:${i}` : id,
				...room,
				spineAt,
				solid: {
					lo: (i === 0 || !open) && walled(site, room, 'lo', spineAt),
					hi: (i === pieces - 1 || !open) && walled(site, room, 'hi', spineAt),
					near: walled(site, room, 'near', spineAt),
					far: walled(site, room, 'far', spineAt)
				}
			});
		}
	}
	return rooms;
}

/** A side's line: where on plan, which way is in, and its run along. */
function sideOf(
	site: FloorSite,
	r: { a0: number; a1: number; b0: number; b1: number },
	side: Side,
	spineAt: 'b0' | 'b1'
): { o: XZ; t: XZ; n: XZ; length: number } {
	const { along, out } = site;
	const at = (a: number, b: number): XZ => [along[0] * a + out[0] * b, along[1] * a + out[1] * b];
	const neg = (v: XZ): XZ => [-v[0], -v[1]];
	const pad = ROOMS.sample / 2;
	const a0 = r.a0 - pad,
		a1 = r.a1 + pad,
		b0 = r.b0 - pad,
		b1 = r.b1 + pad;
	// The near side is the spine's; the far side the outer wall's.
	const bSide = (s: 'near' | 'far') =>
		(s === 'near') === (spineAt === 'b0') ? { b: b0, n: out } : { b: b1, n: neg(out) };
	switch (side) {
		case 'lo':
			return { o: at(a0, b0), t: out, n: along, length: b1 - b0 };
		case 'hi':
			return { o: at(a1, b0), t: out, n: neg(along), length: b1 - b0 };
		default: {
			const { b, n } = bSide(side);
			return { o: at(a0, b), t: along, n, length: a1 - a0 };
		}
	}
}

/** Does a wall (or the outer wall) run along most of this side? */
function walled(
	site: FloorSite,
	r: { a0: number; a1: number; b0: number; b1: number },
	side: Side,
	spineAt: 'b0' | 'b1'
): boolean {
	const { o, t, n, length } = sideOf(site, r, side, spineAt);
	let covered = 0;
	for (const w of site.walls) {
		const d = sub(w.b, w.a);
		const l = len(d);
		if (l < 0.3) continue;
		if (Math.abs(dot(d, t)) / l < 0.98) continue;
		// Its line, within reach of the side's, behind it.
		const off = dot(sub(w.a, o), n);
		if (off > 0.2 || off < -0.8) continue;
		const s0 = dot(sub(w.a, o), t),
			s1 = dot(sub(w.b, o), t);
		covered += Math.max(0, Math.min(length, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1)));
	}
	return covered > length * 0.6;
}

/** A floor's flats as planned: their placements, each room's use, the rooms. */
export interface HomePlan {
	placements: Placement[];
	uses: Map<string, HomeUse>;
	rooms: readonly Room[];
}

/** A floor's flats: their placements, and each room's use. */
export function planHomeFloor(
	inside: Interior,
	k: number,
	site: FloorSite,
	forceUse?: HomeUse
): HomePlan {
	const steps = planHomeFloorSteps(inside, k, site, forceUse);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * `planHomeFloor` a few tries of a piece a `next()` (#1619, #3569), for work
 * spread over frames (core/city/office planOfficeWithin): a floor of 15 rooms
 * was one slice of up to 190 ms in Node, and a room up to 8. The same plan.
 */
export function* planHomeFloorSteps(
	inside: Interior,
	k: number,
	site: FloorSite,
	forceUse?: HomeUse
): Generator<void, HomePlan, void> {
	const floor = inside.floors[k]!;
	const rnd = seeded(roomsSeed(inside.seed, k));
	const rooms = yield* roomsOfSteps(site);
	const uses = new Map<string, HomeUse>();
	// Each flat has a living room, a kitchen and bedrooms: the uses taken in turn, from a seeded start.
	const cycle: readonly HomeUse[] = ['living', 'kitchen', 'bedroom', 'bedroom'];
	let turn = Math.floor(rnd() * cycle.length);
	// A house's rooms (#2892) are used by their size and storey, not in turn.
	const house = floor.rooms
		? new Map(floor.rooms.flatMap((r, i) => (r.use ? [[ownRoomId(i), r.use] as const] : [])))
		: inside.abandoned
			? houseUses(rooms, floor.level, rnd)
			: null;
	const out: Placement[] = [];
	const taken: Footprint[] = [];
	for (const room of rooms) {
		const short = Math.min(room.a1 - room.a0, room.b1 - room.b0);
		let use = forceUse ?? house?.get(room.id) ?? cycle[turn++ % cycle.length]!;
		// A narrow room is a bedroom or a galley kitchen, never a living room.
		if (!forceUse && !house && use === 'living' && short < 3.2) use = 'bedroom';
		uses.set(room.id, use);
		const fit = new Fitter(site, floor, room, rnd, taken, out);
		if (use === 'kitchen') yield* fit.kitchen();
		else if (use === 'living') yield* fit.living();
		else yield* fit.bedroom();
		yield;
	}
	return { placements: out, uses, rooms };
}

/**
 * What each room of a house's storey is for (#2892): downstairs a living room,
 * the biggest or the next, and a kitchen; upstairs bedrooms, and now and then a
 * sitting room. A seeded order, so two houses with the same walls differ.
 */
function houseUses(rooms: readonly Room[], level: number, rnd: Rnd): Map<string, HomeUse> {
	const size = (r: Room) => (r.a1 - r.a0) * (r.b1 - r.b0);
	const order = [...rooms].sort((p, q) => size(q) - size(p));
	if (order.length > 1 && rnd() < 0.5) order.unshift(...order.splice(1, 1));
	const first: HomeUse[] =
		level === 0 ? ['living', 'kitchen'] : rnd() < 0.5 ? ['bedroom', 'living'] : ['bedroom'];
	return new Map(
		order.map((r, i) => {
			const spare: HomeUse = level === 0 && rnd() < 0.25 ? 'living' : 'bedroom';
			return [r.id, first[i] ?? spare];
		})
	);
}

/** Where a piece went: its footprint and its turn. */
interface Spot {
	readonly f: Footprint;
	readonly yaw: number;
}

/** Work that stops after every few tries, to be gone on with by `next()`. */
type Slices<T = void> = Generator<void, T, void>;

/** Lays out one room's pieces. */
class Fitter {
	constructor(
		readonly site: FloorSite,
		readonly floor: Floor,
		readonly room: Room,
		readonly rnd: Rnd,
		readonly taken: Footprint[],
		readonly out: Placement[]
	) {}

	/** A side's line, for this room. */
	side(s: Side) {
		return sideOf(this.site, this.room, s, this.room.spineAt);
	}

	/** The sides with a wall, in a seeded order: the ends (partitions) first. */
	solidSides(order: readonly Side[] = ['lo', 'hi', 'near', 'far']): Side[] {
		const ends = order.filter((s) => (s === 'lo' || s === 'hi') && this.room.solid[s]);
		if (ends.length === 2 && this.rnd() < 0.5) ends.reverse();
		return [...ends, ...order.filter((s) => s !== 'lo' && s !== 'hi' && this.room.solid[s])];
	}

	/** The opposite side. */
	static opposite(s: Side): Side {
		return s === 'lo' ? 'hi' : s === 'hi' ? 'lo' : s === 'near' ? 'far' : 'near';
	}

	/** Is a footprint clear of the floor's walls, doors and core, and of what is placed? */
	clear(f: Footprint, margin: number, wallGap = 0): boolean {
		if (!this.site.fits(f, null, wallGap)) return false;
		return !this.taken.some((t) => overlapsBy(t, f, margin));
	}

	/** Is a piece `height` tall clear of every window it stands before? */
	underSills(f: Footprint, height: number): boolean {
		const top = this.floor.y + height + 0.05;
		for (const w of this.site.walls) {
			if (w.kind !== 'outer' || !w.holes.length) continue;
			const d = sub(w.b, w.a);
			const l = len(d) || 1;
			const t: XZ = [d[0] / l, d[1] / l];
			const nrm: XZ = [-t[1], t[0]];
			const dist = Math.abs(dot(sub(f.c, w.a), nrm));
			if (dist > Math.max(f.hw, f.hd) + 0.6) continue;
			const cs = cornersOf(f).map((p) => dot(sub(p, w.a), t));
			const s0 = Math.min(...cs),
				s1 = Math.max(...cs);
			if (w.holes.some((h) => h.u0 < s1 && h.u1 > s0 && h.y0 < top)) return false;
		}
		return true;
	}

	/**
	 * A piece against side `s`, its middle `at` metres along it, its back to the
	 * wall: slid in from the side's line until it clears the wall's face.
	 */
	againstWall(item: ItemRef, s: Side, at: number, opts: { hung?: number; margin?: number } = {}) {
		const { o, t, n, length } = this.side(s);
		const [w, h, d] = itemSize(item);
		if (at - w / 2 < -0.2 || at + w / 2 > length + 0.2) return null;
		const yaw = Math.atan2(n[0], n[1]);
		const u: XZ = [Math.cos(yaw), -Math.sin(yaw)];
		for (let off = -0.3; off <= ROOMS.slide; off += ROOMS.step) {
			const c: XZ = [
				o[0] + t[0] * at + n[0] * (off + d / 2),
				o[1] + t[1] * at + n[1] * (off + d / 2)
			];
			const f: Footprint = { c, u, hw: w / 2, hd: d / 2 };
			// Hung pieces may pass over what stands below; they still keep off the walls.
			if (opts.hung !== undefined) {
				if (!this.site.fits({ ...f, hd: Math.max(f.hd, 0.02) }, null, 0)) continue;
				if (!this.backed(f, n)) return null;
				if (!this.underSills(f, opts.hung + h)) return null;
				return { f, yaw };
			}
			if (!this.site.fits(f, null, 0)) continue;
			// Its back to a real wall, snug: not to the core's keep-off or a door's disc.
			if (!this.backed(f, n)) return null;
			if (this.taken.some((q) => overlapsBy(q, f, opts.margin ?? 0.02))) return null;
			if (!this.underSills(f, h)) return null;
			return { f, yaw };
		}
		return null;
	}

	/** Is a footprint's back (away from `n`, its front) within reach of a wall's face, all along it? */
	backed(f: Footprint, n: XZ): boolean {
		const back: XZ = [f.c[0] - n[0] * f.hd, f.c[1] - n[1] * f.hd];
		const ends = [-0.8, 0, 0.8].map((s): XZ => [
			back[0] + f.u[0] * s * f.hw,
			back[1] + f.u[1] * s * f.hw
		]);
		return this.site.walls.some((w) => {
			const d = sub(w.b, w.a);
			const l = len(d);
			if (l < 0.2 || Math.abs(dot(d, f.u)) / l < 0.999) return false;
			const t: XZ = [d[0] / l, d[1] / l];
			return ends.every((p) => {
				const s = dot(sub(p, w.a), t);
				if (s < 0 || s > l) return false;
				const off = Math.abs(dot(sub(p, w.a), [-t[1], t[0]]));
				return off - w.thickness / 2 < ROOMS.backed;
			});
		});
	}

	/**
	 * The floor's curved outer walls: a round tower's facets, each meeting the
	 * next at a shallow turn (under 30°, where a chamfer turns 45° and a stepped
	 * or block corner 90°). Worked out once per floor.
	 */
	private curvedWalls(): readonly Wall[] {
		if (this.curved) return this.curved;
		const outer = this.site.walls.filter((w) => w.kind === 'outer');
		const dir = (w: Wall): XZ => {
			const d = sub(w.b, w.a);
			const l = len(d) || 1;
			return [d[0] / l, d[1] / l];
		};
		// Ends this near meet: each wall is moved in by half the skin on its own normal.
		const meet = 0.5;
		const shallow = Math.cos((30 * Math.PI) / 180),
			straight = Math.cos((2 * Math.PI) / 180);
		this.curved = outer.filter((w) =>
			outer.some((o) => {
				if (o === w) return false;
				const joined = [w.a, w.b].some((p) => [o.a, o.b].some((q) => len(sub(p, q)) < meet));
				if (!joined) return false;
				const c = Math.abs(dot(dir(w), dir(o)));
				return c > shallow && c < straight;
			})
		);
		return this.curved;
	}
	private curved: readonly Wall[] | null = null;

	/**
	 * Does a piece standing against a wall (its front `n`) keep a walkway to a
	 * round tower's curved wall (#2376)? Its foot, and its sides past
	 * `walk + backed` from its back, keep `gap` from every curved outer wall's
	 * face: one curving in to nearly meet a bed's foot left the floor beyond it
	 * cut off on foot. Straight outer walls are not checked: a gap beside one is
	 * a dead end, not a cut-off pocket, and a bed tucked against one is fine.
	 * Nor is the headboard's own end, which stands snug to its wall.
	 */
	walkwayToCurved(f: Footprint, n: XZ, gap: number): boolean {
		const curved = this.curvedWalls();
		if (!curved.length) return true;
		const back = ROOMS.walk + ROOMS.backed;
		const pts: XZ[] = [];
		const at = (along: number, out: number): XZ => [
			f.c[0] + f.u[0] * along + n[0] * out,
			f.c[1] + f.u[1] * along + n[1] * out
		];
		const steps = (l: number) => Math.max(1, Math.ceil(l / 0.25));
		// The foot, corner to corner.
		for (let i = 0, m = steps(2 * f.hw); i <= m; i++)
			pts.push(at(-f.hw + (2 * f.hw * i) / m, f.hd));
		// Each side, from clear of the back's wall to the foot.
		const l = 2 * f.hd - back;
		if (l > 0)
			for (let i = 0, m = steps(l); i <= m; i++)
				for (const sgn of [-1, 1]) pts.push(at(sgn * f.hw, -f.hd + back + (l * i) / m));
		for (const w of curved) {
			const d = sub(w.b, w.a);
			const l2 = dot(d, d) || 1;
			for (const p of pts) {
				const t = Math.max(0, Math.min(1, dot(sub(p, w.a), d) / l2));
				const off = len(sub(p, [w.a[0] + d[0] * t, w.a[1] + d[1] * t])) - w.thickness / 2;
				if (off < gap) return false;
			}
		}
		return true;
	}

	/**
	 * Does a free-standing set keep `gap` from every curved outer wall's face, all
	 * round its footprint (#2399)? A table too near a round tower's wall left the
	 * floor behind it cut off on foot, as a bed did (#2376).
	 */
	walkwayAround(f: Footprint, gap: number): boolean {
		const curved = this.curvedWalls();
		if (!curved.length) return true;
		const steps = (l: number) => Math.max(1, Math.ceil(l / 0.25));
		// The perpendicular of u in the floor plane.
		const v: XZ = [f.u[1], -f.u[0]];
		const pts: XZ[] = [];
		const at = (a: number, b: number): XZ => [
			f.c[0] + f.u[0] * a + v[0] * b,
			f.c[1] + f.u[1] * a + v[1] * b
		];
		for (let i = 0, m = steps(2 * f.hw); i <= m; i++)
			for (const sg of [-1, 1]) pts.push(at(-f.hw + (2 * f.hw * i) / m, sg * f.hd));
		for (let i = 0, m = steps(2 * f.hd); i <= m; i++)
			for (const sg of [-1, 1]) pts.push(at(sg * f.hw, -f.hd + (2 * f.hd * i) / m));
		for (const w of curved) {
			const d = sub(w.b, w.a);
			const l2 = dot(d, d) || 1;
			for (const p of pts) {
				const t = Math.max(0, Math.min(1, dot(sub(p, w.a), d) / l2));
				const off = len(sub(p, [w.a[0] + d[0] * t, w.a[1] + d[1] * t])) - w.thickness / 2;
				if (off < gap) return false;
			}
		}
		return true;
	}

	/** Records a piece on the floor (or hung `dy` up). */
	put(item: ItemRef, spot: Spot, dy = 0, solid = dy === 0): void {
		if (solid) this.taken.push(spot.f);
		this.out.push({
			item,
			x: spot.f.c[0],
			y: this.floor.y + dy,
			z: spot.f.c[1],
			yaw: spot.yaw,
			scale: 1,
			prop: -1
		});
	}

	/** A piece standing free at `c`, turned `yaw`, if it clears. */
	free(item: ItemRef, c: XZ, yaw: number, margin: number): Spot | null {
		const [w, , d] = itemSize(item);
		const f: Footprint = { c, u: [Math.cos(yaw), -Math.sin(yaw)], hw: w / 2, hd: d / 2 };
		return this.clear(f, margin) && this.underSills(f, itemSize(item)[1]) ? { f, yaw } : null;
	}

	/** A piece against the first solid side it fits, tried along each from a corner. */
	*somewhereOnWalls(item: ItemRef, sides: readonly Side[], dy?: number): Slices<Spot | null> {
		const [w] = itemSize(item);
		for (const s of sides) {
			const { length } = this.side(s);
			const ats: number[] = [];
			for (let a = w / 2 + 0.05; a <= length - w / 2 - 0.05; a += 0.25) ats.push(a);
			if (this.rnd() < 0.5) ats.reverse();
			for (const a of ats) {
				const spot = this.againstWall(item, s, a, dy !== undefined ? { hung: dy } : {});
				if (spot) return spot;
				yield;
			}
		}
		return null;
	}

	/** A plant in a corner, now and then. */
	*plant(chance: number): Slices {
		if (this.rnd() > chance) return;
		const item = roomItem('plant');
		const spot = yield* this.somewhereOnWalls(item, this.solidSides());
		if (spot) this.put(item, spot);
	}

	// ------------------------------------------------------------ kitchen

	*kitchen(): Slices {
		const seq: RoomPiece[] = [
			'fridge',
			'counter',
			'sink',
			'counter',
			'stove',
			'counter',
			'counter'
		];
		let run: { s: Side; pieces: { item: ItemRef; spot: Spot }[] } | null = null;
		for (const s of this.solidSides(['lo', 'hi', 'far', 'near'])) {
			const pieces = yield* this.runAlong(s, seq);
			if (pieces.length >= 3 && pieces.some((p) => p.item === roomItem('sink'))) {
				run = { s, pieces };
				break;
			}
		}
		if (run) {
			for (const p of run.pieces) this.put(p.item, p.spot);
			// Wall cabinets over the counters, the sink and the stove, where no window is.
			const cab = roomItem('wall-cabinet');
			const [, , cd] = itemSize(cab);
			const n = this.side(run.s).n;
			for (const p of run.pieces) {
				if (p.item === roomItem('fridge')) continue;
				const [, , d] = itemSize(p.item);
				const back = d / 2 - cd / 2;
				const c: XZ = [p.spot.f.c[0] - n[0] * back, p.spot.f.c[1] - n[1] * back];
				const [cw] = itemSize(cab);
				const f: Footprint = { c, u: p.spot.f.u, hw: cw / 2, hd: cd / 2 };
				// One to a piece, as wide as the piece is or narrower.
				if (cw > p.spot.f.hw * 2 + 0.02) continue;
				if (!this.underSills(f, ROOMS.cabinet + itemSize(cab)[1])) continue;
				this.put(cab, { f, yaw: p.spot.yaw }, ROOMS.cabinet, false);
			}
		}
		yield* this.dining();
		yield* this.plant(0.4);
	}

	/** A run of pieces touching end to end along side `s`, from its far end; empty if none fits. */
	*runAlong(s: Side, seq: readonly RoomPiece[]): Slices<{ item: ItemRef; spot: Spot }[]> {
		const { length } = this.side(s);
		// From the end by the outer wall: the far end of an end wall.
		const fromFar = s === 'lo' || s === 'hi' ? this.room.spineAt === 'b0' : this.rnd() < 0.5;
		const pos = (x: number) => (fromFar ? length - x : x);
		const out: { item: ItemRef; spot: Spot }[] = [];
		const ghost: Footprint[] = [];
		let cursor = 0.05;
		for (const piece of seq) {
			const item = roomItem(piece);
			const [w] = itemSize(item);
			let spot: Spot | null = null;
			let used = cursor;
			// The run's first piece may start anywhere along the wall; the rest touch it.
			for (let c = cursor; c + w <= length - 0.05; c += 0.25) {
				const found = this.againstWall(item, s, pos(c + w / 2));
				if (found && !ghost.some((g) => overlapsBy(g, found.f, -0.01))) {
					spot = found;
					used = c;
					break;
				}
				if (out.length) break;
				yield;
			}
			if (!spot) {
				// A fridge that does not fit (a window, a door) is left out; anything else ends the run.
				if (piece === 'fridge') continue;
				break;
			}
			out.push({ item, spot });
			ghost.push(spot.f);
			cursor = used + w;
		}
		return out;
	}

	/** A table and its chairs in the floor the kitchen leaves, square to the room. */
	*dining(): Slices {
		const table = roomItem('dining-table');
		const chair = roomItem('dining-chair');
		const [tw, , td] = itemSize(table);
		const [, , chd] = itemSize(chair);
		const { along, out } = this.site;
		const r = this.room;
		const at = (a: number, b: number): XZ => [along[0] * a + out[0] * b, along[1] * a + out[1] * b];
		const yaws = [Math.atan2(along[0], along[1]), Math.atan2(out[0], out[1])];
		if (this.rnd() < 0.5) yaws.reverse();
		const ma = (r.a0 + r.a1) / 2,
			mb = (r.b0 + r.b1) / 2;
		// From the room's middle outward: the first spot the table and its chairs clear.
		const tries: [number, number][] = [];
		for (let da = 0; da <= (r.a1 - r.a0) / 2; da += 0.25)
			for (let db = 0; db <= (r.b1 - r.b0) / 2; db += 0.25)
				for (const [sa, sb] of [
					[1, 1],
					[-1, 1],
					[1, -1],
					[-1, -1]
				] as const)
					tries.push([ma + da * sa, mb + db * sb]);
		tries.sort((p, q) => Math.hypot(p[0] - ma, p[1] - mb) - Math.hypot(q[0] - ma, q[1] - mb));
		for (const seats of [4, 2] as const)
			for (const yaw of yaws)
				for (const [n, [a, b]] of tries.entries()) {
					if (n % 16 === 15) yield;
					const c = at(a, b);
					const u: XZ = [Math.cos(yaw), -Math.sin(yaw)];
					// The set's footprint: the table, its chairs either long side and room to pull them out.
					const set: Footprint = { c, u, hw: tw / 2, hd: td / 2 + chd + ROOMS.pull };
					if (!this.clear(set, ROOMS.walk - ROOMS.pull, 0)) continue;
					// Room to walk round it, wherever a round tower's wall curves in (#2399).
					if (!this.walkwayAround(set, ROOMS.walk)) continue;
					const tf: Footprint = { c, u, hw: tw / 2, hd: td / 2 };
					this.put(table, { f: tf, yaw });
					const fwd: XZ = [Math.sin(yaw), Math.cos(yaw)];
					const xs = seats === 4 ? [-tw / 4, tw / 4] : [0];
					for (const side of [-1, 1])
						for (const x of xs) {
							const off = td / 2 + chd / 2 - 0.05;
							const cc: XZ = [
								c[0] + u[0] * x + fwd[0] * off * side,
								c[1] + u[1] * x + fwd[1] * off * side
							];
							// Facing the table.
							const cy = side > 0 ? yaw + Math.PI : yaw;
							const cf: Footprint = {
								c: cc,
								u: [Math.cos(cy), -Math.sin(cy)],
								hw: itemSize(chair)[0] / 2,
								hd: chd / 2
							};
							this.put(chair, { f: cf, yaw: cy });
						}
					// The set's walking room counts as taken, so nothing crowds it.
					this.taken.push(set);
					return;
				}
	}

	// ------------------------------------------------------------ living room

	*living(): Slices {
		const tv = roomItem('tv-unit');
		const sofa = roomItem('sofa');
		const [, , tvd] = itemSize(tv);
		const [sw, , sd] = itemSize(sofa);
		for (const s of this.solidSides(['lo', 'hi', 'near', 'far'])) {
			const across = this.side(Fitter.opposite(s));
			const mine = this.side(s);
			// The room's depth from this wall to the opposite one.
			const depth = Math.abs(dot(sub(across.o, mine.o), mine.n));
			if (depth < tvd + 1.6 + sd) continue;
			const mid = mine.length / 2;
			let found: Spot | null = null;
			for (const d of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
				yield;
				found = this.againstWall(tv, s, mid + d);
				if (found) break;
			}
			if (!found) continue;
			const tvSpot: Spot = found;
			// The sofa faces the TV: against the opposite wall, or at a viewing distance in a deep room.
			const n = mine.n;
			const tvFront = dot(tvSpot.f.c, n) + tvd / 2;
			const faceTv = Math.atan2(-n[0], -n[1]);
			const u: XZ = [Math.cos(faceTv), -Math.sin(faceTv)];
			const tvAlong = dot(tvSpot.f.c, mine.t);
			const sofaAt = (front: number): XZ => {
				const back = front + sd / 2;
				const lift = back - dot(tvSpot.f.c, n);
				const p: XZ = [tvSpot.f.c[0] + n[0] * lift, tvSpot.f.c[1] + n[1] * lift];
				// Keep the sofa square on the TV.
				const shift = tvAlong - dot(p, mine.t);
				return [p[0] + mine.t[0] * shift, p[1] + mine.t[1] * shift];
			};
			let sofaSpot: Spot | null = null;
			const floatFront = tvFront + ROOMS.viewing;
			if (depth > tvd + ROOMS.viewing + sd + 1.2) {
				const f: Footprint = { c: sofaAt(floatFront), u, hw: sw / 2, hd: sd / 2 };
				if (
					this.clear(f, 0.02) &&
					this.clear({ ...f, hd: f.hd + 0.6 }, 0.02) &&
					this.underSills(f, itemSize(sofa)[1])
				)
					sofaSpot = { f, yaw: faceTv };
			}
			if (!sofaSpot && this.room.solid[Fitter.opposite(s)]) {
				const opp = Fitter.opposite(s);
				const oppSide = this.side(opp);
				// The same spot along, measured on the opposite side's own run.
				const along = dot(sub(tvSpot.f.c, oppSide.o), oppSide.t);
				sofaSpot = this.againstWall(sofa, opp, along);
				if (sofaSpot && dot(sofaSpot.f.c, n) - sd / 2 - tvFront < 1.6) sofaSpot = null;
			}
			if (!sofaSpot) continue;
			this.put(tv, tvSpot);
			this.put(sofa, sofaSpot);
			const sofaFront = dot(sofaSpot.f.c, n) - sd / 2;
			// The coffee table before the sofa, a knee's gap off it; the rug under both.
			const ct = roomItem('coffee-table');
			const [ctw, , ctd] = itemSize(ct);
			const gap = sofaFront - tvFront;
			const toward = (from: XZ, d: number): XZ => [from[0] - n[0] * d, from[1] - n[1] * d];
			const ctC = toward(sofaSpot.f.c, sd / 2 + 0.4 + ctd / 2);
			if (gap > ctd + 1.2) {
				const rug = roomItem('rug');
				const rugC = toward(sofaSpot.f.c, sd / 2 + 0.6);
				const [rw, , rd] = itemSize(rug);
				const rf: Footprint = { c: rugC, u, hw: rw / 2, hd: rd / 2 };
				// Never over another room's rug (#1515): two in one plane fight for the floor.
				const reach = Math.hypot(rw, rd);
				const clearOfRugs = !this.out.some(
					(p) => p.item === rug && Math.hypot(p.x - rugC[0], p.z - rugC[1]) < reach
				);
				if (clearOfRugs && this.site.fits(rf, null, 0))
					this.put(rug, { f: rf, yaw: faceTv }, 0, false);
				const spot = this.free(ct, ctC, faceTv, 0.3);
				if (spot) this.put(ct, spot);
			}
			// An armchair at the coffee table's side, facing across it; a lamp at the sofa's end.
			const arm = roomItem('armchair');
			const [, , ad] = itemSize(arm);
			const sides = this.rnd() < 0.5 ? [1, -1] : [-1, 1];
			for (const sgn of sides) {
				// Beside the table, a little toward the TV, clear of the sofa's arm.
				const side = ctw / 2 + 0.4 + ad / 2;
				const c: XZ = [
					ctC[0] + u[0] * sgn * side - n[0] * 0.35,
					ctC[1] + u[1] * sgn * side - n[1] * 0.35
				];
				// Facing the table: its front toward -sgn along u.
				const yaw = Math.atan2(-u[0] * sgn, -u[1] * sgn);
				const spot = this.free(arm, c, yaw, 0.15);
				if (spot) {
					this.put(arm, spot);
					break;
				}
			}
			const lamp = roomItem('floor-lamp');
			for (const sgn of sides) {
				const c: XZ = [
					sofaSpot.f.c[0] + u[0] * -sgn * (sw / 2 + 0.3),
					sofaSpot.f.c[1] + u[1] * -sgn * (sw / 2 + 0.3)
				];
				const spot = this.free(lamp, c, faceTv, 0.05);
				if (spot) {
					this.put(lamp, spot);
					break;
				}
			}
			// A bookcase and a print on the other walls.
			const sides2 = this.solidSides().filter((x) => x !== s);
			const shelf = roomItem('bookshelf');
			const shelfSpot = yield* this.somewhereOnWalls(shelf, sides2);
			if (shelfSpot) this.put(shelf, shelfSpot);
			const art = roomItem('wall-art');
			const artSpot = yield* this.somewhereOnWalls(
				art,
				sides2.filter((x) => x !== 'far'),
				ROOMS.art
			);
			if (artSpot) this.put(art, artSpot, ROOMS.art, false);
			yield* this.plant(0.6);
			return;
		}
		// No wall to watch from: a sofa and a table against whatever wall takes them.
		const spot = yield* this.somewhereOnWalls(sofa, this.solidSides());
		if (spot) this.put(sofa, spot);
		yield* this.plant(0.5);
	}

	// ------------------------------------------------------------ bedroom

	*bedroom(): Slices {
		const bed = roomItem('bed');
		const stand = roomItem('nightstand');
		const [bw] = itemSize(bed);
		const [nw] = itemSize(stand);
		let bedSide: Side | null = null;
		for (const s of this.solidSides(['lo', 'hi', 'near', 'far'])) {
			const { length } = this.side(s);
			const ats: number[] = [length / 2];
			for (let d = 0.25; d < length / 2; d += 0.25) ats.push(length / 2 + d, length / 2 - d);
			for (const at of ats) {
				yield;
				const spot = this.againstWall(bed, s, at, { margin: 0.4 });
				if (!spot) continue;
				// Room to walk round its foot, wherever a round tower's wall curves in (#2376).
				if (!this.walkwayToCurved(spot.f, this.side(s).n, ROOMS.walk)) continue;
				this.put(bed, spot);
				bedSide = s;
				// A nightstand each side of the headboard, as far as they fit.
				for (const sgn of [-1, 1]) {
					const ns = this.againstWall(stand, s, at + sgn * (bw / 2 + 0.06 + nw / 2));
					if (ns) this.put(stand, ns);
				}
				// A print over the headboard, on a partition.
				if (s !== 'far') {
					const art = roomItem('wall-art');
					const a = this.againstWall(art, s, at, { hung: ROOMS.art });
					if (a) this.put(art, a, ROOMS.art, false);
				}
				break;
			}
			if (bedSide) break;
		}
		const rest = this.solidSides().filter((s) => s !== bedSide);
		const wardrobe = roomItem('wardrobe');
		const w = yield* this.somewhereOnWalls(wardrobe, rest);
		if (w) this.put(wardrobe, w);
		const dresser = roomItem('dresser');
		const d = yield* this.somewhereOnWalls(dresser, rest);
		if (d) this.put(dresser, d);
		yield* this.plant(0.3);
	}
}

function cornersOf(f: Footprint): XZ[] {
	const n: XZ = [-f.u[1], f.u[0]];
	return [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([su, sn]) => [
		f.c[0] + f.u[0] * su! * f.hw + n[0] * sn! * f.hd,
		f.c[1] + f.u[1] * su! * f.hw + n[1] * sn! * f.hd
	]);
}

/** Do two footprints come within `m` of each other (separating axes)? A negative `m` lets them touch. */
export function overlapsBy(a: Footprint, b: Footprint, m: number): boolean {
	const axes: XZ[] = [a.u, [-a.u[1], a.u[0]], b.u, [-b.u[1], b.u[0]]];
	const d = sub(b.c, a.c);
	for (const ax of axes) {
		const ra =
			Math.abs(dot(a.u, ax)) * (a.hw + m) + Math.abs(dot([-a.u[1], a.u[0]], ax)) * (a.hd + m);
		const rb = Math.abs(dot(b.u, ax)) * b.hw + Math.abs(dot([-b.u[1], b.u[0]], ax)) * b.hd;
		if (Math.abs(dot(d, ax)) > ra + rb) return false;
	}
	return true;
}
