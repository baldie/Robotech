// The passage from a depot's room down to its hangar's hall (#1773,
// core/city/spacyPassage), drawn: bare concrete, the depot room's kit.
//
// - Every volume of its air (the door's slot, the corridor, the well, the
//   exit) is drawn from inside: floor, walls and ceiling, each face cut where
//   another volume, the room's air or the hall's opens off it.
// - Its walls plated (#2421): panels a couple of metres square, each its own
//   shade of the concrete and outlined, a U.N. Spacy blue band at head height
//   on every level, as the hall's walls (render/city/spacyHangarView).
// - The well's flights as steps, its landings' slabs, the spine between its
//   lanes and the guard at the top landing's edge (#2421); its cable runs
//   (#2421) down the walls over the flights; a lamp every few metres and amber
//   beacons at the turns.
// - The door: a heavy leaf with a yellow hazard band, in its slot through the
//   room's wall, sliding along the wall as this player's record opens it
//   (core/spacy/passage). Another player's door is never open on this screen.
//
// Underground, where the sun never reaches: none of it casts (the views mark
// it `interior-only`, the lamps `vfx`). Taste: materials, a guess not yet seen
// by David.
import type { Volume } from '../../core/city/bunker';
import { BUNKER, roomAir } from '../../core/city/bunker';
import type { CityLayout } from '../../core/city/layout';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { PASSAGE, type SpacyPassage } from '../../core/city/spacyPassage';
import { treadOf, type Flight } from '../../core/world/flight';
import { SHAFT_LOOK } from './liftShaftView';
import { rgb } from './geometry';
import { geometry, SUPPLY_LOOK, type Geometry } from './supplyView';

type P = [number, number, number];
type RGB = readonly [number, number, number];

/** The look (taste: materials, a guess not yet seen by David). */
export const PASSAGE_LOOK = {
	concrete: SHAFT_LOOK.concrete,
	concreteDark: SHAFT_LOOK.concreteDark,
	floor: rgb('#6f716c'),
	step: rgb('#8a8c86'),
	nosing: SHAFT_LOOK.hazard,
	hazard: SHAFT_LOOK.hazard,
	hazardDark: rgb('#2c2b28'),
	leaf: rgb('#8d928e'),
	leafDark: rgb('#5d625f'),
	lamp: rgb('#fff3cf'),
	beacon: rgb('#ffa21f'),
	/** The band round every level's walls (#2421), the hall's blue. */
	levelBand: SUPPLY_LOOK.blue,
	/** The cable runs and their clamps (#2421). */
	cable: rgb('#22252a'),
	clamp: rgb('#5d625f'),
	/** A wall panel's width and height (#2421), and its shades of the wall's colour. */
	panel: [2, 1.5] as const,
	shades: [0.88, 0.95, 1, 1.06] as const,
	/** The band over each level's floor, foot and head (#2421). */
	bandAt: [1.9, 2.2] as const,
	/** A cable bundle's half thickness, a clamp's half size across and along it, and the clamps' spacing. */
	cableHalf: 0.06,
	clampHalf: [0.09, 0.03] as const,
	clampEvery: 1.5,
	/** The skirting band along each wall's foot. */
	skirt: 0.25,
	/** A lamp's half size, a beacon's. */
	lampHalf: [0.45, 0.05, 0.12] as const,
	beaconHalf: 0.1,
	/** The leaf's thickness, and its hazard band's foot and height over the floor. */
	leafDepth: 0.16,
	band: [1.0, 0.35] as const
} as const;

type Rect2 = readonly [number, number, number, number];

/** `a` less `b`, each [a0, a1, b0, b1] on a face's two axes. */
function minus(a: Rect2, b: Rect2): Rect2[] {
	const i0 = Math.max(a[0], b[0]),
		i1 = Math.min(a[1], b[1]),
		j0 = Math.max(a[2], b[2]),
		j1 = Math.min(a[3], b[3]);
	if (i1 - i0 <= 1e-6 || j1 - j0 <= 1e-6) return [a];
	const out: Rect2[] = [];
	if (j0 - a[2] > 1e-6) out.push([a[0], a[1], a[2], j0]);
	if (a[3] - j1 > 1e-6) out.push([a[0], a[1], j1, a[3]]);
	if (i0 - a[0] > 1e-6) out.push([a[0], i0, j0, j1]);
	if (a[1] - i1 > 1e-6) out.push([i1, a[1], j0, j1]);
	return out;
}

