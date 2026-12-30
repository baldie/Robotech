/**
 * Where the run's supplies lie in Macross City (#443, core/meters/supplies):
 * UN Spacy hardware dropped at the roadside, spread over the whole city, new
 * spots every run. In the city's own chunk, with the layout it reads.
 * Engine-free and seeded.
 */
import { inMouth } from './tunnel';
import { seeded } from '../breach/random';
import type { Box } from '../collision/proxy';
import { rotateVector, type Quat, type Vec3 } from '../math';
import {
	SUPPLIES,
	SUPPLY_KINDS,
	type Supply,
	type SupplyKind,
	type SupplyTuning
} from '../meters/supplies';
import { point, spread } from './placement';
import type { CityLayout, Rect } from './layout';
import { localeOf } from '../world/locale';
import { onAnyWay, openRoad, pointAt, wayLength } from './ways';
import { groundAt, levelsOf } from './levels';
import { onLegs } from './reach';
import type { CeilingBreach } from '../arrival/arrival';
import { ceilingBreach } from '../arrival/ceiling';
import { landing } from '../arrival/wall';
import type { CassetteSites } from '../cassette/sites';

/** Something in the way of a spot: true if a thing `room` metres round (x, z) would hit it. */
export type Blocked = (x: number, z: number, room: number) => boolean;

/** The grid cell clearOf buckets footprints by (m). */
const CELL = 20;

/**
 * What stands at street level among `boxes` (cars, posts, pylons, walls), as
 * a `Blocked`: each box's footprint on plan, grown by the room asked.
 * Bucketed on a grid, so asking about every kerb spot in the city is quick.
 */
export function clearOf(boxes: readonly Box[], maxRoom = 4): Blocked {
	const grid = new Map<string, Rect[]>();
	const cell = (v: number) => Math.floor(v / CELL);
	for (const b of boxes) {
		const ex = extent(b, { x: 1, y: 0, z: 0 });
		const ey = extent(b, { x: 0, y: 1, z: 0 });
		const ez = extent(b, { x: 0, y: 0, z: 1 });
		// Only what reaches the street's first few metres: not a bridge deck overhead.
		if (b.center.y - ey > 3 || b.center.y + ey < 0.1) continue;
		const f: Rect = {
			x0: b.center.x - ex,
			x1: b.center.x + ex,
			z0: b.center.z - ez,
			z1: b.center.z + ez
		};
		for (let i = cell(f.x0 - maxRoom); i <= cell(f.x1 + maxRoom); i++)
			for (let j = cell(f.z0 - maxRoom); j <= cell(f.z1 + maxRoom); j++) {
				const key = `${i},${j}`;
				const list = grid.get(key);
				if (list) list.push(f);
				else grid.set(key, [f]);
			}
	}
	return (x, z, room) =>
		(grid.get(`${cell(x)},${cell(z)}`) ?? []).some(
			(f) => x > f.x0 - room && x < f.x1 + room && z > f.z0 - room && z < f.z1 + room
		);
}

/** A box's half extent along a world axis. */
function extent(b: Box, axis: Vec3): number {
	let sum = 0;
	for (const [local, half] of [
		[{ x: 1, y: 0, z: 0 }, b.half.x],
		[{ x: 0, y: 1, z: 0 }, b.half.y],
		[{ x: 0, y: 0, z: 1 }, b.half.z]
	] as const) {
		const w = rotateVector(b.orientation, local);
		sum += Math.abs(w.x * axis.x + w.y * axis.y + w.z * axis.z) * half;
	}
	return sum;
}

