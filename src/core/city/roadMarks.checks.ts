// The road's own surfaces (#1046), shared by two test files (#472):
// roadMarks.test.ts holds a few seeds in ci:fast, roadMarks.sweep.test.ts
// every seed of its list in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { groundSlabs, groundTop, KERB, roadSurfaceOf, type GroundSlab } from './ground';
import { withOldRoads, type CityLayout } from './layout';
import { groundAt, macrossCity } from './levels';
import {
	markCorners,
	ROAD,
	streetCharacter,
	type RoadMark,
	type RoadMarkKind,
	type StreetCharacter
} from './roadMarks';

/** Every kind a mark can be: each must turn up across a sample. */
export const MARK_KINDS: readonly RoadMarkKind[] = [
	'zebra',
	'stop',
	'word',
	'strip',
	'grate',
	'manhole'
];
const CHARACTERS: readonly StreetCharacter[] = ['downtown', 'shotengai', 'plain'];

/** The cities a seed makes: the standard one, the straight-walled one and the one with the tunnel. */
export function citiesOf(seed: number): { name: string; layout: CityLayout }[] {
	return [
		{ name: `seed ${seed}`, layout: macrossCity(seed) },
		{ name: `seed ${seed}, straight walls`, layout: macrossCity(seed, { hull: false }) },
		{ name: `seed ${seed}, tunnel`, layout: macrossCity(seed, { tunnel: true }) }
	];
}

/** Whether (x, z) is inside a slab's plan (its polygon, its turned box), `pad` in from its edges. */
function slabCovers(g: GroundSlab, x: number, z: number, pad: number): boolean {
	if (x < g.x0 + pad || x > g.x1 - pad || z < g.z0 + pad || z > g.z1 - pad) return false;
	if (g.turned) {
		const t = g.turned;
		const c = Math.cos(t.yaw),
			s = Math.sin(t.yaw);
		const dx = x - t.x,
			dz = z - t.z;
		return Math.abs(c * dx - s * dz) <= t.hx - pad && Math.abs(s * dx + c * dz) <= t.hz - pad;
	}
	if (!g.poly) return true;
	let sign = 0;
	for (let i = 0; i < g.poly.length; i++) {
		const a = g.poly[i]!,
			b = g.poly[(i + 1) % g.poly.length]!;
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (l < 1e-9) continue;
		const d = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l;
		if (Math.abs(d) < pad) return false;
		if (sign === 0) sign = Math.sign(d);
		else if (Math.sign(d) !== sign) return false;
	}
	return true;
}

