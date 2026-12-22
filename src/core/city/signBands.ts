/**
 * Shop signs off the windows (#1386). David, 2026-12-14, on a MARKET fascia
 * across the first-floor windows over a ground-floor shop: "when possible move
 * the building signage up or down so that it is not sitting in front of a
 * window."
 *
 * Every shopfront sign board (core/city/layout `shopSigns`: the English fascia
 * over a shop, RECORDS and RADIO on the cassette shops, the White Dragon's) was
 * hung at one seeded height, 4.6 to 5.4 m, whatever the wall above the shop
 * had: on most facades that is the first floor's glass. Here each one takes its
 * height from the same glass table the facade is drawn from (core/city/facade
 * through relief `panesOf`), on every wall in line with its own:
 *  1. a sign already clear of every pane stays where it is;
 *  2. else it goes in the band of wall between the shopfront's head and the
 *     first floor's sills, if it fits there;
 *  3. else in the nearest clear band within `reach` of the street that it fits;
 *  4. else, shrunk (its width with its height, so its lettering keeps its
 *     shape) into the clear band that takes it largest, no smaller than
 *     `minScale`;
 *  5. else it stays where it was (David: "when possible").
 * A band keeps clear of the old awnings and of doors up a storey too, and stays
 * under the wall's real top. The kit shopfronts' own fascias (core/city/relief)
 * were already cut to stand between their glass and the glass over it.
 *
 * Deterministic: no draw at all, the layout alone decides, so no other stream
 * moves. `sim`: the signs keep the AC units off them (core/city/acUnits
 * keepOuts), and those can be shot.
 */
import { cassetteSites, rememberSites } from '../cassette/sites';
import { corniceBottom } from './cornice';
import type { CityLayout, Sign } from './layout';
import { openingSides, storeyOpenings } from './openings';
import { panesOf } from './relief';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** The tuning, one place. Silhouettes guesses, not yet seen by David (Taste.md). */
export const SIGN_BAND = {
	/**
	 * A board keeps this far off a pane's head or sill (m): over the relief's heads and sills
	 * (0.2, 0.12), and most of the painted frame ring round every pane (render/city/shader
	 * FRAME, 0.4): a hand's width of frame may go under a board, never glass.
	 */
	margin: 0.3,
	/** ...and a pane this close past its end (m) still counts as in its way. */
	side: 0.05,
	/** Never lower than this over its street (m): the shopfront glass's head (facade SHOP, 3.3), and the margin. */
	floor: 3.6,
	/** Never higher than this over its street at its top (m): within reach of the shopfront. */
	reach: 10,
	/** A board shrinks no smaller than this share of its size, or it keeps its place. */
	minScale: 0.6,
	/** Over an awning's top (m), where they share a stretch of wall. */
	awningGap: 0.1,
	/** A wall in line with the sign's: its plane this close (m), and facing the same way. */
	plane: 0.05
} as const;

/** How far a board stands out of its wall (render/city/build SIGN_DEPTH). */
const BOARD_DEPTH = 0.4;

/** A stretch of wall: along it from the sign's centre (m), and up (world y). */
export interface WallRect {
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
}

/** What stands on a sign's wall, in the sign's own frame: along from its centre, up in world y. */
export interface SignWall {
	/** Every pane on any wall in line with the sign's. */
	readonly panes: readonly WallRect[];
	/** The awnings and doors up a storey in front of that wall. */
	readonly blocks: readonly WallRect[];
	/**
	 * The street the building stands on (world y), and the wall's top over the
	 * sign: the underside of the lowest roof cornice in line with the board, where
	 * one is (#1733).
	 */
	readonly ground: number;
	readonly top: number;
}

type XZ = readonly [number, number];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
/** A sign's outward normal on plan: yaw 0 faces +z. */
const outOf = (s: Pick<Sign, 'yaw'>): XZ => [Math.sin(s.yaw), Math.cos(s.yaw)];

interface PlanBox {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}
interface Obstacle extends PlanBox {
	readonly y0: number;
	readonly y1: number;
}

