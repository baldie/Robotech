// The city's dressing is solid (#1012): the shared checks. solids.test.ts runs
// them on a small seeded sample of cities in ci:fast, solids.sweep.test.ts on
// many more, in `npm test`, `npm run ci` and CI's `ci` job (#472).
//
// For every kind of dressing and ground the pilot can see, in each city: the
// volume render draws for it (written out here from render/city/build.ts and
// the kits' baked sizes, not read from core/city/solids), sampled as points
// deeper in than the pilot's radius, must each lie inside a box the pilot
// meets. A kind that is walk-through on purpose must say so in its row.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { rotateVector, type Quat } from '../math';
import { PILOT } from '../onfoot/pilot';
import { cityWorld, footBoxes, groundBoxes, postsOf } from '../world/city';
import { entries } from '../world/world';
import { LAYER } from '../world/layers';
import { dressCity, MODELLED_KINDS, type Placement } from './dressing';
import { groundSlabs, isFlat, MEDIAN_STEP, type GroundSlab } from './ground';
import { itemSize } from './kits';
import type { CityLayout, Prop, PropKind } from './layout';
import { macrossCity } from './levels';
import { BEACON_POST, ROOF_DIMS } from './roofs';
import { kitSolidity, PLANTER, PROP_SOLIDS, THING_SOLIDS } from './solids';

/** How deep in a point must be before the pilot's body could not reach it from outside. */
const DEEP = PILOT.radius;

type P3 = readonly [number, number, number];

const conjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** Whether a point is inside a box (its own frame), by a hair's tolerance. */
function inside(b: Box, [x, y, z]: P3): boolean {
	const l = rotateVector(conjugate(b.orientation), {
		x: x - b.center.x,
		y: y - b.center.y,
		z: z - b.center.z
	});
	const e = 1e-6;
	return (
		Math.abs(l.x) <= b.half.x + e && Math.abs(l.y) <= b.half.y + e && Math.abs(l.z) <= b.half.z + e
	);
}

