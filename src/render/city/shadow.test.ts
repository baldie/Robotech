import { describe, expect, it } from 'vitest';
import {
	CASTING_KITS,
	castReachOf,
	GATHER_SLACK,
	reachOf,
	standInsOf
} from '../../core/city/budget';
import { CITY } from '../../core/city/layout';
import { ITEM_SIZES, type ItemRef } from '../../core/city/kits';
import {
	buildingFeet,
	BUILDING_REACH,
	contactField,
	CONTACT_HEIGHT,
	CONTACT_TEXEL,
	CONTACT_WIDTH,
	distanceTo,
	propFeet
} from './contact';
import { propFragment, propVertex } from './propShader';
import { cityFragment } from './shader';
import { boxInSquare, cascadesFor, DEPTH_RANGE, lightMatrix } from './shadowMath';
import { INSET, shadowHulls } from './shadowHull';
import { cityLayout, dressCity } from '../../core/city/city.fixtures';

const layout = cityLayout(5);

describe('shadow hulls (#334)', () => {
	const hulls = shadowHulls(layout);

	it('are the massing of the city: a few triangles a building, nowhere near the facades', () => {
		const triangles = hulls.reduce((n, t) => n + t.indices.length / 3, 0);
		expect(hulls.length).toBeGreaterThan(10);
		expect(triangles).toBeGreaterThan(layout.buildings.length * 8);
		expect(triangles).toBeLessThan(30_000);
	});

	it('hold every vertex inside the tile bounds, and every index on a vertex', () => {
		const bad: string[] = [];
		hulls.forEach((t, k) => {
			const n = t.positions.length / 3;
			for (let i = 0; i < t.positions.length; i += 3)
				for (let a = 0; a < 3; a++) {
					const v = t.positions[i + a]!;
					if (v < t.bounds[a]! - 1e-3 || v > t.bounds[a + 3]! + 1e-3)
						bad.push(`tile ${k} axis ${a}`);
				}
			for (const idx of t.indices) if (idx >= n) bad.push(`tile ${k} index ${idx}`);
		});
		expect(bad).toEqual([]);
	});

	it('stand a hand inside every wall and under every roof, so the real facade is nearer the sun', () => {
		const one = layout.buildings[0]!;
		const alone = shadowHulls({ ...layout, buildings: [one], bridges: [], highway: null });
		const parts = one.parts;
		const bounds = alone.map((t) => t.bounds);
		expect(bounds).toHaveLength(1);
		const [x0, y0, z0, x1, y1, z1] = bounds[0]!;
		expect(x0).toBeGreaterThanOrEqual(Math.min(...parts.map((p) => p.x0)) + INSET - 1e-3);
		expect(x1).toBeLessThanOrEqual(Math.max(...parts.map((p) => p.x1)) - INSET + 1e-3);
		expect(z0).toBeGreaterThanOrEqual(Math.min(...parts.map((p) => p.z0)) + INSET - 1e-3);
		expect(z1).toBeLessThanOrEqual(Math.max(...parts.map((p) => p.z1)) - INSET + 1e-3);
		expect(y0).toBeGreaterThanOrEqual(Math.min(...parts.map((p) => p.y0)) - 1e-3);
		expect(y1).toBeLessThan(Math.max(...parts.map((p) => p.y1)));
	});
});

describe('contact field (#334)', () => {
	const feet = buildingFeet(layout);
	const field = contactField(feet, []);

	it('is 0 at a building foot and clear far from every one', () => {
		const at = (x: number, z: number) => {
			const i = Math.floor((x - CITY.x0) / CONTACT_TEXEL),
				k = Math.floor((z - CITY.z0) / CONTACT_TEXEL);
			return field[(k * CONTACT_WIDTH + i) * 4]!;
		};
		const f = feet.find((p) => !p.round)!;
		expect(at(f.x, f.z)).toBe(0);
		// 1 m past a wall is in the band, past the reach is clear.
		const out = at(f.x + f.hx + 1.2, f.z);
		const outside = feet.every((o) => distanceTo(o, f.x + f.hx + 1.2, f.z) >= 0.5);
		if (outside) expect(out).toBeLessThan(120);
		expect(field.length).toBe(CONTACT_WIDTH * CONTACT_HEIGHT * 4);
		expect(Math.max(...field.subarray(0, 4000))).toBe(255);
	});

	it('measures a rotated box from its own edge', () => {
		const foot = { x: 0, z: 0, hx: 4, hz: 1, yaw: Math.PI / 2 };
		// Turned a quarter, its long side runs along z: 4 m along z is its end, 1 along x its side.
		expect(distanceTo(foot, 1, 0)).toBeCloseTo(0, 5);
		expect(distanceTo(foot, 3, 0)).toBeCloseTo(2, 5);
		expect(distanceTo(foot, 0, 6)).toBeCloseTo(2, 5);
	});

	it('gives the props their own, tighter band', () => {
		const placements = dressCity(layout, { lowPower: false });
		const feetOf = propFeet(placements);
		expect(feetOf.length).toBeGreaterThan(100);
		expect(BUILDING_REACH).toBeGreaterThan(3);
		const both = contactField(feet, feetOf);
		let green = 0;
		for (let i = 1; i < both.length; i += 4) if (both[i]! < 255) green++;
		expect(green).toBeGreaterThan(500);
	});
});

