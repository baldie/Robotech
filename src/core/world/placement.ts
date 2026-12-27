import { box, localTop, pastChamfer, type Box } from '../collision/proxy';
import { rotateVector, type Vec3 } from '../math';
import type { WorldBounds } from './bounds';

/**
 * One placement validator (#971 S6, #967 §3B). Every fix to a placed thing
 * so far closed one instance: the shutter over the glass (#950), the roof
 * spilling past its ceiling (#628), the pane short of its frame (#933), the
 * disc through the fist (#955). Each placer kept its own idea of "clear" or
 * none at all, so the next placer started from nothing.
 *
 * Now a placer hands over what it placed (`Placed`, a box each, in the world
 * it stands in: a `PlaceSite`) and names the rules it keeps; these rules are
 * written once, here:
 *
 *   grounded       its base meets the surface under it: not floating, not sunk;
 *   hung           its top meets the ceiling over it, all over (a vault too);
 *   attached       every one of its fixing points (a board's back corners)
 *                  is on its host: nothing hangs past the wall's end or top;
 *   noOverlap      it goes into none of the site's solids but its host, nor
 *                  into another of the site's things when the site keeps them `apart`;
 *   insideOpening  it lies inside its opening (a door's leaves, a window's pane);
 *   insideVolume   it is inside the site's bounds (the hold, a floor);
 *   gripped        it is held: its box reaches its grip point (a fist).
 *
 * The registry of placers (./placers) runs every one over a seeded sample of
 * cities in ci:fast and over every seed in the sweep (#472). Engine-free.
 */
export type PlaceRule =
	'grounded' | 'hung' | 'attached' | 'noOverlap' | 'insideOpening' | 'insideVolume' | 'gripped';

/** Every rule, for a test that loops them. */
export const PLACE_RULES: readonly PlaceRule[] = [
	'grounded',
	'hung',
	'attached',
	'noOverlap',
	'insideOpening',
	'insideVolume',
	'gripped'
];

/** One placed thing. */
export interface Placed {
	/** What and where, for a failure's message: "sign 12 (building 40)". */
	readonly what: string;
	/** Its own box: what it fills. */
	readonly box: Box;
	readonly rules: readonly PlaceRule[];
	/** insideOpening: the opening's box; the thing must lie inside it. */
	readonly opening?: Box;
	/** gripped: the point it is held by. */
	readonly grip?: Vec3;
	/** grounded, hung, attached: its own contact tolerance where PLACE_TOLERANCE's is not its rule (m). */
	readonly contact?: number;
	/** noOverlap: boxes it may touch: what it hangs on or stands in. attached: what it is fixed to. */
	readonly host?: readonly Box[];
	/** attached: the points that must be on the host (within `contact` of a host box). */
	readonly attach?: readonly Vec3[];
}

/** Where a group of placed things is checked: the world they stand in. */
export interface PlaceSite {
	/** "city 3", "city 3 building 40 floor 2": prefixed to each failure. */
	readonly name: string;
	readonly items: readonly Placed[];
	/** insideVolume: where things may be. */
	readonly bounds?: WorldBounds;
	/** grounded: what a thing may stand on, their tops; the bounds' floor besides. */
	readonly ground?: readonly Box[];
	/** hung: the ceiling's underside over (x, z). The bounds' ceiling when absent. */
	readonly ceilingAt?: (x: number, z: number) => number;
	/** noOverlap: what nothing may go into. */
	readonly solid?: readonly Box[];
	/** noOverlap: the site's own things may not go into each other either. */
	readonly apart?: boolean;
	/** grounded: the site's own things are ground for each other too (a crate on a crate). */
	readonly stack?: boolean;
}

/**
 * The tolerances, metres. `contact`: how far a base may float over (or sink
 * into) its surface, a top hang under (or into) its ceiling, a held thing
 * stand off its grip. `overlap`: how deep two boxes may meet before it counts
 * (touching faces, a plinth sunk a hair). `opening`: how far a thing may
 * stand past its opening's edges (a leaf's few centimetres proud of the facade).
 */
export const PLACE_TOLERANCE = { contact: 0.05, overlap: 0.02, opening: 0.06 } as const;

export interface Violation {
	readonly site: string;
	readonly what: string;
	readonly rule: PlaceRule;
	/** Metres by which it fails. */
	readonly by: number;
	readonly note?: string;
}

