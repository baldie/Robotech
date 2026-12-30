/**
 * Getting about inside the town's houses (#3424): where a body the size of an
 * Invid Soldier can stand on each floor, the way from one spot to another through
 * the doorways and up the stairs, the spots a whole house is seen from, and what
 * an eye in there sees. ./openGround ends at a house's walls; this starts there.
 *
 * It is read off the solids the pilot meets inside (city/interior and the
 * furniture, onfoot/furniture), so a room it is shown is one the pilot can be in.
 * A house is worked out once, and kept: a little a tick while a Soldier first thinks
 * about it (#3569, `study`), for all of it at once is a freeze. How long that takes is a
 * fixed number of ticks, counted by who does the thinking, and a house's ways are those
 * of the town as it was built: so nothing hangs on what was worked out before, or when.
 *
 * Engine-free, nothing random, no clock: the same house gives the same ways.
 */
import type { Floor, Interior, StreetDoor } from '../city/interior';
import type { CityLayout, Rect } from '../city/layout';
import { centroid, insideConvex, type XZ } from '../city/stairFrame';
import { raycast, type Box } from '../collision/proxy';
import { overFloor, ray } from '../world/occlusion';
import type { RoamWorld } from '../guide/roam';
import type { Vec3 } from '../math';
import type { World, WorldBox } from '../world/world';
import { isPanel } from '../city/breakables';
import { floorArea } from '../city/office';
import { openGround, STANDS, type OpenGround, type Spot } from './openGround';

export const INDOORS = {
	/** A cell of a floor (m). */
	cell: 0.2,
	/** Half its width gone sideways, and square on (m): it goes sideways only where it must. */
	body: 0.41,
	square: 0.66,
	/** It steps over what is lower than this, and goes under what is higher than that (m). */
	step: 0.32,
	head: 1.95,
	/** A metre where it has to go sideways is worth this many. */
	narrow: 2.5,
	/** A look takes in this far round it (m), and the spots it looks from are this far apart, at the least. */
	look: 8,
	spots: 1.4,
	/** What it looks for from them is this fine (m), and fewer of those than this left unseen are not worth a stop. */
	fine: 0.9,
	few: 4,
	/** A doorway narrower or lower than this it cannot go through square (m), from this far either side. */
	door: { wide: 1.5, high: 2.4, near: 0.7 },
	/** Out of doors it goes round what is taller than `climb` (m), its middle this far off (m), and walks under what starts over its `head` (m; it stands 2.28). */
	outside: { body: 0.95, climb: 0.55, head: 2.3 },
	/** Out of a street door it keeps straight on for no further than this (m). */
	porch: 7,
	/** Last seen this near a street door (m), somebody has gone in by it. */
	by: 2.5,
	/**
	 * A house nobody has thought about yet takes this many ticks to know, however large it
	 * is and whether or not it is already worked out: less than an arm is held up for
	 * (./soldier). This many slices of the work are done in each: `base` for any house, and
	 * `slices` more for every m² of its floors, for a one-room shop is more work a m² than a
	 * six-storey block (#3815); or that share of them for a house it has been over the other
	 * way already, its rooms furnished: enough that nothing is left at the end
	 * (soldierMaps.sweep.test.ts).
	 */
	study: { ticks: 60, base: 10, slices: 0.12, again: 0.8 }
} as const;

/** A street door of a house: the spot out in the open it is come at from, and the one just inside it. */
export interface HouseDoor {
	readonly at: Vec3;
	readonly out: Spot;
	readonly gate: Spot;
	readonly inside: Vec3;
}

/** A spot to look round from, and the way most of what it shows lies. */
export interface Lookout extends Vec3 {
	readonly yaw: number;
}

export interface HouseWays {
	readonly house: number;
	readonly inside: Interior;
	/** Those of its street doors that can be got to and through. */
	readonly doors: readonly HouseDoor[];
	/** Between them these see every spot in it that can be walked to. */
	readonly lookouts: readonly Lookout[];
	/** The spots from `a` to `b`, `a` left out, `b` as near as can be stood; null where there is no way. */
	way(a: Vec3, b: Vec3): Vec3[] | null;
	/** Whether it must go sideways, its head down, at `p`. */
	tight(p: Vec3): boolean;
	/** All that stops an eye, or a body, in there. */
	readonly solids: readonly Box[];
}