interface Spot {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

/** Every roadside spot along every kerb: in the parking lane, out of the junctions. */
function roadside(layout: CityLayout, t: SupplyTuning): Spot[] {
	const out: Spot[] = [];
	const levels = levelsOf(layout);
	const covered = (x: number, z: number) =>
		[...levels.ramps, ...levels.overpasses].some(
			(r) => x > r.x0 - 3 && x < r.x1 + 3 && z > r.z0 - 3 && z < r.z1 + 3
		) ||
		// Not by a tunnel's mouth (#671): its parapets and the trench.
		inMouth(layout.tunnel, x, z, 3);
	for (const s of layout.streets) {
		const crossing = layout.streets.filter((c) => c.axis !== s.axis);
		for (let along = s.from + t.step; along < s.to - t.step; along += t.step) {
			if (crossing.some((c) => Math.abs(along - c.at) < c.width / 2 + t.junction)) continue;
			for (const side of [-1, 1]) {
				const across = s.at + side * (s.width / 2 - t.kerb);
				const x = s.axis === 'x' ? along : across;
				const z = s.axis === 'x' ? across : along;
				if (covered(x, z)) continue;
				// Not out in the avenue's road where it crosses, nor in a superblock (#664).
				if (onAnyWay(layout, x, z, 2) || !openRoad(layout, x, z, 2)) continue;
				out.push({ x, z, yaw: s.axis === 'x' ? 0 : Math.PI / 2 });
			}
		}
	}
	// Short of the promenade at the end of the city's ground, where it has one.
	const { ground, esplanade } = localeOf(layout);
	const end = ground.x1 - esplanade;
	// The avenue's own kerbs (#664), and the hull's bent road's (#672), out of their crossings.
	for (const w of layout.ways ?? []) {
		const total = wayLength(w);
		for (let along = t.step; along < total - t.step; along += t.step) {
			if (w.crossings.some(([a, b]) => along > a - t.junction && along < b + t.junction)) continue;
			for (const side of [-1, 1]) {
				// A hull way's (#672) one kerb is the city's: the other is the hull's face.
				if (w.city && side !== w.city) continue;
				const p = pointAt(w, along, side * (w.width / 2 - t.kerb));
				if (covered(p.x, p.z) || p.x > end) continue;
				out.push({ x: p.x, z: p.z, yaw: p.yaw - Math.PI / 2 });
			}
		}
	}
	return out;
}

/**
 * Where fights are likely in Macross City (#439 rule 5), on plan: where the
 * waves come down into the streets from the way in (core/waves: under the
 * ceiling's hole, or out from the wall's doors, #594), and, with the
 * cassette on, before the stereo's shop, where the held Zentraedi stand
 * (cassette `holdPoint`), and the record store. Not the arrival's run: the
 * intruder starts out past a lock's reach (guide/entry, rule 3).
 */
export function likelyFights(
	layout: CityLayout,
	cassette: CassetteSites | null,
	breach: CeilingBreach = ceilingBreach(layout)
): { x: number; z: number }[] {
	const out = [landing(breach)];
	if (cassette)
		for (const shop of [...cassette.stereos, ...cassette.stores])
			out.push({ x: shop.at.x + shop.out.x * 20, z: shop.at.z + shop.out.z * 20 });
	return out;
}

/** Where a run's fights are likely, and its UN Spacy caches (#446 places them), on plan. */
export interface SupplyPlaces {
	/** Rule 5: each gets a supply within `SUPPLIES.nearFight`. */
	readonly fights?: readonly { readonly x: number; readonly z: number }[];
	/** Rule 5: a missile crate at the roadside within `SUPPLIES.atCache` of each. */
	readonly caches?: readonly { readonly x: number; readonly z: number }[];
}

/**
 * This run's supplies in `layout` (#439 rule 5): each kind's count, at the
 * roadside, clear of what `blocked` says is in the way, none within `spacing`
 * of another (`spread`: spread evenly), and one within `nearFight` of each of
 * `places.fights`. A missile crate goes by each of `places.caches` first;
 * the rest of the kinds are dealt out over the picks in a shuffled order,
 * taking turns, so each kind covers the city.
 *
 * Every spot is at a kerb, so never in an office (a missile crate least of
 * all), never up a dead end (rule 6: every street runs junction to junction),
 * and on the street, which every form walks (rule 7, city/reach).
 */
export function placeSupplies(
	layout: CityLayout,
	blocked: Blocked,
	seed: number,
	t: SupplyTuning = SUPPLIES,
	places: SupplyPlaces = {}
): Supply[] {
	const rnd = seeded(seed);
	const spots = roadside(layout, t)
		.filter((s) => !blocked(s.x, s.z, t.room))
		.filter((s) => onLegs(layout, s.x, s.z));
	const at = (s: Spot) => point(s.x, s.z);
	const total = SUPPLY_KINDS.reduce((n, k) => n + t.count[k], 0);
	// Rule 5: the caches' missile crates first, one by each, at most the missiles there are.
	const cached: Spot[] = [];
	for (const c of (places.caches ?? []).slice(0, t.count.missiles)) {
		const [pick] = spread(spots, at, rnd, {
			spacing: 0,
			max: 1,
			near: [{ area: point(c.x, c.z), within: t.atCache }],
			where: (s) =>
				Math.hypot(s.x - c.x, s.z - c.z) <= t.atCache &&
				cached.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= t.spacing / 2)
		});
		if (pick) cached.push(pick);
	}
	const picks = spread(spots, at, rnd, {
		spacing: t.spacing,
		max: total - cached.length,
		even: t.even,
		keepFrom: cached.map((c) => ({ area: at(c), distance: t.spacing })),
		near: (places.fights ?? []).map((f) => ({ area: point(f.x, f.z), within: t.nearFight }))
	});
	// The kinds dealt out taking turns, each turn's pick the free spot farthest
	// from its own kind's: so each kind covers the city, not only all of them.
	const want = { ...t.count, missiles: t.count.missiles - cached.length };
	const free = picks.slice();
	const mine: Record<SupplyKind, Spot[]> = {
		missiles: [...cached],
		dumbfire: []
	};
	const all: [Spot, SupplyKind][] = cached.map((s): [Spot, SupplyKind] => [s, 'missiles']);
	const order = SUPPLY_KINDS.slice();
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[order[i], order[j]] = [order[j]!, order[i]!];
	}
	while (free.length && order.some((k) => want[k] > 0))
		for (const k of order) {
			if (want[k] <= 0 || !free.length) continue;
			const far = (s: Spot) =>
				Math.min(Infinity, ...mine[k].map((o) => Math.hypot(o.x - s.x, o.z - s.z)));
			let best = Math.floor(rnd() * free.length);
			for (let i = 0; i < free.length; i++) if (far(free[i]!) > far(free[best]!)) best = i;
			const [spot] = free.splice(best, 1);
			mine[k].push(spot!);
			all.push([spot!, k]);
			want[k]--;
		}
	return all.map(([spot, kind], id) => ({
		id,
		kind,
		x: spot.x,
		y: groundAt(layout, spot.x, spot.z),
		z: spot.z,
		// A crate turned a little off the kerb line, as if dropped in a hurry.
		yaw: spot.yaw + (rnd() - 0.5) * 0.5
	}));
}

