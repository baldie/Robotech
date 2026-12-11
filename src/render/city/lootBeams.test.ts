import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { fxShare } from '../../core/city/fxBudget';
import { SLAB, STOREY } from '../../core/city/interior';
import { LOOT_BEAMS, type LootPoint } from '../../core/onfoot/loot';
import { CITY_LOOK } from './looks';
import { BEAM_HEIGHT, createLootBeams } from './lootBeams';

const point = (i: number, x: number): LootPoint => ({
	id: `p${i}`,
	kind: i % 2 ? 'fuel' : 'protoculture',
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