/** What a board may not be lowered or raised into: the old awnings and the doors up a storey. */
function obstaclesOf(layout: CityLayout): Obstacle[] {
	const out: Obstacle[] = [];
	for (const a of layout.awnings) {
		const c = Math.cos(a.yaw),
			s = Math.sin(a.yaw);
		const hx = Math.abs(c) * (a.width / 2) + Math.abs(s) * a.depth;
		const hz = Math.abs(s) * (a.width / 2) + Math.abs(c) * a.depth;
		// The placers' awning box (world/placers): its valance and a half metre under it.
		out.push({
			x0: a.x - hx,
			x1: a.x + hx,
			z0: a.z - hz,
			z1: a.z + hz,
			y0: a.y - a.drop - 0.5,
			y1: a.y + SIGN_BAND.awningGap
		});
	}
	for (const o of storeyOpenings(layout)) {
		const [a, b] = openingSides(o);
		out.push({
			x0: Math.min(a[0], b[0]) - 0.5,
			x1: Math.max(a[0], b[0]) + 0.5,
			z0: Math.min(a[1], b[1]) - 0.5,
			z1: Math.max(a[1], b[1]) + 0.5,
			y0: o.y0 - 0.5,
			y1: o.y1 + 0.5
		});
	}
	return out;
}