type Axis = 0 | 1 | 2;
const lo = (v: Volume, k: Axis) => (k === 0 ? v.x0 : k === 1 ? v.y0 : v.z0);
const hi = (v: Volume, k: Axis) => (k === 0 ? v.x1 : k === 1 ? v.y1 : v.z1);

/** A quad facing `dir` (a unit along an axis), from four corners in any order round. */
function facing(g: ReturnType<typeof geometry>, c: P[], dir: P, colour: RGB) {
	const [a, b, d] = [c[0]!, c[1]!, c[2]!];
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
	const n = [
		u[1]! * v[2]! - u[2]! * v[1]!,
		u[2]! * v[0]! - u[0]! * v[2]!,
		u[0]! * v[1]! - u[1]! * v[0]!
	];
	const same = n[0]! * dir[0] + n[1]! * dir[1] + n[2]! * dir[2] > 0;
	const q = same ? c : [c[3]!, c[2]!, c[1]!, c[0]!];
	g.quad(q[0]!, q[1]!, q[2]!, q[3]!, colour);
}

/**
 * The faces of `vols` seen from inside, each cut where any of `open` (the
 * passage's other volumes, the room's air, the hall's) lies past it. `colour`
 * picks a face's colour by its axis, side and height band.
 */
function insideFaces(
	g: ReturnType<typeof geometry>,
	vols: readonly Volume[],
	open: readonly Volume[],
	colour: (axis: Axis, up: boolean) => RGB,
	skirt: (axis: Axis) => RGB | null,
	bands: readonly (readonly [number, number])[] = []
) {
	const E = 1e-4;
	const L = PASSAGE_LOOK;
	for (const v of vols)
		for (const k of [0, 1, 2] as Axis[])
			for (const side of [0, 1] as const) {
				const plane = side ? hi(v, k) : lo(v, k);
				// The face's two other axes, in order.
				const [a, b] = ([0, 1, 2] as Axis[]).filter((j) => j !== k) as [Axis, Axis];
				let pieces: Rect2[] = [[lo(v, a), hi(v, a), lo(v, b), hi(v, b)]];
				for (const w of open) {
					if (w === v) continue;
					// Past the face: spans across its plane outward.
					const past = side
						? hi(w, k) > plane + E && lo(w, k) <= plane + E
						: lo(w, k) < plane - E && hi(w, k) >= plane - E;
					if (!past) continue;
					const cut: Rect2 = [lo(w, a), hi(w, a), lo(w, b), hi(w, b)];
					pieces = pieces.flatMap((r) => minus(r, cut));
				}
				const dir: P = [0, 0, 0];
				dir[k] = side ? -1 : 1;
				const corner = (i: number, j: number): P => {
					const p: P = [0, 0, 0];
					p[k] = plane;
					p[a] = i;
					p[b] = j;
					return p;
				};
				for (const r of pieces) {
					const base = colour(k, side === 0);
					if (k === 1) {
						facing(
							g,
							[corner(r[0], r[2]), corner(r[1], r[2]), corner(r[1], r[3]), corner(r[0], r[3])],
							dir,
							base
						);
						continue;
					}
					// A wall (#2421): plated, in panels on a world grid so they line up
					// across pieces, a dark skirting band along its foot and the blue band.
					const yFirst = a === 1;
					const [h0, h1] = yFirst ? [r[2], r[3]] : [r[0], r[1]];
					const [y0, y1] = yFirst ? [r[0], r[1]] : [r[2], r[3]];
					const band = skirt(k);
					const foot = band && y0 <= v.y0 + E ? v.y0 + L.skirt : null;
					const hs = cuts(h0, h1, L.panel[0], []);
					const extra = bands.flatMap((b) => [b[0], b[1]]);
					if (foot !== null) extra.push(foot);
					const ys = cuts(y0, y1, L.panel[1], extra);
					for (let i = 0; i + 1 < hs.length; i++)
						for (let j = 0; j + 1 < ys.length; j++) {
							const ha = hs[i]!,
								hb = hs[i + 1]!,
								ya = ys[j]!,
								yb = ys[j + 1]!;
							const ym = (ya + yb) / 2;
							const c =
								foot !== null && band && ym < foot
									? band
									: bands.some((b) => ym > b[0] && ym < b[1])
										? L.levelBand
										: shade(base, panelShade(k, (ha + hb) / 2, ym));
							const at = (hh: number, yy: number) => (yFirst ? corner(yy, hh) : corner(hh, yy));
							facing(g, [at(ha, ya), at(hb, ya), at(hb, yb), at(ha, yb)], dir, c);
						}
				}
			}
}