/** A flat grid index of boxes on plan, for the point checks. */
function index(boxes: readonly Box[]) {
	const CELL = 8;
	const grid = new Map<string, Box[]>();
	for (const b of boxes) {
		const r = Math.hypot(b.half.x, b.half.z);
		// The hold's slabs: never what a point here is inside.
		if (r > 2000) continue;
		for (let i = Math.floor((b.center.x - r) / CELL); i <= Math.floor((b.center.x + r) / CELL); i++)
			for (
				let k = Math.floor((b.center.z - r) / CELL);
				k <= Math.floor((b.center.z + r) / CELL);
				k++
			) {
				const key = `${i},${k}`;
				const list = grid.get(key);
				if (list) list.push(b);
				else grid.set(key, [b]);
			}
	}
	return (p: P3) =>
		(grid.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[2] / CELL)}`) ?? []).some((b) =>
			inside(b, p)
		);
}

/** Points through an upright box (local half sizes, turned by yaw), `deep` in from its sides, from y0 to y1. */
function boxPoints(
	x: number,
	z: number,
	yaw: number,
	hx: number,
	hz: number,
	y0: number,
	y1: number,
	deep = DEEP
): P3[] {
	const ix = Math.max(0, hx - Math.min(deep, hx * 0.4));
	const iz = Math.max(0, hz - Math.min(deep, hz * 0.4));
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	const out: P3[] = [];
	for (const u of [-1, -0.5, 0, 0.5, 1])
		for (const v of [-1, -0.5, 0, 0.5, 1])
			for (const t of [0.05, 0.5, 0.95]) {
				const lx = u * ix,
					lz = v * iz;
				out.push([x + lx * c + lz * s, y0 + t * (y1 - y0), z - lx * s + lz * c]);
			}
	return out;
}

/** Points through a ball (radius r on plan, ry up and down, centre cy), within 0.85 of its size, none under `floor`. */
function ballPoints(x: number, z: number, cy: number, r: number, ry: number, floor: number): P3[] {
	const out: P3[] = [];
	for (const s of [-0.8, -0.5, -0.2, 0, 0.2, 0.4, 0.6, 0.8]) {
		const y = cy + s * ry;
		if (y < floor) continue;
		const rho = Math.sqrt(Math.max(0, 0.85 * 0.85 - s * s));
		for (let a = 0; a < 8; a++) {
			const t = (a / 8) * Math.PI * 2;
			for (const f of [0, 0.5, 1])
				out.push([x + Math.cos(t) * rho * f * r, y, z + Math.sin(t) * rho * f * r]);
		}
	}
	return out;
}

/** Points through an upright cylinder, `DEEP` in from its side. */
function cylinderPoints(x: number, z: number, r: number, y0: number, y1: number): P3[] {
	const out: P3[] = [];
	const rr = Math.max(0, r - DEEP);
	for (let a = 0; a < 12; a++) {
		const t = (a / 12) * Math.PI * 2;
		for (const f of [0, 0.5, 1])
			for (const v of [0.05, 0.5, 0.95])
				out.push([x + Math.cos(t) * rr * f, y0 + v * (y1 - y0), z + Math.sin(t) * rr * f]);
	}
	return out;
}

/**
 * What render draws for a layout prop the pilot should not walk into, as
 * points (render/city/build.ts prop, post). Exhaustive: a new kind says what
 * it looks like, or why it has nothing to check (drawn by the kits, or built
 * by the roof exit).
 */
const DRAWN: { readonly [K in PropKind]: ((p: Prop) => P3[]) | 'kit' | 'roof exit' } = {
	lamp: 'kit',
	crate: 'kit',
	canister: 'kit',
	tree: 'kit',
	car: 'kit',
	sedan: 'kit',
	van: 'kit',
	bench: 'kit',
	signal: 'kit',
	planter: (p) => boxPoints(p.x, p.z, p.yaw, 3 * p.size, 3 * p.size, p.y, p.y + 1 * p.size),
	...(Object.fromEntries(
		(Object.keys(ROOF_DIMS) as (keyof typeof ROOF_DIMS)[]).map((k) => [
			k,
			(p: Prop) => {
				const d = ROOF_DIMS[k];
				// Masts and aerials: their pole; the crossbar is overhead.
				const thin = k === 'mast' || k === 'aerial';
				return boxPoints(
					p.x,
					p.z,
					Math.abs(Math.sin(p.yaw)) > 0.5 ? Math.PI / 2 : 0,
					thin ? 0.2 : d.hx * p.size,
					thin ? 0.2 : d.hz * p.size,
					p.y,
					p.y + p.height
				);
			}
		])
	) as Record<keyof typeof ROOF_DIMS, (p: Prop) => P3[]>),
	shrub: (p) => ballPoints(p.x, p.z, p.y + 1.2 * p.size, 1.6 * p.size, 1.3 * p.size, p.y),
	dome: (p) => [
		...cylinderPoints(p.x, p.z, 1.04 * p.size, p.y, p.y + 1.5),
		...ballPoints(p.x, p.z, p.y + 1.5, p.size, 0.75 * p.size, p.y + 1.5)
	],
	skylight: (p) => {
		const s = p.size / 2;
		const out = boxPoints(p.x, p.z, p.yaw, s, s, p.y, p.y + 0.6);
		// The pyramid, within 0.85 of its width at each height, up to where it is a fifth as wide.
		for (const t of [0.05, 0.3, 0.5, 0.7]) {
			const h = 0.85 * s * (1 - t);
			const y = p.y + 0.6 + t * (p.height - 0.6);
			out.push(...boxPoints(p.x, p.z, p.yaw, h, h, y, y, 0));
		}
		return out;
	},
	headhouse: 'roof exit',
	rail: 'roof exit',
	beacon: (p) => (p.color === 1 ? boxPoints(p.x, p.z, 0, 0.15, 0.15, p.y, p.y + BEACON_POST) : [])
};

/** What a kit item looks like, as points: its baked box, but for what stands open (a shelter, a bandstand, a rotunda). */
function kitPoints(p: Placement): P3[] {
	const [w, h, d] = itemSize(p.item).map((v) => v * p.scale) as [number, number, number];
	if (p.item === 'street/shelter') {
		// Its back wall and its roof: the front is open, and the bench under the roof is air to walk into.
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		const back = -d / 2 + 0.1;
		return [
			...boxPoints(p.x - back * -s, p.z + back * c, p.yaw, w / 2, 0.05, p.y, p.y + h, 0),
			...boxPoints(p.x, p.z, p.yaw, w / 2, d / 2, p.y + h - 0.1, p.y + h - 0.05)
		];
	}
	// The open ones (#4222), measured from their baked models: openShelters.test.ts walks them.
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	/** A piece about (x, z) of its own frame, points on its middle lines: thinner than the pilot. */
	const piece = (x: number, z: number, hx: number, hz: number, y0: number, y1: number) =>
		boxPoints(p.x + x * c + z * s, p.z - x * s + z * c, p.yaw, hx, hz, p.y + y0, p.y + y1, 0.02);
	const ring = (r: number, k: number) => {
		const a = (k * Math.PI) / 4;
		return [Math.sin(a) * r, Math.cos(a) * r] as const;
	};
	const eight = [0, 1, 2, 3, 4, 5, 6, 7];
	if (p.item === 'megaprops/shelter')
		// Its back at +z, its two ends, its bench and its roof.
		return [
			...piece(-0.29, 0.65, 1.3, 0.02, 0.15, 2.38),
			...piece(-1.64, 0.03, 0.02, 0.58, 0.35, 2.38),
			...piece(1.06, 0.03, 0.02, 0.58, 0.35, 2.38),
			...piece(-0.29, 0.31, 1, 0.16, 0.45, 0.5),
			...piece(-0.29, 0, 1.45, 0.8, 2.42, 2.52)
		];
	if (p.item === 'rcprops/bandstand')
		// Its floor, its eight posts and its roof's eaves.
		return [
			...cylinderPoints(p.x, p.z, 4.95, p.y, p.y + 0.9),
			...eight.flatMap((k) => piece(...ring(5, k), 0.08, 0.08, 0.9, 4.2)),
			...cylinderPoints(p.x, p.z, 5.3, p.y + 4.2, p.y + 4.4)
		];
	if (p.item === 'rcprops/rotunda')
		// Its two steps, its eight columns and the ring they hold up.
		return [
			...cylinderPoints(p.x, p.z, 5.1, p.y, p.y + 0.25),
			...cylinderPoints(p.x, p.z, 4.6, p.y + 0.25, p.y + 0.5),
			...eight.flatMap((k) => piece(...ring(4.2, k), 0.12, 0.12, 0.5, 4.6)),
			...cylinderPoints(p.x, p.z, 4.6, p.y + 4.6, p.y + 5.2)
		];
	return boxPoints(p.x, p.z, p.yaw, w / 2, d / 2, p.y, p.y + h);
}

/** Points through a raised-ground slab, `deep` in from its edges (a median's rim is its step), under its top. */
function slabPoints(g: GroundSlab): P3[] {
	// A median's rim is its hidden step (#592); a cut slab stands as strips under foot, a
	// strip's width off along a slanted edge at most (ground.ts slabBoxes): a kerb's sliver.
	// Level with the road (#2840): the road holds the pilot there.
	if (isFlat(g)) return [];
	const deep = (g.kind === 'median' ? MEDIAN_STEP.width : 0) + (g.poly ? 2 : 0) + DEEP;
	const out: P3[] = [];
	const ys = [g.y0 + 0.02, (g.y0 + g.y1) / 2, g.y1 - 0.02];
	if (g.turned) {
		const t = g.turned;
		for (const y of ys)
			out.push(...boxPoints(t.x, t.z, t.yaw, t.hx, t.hz, y, y, deep).filter((_, i) => i % 3 === 0));
		return out;
	}
	const inPoly = (x: number, z: number) => {
		if (!g.poly) return true;
		// Convex: `deep` inside every edge, whichever way round it winds.
		const n = g.poly.length;
		let sign = 0;
		for (let i = 0; i < n; i++) {
			const a = g.poly[i]!,
				b = g.poly[(i + 1) % n]!;
			const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
			if (l < 1e-9) continue;
			const d = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l;
			if (Math.abs(d) < deep) return false;
			if (sign === 0) sign = Math.sign(d);
			else if (Math.sign(d) !== sign) return false;
		}
		return true;
	};
	for (const u of [0.02, 0.25, 0.5, 0.75, 0.98])
		for (const v of [0.02, 0.25, 0.5, 0.75, 0.98]) {
			const x = g.x0 + deep + u * Math.max(0, g.x1 - g.x0 - 2 * deep);
			const z = g.z0 + deep + v * Math.max(0, g.z1 - g.z0 - 2 * deep);
			if (g.x1 - g.x0 < 2 * deep || g.z1 - g.z0 < 2 * deep || !inPoly(x, z)) continue;
			for (const y of ys) out.push([x, y, z]);
		}
	return out;
}

/** Every kind of raised ground (#592): a new kind does not compile until it is listed, and checked above. */
const SLAB_KINDS: { readonly [K in GroundSlab['kind']]: true } = {
	paving: true,
	park: true,
	median: true
};

/** The city, its placements and its world, as render/city/biome builds them. */
const cities = new Map<number, ReturnType<typeof buildCity>>();
function buildCity(seed: number) {
	const layout: CityLayout = macrossCity(seed);
	const placements = dressCity(layout, { lowPower: false });
	const world = cityWorld(layout, { placements });
	return { layout, placements, world };
}
export function dressedCity(seed: number) {
	let c = cities.get(seed);
	if (!c) cities.set(seed, (c = buildCity(seed)));
	return c;
}

/** Registers the checks for one city. */
export function solidsSample(seed: number) {
	const get = () => dressedCity(seed);

	it(`city ${seed}: every layout prop kind's drawn volume is solid to the pilot, or says why not`, () => {
		const { layout, world } = get();
		const foot = index(footBoxes(world));
		const seen = new Set<PropKind>();
		for (const p of layout.props) {
			seen.add(p.kind);
			const rule = PROP_SOLIDS[p.kind];
			const drawn = DRAWN[p.kind];
			if (rule.by === 'own' || rule.by === 'open') {
				expect(rule.why.length, p.kind).toBeGreaterThan(10);
				if (drawn === 'kit') expect(MODELLED_KINDS.has(p.kind), p.kind).toBe(true);
				continue;
			}
			expect(typeof drawn, `${p.kind} has a drawn volume to check`).toBe('function');
			if (typeof drawn !== 'function') continue;
			// Street props are in the world's box set; roof props in the roof exit's, from the same shape.
			const solid = rule.by === 'street' ? foot : index(rule.shape(p));
			for (const q of drawn(p))
				expect(
					solid(q),
					`${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)}: ${q.map((v) => v.toFixed(2))}`
				).toBe(true);
		}
		// The planters (#1012) are on every city's street.
		expect(seen.has('planter')).toBe(true);
	});

	it(`city ${seed}: every kit item placed is solid to the pilot: a car, a post or trunk, or its furniture's volume`, () => {
		const { placements, world } = get();
		const foot = index(footBoxes(world));
		const posts = new Set(postsOf(world).values());
		const cars = entries(world, LAYER.CAR).map((e) => e.placement!);
		const near = (a: Placement, b: Placement) =>
			a.item === b.item && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6;
		for (const p of placements) {
			const kind = kitSolidity(p.item);
			if (kind === 'car')
				expect(
					cars.some((c) => near(c, p)),
					`${p.item} has a car box`
				).toBe(true);
			else if (kind === 'post') expect(posts.has(p), `${p.item} has a post box`).toBe(true);
			else
				for (const q of kitPoints(p))
					expect(
						foot(q),
						`${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}: ${q.map((v) => v.toFixed(2))}`
					).toBe(true);
		}
	});

	it(`city ${seed}: every raised-ground slab is ground the pilot stands on, never sinks in`, () => {
		const { layout, world } = get();
		const ground = index(groundBoxes(world));
		const kinds = new Set<GroundSlab['kind']>();
		for (const g of groundSlabs(layout)) {
			kinds.add(g.kind);
			for (const q of slabPoints(g))
				expect(ground(q), `${g.kind} at ${g.at.join(',')}: ${q.map((v) => v.toFixed(2))}`).toBe(
					true
				);
		}
		for (const k of kinds) expect(SLAB_KINDS[k], k).toBe(true);
		expect(kinds.has('paving')).toBe(true);
	});
}

/** Every evacuation thing kind says why it is walk-through (THING_SOLIDS is exhaustive by type). */
export function thingRows() {
	for (const [kind, rule] of Object.entries(THING_SOLIDS)) {
		expect(rule.by, kind).toBe('open');
		if (rule.by === 'open') expect(rule.why.length, kind).toBeGreaterThan(10);
	}
}

export { PLANTER };