/** The board's footprint on plan, `w` wide, standing out of its wall. */
function planOf(s: Sign, w: number): PlanBox {
	const out = outOf(s);
	const along: XZ = [Math.cos(s.yaw), -Math.sin(s.yaw)];
	const xs: number[] = [],
		zs: number[] = [];
	for (const k of [-w / 2, w / 2])
		for (const o of [0, BOARD_DEPTH]) {
			xs.push(s.x + along[0] * k + out[0] * o);
			zs.push(s.z + along[1] * k + out[1] * o);
		}
	return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

const planMeets = (a: PlanBox, b: PlanBox) =>
	a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/**
 * The wall a shopfront sign hangs on, in its own frame, or null where it hangs
 * on no flat wall of its building (a round one, or none in line).
 */
export function signWall(
	layout: CityLayout,
	s: Sign,
	obstacles: readonly Obstacle[] = obstaclesOf(layout)
): SignWall | null {
	if (s.roof || s.building === undefined || s.building < 0) return null;
	const b = layout.buildings[s.building];
	if (!b) return null;
	const n = outOf(s);
	const ground = Math.min(...b.parts.map((q) => q.y0));
	const panes: WallRect[] = [];
	// The walls in line with the sign's that hold its middle, part by part.
	const holds: { y0: number; top: number }[] = [];
	// The lowest cornice's underside along the board (#1733): it stands 0.55 m out, past the board.
	let ceiling = Infinity;
	b.parts.forEach((p, part) => {
		if (p.shape === 'cylinder') return;
		const lobby = part === 0 && hasTallLobby(b);
		for (const f of facetsOf(p, () => false) as Facet[]) {
			if (dot(f.out, n) < 0.999) continue;
			if (Math.abs(dot([s.x - f.a[0], s.z - f.a[1]], f.out)) > SIGN_BAND.plane) continue;
			const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
			if (length < 1e-6) continue;
			const dir: XZ = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
			// The sign's centre along this wall (a board is centred, so which way along does not matter).
			const c = dot([s.x - f.a[0], s.z - f.a[1]], dir);
			for (const r of panesOf(p, f, ground, lobby))
				panes.push({ s0: r.u0 - c, s1: r.u1 - c, y0: r.y0, y1: r.y1 });
			const under = corniceBottom(p);
			const runs = Math.min(length, c + s.width / 2) - Math.max(0, c - s.width / 2);
			if (under !== null && runs > 0.02) ceiling = Math.min(ceiling, under);
			// A chamfered part's sign runs past its flat face (it always has): the face holds its middle.
			if (c < -1e-3 || c > length + 1e-3) continue;
			const at = (k: number) => {
				const q = Math.min(Math.max(k, 0), length);
				return wallTopAt(p, f.a[0] + dir[0] * q, f.a[1] + dir[1] * q);
			};
			holds.push({ y0: p.y0, top: Math.min(at(c - s.width / 2), at(c + s.width / 2)) });
		}
	});
	if (!holds.length) return null;
	// The wall's top over the sign: up through the parts whose walls stand one on the next.
	holds.sort((a, c) => a.y0 - c.y0);
	if (holds[0]!.y0 > ground + 1e-3) return null;
	let top = holds[0]!.top;
	for (const h of holds.slice(1)) if (h.y0 <= top + 1e-3) top = Math.max(top, h.top);
	top = Math.min(top, ceiling);
	const plan = planOf(s, s.width);
	const blocks: WallRect[] = [];
	for (const o of obstacles)
		if (planMeets(plan, o)) blocks.push({ s0: -s.width / 2, s1: s.width / 2, y0: o.y0, y1: o.y1 });
	return { panes, blocks, ground, top };
}

/** Whether a board `w` wide, from `y0` to `y1`, stands in front of any pane of its wall. */
export function overPane(panes: readonly WallRect[], w: number, y0: number, y1: number): boolean {
	const e = 0.02;
	return panes.some((r) => -w / 2 < r.s1 - e && w / 2 > r.s0 + e && y0 < r.y1 - e && y1 > r.y0 + e);
}

/**
 * The clear bands of a sign's wall for a board `w` wide, lowest first: the
 * stretches of height from the shopfront's head to `reach` (and the wall's
 * top) with no pane, awning or door in them.
 */
export function clearBands(wall: SignWall, w: number): [number, number][] {
	const lo = wall.ground + SIGN_BAND.floor;
	const hi = Math.min(wall.top, wall.ground + SIGN_BAND.reach);
	if (hi <= lo) return [];
	const cut: [number, number][] = [];
	for (const r of wall.panes)
		if (-w / 2 < r.s1 + SIGN_BAND.side && w / 2 > r.s0 - SIGN_BAND.side)
			cut.push([r.y0 - SIGN_BAND.margin, r.y1 + SIGN_BAND.margin]);
	for (const r of wall.blocks) cut.push([r.y0, r.y1]);
	cut.sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	let at = lo;
	for (const [a, b] of cut) {
		if (b <= at) continue;
		if (a > at) out.push([at, Math.min(a, hi)]);
		at = Math.max(at, b);
		if (at >= hi) break;
	}
	if (at < hi) out.push([at, hi]);
	return out.filter(([a, b]) => b - a > 1e-6);
}

/** Why a sign stands where it does: for the tests and the PR's account. */
export type SignMove = 'clear' | 'band' | 'nearest' | 'shrunk' | 'kept' | 'lowered' | 'none';

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** One shopfront sign moved off its wall's windows, where it can be, and why. */
export function placeSign(
	layout: CityLayout,
	s: Sign,
	obstacles: readonly Obstacle[] = obstaclesOf(layout)
): { sign: Sign; move: SignMove } {
	const wall = signWall(layout, s, obstacles);
	if (!wall) return { sign: s, move: 'none' };
	const under = s.y + s.height <= wall.top + 1e-9;
	if (under && !overPane(wall.panes, s.width, s.y, s.y + s.height))
		return { sign: s, move: 'clear' };
	const bands = clearBands(wall, s.width);
	const fits = bands.filter(([a, b]) => b - a >= s.height);
	const at = ([a, b]: [number, number], h: number) => clamp(s.y, a, b - h);
	// The lowest clear band: over the shopfront, under the first floor's sills.
	const first = bands[0];
	if (first && first[1] - first[0] >= s.height)
		return { sign: { ...s, y: at(first, s.height) }, move: 'band' };
	if (fits.length) {
		let best = fits[0]!;
		for (const f of fits)
			if (Math.abs(at(f, s.height) - s.y) < Math.abs(at(best, s.height) - s.y) - 1e-9) best = f;
		return { sign: { ...s, y: at(best, s.height) }, move: 'nearest' };
	}
	// None takes it whole: the band that takes it largest, shrunk about its centre along the wall.
	let best: [number, number] | null = null;
	for (const f of bands) if (!best || f[1] - f[0] > best[1] - best[0] + 1e-9) best = f;
	if (best) {
		const scale = (best[1] - best[0]) / s.height;
		if (scale >= SIGN_BAND.minScale) {
			const height = s.height * scale;
			return {
				sign: { ...s, y: at(best, height), width: s.width * scale, height },
				move: 'shrunk'
			};
		}
	}
	if (under) return { sign: s, move: 'kept' };
	// No clear band takes it, and it reaches up into the cornice (#1733): brought down under it,
	// shrunk if it must be to stay over the shopfront. A board over glass beats one buried in the slab.
	const lo = wall.ground + SIGN_BAND.floor;
	if (wall.top - s.height >= lo) return { sign: { ...s, y: wall.top - s.height }, move: 'lowered' };
	const scale = (wall.top - lo) / s.height;
	if (scale <= 0) return { sign: s, move: 'kept' };
	return {
		sign: { ...s, y: lo, width: s.width * scale, height: s.height * scale },
		move: 'lowered'
	};
}

/** `layout` with every shopfront sign off its wall's windows where it can be (#1386). */
export function withSignBands(layout: CityLayout): CityLayout {
	const obstacles = obstaclesOf(layout);
	let changed = false;
	const signs = layout.signs.map((s) => {
		const { sign } = placeSign(layout, s, obstacles);
		if (sign !== s) changed = true;
		return sign;
	});
	if (!changed) return layout;
	const sites = cassetteSites(layout);
	const out = { ...layout, signs };
	// The same two shops: moving a sign up its wall must not move the pick.
	if (sites) rememberSites(out, sites);
	return out;
}