/** A box turned about +y only, by `yaw` (0 = +z): the placers' common case. */
export function yawBox(center: Vec3, half: Vec3, yaw = 0): Box {
	return box(center, half, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
}

/** A box on plan from its base `y0` up `h`, its footprint (w along its x, d along its z) about (x, z), turned `yaw`. */
export function standingBox(
	x: number,
	y0: number,
	z: number,
	w: number,
	h: number,
	d: number,
	yaw = 0
): Box {
	return yawBox({ x, y: y0 + h / 2, z }, { x: w / 2, y: h / 2, z: d / 2 }, yaw);
}

function axesOf(b: Box): [Vec3, Vec3, Vec3] {
	const q = b.orientation;
	return [
		rotateVector(q, { x: 1, y: 0, z: 0 }),
		rotateVector(q, { x: 0, y: 1, z: 0 }),
		rotateVector(q, { x: 0, y: 0, z: 1 })
	];
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
	x: a.y * b.z - a.z * b.y,
	y: a.z * b.x - a.x * b.z,
	z: a.x * b.y - a.y * b.x
});

/** A box's reach along unit `n`. */
function radius(b: Box, ax: readonly Vec3[], n: Vec3): number {
	return (
		b.half.x * Math.abs(dot(ax[0]!, n)) +
		b.half.y * Math.abs(dot(ax[1]!, n)) +
		b.half.z * Math.abs(dot(ax[2]!, n))
	);
}

/**
 * How deep two boxes go into each other, metres: the least overlap over the
 * separating axes (each box's three, and their nine crossings). 0 or less:
 * they are apart (or only touch). Slanted tops are ignored: the whole box.
 */
export function overlapDepth(a: Box, b: Box): number {
	const d = { x: b.center.x - a.center.x, y: b.center.y - a.center.y, z: b.center.z - a.center.z };
	// Farther apart than their corners reach: apart, without the axes.
	const gap =
		Math.hypot(d.x, d.y, d.z) -
		Math.hypot(a.half.x, a.half.y, a.half.z) -
		Math.hypot(b.half.x, b.half.y, b.half.z);
	if (gap > 0) return -gap;
	const aa = axesOf(a),
		ba = axesOf(b);
	let least = Infinity;
	const test = (n: Vec3) => {
		const l = Math.hypot(n.x, n.y, n.z);
		if (l < 1e-6) return;
		const u = { x: n.x / l, y: n.y / l, z: n.z / l };
		const over = radius(a, aa, u) + radius(b, ba, u) - Math.abs(dot(d, u));
		if (over < least) least = over;
	};
	for (const n of aa) test(n);
	for (const n of ba) test(n);
	for (const p of aa) for (const q of ba) test(cross(p, q));
	return least;
}

/** How far a box's corners reach from its centre. */
const span = (b: Box) => Math.sqrt(b.half.x * b.half.x + b.half.y * b.half.y + b.half.z * b.half.z);

/**
 * Do two boxes go more than `by` (0 or more) metres into each other: `overlapDepth(a, b) > by`,
 * with boxes well apart told by their distance alone (#3113: a city's alleys ask it of
 * every piece laid so far).
 */
export function overlapsBy(a: Box, b: Box, by: number): boolean {
	const dx = b.center.x - a.center.x,
		dy = b.center.y - a.center.y,
		dz = b.center.z - a.center.z;
	// A hair wide, so rounding never calls apart what overlapDepth would not.
	const r = span(a) + span(b) + 1e-6;
	if (dx * dx + dy * dy + dz * dz > r * r) return false;
	return overlapDepth(a, b) > by;
}

/** The box's eight corners. */
export function corners(b: Box): Vec3[] {
	const out: Vec3[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const r = rotateVector(b.orientation, {
					x: sx * b.half.x,
					y: sy * b.half.y,
					z: sz * b.half.z
				});
				out.push({ x: b.center.x + r.x, y: b.center.y + r.y, z: b.center.z + r.z });
			}
	return out;
}

/** The box's lowest and highest y. */
export function yRange(b: Box): [number, number] {
	const ys = corners(b).map((c) => c.y);
	return [Math.min(...ys), Math.max(...ys)];
}

/** A box list bucketed on plan (CELL m squares), built once per list: the rules ask it for what is near. */
const CELL = 16;
const grids = new WeakMap<readonly Box[], Map<number, Box[]>>();
const key = (i: number, k: number) => i * 100003 + k;