export interface Indoors {
	/** The house `p` is in; undefined for none. */
	at(p: Vec3): number | undefined;
	/** The house somebody last seen at `p` is in, or has just gone in at the door of. */
	near(p: Vec3): number | undefined;
	/** House `id`, its furniture thrown about or not: at once, whatever of it is left to work out. */
	house(id: number, wrecked: boolean): HouseWays;
	/** A tick's work on that, for somebody `ticks` into it: none where as much is done already, nor in the first, which has a noise to make out. */
	study(id: number, wrecked: boolean, ticks: number): void;
	/** A `share` of a tick's work on it, for nobody who is waiting: whether it is all done (#3438). */
	ponder(id: number, wrecked: boolean, share: number): boolean;
}

/** Work in slices, each a `next()`. */
type Slices<T> = Generator<void, T, void>;
/** All of `work` at once. */
function whole<T>(work: Slices<T>): T {
	for (;;) {
		const { done, value } = work.next();
		if (done) return value as T;
	}
}
/** About how many cells a slice looks at; and, on the way to every cell, goes on from. */
const SLICE = 192;
const STEPS = 32;

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const middle = ({ a, b }: StreetDoor): Spot => ({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 });
export const wayLong = (from: Vec3, way: readonly Vec3[]): number =>
	way.reduce((sum, p, k) => sum + apart(p, k ? way[k - 1]! : from), 0);

/** How far (x, z) is from `b` on plan; 0 over it. Every solid in a house stands upright. */
function offBox(b: Box, x: number, z: number): number {
	const { w, y } = b.orientation;
	const [c, s] = [w * w - y * y, 2 * w * y];
	const [dx, dz] = [x - b.center.x, z - b.center.z];
	return Math.hypot(
		Math.max(0, Math.abs(dx * c - dz * s) - b.half.x),
		Math.max(0, Math.abs(dx * s + dz * c) - b.half.z)
	);
}

/** One storey as a grid: each cell shut, open sideways on, or open. */
interface Storey {
	readonly floor: Floor;
	readonly x0: number;
	readonly z0: number;
	readonly nx: number;
	readonly nz: number;
	/** 0: no; 1: sideways; 2: square. */
	readonly open: Uint8Array;
	/** 1 where a wall stops an eye. */
	readonly wall: Uint8Array;
}

