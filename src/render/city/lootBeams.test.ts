import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { fxShare } from '../../core/city/fxBudget';
import { SLAB, STOREY } from '../../core/city/interior';
import {
	beamPixel,
	beamSharpness,
	LOOT_BEAMS,
	LOOT_KINDS,
	lootRgb,
	luma,
	pickSharpBeam,
	TOWN_BEAMS,
	type LootKind,
	type LootPoint
} from '../../core/onfoot/loot';
import { RADAR } from '../../core/onfoot/radar';
import { BLOOMS } from '../bloom/looks';
import { CITY_LOOK } from './looks';
import { BEAM_HEIGHT, createLootBeams } from './lootBeams';
import { TOWN_LIGHT } from './townLight';

const point = (i: number, x: number): LootPoint => ({
	id: `p${i}`,
	kind: i % 2 ? 'ordnance' : 'protoculture',
	x,
	y: 0,
	z: 0
});

describe('the loot beams (#556)', () => {
	const eye = { x: 0, y: 2, z: 0 };

	it('stops under the slab over its floor: never through a ceiling or a roof', () => {
		expect(BEAM_HEIGHT).toBeLessThan(STOREY - SLAB);
		expect(BEAM_HEIGHT).toBeGreaterThan(STOREY / 2);
	});

	it('draws one call, two triangles a beam, nothing with no pickups', () => {
		const beams = createLootBeams(new Scene(new NullEngine()), CITY_LOOK, false);
		beams.frame([], eye);
		expect(beams.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		beams.frame([point(0, 10), point(1, 20)], eye);
		expect(beams.stats()).toEqual({ drawCalls: 1, triangles: 4 });
	});

	it('draws only the nearest few, within its share of the effects’ slice', () => {
		for (const lowPower of [false, true]) {
			const beams = createLootBeams(new Scene(new NullEngine()), CITY_LOOK, lowPower);
			const many = Array.from({ length: 80 }, (_, i) => point(i, 5 + i * 4));
			beams.frame(many, eye);
			expect(beams.stats().triangles).toBe(2 * LOOT_BEAMS.cap);
			expect(beams.stats().triangles).toBeLessThanOrEqual(fxShare('lootBeams', lowPower));
		}
	});

	it('drops a beam the moment its pickup is taken', () => {
		const beams = createLootBeams(new Scene(new NullEngine()), CITY_LOOK, false);
		const list = [point(0, 10), point(1, 20)];
		beams.frame(list, eye);
		beams.frame(list.slice(1), eye);
		expect(beams.stats().triangles).toBe(2);
	});

	it('stands no beam on the stereo, which cannot be picked up (#896)', () => {
		const beams = createLootBeams(new Scene(new NullEngine()), CITY_LOOK, false);
		const stereo: LootPoint = {
			...point(0, 10),
			id: 'cassette.stereo',
			kind: 'cassette',
			inPlace: true
		};
		beams.frame([stereo], eye);
		expect(beams.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		beams.frame([stereo, point(1, 20)], eye);
		expect(beams.stats().triangles).toBe(2);
	});
});

describe('the loot beam up close (#838)', () => {
	// David's shot: a pale wall indoors, ~0.78 displayed luma. The old additive
	// beam summed past white over it, and the bloom spread the clip into a blur.
	const WALL = 0.78;
	const grey = (v: number) => [v, v, v] as const;
	const core = 0.85; // the brightest the beam ever is: the core's lowest band
	const shade = (kind: LootKind, d: number, wall: number, a = core) =>
		beamPixel(lootRgb(kind), a, grey(wall), beamSharpness(d));
	const shown = (rgb: readonly [number, number, number]) =>
		luma(rgb.map((v) => Math.min(1, v)) as unknown as [number, number, number]);

	it('is as it was at range, and fully sharp within a few metres', () => {
		expect(beamSharpness(LOOT_BEAMS.sharp.far)).toBe(0);
		expect(beamSharpness(200)).toBe(0);
		expect(beamSharpness(LOOT_BEAMS.sharp.near)).toBe(1);
		expect(beamSharpness(2)).toBe(1);
		for (const kind of LOOT_KINDS)
			lootRgb(kind).forEach((c, i) =>
				expect(shade(kind, 40, WALL)[i]).toBeCloseTo(WALL + c * core * core, 6)
			);
	});

	it('sharpens smoothly: no step from one metre to the next', () => {
		let last = beamSharpness(0);
		for (let d = 0; d <= 30; d += 0.05) {
			const k = beamSharpness(d);
			expect(k).toBeLessThanOrEqual(last + 1e-9);
			expect(last - k).toBeLessThan(0.02);
			last = k;
		}
	});

	it('never lights a pale wall past the bloom threshold 2 to 4 m away, whatever the kind', () => {
		for (const look of Object.values(BLOOMS))
			for (const kind of LOOT_KINDS)
				for (const d of [2, 3, 4])
					for (const wall of [0, 0.5, WALL, 0.85])
						expect(shown(shade(kind, d, wall))).toBeLessThan(look.threshold);
	});

	it('did blow out there before: the old additive beam passed the threshold', () => {
		expect(shown(shade('protoculture', 40, WALL))).toBeGreaterThan(BLOOMS.b.threshold);
	});

	it('still shows its colour clearly up close', () => {
		for (const kind of LOOT_KINDS) {
			const near = shade(kind, 3, 0.5);
			expect(Math.max(...near.map((v) => Math.abs(v - 0.5)))).toBeGreaterThan(0.15);
		}
	});

	it('is narrower up close', () => {
		expect(LOOT_BEAMS.sharp.width).toBeLessThan(LOOT_BEAMS.width);
	});

	it('is standard, with ?beam=old the kill switch', () => {
		expect(pickSharpBeam('')).toBe(true);
		expect(pickSharpBeam('?beam=old')).toBe(false);
		expect(pickSharpBeam('?beam=OLD')).toBe(false);
		expect(pickSharpBeam('?lootbeam=off')).toBe(true);
	});
});

describe('the loot beams in the Earth town (#3185)', () => {
	const eye = { x: 0, y: 2, z: 0 };
	const at = (x: number) => ({ id: `d${x}`, kind: 'protoculture', x, y: 0, z: 0 }) as const;

	it('are gone by where the radar stops marking a cell, the city’s seen from the air as before', () => {
		const drawn = (look: typeof CITY_LOOK) => {
			const beams = createLootBeams(new Scene(new NullEngine()), look, false);
			beams.frame([at(20), at(140), at(200), at(450)], eye);
			return beams.drawn().map((p) => p.x);
		};
		expect(TOWN_BEAMS.fade[1]).toBe(RADAR.rim);
		expect(drawn({ ...CITY_LOOK, ...TOWN_LIGHT })).toEqual([20, 140]);
		expect(drawn(CITY_LOOK)).toEqual([20, 140, 200, 450]);
	});

	it('stand out from the peach horizon, where added light would clip to nothing', () => {
		const sky = TOWN_LIGHT.haze;
		const off = (rgb: readonly number[]) =>
			Math.hypot(...rgb.map((v, i) => Math.min(1, v) - sky[i]!));
		const amber = lootRgb('protoculture');
		const over = (c: readonly number[], a: number) => c.map((v, i) => v * a + sky[i]! * (1 - a));
		// The middle band, two thirds as strong as the lowest.
		const added = beamPixel(amber, (0.85 * 2) / 3, sky, 0);
		expect(off(over(amber, (TOWN_BEAMS.core * 2) / 3))).toBeGreaterThan(1.5 * off(added));
		// Amber on peach is still close: the darker edge is what draws the column.
		expect(off(over(TOWN_BEAMS.edge, (TOWN_BEAMS.rim * 2) / 3))).toBeGreaterThan(2 * off(added));
	});
});