function gridOf(boxes: readonly Box[]): Map<number, Box[]> {
	let g = grids.get(boxes);
	if (g) return g;
	g = new Map();
	for (const b of boxes) {
		const r = planReach(b);
		const i0 = Math.floor((b.center.x - r.x) / CELL),
			i1 = Math.floor((b.center.x + r.x) / CELL),
			k0 = Math.floor((b.center.z - r.z) / CELL),
			k1 = Math.floor((b.center.z + r.z) / CELL);
		// A slab the size of the hold goes in every cell it covers: few of those, and cheap.
		for (let i = i0; i <= i1; i++)
			for (let k = k0; k <= k1; k++) {
				const list = g.get(key(i, k));
				if (list) list.push(b);
				else g.set(key(i, k), [b]);
			}
	}
	grids.set(boxes, g);
	return g;
}

/** A box's reach on plan from its centre, along x and z. */
function planReach(b: Box): { x: number; z: number } {
	const [ax, ay, az] = axesOf(b);
	return {
		x: b.half.x * Math.abs(ax.x) + b.half.y * Math.abs(ay.x) + b.half.z * Math.abs(az.x),
		z: b.half.x * Math.abs(ax.z) + b.half.y * Math.abs(ay.z) + b.half.z * Math.abs(az.z)
	};
}

/** The boxes of `boxes` whose plan may meet the square (x ± rx, z ± rz): each once. */
export function near(boxes: readonly Box[], x: number, z: number, rx = 0, rz = rx): Box[] {
	if (boxes.length < 32) return boxes as Box[];
	const g = gridOf(boxes);
	const out = new Set<Box>();
	for (let i = Math.floor((x - rx) / CELL); i <= Math.floor((x + rx) / CELL); i++)
		for (let k = Math.floor((z - rz) / CELL); k <= Math.floor((z + rz) / CELL); k++)
			for (const b of g.get(key(i, k)) ?? []) out.add(b);
	return [...out];
}

/** `p` in the box's own frame. */
function local(b: Box, p: Vec3): Vec3 {
	const q = b.orientation;
	return rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
	);
}

/** The top of `b` over (x, z) in the world, its slant included; null off its plan and past its angled corners. Upright boxes only. */
export function topOver(b: Box, x: number, z: number): number | null {
	const l = local(b, { x, y: b.center.y, z });
	if (Math.abs(l.x) > b.half.x + 1e-6 || Math.abs(l.z) > b.half.z + 1e-6) return null;
	// Past an angled corner (#3353) there is only air.
	if (pastChamfer(b, l.x, l.z, 1e-6)) return null;
	return b.center.y + localTop(b, l.x, l.z);
}

/**
 * The surface under (x, z) for a base at `y`: the highest top among `ground`
 * at or below y + reach, or the floor. -Infinity when there is none.
 */
export function surfaceUnder(
	site: PlaceSite,
	x: number,
	z: number,
	y: number,
	reach: number,
	also: readonly Box[] = [],
	self?: Box
): number {
	let best = site.bounds ? site.bounds.floorAt(x, z) : -Infinity;
	if (best > y + reach) best = -Infinity;
	for (const g of near(site.ground ?? [], x, z)) {
		const t = topOver(g, x, z);
		if (t !== null && t <= y + reach && t > best) best = t;
	}
	for (const g of near(also, x, z)) {
		if (g === self) continue;
		const t = topOver(g, x, z);
		if (t !== null && t <= y + reach && t > best) best = t;
	}
	return best;
}

/** Whether every corner of `a` lies within `b` grown by `grow`. */
export function within(a: Box, b: Box, grow: number): number {
	let worst = 0;
	for (const c of corners(a)) {
		const l = local(b, c);
		worst = Math.max(
			worst,
			Math.abs(l.x) - b.half.x - grow,
			Math.abs(l.y) - b.half.y - grow,
			Math.abs(l.z) - b.half.z - grow
		);
	}
	return worst;
}

/** The distance from `p` to box `b` (0 inside it). */
export function distanceTo(b: Box, p: Vec3): number {
	const l = local(b, p);
	return Math.hypot(
		Math.max(Math.abs(l.x) - b.half.x, 0),
		Math.max(Math.abs(l.y) - b.half.y, 0),
		Math.max(Math.abs(l.z) - b.half.z, 0)
	);
}

const siteBoxes = new WeakMap<PlaceSite, Box[]>();
const siteIndex = new WeakMap<PlaceSite, Map<Box, number>>();
function boxesOf(site: PlaceSite): Box[] {
	let b = siteBoxes.get(site);
	if (!b) siteBoxes.set(site, (b = site.items.map((p) => p.box)));
	return b;
}
function indexOf(site: PlaceSite): Map<Box, number> {
	let m = siteIndex.get(site);
	if (!m) siteIndex.set(site, (m = new Map(site.items.map((p, i) => [p.box, i]))));
	return m;
}