/**
 * `?supplies=lineup` (capture and debug only): one of each kind on the street
 * ahead of `spawn`, 50, 68 and 86 m off its nose and 6 to 8 m to its
 * left (toward the kerb), clear of the craft in the chase view, instead of a
 * run's spread. For a headless look at them.
 */
export function lineUp(
	layout: CityLayout,
	spawn: { readonly position: Vec3; readonly orientation: Quat }
): Supply[] {
	const ahead = rotateVector(spawn.orientation, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(ahead.x, ahead.z) || 1;
	const [fx, fz] = [ahead.x / flat, ahead.z / flat];
	const yaw = Math.atan2(fx, fz) - Math.PI / 2;
	return SUPPLY_KINDS.map((kind, id) => {
		const d = 50 + id * 18;
		const side = 6 + id;
		const x = spawn.position.x + fx * d - fz * side;
		const z = spawn.position.z + fz * d + fx * side;
		return { id, kind, x, y: groundAt(layout, x, z), z, yaw: yaw + id * 0.4 };
	});
}

/**
 * Where each run's supplies (and the spare's bay pick) come from (#443): a
 * fresh seed every run, so they move run to run while the city does not. With
 * `?cityseed=<n>` pinned (a screenshot, a bug report), the seeds are a
 * sequence drawn from that city seed instead: still new each run, but the same
 * sequence every visit, so a capture is the same frame each time (#619).
 */
// eslint-disable-next-line robotech/no-wall-clock -- draws a fresh run seed when the link names none: the seed itself, not a draw from it
export function supplySeeds(search: string, fresh: () => number = Math.random): () => number {
	const pinned = askedSupplyStart(search);
	if (pinned !== null) return supplyDraws(pinned);
	return () => Math.floor(fresh() * 2 ** 31);
}

/** A whole number in the link, up to 32 bits; null with none, or anything else there. */
function linkWhole(search: string, word: string): number | null {
	const value = new URLSearchParams(search).get(word)?.trim();
	return value && /^\d{1,10}$/.test(value) && Number(value) < 2 ** 32 ? Number(value) : null;
}

/**
 * Where the link says the supply seeds start, or null. `?supplyseed=<n>` (`sim`, debug, #3864)
 * plays a run again whose supplies were drawn afresh: a session says which (timings/replay).
 * Else from the pinned city seed.
 */
const askedSupplyStart = (search: string): number | null =>
	linkWhole(search, 'supplyseed') ?? pinnedSupplyStart(search);

/** The pinned city seed's supply sequence start (#619), or null with no `?cityseed=`. */
function pinnedSupplyStart(search: string): number | null {
	const value = new URLSearchParams(search).get('cityseed')?.trim();
	const n = value ? Number(value) : NaN;
	return Number.isInteger(n) ? (n ^ 0x5eed5) >>> 0 : null;
}

/**
 * Where a run's supply seeds start (#835 slice 5): one number, so the rules'
 * data carries it and a server draws the same seeds as the page. The link's, or from
 * the pinned city seed as `supplySeeds` (the same sequence); a fresh draw otherwise.
 */
// eslint-disable-next-line robotech/no-wall-clock -- draws a fresh run seed when the link names none: the seed itself, not a draw from it
export function supplySeedStart(search: string, fresh: () => number = Math.random): number {
	return askedSupplyStart(search) ?? Math.floor(fresh() * 2 ** 32) >>> 0;
}

/**
 * How far into the supply seeds the page's first run in a city starts (#3864): `?supplydraw=<n>`
 * (`sim`, debug), the draws the runs before the one replayed had taken. 0 with none.
 */
export function pickSupplyDraw(search: string): number {
	return linkWhole(search, 'supplydraw') ?? 0;
}

/** The supply seeds from `start` (#443): the spare's bay pick, each run's supplies, each raid. */
export function supplyDraws(start: number): () => number {
	const draw = seeded(start);
	return () => Math.floor(draw() * 2 ** 31);
}

/**
 * The supply seeds from `start` by their place in the sequence (#1980): the
 * `i`th is always the same, however many were asked for before, so a run
 * draws from its own place (`Run.draw`), never from a shared counter.
 */
export function supplyIndex(start: number): (i: number) => number {
	const next = supplyDraws(start);
	const seen: number[] = [];
	return (i) => {
		while (seen.length <= i) seen.push(next());
		return seen[i]!;
	};
}

/**
 * The start for the page's `visit`th city (#835 slice 5): the first is
 * `start` itself, so a pinned capture draws what it always has; a replay that
 * comes back in starts somewhere new, never the first visit's supplies again.
 */
export function supplyVisit(start: number, visit: number): number {
	return visit === 0 ? start >>> 0 : (start + Math.imul(visit, 0x9e3779b9)) >>> 0;
}

/** Whether `?supplies=lineup` asks for the capture line-up. */
export const wantsLineUp = (search: string): boolean =>
	new URLSearchParams(search).get('supplies')?.trim().toLowerCase() === 'lineup';
