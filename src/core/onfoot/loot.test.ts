import { describe, expect, it } from 'vitest';
import {
	ALWAYS_SHOWN,
	CYCLONE_LOOK,
	FOE_LOOK,
	radarLook,
	type RadarKind,
	SPARE_LOOK,
	STEREO_LOOK,
	SALVAGE_LOOK,
	LOOT_KINDS,
	LOOT_LOOK,
	lootOfSupply,
	lootRgb,
	cassetteLoot,
	nearestLoot,
	pickLootBeams,
	takesBeam,
	pickRadarLoot,
	type LootPoint
} from './loot';
import { SUPPLY_KINDS } from '../meters/supplies';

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

/**
 * The enemy-only rule (#1138): any mark with more chroma than this (CIELAB)
 * sits at least FOE_HUE_APART degrees of CIELAB hue off the foe's red-pink.
 * Today's nearest are the tape's pink (about 44°) and the spare's deep amber
 * (about 46°); the old red fuel square was 15°.
 */
const NEUTRAL_CHROMA = 20;
const FOE_HUE_APART = 30;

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

	it('gives the parked Cyclone (#3730) its own shape and colour, apart from every other mark and foe red with every vision', () => {
		const shapes = [
			...LOOT_KINDS.map((k) => LOOT_LOOK[k].shape),
			FOE_LOOK.shape,
			SPARE_LOOK.shape,
			STEREO_LOOK.shape,
			'garage'
		];
		expect(shapes).not.toContain(CYCLONE_LOOK.shape);
		const others = [
			...LOOT_KINDS.map((k) => [k, LOOT_LOOK[k].colour]),
			['foe', FOE_LOOK.colour],
			['spare', SPARE_LOOK.colour],
			['stereo', STEREO_LOOK.colour]
		];
		for (const [name, m] of Object.entries(CVD))
			for (const [k, colour] of others) {
				const p = lab(CYCLONE_LOOK.colour, m),
					q = lab(colour!, m);
				expect(
					Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
					`${name}: cyclone / ${k}`
				).toBeGreaterThan(13);
			}
		expect(lab(CYCLONE_LOOK.colour, CVD.none)[0] - lab('#04150b', CVD.none)[0]).toBeGreaterThan(40);
		const [, fa, fb] = lab(FOE_LOOK.colour, CVD.none);
		const [, a, b] = lab(CYCLONE_LOOK.colour, CVD.none);
		const d = Math.abs(Math.atan2(b, a) - Math.atan2(fb, fa));
		expect((Math.min(d, 2 * Math.PI - d) * 180) / Math.PI).toBeGreaterThan(FOE_HUE_APART);
	});

	it('gives a salvage point (#4098) its own shape and a colour apart from every other mark and foe red with every vision', () => {
		const shapes = [
			...LOOT_KINDS.map((k) => LOOT_LOOK[k].shape),
			FOE_LOOK.shape,
			SPARE_LOOK.shape,
			STEREO_LOOK.shape,
			CYCLONE_LOOK.shape,
			'garage'
		];
		expect(shapes).not.toContain(SALVAGE_LOOK.shape);
		const others = [
			...LOOT_KINDS.map((k) => [k, LOOT_LOOK[k].colour]),
			['foe', FOE_LOOK.colour],
			['spare', SPARE_LOOK.colour],
			['stereo', STEREO_LOOK.colour],
			['cyclone', CYCLONE_LOOK.colour]
		];
		for (const [name, m] of Object.entries(CVD))
			for (const [k, colour] of others) {
				const p = lab(SALVAGE_LOOK.colour, m),
					q = lab(colour!, m);
				expect(
					Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
					`${name}: salvage / ${k}`
				).toBeGreaterThan(13);
			}
		expect(lab(SALVAGE_LOOK.colour, CVD.none)[0] - lab('#04150b', CVD.none)[0]).toBeGreaterThan(40);
	});

	it('has no fuel (#1135): no loot kind, and no supply, is fuel', () => {
		expect(LOOT_KINDS as readonly string[]).not.toContain('fuel');
		expect(Object.keys(ALWAYS_SHOWN)).not.toContain('fuel');
		for (const kind of SUPPLY_KINDS) expect(lootOfSupply(kind) as string).not.toBe('fuel');
	});

	it('keeps red for enemies only (#1138): every other mark the radar can draw sits well off the foe’s hue', () => {
		// Every RadarKind: ALWAYS_SHOWN is a Record over them, so a new kind joins this test.
		const kinds = Object.keys(ALWAYS_SHOWN) as RadarKind[];
		expect(kinds).toContain('foe');
		const [, fa, fb] = lab(FOE_LOOK.colour, CVD.none);
		const foeHue = Math.atan2(fb, fa);
		for (const k of kinds) {
			if (k === 'foe') continue;
			const [, a, b] = lab(radarLook(k).colour, CVD.none);
			// A near-grey (the toolkit's white) has no hue to mistake for the foe's.
			if (Math.hypot(a, b) < NEUTRAL_CHROMA) continue;
			const d = Math.abs(Math.atan2(b, a) - foeHue);
			const apart = (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI;
			expect(apart, `${k} ${radarLook(k).colour}`).toBeGreaterThan(FOE_HUE_APART);
		}
	});

	it('fails a red pickup on the enemy-only rule (#1138)', () => {
		// The rule above, applied to the old fuel mark's red (cut in #1135): the red David saw.
		const [, fa, fb] = lab(FOE_LOOK.colour, CVD.none);
		const [, a, b] = lab('#ff4a3d', CVD.none);
		const d = Math.abs(Math.atan2(b, a) - Math.atan2(fb, fa));
		expect((d * 180) / Math.PI).toBeLessThan(FOE_HUE_APART);
	});

	it('counts both missile crates as ordnance', () => {
		expect(lootOfSupply('missiles')).toBe('ordnance');
		expect(lootOfSupply('dumbfire')).toBe('ordnance');
	});

	it('hands a shader its colour 0 to 1', () => {
		expect(lootRgb('toolkit')).toEqual([1, 1, 1]);
		expect(lootRgb('ordnance')[0]).toBe(1);
	});

	it('is standard, with a kill switch each', () => {
		expect(pickLootBeams('')).toBe(true);
		expect(pickLootBeams('?lootbeam=off')).toBe(false);
		expect(pickRadarLoot('')).toBe(true);
		expect(pickRadarLoot('?radarloot=off')).toBe(false);
		expect(pickRadarLoot('?lootbeam=off')).toBe(true);
	});

	it('beams the nearest few within reach, nearest first', () => {
		const at = (id: string, x: number): LootPoint => ({ id, kind: 'toolkit', x, y: 0, z: 0 });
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

describe('only what can be picked up gets a beam (#896)', () => {
	const eye = { x: 0, y: 0, z: 0 };
	const tape = cassetteLoot({ id: 'cassette.tape', x: 10, y: 0, z: 0 });
	const stereo = cassetteLoot({ id: 'cassette.stereo', x: 20, y: 0, z: 0 });

	it('never beams the stereo, which is used in place', () => {
		expect(takesBeam(stereo)).toBe(false);
		expect(nearestLoot([stereo], eye, 32, 500)).toEqual([]);
		expect(nearestLoot([tape, stereo], eye, 32, 500).map((p) => p.id)).toEqual(['cassette.tape']);
	});

	it('never beams anything marked as used in place, whatever its kind', () => {
		for (const kind of LOOT_KINDS) {
			const p: LootPoint = { id: `fixed.${kind}`, kind, x: 5, y: 0, z: 0, inPlace: true };
			expect(takesBeam(p)).toBe(false);
			expect(nearestLoot([p], eye, 32, 500)).toEqual([]);
		}
	});

	it('keeps every pickup beamed, Minmei’s disc included', () => {
		expect(takesBeam(tape)).toBe(true);
		for (const kind of LOOT_KINDS)
			expect(takesBeam({ id: kind, kind, x: 0, y: 0, z: 0 })).toBe(true);
	});
});

describe('every pickup gets a beam (#840)', () => {
	const pickup = (id: string, x: number) => ({ id, x, y: 0, z: 0 });
	// Building 0 stands, building 1 has fallen: its pickups' floors are rubble now.
	const proto = {
		known: (b: number) =>
			b === 0 ? [pickup('0.1', 1), pickup('0.2', 2)] : b === 1 ? [pickup('1.1', 10)] : null,
		loose: () => [pickup('1.1', 12)],
		collected: new Set(['0.2'])
	};
	const fallen = (b: number) => b === 1;
	it('is standard; ?beams=all-off falls back to the set before', async () => {
		const { pickEveryBeam } = await import('./loot');
		expect(pickEveryBeam('')).toBe(true);
		expect(pickEveryBeam('?beams=all-off')).toBe(false);
		expect(pickEveryBeam('?lootbeam=off')).toBe(true);
	});
	it('stands one on the rubble’s protoculture, none on what the fall buried', async () => {
		const { protoculturePoints } = await import('./loot');
		const points = protoculturePoints(proto, 3, fallen, true);
		expect(points.map((p) => [p.id, p.x])).toEqual([
			['0.1', 1],
			['1.1', 12]
		]);
		expect(points.every((p) => p.kind === 'protoculture')).toBe(true);
	});
	it('with every beam off, is the set before: placed floors only', async () => {
		const { protoculturePoints } = await import('./loot');
		const points = protoculturePoints(proto, 3, fallen, false);
		expect(points.map((p) => [p.id, p.x])).toEqual([
			['0.1', 1],
			['1.1', 10]
		]);
	});
	it('never stands two on one pickup', async () => {
		const { protoculturePoints } = await import('./loot');
		const both = { ...proto, loose: () => [pickup('0.1', 1)] };
		const ids = protoculturePoints(both, 3, () => false, true).map((p) => p.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('no shield loot (#1517)', () => {
	it('the radar has no blue-ring loot mark', async () => {
		const { LOOT_KINDS, LOOT_LOOK } = await import('./loot');
		expect(LOOT_KINDS as readonly string[]).not.toContain('shield');
		expect(Object.keys(LOOT_LOOK)).not.toContain('shield');
		expect(Object.values(LOOT_LOOK).some((l) => l.colour === '#3a8cff')).toBe(false);
	});
});