/** Every way the site's things break their rules. */
export function checkSite(site: PlaceSite): Violation[] {
	const T = PLACE_TOLERANCE;
	const out: Violation[] = [];
	const fail = (p: Placed, rule: PlaceRule, by: number, note?: string) =>
		out.push({ site: site.name, what: p.what, rule, by, ...(note ? { note } : {}) });
	const solid = site.solid ?? [];
	site.items.forEach((p, i) => {
		const [y0, y1] = yRange(p.box);
		const { x, z } = p.box.center;
		const contact = p.contact ?? T.contact;
		for (const rule of p.rules) {
			switch (rule) {
				case 'grounded': {
					const others = site.stack ? boxesOf(site) : [];
					// The ground over its base, under its top: it is sunk in it. (Not a
					// neighbour on the stack: a tree's crown over the next one is no ground.)
					const buried = surfaceUnder(site, x, z, y1, 0);
					if (buried - y0 > contact) {
						fail(p, rule, buried - y0, 'sunk');
						break;
					}
					const under = surfaceUnder(site, x, z, y0, contact, others, p.box);
					if (under === -Infinity) {
						const lower = surfaceUnder(site, x, z, y0, 0, others, p.box);
						fail(p, rule, lower === -Infinity ? Infinity : y0 - lower, 'floats');
						break;
					}
					if (y0 - under > contact) fail(p, rule, y0 - under, 'floats');
					else if (under - y0 > contact) fail(p, rule, under - y0, 'sunk');
					break;
				}
				case 'hung': {
					const ceil = site.ceilingAt ?? site.bounds?.ceilingAt;
					if (!ceil) break;
					// Its top at its middle meets the ceiling; no corner of it goes up into it.
					const mid = ceil(x, z);
					if (mid - y1 > contact) fail(p, rule, mid - y1, 'hangs short of the ceiling');
					for (const c of corners(p.box)) {
						const into = c.y - ceil(c.x, c.z);
						if (into > contact) {
							fail(p, rule, into, 'into the ceiling');
							break;
						}
					}
					break;
				}
				case 'attached': {
					const host = p.host ?? [];
					let worst = 0;
					for (const a of p.attach ?? []) {
						const d = Math.min(Infinity, ...host.map((h) => distanceTo(h, a)));
						if (d > worst) worst = d;
					}
					if (!host.length || !(p.attach ?? []).length) fail(p, rule, Infinity, 'no host given');
					else if (worst > contact) fail(p, rule, worst, 'off its host');
					break;
				}
				case 'noOverlap': {
					const host = p.host ?? [];
					let worst = 0;
					const r = planReach(p.box);
					for (const s of near(solid, x, z, r.x, r.z)) {
						if (host.includes(s)) continue;
						const d = overlapDepth(p.box, s);
						if (d > worst) worst = d;
					}
					if (worst > T.overlap) fail(p, rule, worst, 'into a solid');
					if (site.apart)
						for (const b of near(boxesOf(site), x, z, r.x, r.z)) {
							const j = indexOf(site).get(b)!;
							if (j <= i) continue;
							const q = site.items[j]!;
							if (!q.rules.includes('noOverlap')) continue;
							const d = overlapDepth(p.box, q.box);
							if (d > T.overlap) fail(p, rule, d, `into ${q.what}`);
						}
					break;
				}
				case 'insideOpening': {
					if (!p.opening) {
						fail(p, rule, Infinity, 'no opening given');
						break;
					}
					const past = within(p.box, p.opening, T.opening);
					if (past > 0) fail(p, rule, past, 'past its opening');
					break;
				}
				case 'insideVolume': {
					const b = site.bounds;
					if (!b) break;
					const lo = corners(p.box);
					const out = lo.filter((c) => !b.inside(c, -T.contact)).length;
					if (out) fail(p, rule, out, 'corners outside the volume');
					break;
				}
				case 'gripped': {
					if (!p.grip) {
						fail(p, rule, Infinity, 'no grip given');
						break;
					}
					const d = distanceTo(p.box, p.grip);
					if (d > T.contact) fail(p, rule, d, 'out of the hand');
					break;
				}
			}
		}
	});
	return out;
}

/** A violation as one line. */
export function describe(v: Violation): string {
	const by = Number.isFinite(v.by) ? `${v.by.toFixed(2)} m` : '';
	return `${v.site}: ${v.what} breaks ${v.rule}${v.note ? ` (${v.note})` : ''} ${by}`.trim();
}