/**
 * `lo` to `hi` cut at every multiple of `step` and at each of `extra` between
 * them, sorted, no piece thinner than 5 cm.
 */
function cuts(lo: number, hi: number, step: number, extra: readonly number[]): number[] {
	const inner: number[] = [...extra];
	for (let x = Math.ceil(lo / step) * step; x < hi; x += step) inner.push(x);
	const out = [lo];
	for (const x of inner.sort((p, q) => p - q))
		if (x > out[out.length - 1]! + 0.05 && x < hi - 0.05) out.push(x);
	out.push(hi);
	return out;
}

/** A panel's shade (#2421): fixed by its place on the grid, so it looks the same every time. */
function panelShade(axis: Axis, h: number, y: number): number {
	const S = PASSAGE_LOOK.shades;
	const i = Math.floor(h / PASSAGE_LOOK.panel[0]),
		j = Math.floor(y / PASSAGE_LOOK.panel[1]);
	let n = (i * 73856093) ^ (j * 19349663) ^ (axis * 83492791);
	n = Math.imul(n ^ (n >>> 13), 0x5bd1e995);
	n ^= n >>> 15;
	return S[Math.abs(n) % S.length]!;
}

const shade = (c: RGB, f: number): RGB => [
	Math.min(1, c[0] * f),
	Math.min(1, c[1] * f),
	Math.min(1, c[2] * f)
];

/**
 * A straight bar from `a` to `b` (#2421: a cable's length), square in section,
 * `half` across: its four sides and its two ends.
 */
function bar(g: ReturnType<typeof geometry>, a: P, b: P, half: number, colour: RGB) {
	const d: P = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const len = Math.hypot(d[0], d[1], d[2]);
	if (len < 1e-6) return;
	const t: P = [d[0] / len, d[1] / len, d[2] / len];
	// Across: level and square to it (along x for an upright bar); then the third.
	const flat = Math.hypot(t[0], t[2]);
	const s: P = flat < 1e-3 ? [1, 0, 0] : [-t[2] / flat, 0, t[0] / flat];
	const n: P = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
	const at = (p: P, i: number, j: number): P => [
		p[0] + (s[0] * i + n[0] * j) * half,
		p[1] + (s[1] * i + n[1] * j) * half,
		p[2] + (s[2] * i + n[2] * j) * half
	];
	const ring: [number, number][] = [
		[1, 1],
		[-1, 1],
		[-1, -1],
		[1, -1]
	];
	for (let k = 0; k < 4; k++) {
		const [i0, j0] = ring[k]!,
			[i1, j1] = ring[(k + 1) % 4]!;
		const out: P = [
			s[0] * (i0 + i1) + n[0] * (j0 + j1),
			s[1] * (i0 + i1) + n[1] * (j0 + j1),
			s[2] * (i0 + i1) + n[2] * (j0 + j1)
		];
		facing(g, [at(a, i0, j0), at(b, i0, j0), at(b, i1, j1), at(a, i1, j1)], out, colour);
	}
	facing(
		g,
		ring.map(([i, j]) => at(a, i, j)),
		[-t[0], -t[1], -t[2]],
		colour
	);
	facing(
		g,
		ring.map(([i, j]) => at(b, i, j)),
		t,
		colour
	);
}

/** The passage's cable runs (#2421): a bundle along each, clamped every metre and a half. */
export function cablesModel(p: SpacyPassage, g: ReturnType<typeof geometry> = geometry()) {
	const L = PASSAGE_LOOK;
	for (const run of p.cables)
		for (let i = 0; i + 1 < run.length; i++) {
			const a = run[i]!,
				b = run[i + 1]!;
			const A: P = [a.x, a.y, a.z],
				B: P = [b.x, b.y, b.z];
			bar(g, A, B, L.cableHalf, L.cable);
			const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
			const n = Math.floor(len / L.clampEvery);
			for (let k = 1; k <= n; k++) {
				const f = (k * L.clampEvery - L.clampEvery / 2) / len;
				const h = L.clampHalf[1] / len;
				const lerp = (q: number): P => [
					a.x + (b.x - a.x) * q,
					a.y + (b.y - a.y) * q,
					a.z + (b.z - a.z) * q
				];
				bar(g, lerp(f - h), lerp(f + h), L.clampHalf[0], L.clamp);
			}
		}
	return g;
}