function* storeyOf(floor: Floor, solids: readonly Box[]): Slices<Storey> {
	const { cell, body, square, step, head } = INDOORS;
	const xs = floor.outline.map((p) => p[0]);
	const zs = floor.outline.map((p) => p[1]);
	const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
	const nx = Math.ceil((Math.max(...xs) - x0) / cell);
	const nz = Math.ceil((Math.max(...zs) - z0) / cell);
	const held = new Uint8Array(nx * nz);
	const off = new Float32Array(nx * nz).fill(Infinity);
	const wall = new Uint8Array(nx * nz);
	let looked = 0;
	const each = function* (b: Box, by: number, tell: (n: number, d: number) => void): Slices<void> {
		const r = Math.hypot(b.half.x, b.half.z) + by;
		const from = (c: number, o: number) => Math.max(0, Math.floor((c - r - o) / cell));
		const to = (c: number, o: number, n: number) => Math.min(n - 1, Math.ceil((c + r - o) / cell));
		for (let j = from(b.center.z, z0); j <= to(b.center.z, z0, nz); j++) {
			if (looked >= SLICE) {
				looked = 0;
				yield;
			}
			for (let i = from(b.center.x, x0); i <= to(b.center.x, x0, nx); i++) {
				looked++;
				const d = offBox(b, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
				if (d <= by) tell(i + j * nx, d);
			}
		}
	};
	for (const b of solids) {
		const [low, top] = [b.center.y - b.half.y, b.center.y + b.half.y];
		if (Math.abs(top - floor.y) < 0.08) yield* each(b, 0, (n) => (held[n] = 1));
		if (top > floor.y + step && low < floor.y + head)
			yield* each(b, square, (n, d) => (off[n] = Math.min(off[n]!, d)));
		if (top > floor.y + 1.5 && low < floor.y + 1.3)
			yield* each(b, cell * 0.6, (n) => (wall[n] = 1));
	}
	const open = off.map((d, n) => (!held[n] || d < body ? 0 : d < square ? 1 : 2));
	return { floor, x0, z0, nx, nz, open: Uint8Array.from(open), wall };
}

const cellAt = (s: Storey, p: Spot): number => {
	const i = Math.floor((p.x - s.x0) / INDOORS.cell);
	const j = Math.floor((p.z - s.z0) / INDOORS.cell);
	return i < 0 || j < 0 || i >= s.nx || j >= s.nz ? -1 : i + j * s.nx;
};
const spotAt = (s: Storey, n: number): Vec3 => ({
	x: s.x0 + ((n % s.nx) + 0.5) * INDOORS.cell,
	y: s.floor.y,
	z: s.z0 + (Math.floor(n / s.nx) + 0.5) * INDOORS.cell
});

/** Whether every cell from `a` to `b` is as `ok` has it. */
function along(
	s: Storey,
	a: Spot,
	b: Spot,
	ok: (n: number) => boolean,
	every = INDOORS.cell * 0.4
): boolean {
	const steps = Math.ceil(apart(a, b) / every);
	for (let k = 0; k <= steps; k++) {
		const t = steps ? k / steps : 0;
		const n = cellAt(s, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
		if (n < 0 || !ok(n)) return false;
	}
	return true;
}

/** A least-first queue of cells. */
class Queue {
	private readonly at: number[] = [];
	private readonly by: number[] = [];
	get size() {
		return this.at.length;
	}
	push(n: number, cost: number) {
		const { at, by } = this;
		let k = at.length;
		while (k > 0) {
			const up = (k - 1) >> 1;
			if (by[up]! <= cost) break;
			[at[k], by[k]] = [at[up]!, by[up]!];
			k = up;
		}
		[at[k], by[k]] = [n, cost];
	}
	pop(): readonly [number, number] {
		const { at, by } = this;
		const top = [at[0]!, by[0]!] as const;
		const [n, cost] = [at.pop()!, by.pop()!];
		if (at.length) {
			let k = 0;
			for (;;) {
				let down = 2 * k + 1;
				if (down >= at.length) break;
				if (down + 1 < at.length && by[down + 1]! < by[down]!) down++;
				if (by[down]! >= cost) break;
				[at[k], by[k]] = [at[down]!, by[down]!];
				k = down;
			}
			[at[k], by[k]] = [n, cost];
		}
		return top;
	}
}

/** A flight of its stair, from the cell at its foot to the one at its head. */
interface Climb {
	readonly foot: number;
	readonly head: number;
	readonly low: Vec3;
	readonly high: Vec3;
}

function* waysOf(
	house: number,
	inside: Interior,
	things: readonly (readonly Box[])[],
	outside: readonly Box[],
	ground: OpenGround
): Slices<HouseWays> {
	const { cell, narrow, porch, body } = INDOORS;
	const stairs = [...inside.stair.boxes, ...inside.wells.flatMap((w) => w.boxes)];
	const storeys: Storey[] = [];
	for (const [k, f] of inside.floors.entries()) {
		const solid = [...inside.floors.flatMap((g) => g.boxes), ...stairs, ...things[k]!];
		storeys.push(yield* storeyOf(f, solid));
		yield;
	}
	const solids = [...inside.floors.flatMap((f) => f.boxes), ...stairs, ...things.flat()];
	// One number a cell, over every storey.
	const first: number[] = [];
	let cells = 0;
	for (const s of storeys) {
		first.push(cells);
		cells += s.nx * s.nz;
	}
	const storeyIn = (n: number) => {
		let k = storeys.length - 1;
		while (first[k]! > n) k--;
		return k;
	};
	/** The storey somebody at `p` stands on. */
	const levelOf = (p: Vec3) => {
		let k = storeys.length - 1;
		while (k > 0 && storeys[k]!.floor.y > p.y + 1) k--;
		return k;
	};
	/** The open cell of storey `k` nearest `p`, no further than `most`; -1 for none. */
	const nearest = (k: number, p: Spot, most: number, ok: (n: number) => boolean = () => true) => {
		const s = storeys[k]!;
		const reach = Math.ceil(most / cell);
		const [ci, cj] = [Math.floor((p.x - s.x0) / cell), Math.floor((p.z - s.z0) / cell)];
		let best = -1;
		let least = most;
		for (let j = Math.max(0, cj - reach); j <= Math.min(s.nz - 1, cj + reach); j++)
			for (let i = Math.max(0, ci - reach); i <= Math.min(s.nx - 1, ci + reach); i++) {
				const n = i + j * s.nx;
				if (!s.open[n] || !ok(first[k]! + n)) continue;
				const d = apart(spotAt(s, n), p);
				if (d < least) [best, least] = [first[k]! + n, d];
			}
		return best;
	};

	const climbs: Climb[] = inside.stair.flights.flatMap((f) => {
		const low = { x: f.from[0], y: f.y0, z: f.from[1] };
		const high = { x: f.to[0], y: f.y1, z: f.to[1] };
		const l = apart(low, high) || 1;
		const past = (p: Vec3, by: number) => ({
			x: p.x + ((high.x - low.x) / l) * by,
			z: p.z + ((high.z - low.z) / l) * by
		});
		const [foot, head] = [
			nearest(levelOf(low), past(low, -0.5), 1),
			nearest(levelOf(high), past(high, 0.5), 1)
		];
		return foot < 0 || head < 0 ? [] : [{ foot, head, low, high }];
	});

	/** Every cell's least cost from `from`, and the one before it; as far as `to` if there is one. */
	const spread = function* (
		from: number,
		to = -1
	): Slices<{ readonly cost: Float64Array; readonly back: Int32Array }> {
		const cost = new Float64Array(cells).fill(Infinity);
		const back = new Int32Array(cells).fill(-1);
		const queue = new Queue();
		cost[from] = 0;
		queue.push(from, 0);
		const reach = (n: number, by: number, c: number) => {
			if (c >= cost[n]!) return;
			cost[n] = c;
			back[n] = by;
			queue.push(n, c);
		};
		for (let popped = 1; queue.size; popped++) {
			if (popped % STEPS === 0) yield;
			const [n, c] = queue.pop();
			if (c > cost[n]!) continue;
			if (n === to) break;
			const k = storeyIn(n);
			const s = storeys[k]!;
			const at = n - first[k]!;
			const [i, j] = [at % s.nx, Math.floor(at / s.nx)];
			for (let dj = -1; dj <= 1; dj++)
				for (let di = -1; di <= 1; di++) {
					if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= s.nx || j + dj >= s.nz)
						continue;
					const next = at + di + dj * s.nx;
					const open = s.open[next]!;
					// Not between two corners.
					if (!open || (di && dj && !(s.open[at + di] && s.open[at + dj * s.nx]))) continue;
					const long = cell * (di && dj ? Math.SQRT2 : 1);
					reach(first[k]! + next, n, c + long * (open === 1 ? narrow : 1));
				}
			for (const f of climbs) {
				const long = apart(f.low, f.high) + 1;
				if (f.foot === n) reach(f.head, n, c + long);
				if (f.head === n) reach(f.foot, n, c + long);
			}
		}
		return { cost, back };
	};

	/** The flight `p` is part of the way up. */
	const onFlight = (p: Vec3) =>
		climbs.find(({ low, high }) => {
			if (p.y < low.y + 0.02 || p.y > high.y - 0.02) return false;
			const k = (p.y - low.y) / (high.y - low.y);
			return apart(p, { x: low.x + (high.x - low.x) * k, z: low.z + (high.z - low.z) * k }) < 0.5;
		});

	const way = (a: Vec3, b: Vec3): Vec3[] | null => {
		const flight = onFlight(a);
		if (!flight) return over(a, nearest(levelOf(a), a, 3, isReached), b);
		// Up or down from there, whichever is the shorter.
		const [best] = [
			{ end: flight.low, cell: flight.foot },
			{ end: flight.high, cell: flight.head }
		]
			.flatMap(({ end, cell: from }) => {
				const on = over(end, from, b);
				return on ? [[end, ...on]] : [];
			})
			.sort((p, q) => wayLong(a, p) - wayLong(a, q));
		return best ?? null;
	};
	const isReached = (n: number) => reached[n]! < Infinity;
	const over = (a: Vec3, from: number, b: Vec3): Vec3[] | null => {
		if (from < 0) return null;
		const level = levelOf(b);
		const to = nearest(level, b, 3, isReached);
		if (to < 0) return null;
		const { cost, back } = whole(spread(from, to));
		if (cost[to] === Infinity) return null;
		const path: number[] = [];
		for (let n = to; n >= 0; n = back[n]!) path.unshift(n);
		const out: Vec3[] = [];
		// Straight from each to the furthest it can go to without coming nearer anything than the way itself does.
		const legs: number[][] = [[path[0]!]];
		path.slice(1).forEach((n, k) => {
			if (storeyIn(n) === storeyIn(path[k]!)) legs.at(-1)!.push(n);
			else legs.push([n]);
		});
		legs.forEach((leg, l) => {
			const k = storeyIn(leg[0]!);
			const s = storeys[k]!;
			const open = (n: number) => s.open[n - first[k]!]!;
			if (l) {
				const { foot, low, high } = climbs.find(
					(c) =>
						(c.foot === leg[0] && c.head === legs[l - 1]!.at(-1)) ||
						(c.head === leg[0] && c.foot === legs[l - 1]!.at(-1))
				)!;
				out.push(...(foot === leg[0] ? [high, low] : [low, high]));
			}
			out.push(spotAt(s, leg[0]! - first[k]!));
			let at = 0;
			while (at < leg.length - 1) {
				let next = at + 1;
				let least = Math.min(open(leg[at]!), open(leg[next]!));
				for (let n = at + 2; n < leg.length; n++) {
					least = Math.min(least, open(leg[n]!));
					const [p, q] = [spotAt(s, leg[at]! - first[k]!), spotAt(s, leg[n]! - first[k]!)];
					const as = least;
					if (along(s, p, q, (c) => s.open[c]! >= as)) next = n;
					else if (n - next > 12) break;
				}
				out.push(spotAt(s, leg[next]! - first[k]!));
				at = next;
			}
		});
		// Where it stands is a step from its cell's middle.
		return out.length > 1 && apart(out[0]!, a) < cell ? out.slice(1) : out;
	};

	// Out of each door, straight on until it is on open ground, with nothing in the way.
	const doorOf = (d: Interior['doors'][number]): (HouseDoor & { readonly cell: number })[] => {
		if (!d.street) return [];
		const at = { ...middle(d), y: d.y0 };
		const [ox, oz] = d.out;
		const on = (by: number): Spot => ({ x: at.x + ox * by, z: at.z + oz * by });
		const n = nearest(0, on(-0.9), 0.8);
		if (n < 0) return [];
		let far = 0.6;
		while (far < porch && apart(ground.free(on(far)), on(far)) > 1e-6) far += 0.1;
		if (far >= porch) return [];
		for (let by = -0.3; by <= far; by += 0.1) {
			const p = on(by);
			if (outside.some((b) => offBox(b, p.x, p.z) < body)) return [];
		}
		return [{ at, out: { x: ox, z: oz }, gate: on(far), inside: spotAt(storeys[0]!, n), cell: n }];
	};
	const all: ReturnType<typeof doorOf> = [];
	for (const d of inside.doors) {
		if (!d.street) continue;
		all.push(...doorOf(d));
		yield;
	}

	// All that can be walked to, and the fewest spots it is all seen from: the best of them first.
	// (A cupboard may shut one door off from the rest of the house: then it is not come in by.)
	const none = new Float64Array(cells).fill(Infinity);
	const many = (cost: Float64Array) => cost.reduce((n, c) => (c < Infinity ? n + 1 : n), 0);
	let reached: Float64Array = none;
	for (const { cell: from } of all)
		if (reached[from] === Infinity) {
			const { cost } = yield* spread(from);
			if (many(cost) > many(reached)) reached = cost;
		}
	const doors = all.flatMap(({ cell: at, ...d }): HouseDoor[] => (isReached(at) ? [d] : []));
	const lookoutsOf = function* (s: Storey, k: number): Slices<Lookout[]> {
		const every = (gap: number) => {
			const by = Math.max(1, Math.round(gap / cell));
			const out: { readonly n: number; readonly at: Vec3 }[] = [];
			for (let j = by >> 1; j < s.nz; j += by)
				for (let i = by >> 1; i < s.nx; i += by) {
					const n = i + j * s.nx;
					if (s.open[n] && reached[first[k]! + n]! < Infinity) out.push({ n, at: spotAt(s, n) });
				}
			return out;
		};
		const spots = every(INDOORS.spots);
		const targets = every(INDOORS.fine);
		const sees: number[][] = [];
		let looked = 0;
		for (const { at } of spots) {
			const seen: number[] = [];
			for (const [m, q] of targets.entries()) {
				const far = apart(at, q.at);
				if (far >= INDOORS.look) continue;
				if (along(s, at, q.at, (c) => !s.wall[c], cell)) seen.push(m);
				looked += far / cell;
				if (looked < SLICE) continue;
				looked = 0;
				yield;
			}
			sees.push(seen);
		}
		const left = new Set(targets.keys());
		const out: Lookout[] = [];
		for (;;) {
			let best = -1;
			let most: number = INDOORS.few;
			sees.forEach((seen, i) => {
				const fresh = seen.reduce((sum, m) => sum + (left.has(m) ? 1 : 0), 0);
				if (fresh > most) [best, most] = [i, fresh];
			});
			if (best < 0) return out;
			const fresh = sees[best]!.filter((m) => left.has(m));
			const { at } = spots[best]!;
			const x = fresh.reduce((sum, m) => sum + targets[m]!.at.x - at.x, 0);
			const z = fresh.reduce((sum, m) => sum + targets[m]!.at.z - at.z, 0);
			out.push({ ...at, yaw: Math.atan2(x, z) });
			for (const m of fresh) left.delete(m);
			yield;
		}
	};
	const lookouts: Lookout[] = [];
	for (const [k, s] of storeys.entries()) lookouts.push(...(yield* lookoutsOf(s, k)));

	const { door } = INDOORS;
	const doorways = storeys.flatMap(({ floor }, k) =>
		[
			...floor.walls.flatMap((w) => {
				const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
				const on = (m: number): XZ => [
					w.a[0] + ((w.b[0] - w.a[0]) * m) / l,
					w.a[1] + ((w.b[1] - w.a[1]) * m) / l
				];
				return w.gaps.map((g) => ({ a: on(g.from), b: on(g.to), top: g.top }));
			}),
			...(k ? [] : inside.doors.map(({ a, b, y1: top }) => ({ a, b, top })))
		].flatMap(({ a, b, top }) => {
			const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
			if (wide >= door.wide && top - floor.y >= door.high) return [];
			const u = { x: (b[0] - a[0]) / wide, z: (b[1] - a[1]) / wide };
			return [{ k, u, wide, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 }];
		})
	);
	const tight = (p: Vec3): boolean => {
		const k = levelOf(p);
		const s = storeys[k]!;
		if (Math.abs(p.y - s.floor.y) > 0.4) return false;
		const [n, square] = [cellAt(s, p), 2];
		if (n >= 0 && s.open[n]! > 0 && s.open[n]! < square) return true;
		return doorways.some((d) => {
			if (d.k !== k) return false;
			const [dx, dz] = [p.x - d.x, p.z - d.z];
			return (
				Math.abs(dx * d.u.z - dz * d.u.x) < door.near &&
				Math.abs(dx * d.u.x + dz * d.u.z) < d.wide / 2
			);
		});
	};
	return {
		house,
		inside,
		doors,
		lookouts,
		way,
		tight,
		solids
	};
}

/**
 * The insides of `layout`'s houses, as `inside` has them and `things` stand on each floor
 * of one, wrecked or not; `plan` gets a floor's things ready, a slice at a time.
 */
export function houseIndoors(
	layout: CityLayout,
	world: World,
	inside: (id: number) => Interior,
	things: (inside: Interior, k: number, wrecked: boolean) => readonly Box[],
	plan: (inside: Interior, k: number) => Slices<void>
): Indoors {
	/** All that goes into house `id`'s ways: the town as it was built, whatever has come down or gone since. */
	const work = function* (id: number, wrecked: boolean): Slices<HouseWays> {
		const house = inside(id);
		if (!house.floors.length)
			return {
				house: id,
				inside: house,
				doors: [],
				lookouts: [],
				way: () => null,
				tight: () => false,
				solids: []
			};
		const furniture: (readonly Box[])[] = [];
		for (const k of house.floors.keys()) {
			yield* plan(house, k);
			yield;
			furniture.push(things(house, k, wrecked));
			yield;
		}
		const { lot } = layout.buildings[id]!;
		const by = INDOORS.porch + 1;
		/** ...and this much further off is still gone round. */
		const clear = 2 * INDOORS.outside.body;
		const near = ({ x0, x1, z0, z1 }: Rect, reach: number) => {
			const [x, z] = [lot.x0 - x1, lot.z0 - z1];
			const [dx, dz] = [x > 0 ? x : x0 - lot.x1, z > 0 ? z : z0 - lot.z1];
			if (dx >= reach || dz >= reach) return false;
			return Math.hypot(dx > 0 ? dx : 0, dz > 0 ? dz : 0) < reach;
		};
		const nigh = new Set(layout.buildings.flatMap((b, k) => (near(b.lot, by + clear) ? [k] : [])));
		// What stands about its doors, its porch among it: but in the world the house itself is one solid lump.
		const [mx, mz] = centroid(house.floors[0]!.outline);
		const holdsMiddle = (e: WorldBox) => e.building === id && offBox(e.box, mx, mz) === 0;
		const about = world.boxes.filter((e) => {
			if (!(e.layers & STANDS)) return false;
			// A building whole, for what is gone round is the whole of it.
			if (e.building !== undefined) return nigh.has(e.building);
			const { center: c, half } = e.box;
			const r = Math.hypot(half.x, half.z);
			return near({ x0: c.x, x1: c.x, z0: c.z, z1: c.z }, r + by + clear);
		});
		yield;
		const outside = about.flatMap((e) => {
			const { center: c, half } = e.box;
			if (holdsMiddle(e) || (e.placement && isPanel(e.placement.item))) return [];
			if (c.y + half.y < house.floors[0]!.y + INDOORS.step || c.y - half.y > 2.2) return [];
			const r = Math.hypot(half.x, half.z);
			return near({ x0: c.x, x1: c.x, z0: c.z, z1: c.z }, r + by) ? [e.box] : [];
		});
		const ground = openGround(layout, about, [], INDOORS.outside);
		yield;
		return yield* waysOf(id, house, furniture, outside, ground);
	};
	interface Made {
		readonly work: Slices<HouseWays>;
		/** Slices of it a tick, and done. */
		readonly pace: number;
		slices: number;
		ways?: HouseWays;
	}
	const made = new Map<string, Made>();
	const madeOf = (id: number, wrecked: boolean): Made => {
		const key = `${id}${wrecked}`;
		let it = made.get(key);
		if (!it) {
			const floors = inside(id).floors.map((f) => floorArea(f.outline));
			const { base, slices, again } = INDOORS.study;
			const share = made.has(`${id}${!wrecked}`) ? again : 1;
			const pace = Math.ceil(share * (base + slices * floors.reduce((a, b) => a + b, 0)));
			made.set(key, (it = { work: work(id, wrecked), pace, slices: 0 }));
		}
		return it;
	};
	const at = (p: Vec3, margin = 0) =>
		layout.buildings.findIndex(({ lot }, id) => {
			if (p.x < lot.x0 - margin || p.x > lot.x1 + margin) return false;
			if (p.z < lot.z0 - margin || p.z > lot.z1 + margin) return false;
			const { floors, doors } = inside(id);
			const top = floors.at(-1);
			if (!top || p.y > top.ceiling) return false;
			return (
				insideConvex(floors[0]!.outline, [p.x, p.z]) ||
				(!!margin && doors.some((d) => d.street && apart(middle(d), p) < margin))
			);
		});
	const found = (id: number) => (id < 0 ? undefined : id);
	return {
		at: (p) => found(at(p)),
		near: (p) => found(at(p)) ?? found(at(p, INDOORS.by)),
		house(id, wrecked) {
			const it = madeOf(id, wrecked);
			return (it.ways ??= whole(it.work));
		},
		study(id, wrecked, ticks) {
			const it = madeOf(id, wrecked);
			for (let n = 0; n < it.pace && !it.ways && it.slices < (ticks - 1) * it.pace; n++) {
				const { done, value } = it.work.next();
				it.slices++;
				if (done) it.ways = value;
			}
		},
		ponder(id, wrecked, share) {
			const it = madeOf(id, wrecked);
			for (let n = 0; n < it.pace * share && !it.ways; n++) {
				const { done, value } = it.work.next();
				it.slices++;
				if (done) it.ways = value;
			}
			return !!it.ways;
		}
	};
}

/** Whether an eye at `eye`, in the house, has a clear line to `to`, in it with it or out past its windows. */
export function seesFrom({ house, solids }: HouseWays, w: RoamWorld, eye: Vec3, to: Vec3): boolean {
	const [x, y, z] = [to.x - eye.x, to.y - eye.y, to.z - eye.z];
	const far = Math.hypot(x, y, z);
	if (far < 1e-6) return true;
	if (raycast(solids, eye, { x: x / far, y: y / far, z: z / far }, far) !== null) return false;
	const skip = (e: { readonly building?: number }) => e.building === house;
	return !ray(w.occluders, eye, overFloor(w.occluders, to), 'enemySight', { short: 0.5, skip });
}
