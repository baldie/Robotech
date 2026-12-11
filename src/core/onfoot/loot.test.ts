import { describe, expect, it } from 'vitest';
import {
	FOE_LOOK,
	SPARE_LOOK,
	STEREO_LOOK,
	LOOT_KINDS,
	LOOT_LOOK,
	lootOfSupply,
	lootRgb,
	nearestLoot,
	pickLootBeams,
	pickRadarLoot,
	type LootPoint
} from './loot';

// Colour-vision deficiency, simulated (Machado, Oliveira and Fernandes 2009,
// full severity, on linear RGB), and the CIELAB distance between two colours.
const CVD = {
	none: [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1]
	],
	protan: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998]
	],
	deutan: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881]
	],
	tritan: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039]
	]
} as const;

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function lab(hex: string, m: readonly (readonly number[])[]): [number, number, number] {
	const s = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
	const [r, g, b] = m.map((row) =>
		Math.min(1, Math.max(0, row[0]! * s[0]! + row[1]! * s[1]! + row[2]! * s[2]!))
	) as [number, number, number];
	const X = 0.4124 * r + 0.3576 * g + 0.1805 * b;
	const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	const Z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
	const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
	const fx = f(X / 0.95047),
		fy = f(Y),
		fz = f(Z / 1.08883);
	return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

describe('the pickups by kind (#556)', () => {
	it('gives each kind its own shape, so colour is never the only cue', () => {
		const shapes = new Set(LOOT_KINDS.map((k) => LOOT_LOOK[k].shape));
		expect(shapes.size).toBe(LOOT_KINDS.length);
	});

	for (const [name, m] of Object.entries(CVD))
		it(`keeps every two kinds apart with ${name} vision`, () => {
			for (const a of LOOT_KINDS)
				for (const b of LOOT_KINDS) {
					if (a >= b) continue;
					const p = lab(LOOT_LOOK[a].colour, m),
						q = lab(LOOT_LOOK[b].colour, m);
					const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
					expect(d, `${a} / ${b}`).toBeGreaterThan(13);
				}
		});

	it('reads every kind on the scope’s dark face', () => {
		const face = lab('#04150b', CVD.none)[0];
		for (const k of LOOT_KINDS)
			expect(lab(LOOT_LOOK[k].colour, CVD.none)[0] - face, k).toBeGreaterThan(40);
	});

	it('gives the foe (#654) a shape no pickup has, and a colour apart from each with every vision', () => {
		expect(LOOT_KINDS.map((k) => LOOT_LOOK[k].shape)).not.toContain(FOE_LOOK.shape);
		for (const [name, m] of Object.entries(CVD))
			for (const k of LOOT_KINDS) {
				const p = lab(FOE_LOOK.colour, m),
					q = lab(LOOT_LOOK[k].colour, m);
				expect(
					Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
					`${name}: foe / ${k}`
				).toBeGreaterThan(13);
			}
		expect(lab(FOE_LOOK.colour, CVD.none)[0] - lab('#04150b', CVD.none)[0]).toBeGreaterThan(40);
	});

	it('gives the spare Veritech (#676) a shape of its own, and a colour apart from every pickup and the foe with every vision', () => {
		const shapes = [...LOOT_KINDS.map((k) => LOOT_LOOK[k].shape), FOE_LOOK.shape];
		expect(shapes).not.toContain(SPARE_LOOK.shape);
		const others = [...LOOT_KINDS.map((k) => [k, LOOT_LOOK[k].colour]), ['foe', FOE_LOOK.colour]];
		for (const [name, m] of Object.entries(CVD))
			for (const [k, colour] of others) {
				const p = lab(SPARE_LOOK.colour, m),
					q = lab(colour!, m);
				expect(
					Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
					`${name}: spare / ${k}`
				).toBeGreaterThan(13);
			}
		expect(lab(SPARE_LOOK.colour, CVD.none)[0] - lab('#04150b', CVD.none)[0]).toBeGreaterThan(40);
	});

	it('gives the stereo (#690) the tape’s pink in a shape no other mark has, apart from every other kind with every vision', () => {
		const shapes = [...LOOT_KINDS.map((k) => LOOT_LOOK[k].shape), FOE_LOOK.shape, SPARE_LOOK.shape];
		expect(shapes).not.toContain(STEREO_LOOK.shape);
		expect(STEREO_LOOK.colour).toBe(LOOT_LOOK.cassette.colour);
		const others = [
			...LOOT_KINDS.filter((k) => k !== 'cassette').map((k) => [k, LOOT_LOOK[k].colour]),
			['foe', FOE_LOOK.colour],
			['spare', SPARE_LOOK.colour]
		];
		for (const [name, m] of Object.entries(CVD))
			for (const [k, colour] of others) {
				const p = lab(STEREO_LOOK.colour, m),
					q = lab(colour!, m);
				expect(
					Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
					`${name}: stereo / ${k}`
				).toBeGreaterThan(13);
			}
	});

	it('counts both missile crates as ordnance', () => {
		expect(lootOfSupply('missiles')).toBe('ordnance');
		expect(lootOfSupply('dumbfire')).toBe('ordnance');
		expect(lootOfSupply('fuel')).toBe('fuel');
		expect(lootOfSupply('shield')).toBe('shield');
	});

	it('hands a shader its colour 0 to 1', () => {
		expect(lootRgb('toolkit')).toEqual([1, 1, 1]);
		expect(lootRgb('fuel')[0]).toBe(1);
	});

	it('is standard, with a kill switch each', () => {
		expect(pickLootBeams('')).toBe(true);
		expect(pickLootBeams('?lootbeam=off')).toBe(false);
		expect(pickRadarLoot('')).toBe(true);
		expect(pickRadarLoot('?radarloot=off')).toBe(false);
		expect(pickRadarLoot('?lootbeam=off')).toBe(true);
	});

	it('beams the nearest few within reach, nearest first', () => {
		const at = (id: string, x: number): LootPoint => ({ id, kind: 'fuel', x, y: 0, z: 0 });
		const points = [at('far', 300), at('near', 5), at('mid', 50), at('gone', 900)];
		expect(nearestLoot(points, { x: 0, y: 0, z: 0 }, 2, 500).map((p) => p.id)).toEqual([
			'near',
			'mid'
		]);
		expect(nearestLoot(points, { x: 0, y: 0, z: 0 }, 9, 500).map((p) => p.id)).toEqual([
			'near',
			'mid',
			'far'
		]);
	});
});
