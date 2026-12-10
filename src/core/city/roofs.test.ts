import { describe, expect, it } from 'vitest';
import { BEACON_FROM, ROOF_DIMS } from './roofs';
import { cityLayout as buildLayout, type Building, type Prop } from './layout';
import { cityLayout } from './city.fixtures';

const city = cityLayout(7);
const ROOF_KINDS = new Set([
	'ac',
	'chiller',
	'duct',
	'housing',
	'tank',
	'stilt',
	'dish',
	'aerial',
	'vent',
	'mast',
	'rail',
	'beacon'
]);
const onRoof = (b: Building, p: Prop) => {
	const t = b.parts.at(-1)!;
	return p.x >= t.x0 && p.x <= t.x1 && p.z >= t.z0 && p.z <= t.z1 && Math.abs(p.y - t.y1) < 1e-6;
};
/** The roof props of each building, by building. */
const byBuilding = city.buildings.map((b) => ({
	b,
	props: city.props.filter((p) => p.y > 0 && ROOF_KINDS.has(p.kind) && onRoof(b, p))
}));

describe('roof dressing (#337)', () => {
	it('is the same for the same seed', () => {
		const again = buildLayout(7).props.filter((p) => ROOF_KINDS.has(p.kind) && p.y > 0);
		expect(again).toEqual(city.props.filter((p) => ROOF_KINDS.has(p.kind) && p.y > 0));
	});

	it('uses every kind of roof machinery, with bare roofs among them', () => {
		const kinds = new Set(byBuilding.flatMap(({ props }) => props.map((p) => p.kind)));
		for (const k of ROOF_KINDS) expect(kinds.has(k as Prop['kind']), k).toBe(true);
		const flat = byBuilding.filter(({ b }) => b.roof === 'bare' || b.roof === 'plant');
		expect(flat.some(({ props }) => props.length === 0)).toBe(true);
	});

	it('keeps neighbouring roofs from carrying the same mix', () => {
		// Each roof's mix: its kinds. Count runs of three buildings in a row that match.
		const mix = byBuilding.map(({ props }) =>
			[...new Set(props.filter((p) => p.kind !== 'rail').map((p) => p.kind))].sort().join()
		);
		let twins = 0;
		for (let i = 2; i < mix.length; i++)
			if (mix[i] === mix[i - 1] && mix[i] === mix[i - 2]) twins++;
		expect(twins).toBeLessThan(mix.length * 0.03);
		expect(new Set(mix).size).toBeGreaterThan(30);
	});

	it('sizes the air-conditioning units in more than one class', () => {
		const sizes = city.props.filter((p) => p.kind === 'ac' && p.y > 0).map((p) => p.size);
		expect(sizes.filter((s) => s < 0.85).length).toBeGreaterThan(20);
		expect(sizes.filter((s) => s > 1.35).length).toBeGreaterThan(20);
	});

	it('keeps every prop standing on its roof, clear of the edge, and never past the roof limit', () => {
		const bad: string[] = [];
		for (const { b, props } of byBuilding) {
			const t = b.parts.at(-1)!;
			for (const p of props) {
				if (p.kind === 'rail' || p.kind === 'beacon') continue;
				const d = ROOF_DIMS[p.kind as keyof typeof ROOF_DIMS];
				const rx = (p.yaw ? d.hz : d.hx) * p.size,
					rz = (p.yaw ? d.hx : d.hz) * p.size;
				if (
					p.x - rx < t.x0 ||
					p.x + rx > t.x1 ||
					p.z - rz < t.z0 ||
					p.z + rz > t.z1 ||
					Math.abs(p.height - d.h * p.size) > 1e-6
				)
					bad.push(`${p.kind} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
			}
		}
		expect(bad).toEqual([]);
	});

	it('does not stack props on each other', () => {
		let crowded = 0;
		for (const { props } of byBuilding) {
			const solids = props.filter((p) => p.kind in ROOF_DIMS);
			for (let i = 0; i < solids.length; i++)
				for (let k = i + 1; k < solids.length; k++) {
					const a = solids[i]!,
						c = solids[k]!;
					const da = ROOF_DIMS[a.kind as keyof typeof ROOF_DIMS],
						dc = ROOF_DIMS[c.kind as keyof typeof ROOF_DIMS];
					const ex = (a.yaw ? da.hz : da.hx) * a.size + (c.yaw ? dc.hz : dc.hx) * c.size;
					const ez = (a.yaw ? da.hx : da.hz) * a.size + (c.yaw ? dc.hx : dc.hz) * c.size;
					if (Math.abs(a.x - c.x) < ex && Math.abs(a.z - c.z) < ez) crowded++;
				}
		}
		expect(crowded).toBe(0);
	});

	it('puts one warning light on a lit roof, and only sometimes two (#337)', () => {
		const counts = byBuilding
			.map(({ props }) => props.filter((p) => p.kind === 'beacon').length)
			.filter((n) => n > 0);
		expect(Math.max(...counts)).toBeLessThanOrEqual(2);
		const twos = counts.filter((n) => n === 2).length;
		expect(twos).toBeGreaterThan(0);
		expect(twos / counts.length).toBeLessThan(0.5);
	});

	it('lights only the tallest towers, with a blink phase each, each with a phase', () => {
		const beacons = byBuilding.filter(({ props }) => props.some((p) => p.kind === 'beacon'));
		expect(beacons.length).toBeGreaterThan(10);
		const short = byBuilding.filter(
			({ b, props }) => b.parts.at(-1)!.y1 < BEACON_FROM && props.some((p) => p.kind === 'beacon')
		);
		expect(short).toHaveLength(0);
		for (const p of city.props.filter((q) => q.kind === 'beacon')) {
			expect(p.size).toBeGreaterThanOrEqual(0);
			expect(p.size).toBeLessThan(1);
		}
	});
});