/** A mark's plan rectangle, world metres. */
function rectOf(m: RoadMark) {
	const c = markCorners(m);
	const xs = c.map((p) => p[0]),
		zs = c.map((p) => p[1]);
	return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

const overlaps = (
	a: { x0: number; x1: number; z0: number; z1: number },
	b: { x0: number; x1: number; z0: number; z1: number },
	gap = 0.01
) => a.x0 < b.x1 - gap && b.x0 < a.x1 - gap && a.z0 < b.z1 - gap && b.z0 < a.z1 - gap;

/** Registers the checks over `seeds`, each seed's three cities. */
export function roadMarkChecks(seeds: readonly number[]) {
	const cities = seeds.flatMap(citiesOf);

	it.each(cities)(
		'$name: every mark lies on open road, on its own patch of it (#1046, #486)',
		({ layout }) => {
			const { marks, ramps } = roadSurfaceOf(layout);
			expect(marks.length).toBeGreaterThan(100);
			const raised = groundSlabs(layout).filter((g) => !g.slope);
			const bad: string[] = [];
			for (const m of marks) {
				const s = m.street;
				const where = `${m.kind} on ${s.axis}@${s.at.toFixed(0)} ${m.a0.toFixed(1)}..${m.a1.toFixed(1)}`;
				for (const o of [m.o0, m.o1]) {
					// Inside its kerbs, and off a median.
					if (Math.abs(o) > s.width / 2 + 1e-6) bad.push(`${where}: past the kerb`);
					if (s.median > 0 && Math.abs(o) < s.median / 2 - 1e-6)
						bad.push(`${where}: on the median`);
				}
				const c = markCorners(m);
				const mid: [number, number] = [(c[0]![0] + c[2]![0]) / 2, (c[0]![1] + c[2]![1]) / 2];
				for (const [x, z] of [...c, mid]) {
					if (groundAt(layout, x, z) !== 0) bad.push(`${where}: off the street's level`);
					if (raised.some((g) => slabCovers(g, x, z, 0.02)))
						bad.push(`${where}: under raised ground`);
				}
				const r = rectOf(m);
				if (ramps.some((g) => overlaps(r, g))) bad.push(`${where}: under a kerb drop`);
			}
			// No two marks on one patch (#486): sorted along x, each against those that reach it.
			const rects = marks.map((m) => ({ m, r: rectOf(m) })).sort((a, b) => a.r.x0 - b.r.x0);
			for (let i = 0; i < rects.length; i++)
				for (let k = i + 1; k < rects.length && rects[k]!.r.x0 < rects[i]!.r.x1; k++)
					if (overlaps(rects[i]!.r, rects[k]!.r))
						bad.push(
							`${rects[i]!.m.kind} and ${rects[k]!.m.kind} overlap at ${rects[i]!.r.x0.toFixed(1)},${rects[i]!.r.z0.toFixed(1)}`
						);
			expect(bad.slice(0, 10)).toEqual([]);
		}
	);

	it.each(cities)(
		'$name: every kerb drop stands against a kerb and is ground the pilot walks down (#1046, #592)',
		({ layout }) => {
			const { ramps } = roadSurfaceOf(layout);
			expect(ramps.length).toBeGreaterThan(50);
			const raised = groundSlabs(layout).filter((g) => !g.slope);
			const bad: string[] = [];
			for (const r of ramps) {
				const where = `ramp at ${r.at.map((v) => v.toFixed(1)).join(',')}`;
				const s = r.slope!;
				// On the road: nothing raised under it, the street's own level.
				for (const [x, z] of [
					[r.x0, r.z0],
					[r.x1, r.z1],
					[(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]
				] as const) {
					if (groundAt(layout, x, z) !== 0) bad.push(`${where}: off the street's level`);
					if (raised.some((g) => slabCovers(g, x, z, 0.02))) bad.push(`${where}: on raised ground`);
				}
				// Its high edge against paving at the kerb's height, its low edge at the road.
				// Across the slope, its middle.
				const mid = s.axis === 'x' ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
				const [lo, hi] = s.axis === 'x' ? [r.x0, r.x1] : [r.z0, r.z1];
				const high = s.sign > 0 ? lo : hi,
					low = s.sign > 0 ? hi : lo;
				const behind = high + (high - low) * 0.3;
				const pt = (v: number): [number, number] => (s.axis === 'x' ? [v, mid] : [mid, v]);
				const [bx, bz] = pt(behind);
				if (!raised.some((g) => g.kind === 'paving' && g.y1 === KERB && slabCovers(g, bx, bz, 0)))
					bad.push(`${where}: no paving behind its high edge`);
				// The pilot's ground (#592): the kerb's top at the high edge, the road at the low, between them between.
				const top = (v: number) => {
					const [x, z] = pt(v);
					return groundTop(layout, x, z);
				};
				const inset = (low - high) * 0.02;
				if (Math.abs(top(high + inset) - KERB) > 0.02)
					bad.push(`${where}: not the kerb's top at the kerb`);
				if (top(low - inset) > 0.03) bad.push(`${where}: not down to the road`);
				const half = top((high + low) / 2);
				if (half < 0.08 || half > 0.17)
					bad.push(`${where}: not a slope (${half.toFixed(3)} halfway)`);
			}
			for (let i = 0; i < ramps.length; i++)
				for (let k = i + 1; k < ramps.length; k++)
					if (overlaps(ramps[i]!, ramps[k]!))
						bad.push(`ramps overlap at ${ramps[i]!.at.join(',')}`);
			expect(bad.slice(0, 10)).toEqual([]);
		}
	);

	it.each(cities)(
		'$name: a stop word only where no light stands, a crossing behind it (#1046)',
		({ layout }) => {
			const { marks } = roadSurfaceOf(layout);
			const signals = layout.props.filter((p) => p.kind === 'signal');
			for (const w of marks.filter((m) => m.kind === 'word')) {
				const s = w.street;
				expect(streetCharacter(layout, s)).toBe('shotengai');
				// The run's end it faces: past the stop line, the crossing's far side.
				const end =
					w.a0 + w.dir * (ROAD.word.behind + ROAD.stop.width + ROAD.stop.behind + ROAD.zebra);
				const near = signals.filter((p) => {
					const a = s.axis === 'x' ? p.x : p.z,
						o = (s.axis === 'x' ? p.z : p.x) - s.at;
					return Math.abs(a - end) < 6 && Math.abs(o) < s.width / 2 + 3;
				});
				expect(near, `word at ${s.axis}@${s.at} ${w.a0}`).toEqual([]);
				// A stop line just ahead of it.
				const stop = marks.find(
					(m) =>
						m.kind === 'stop' &&
						m.street === s &&
						Math.abs(m.a1 - w.dir * ROAD.word.behind - w.a0) < 1e-6
				);
				expect(stop, `word at ${s.axis}@${s.at} ${w.a0}`).toBeDefined();
			}
		}
	);

	it.each(cities)('$name: with `?roads=old`, none of it (#1046)', ({ layout }) => {
		const old = withOldRoads(layout);
		expect(roadSurfaceOf(old)).toEqual({ marks: [], ramps: [] });
		expect(groundSlabs(old).some((g) => g.slope)).toBe(false);
		expect(groundSlabs(old)).toHaveLength(
			groundSlabs(layout).length - roadSurfaceOf(layout).ramps.length
		);
	});

	it('lays every kind of mark, on every character of street, across the sample (#1046)', () => {
		const kinds = new Set<RoadMarkKind>();
		const characters = new Set<StreetCharacter>();
		for (const { layout } of cities) {
			for (const m of roadSurfaceOf(layout).marks) kinds.add(m.kind);
			for (const s of layout.streets) characters.add(streetCharacter(layout, s));
		}
		for (const k of MARK_KINDS) expect(kinds.has(k), k).toBe(true);
		for (const c of CHARACTERS) expect(characters.has(c), c).toBe(true);
	});
}