describe('light matrix (#334)', () => {
	const key = [0.42, 0.85, 0.3] as const;
	const apply = (m: Float32Array, p: readonly [number, number, number]) => [
		p[0] * m[0]! + p[1] * m[4]! + p[2] * m[8]! + m[12]!,
		p[0] * m[1]! + p[1] * m[5]! + p[2] * m[9]! + m[13]!,
		p[0] * m[2]! + p[1] * m[6]! + p[2] * m[10]! + m[14]!
	];

	it('puts the centre in the middle of the map, the sun side at lower depth', () => {
		const m = lightMatrix(new Float32Array(16), key, [100, 0, 50], { size: 2048, half: 70 });
		const [x, y, z] = apply(m, [100, 0, 50]);
		expect(x).toBeCloseTo(0.5, 1);
		expect(y).toBeCloseTo(0.5, 1);
		expect(z).toBeGreaterThan(0.3);
		expect(z).toBeLessThan(0.7);
		// Up and toward the sun is nearer the light: smaller z.
		const [, , near] = apply(m, [100 + key[0] * 40, key[1] * 40, 50 + key[2] * 40]);
		expect(near).toBeLessThan(z! - 0.03);
		expect(DEPTH_RANGE).toBeGreaterThan(CITY.ceiling);
	});

	it('holds a point on the same texel whilst the centre creeps less than a texel', () => {
		const half = 70,
			size = 2048;
		const texel = (2 * half) / size;
		const a = lightMatrix(new Float32Array(16), key, [100, 0, 50], { size, half });
		const b = lightMatrix(new Float32Array(16), key, [100 + texel * 0.2, 0, 50], { size, half });
		const p = [130, 10, 60] as const;
		expect(apply(b, p)[0]).toBeCloseTo(apply(a, p)[0]!, 6);
		expect(apply(b, p)[1]).toBeCloseTo(apply(a, p)[1]!, 6);
	});

	it('culls a box the square cannot see and keeps one it can', () => {
		const m = lightMatrix(new Float32Array(16), key, [0, 0, 0], { size: 2048, half: 70 });
		expect(boxInSquare(m, [-10, 0, -10, 10, 30, 10])).toBe(true);
		expect(boxInSquare(m, [900, 0, 900, 950, 30, 950])).toBe(false);
	});

	it('gives a desktop two cascades, a touch device one smaller, and WebGL 1 none (0013)', () => {
		const d = cascadesFor(false, true),
			p = cascadesFor(true, true);
		expect(d).toHaveLength(2);
		expect(p).toHaveLength(1);
		expect(p[0]!.size).toBeLessThan(d[0]!.size);
		expect(cascadesFor(false, false)).toHaveLength(0);
		// The tight cascade carries the craft: its shadow is how a pilot judges height.
		expect(d[0]!.craft).toBe(true);
		expect(p[0]!.craft).toBe(true);
	});
});

describe('prop shadows and the dissolve (#353)', () => {
	it('cast only where the prop is wholly drawn: inside the last stand-in or reach, less the regather slack', () => {
		const bad: string[] = [];
		const items = Object.keys(ITEM_SIZES).filter((i) => !/\.(far|mid)$/.test(i)) as ItemRef[];
		for (const lowPower of [false, true])
			for (const item of items) {
				const kit = item.split('/')[0]!;
				const cast = castReachOf(kit, lowPower);
				if (cast <= 0) continue;
				const chain = standInsOf(item, lowPower);
				const drawnTo = chain.length ? chain[chain.length - 1]!.reach : reachOf(item, lowPower);
				// The shader dissolves over the last 15% of an item's reach.
				if ((cast + GATHER_SLACK) / 0.85 > drawnTo + 1e-6)
					bad.push(
						`${item} lowPower=${lowPower}: casts ${cast}+${GATHER_SLACK}, drawn to ${drawnTo}`
					);
			}
		expect(bad).toEqual([]);
		expect(CASTING_KITS).toContain('trees');
		expect(castReachOf('boxes', false)).toBe(0);
		expect(castReachOf('car1', true)).toBe(0);
	});
});

describe('the shaders with City shadows off (#334)', () => {
	it('are the shaders as they were: no shadow or contact code in them', () => {
		for (const source of [cityFragment('off'), propFragment('off'), propVertex('off')])
			expect(source).not.toMatch(/shadow|contact|vBase/i);
	});

	it('take shadows and contact bands in full, and bands alone in contact mode', () => {
		const full = cityFragment('full'),
			contact = cityFragment('contact');
		expect(full).toContain('cityShadow(vPos, n)');
		expect(full).toContain('groundContact(vPos)');
		expect(contact).toContain('groundContact(vPos)');
		expect(contact).not.toContain('cityShadow');
		expect(propFragment('full')).toContain('cityShadow(vPos, n)');
		expect(propFragment('contact')).not.toContain('cityShadow');
		expect(propVertex('full')).toContain('vBase');
	});

	it('test a thresholded depth: hard edges, no soft filtering, never black', () => {
		const full = cityFragment('full');
		expect(full).toContain('step(0.5, mix(mix(a, b, f.x)');
		expect(full).not.toMatch(/smoothstep\([^)]*litIn/);
		expect(full).toContain('shadowTone.a');
	});
});