const boxOf = (g: ReturnType<typeof geometry>, v: Volume, colour: RGB) =>
	g.box(
		[(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, (v.z0 + v.z1) / 2],
		[(v.x1 - v.x0) / 2, (v.y1 - v.y0) / 2, (v.z1 - v.z0) / 2],
		colour
	);

/** The room's air and the hall's, as volumes the passage opens into. */
function openings(layout: CityLayout, h: SpacyHangar): Volume[] {
	const b = layout.buildings[h.building]?.bunker;
	const out: Volume[] = [{ ...h.hall, y0: h.floor, y1: h.ceiling }];
	if (b) out.push({ ...roomAir(b), y0: b.deep, y1: b.ground });
	return out;
}

/** The nosing's depth into the tread and its thickness (m), at the front of each step. */
const NOSING = [0.06, 0.025] as const;

/**
 * A flight's steps as blocks, each a nosing at its front and the rest of its
 * tread: the i-th riser stands at `from` plus i treads (world/flight), so
 * step i runs from there to the next riser, and the last riser climbs onto
 * the landing itself. No step lies over the landing at either end, so no step
 * top shares a plane with a landing's (#2025's review: they fought).
 */
export function stepBlocks(f: Flight): { c: P; h: P; nosing: boolean }[] {
	const run = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
	const dir = [(f.to[0] - f.from[0]) / run, (f.to[1] - f.from[1]) / run] as const;
	const tread = treadOf(f);
	const rise = (f.y1 - f.y0) / f.steps;
	const depth = rise + (f.slab ?? PASSAGE.slab);
	const alongX = Math.abs(dir[0]) > 0.5;
	const out: { c: P; h: P; nosing: boolean }[] = [];
	const block = (m0: number, m1: number, y0: number, y1: number, nosing: boolean) => {
		const m = (m0 + m1) / 2,
			half = (m1 - m0) / 2,
			hy = (y1 - y0) / 2;
		const h: P = alongX ? [half, hy, f.width / 2] : [f.width / 2, hy, half];
		out.push({ c: [f.from[0] + dir[0] * m, y0 + hy, f.from[1] + dir[1] * m], h, nosing });
	};
	// Each step: its body under a thin top course, and that course a yellow
	// nosing at the front and grey tread behind it, side by side, never stacked.
	for (let i = 0; i < f.steps - 1; i++) {
		const m0 = i * tread,
			m1 = (i + 1) * tread;
		const top = f.y0 + (i + 1) * rise;
		block(m0, m1, top - depth, top - NOSING[1], false);
		block(m0, m0 + NOSING[0], top - NOSING[1], top, true);
		block(m0 + NOSING[0], m1, top - NOSING[1], top, false);
	}
	return out;
}

/**
 * `v` stopped at the hall's wall where it runs into the hall (the exit's air
 * reaches 5 cm in, so a pilot walks across): drawn to there, its floor never
 * lies on the hall's. Only a volume that meets the hall's air in height too:
 * the corridor at the room's floor can lie over the hall on plan, 27 m above
 * it, and stays whole (#2025's review of f2eb1b8: it was cut to nothing).
 */
function outOfHall(v: Volume, h: SpacyHangar): Volume {
	const r = h.hall;
	const E = 1e-6;
	if (!(v.y0 < h.ceiling - E && v.y1 > h.floor + E)) return v;
	if (!(v.x0 < r.x1 - E && v.x1 > r.x0 + E && v.z0 < r.z1 - E && v.z1 > r.z0 + E)) return v;
	const o = { ...v };
	if (v.x0 > r.x0 && v.x1 > r.x1) o.x0 = r.x1;
	else if (v.x1 < r.x1 && v.x0 < r.x0) o.x1 = r.x0;
	else if (v.z0 > r.z0 && v.z1 > r.z1) o.z0 = r.z1;
	else if (v.z1 < r.z1 && v.z0 < r.z0) o.z1 = r.z0;
	return o;
}

/** The passage's still geometry: its plated concrete from inside, steps, landings, spine, guard, cables. */
export function passageModel(layout: CityLayout, h: SpacyHangar, p: SpacyPassage): Geometry {
	const L = PASSAGE_LOOK;
	const g = geometry();
	const vols = [p.slot, ...p.air.map((v) => outOfHall(v, h))];
	insideFaces(
		g,
		vols,
		[...vols, ...openings(layout, h)],
		(k, up) => (k === 1 ? (up ? L.floor : L.concreteDark) : k === 0 ? L.concrete : L.concreteDark),
		() => L.hazardDark,
		// The blue band at head height over each level's floor: the room's, the turn's, the hall's.
		[p.top, (p.top + p.bottom) / 2, p.bottom].map(
			(y) => [y + L.bandAt[0], y + L.bandAt[1]] as const
		)
	);
	// The landings' slabs (the bottom's is the floor), the spine, the guard (#2421).
	for (const l of p.landings) boxOf(g, l, L.concrete);
	boxOf(g, p.spine, L.concreteDark);
	boxOf(g, p.guard, L.concreteDark);
	// The cable runs down the walls (#2421).
	cablesModel(p, g);
	// The steps: each a block from under its tread to its top, its front a yellow nosing.
	for (const f of p.flights)
		for (const b of stepBlocks(f)) g.box(b.c, b.h, b.nosing ? L.nosing : L.step);
	return g;
}

/** The passage's lamps and beacons: lit, light rather than a solid. */
export function passageLampsModel(p: SpacyPassage): Geometry {
	const L = PASSAGE_LOOK;
	const g = geometry();
	for (const q of p.lamps)
		g.box([q.x, q.y, q.z], [L.lampHalf[0] / 2, L.lampHalf[1], L.lampHalf[0] / 2], L.lamp);
	for (const q of p.beacons)
		g.box([q.x, q.y, q.z], [L.beaconHalf, L.beaconHalf * 1.4, L.beaconHalf], L.beacon);
	return g;
}

/**
 * The door's leaf, shut, about its slot's middle (its foot at y 0): a grey
 * slab with a yellow and black hazard band across it, and a darker frame.
 */
export function passageDoorModel(p: SpacyPassage): Geometry {
	const L = PASSAGE_LOOK;
	const g = geometry();
	const d = p.door;
	const along = [d.b[0] - d.a[0], d.b[1] - d.a[1]];
	const w = Math.hypot(along[0]!, along[1]!);
	const alongX = Math.abs(along[0]!) > Math.abs(along[1]!);
	const H = d.y1 - d.y0;
	const t = L.leafDepth / 2;
	const piece = (u0: number, u1: number, y0: number, y1: number, colour: RGB, out = 0) => {
		const cu = (u0 + u1) / 2,
			hu = (u1 - u0) / 2;
		g.box(
			alongX ? [cu, (y0 + y1) / 2, 0] : [0, (y0 + y1) / 2, cu],
			alongX ? [hu, (y1 - y0) / 2, t + out] : [t + out, (y1 - y0) / 2, hu],
			colour
		);
	};
	piece(-w / 2, w / 2, 0, H, L.leaf);
	// The hazard band: stripes, alternating, standing just proud of the leaf.
	const n = 8;
	for (let i = 0; i < n; i++)
		piece(
			-w / 2 + (i * w) / n,
			-w / 2 + ((i + 1) * w) / n,
			L.band[0],
			L.band[0] + L.band[1],
			i % 2 ? L.hazardDark : L.hazard,
			0.01
		);
	// A darker kick plate and a handle bar.
	piece(-w / 2, w / 2, 0, 0.3, L.leafDark, 0.005);
	piece(w / 2 - 0.5, w / 2 - 0.2, 1.0 + 0.1, 1.0 + 0.2, L.leafDark, 0.04);
	return g;
}

/** Where the leaf stands at `open` (0 shut, 1 open): slid along the wall past its far side. */
export function passageDoorAt(p: SpacyPassage, open: number): P {
	const d = p.door;
	const along = [d.b[0] - d.a[0], d.b[1] - d.a[1]];
	const w = Math.hypot(along[0]!, along[1]!);
	const k = Math.min(1, Math.max(0, open)) * (w - 0.1);
	return [d.at.x + (along[0]! / w) * k, d.y0, d.at.z + (along[1]! / w) * k];
}

/**
 * Whether an eye at `eye` may see the passage: from the bunker's entrance,
 * stairs or room (under the blockhouse roof, `ground + BUNKER.houseHeight`)
 * and near it on plan. Above the blockhouse roof the street and roof cover it;
 * on the entrance stairs and landing the pilot's eye is above street level (#2109).
 */
export function passageShown(
	p: SpacyPassage,
	ground: number,
	eye: { x: number; y: number; z: number }
): boolean {
	if (eye.y > ground + BUNKER.houseHeight) return false;
	const reach = 30;
	return [p.slot, ...p.air].some(
		(v) =>
			eye.x > v.x0 - reach && eye.x < v.x1 + reach && eye.z > v.z0 - reach && eye.z < v.z1 + reach
	);
}
