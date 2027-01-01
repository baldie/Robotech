// The hangar with the Alpha Fighter in it (#4362): where it stands in ten towns.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { checkEnforcer, checkPlace, checkReach, layoutOf } from './alphaHangar.checks';
import { ALPHA_HANGAR, hangarQuarter, hangarSolids, layHangar } from './alphaHangar';
import { pickAlphaHives } from './alphaHives';
import { hangarOfferPrice } from './alphaHangarStep';
import { townLayout } from './town';

const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('the Alpha Fighter’s hangar (#4362)', () => {
	it('is behind the one Experimental switch of the Alpha and hive tickets, off as it ships', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'alphahives');
		expect(entry).toMatchObject({ label: 'Alpha and hives', tag: 'sim', kind: 'switch' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
		expect([pickAlphaHives(''), pickAlphaHives('?alphahives=on')]).toEqual([false, true]);
	});

	it('stands in the town with the switch, and without it the town is the one it was', () => {
		expect(layoutOf(5).hangar).toBeDefined();
		expect(townLayout(5).hangar).toBeUndefined();
		// No house or ruin moves for it: those that do stand on the hive's side of town (#4365), by its crater.
		const [on, off] = [layoutOf(5), townLayout(5)];
		const moved = on.buildings.filter((b, i) => b.lot.x0 !== off.buildings[i]!.lot.x0);
		expect(on.buildings).toHaveLength(off.buildings.length);
		for (const { lot } of moved) {
			expect(lot.z0 * on.hive!.z).toBeGreaterThan(0);
			expect(lot.z0 * on.hangar!.z).toBeLessThan(0);
			expect(Math.hypot(lot.x0 - on.hive!.x, lot.z0 - on.hive!.z)).toBeLessThan(200);
		}
	});

	it('stands clear among the ruins, facing a street, in ten towns', () => {
		expect(TEN.flatMap(checkPlace)).toEqual([]);
	});

	it('is somewhere else in each of ten towns, always the same building', () => {
		const at = TEN.map((s) => layoutOf(s).hangar!);
		expect(at.every(Boolean)).toBe(true);
		const near = at.flatMap((a, i) =>
			at.slice(i + 1).flatMap((b) => (Math.hypot(a.x - b.x, a.z - b.z) < 20 ? [[a, b]] : []))
		);
		expect(near).toEqual([]);
		const sizes = new Set(
			at.map((h) =>
				JSON.stringify(hangarSolids({ x: 0, z: 0, yaw: 0 * h.yaw }).walls.map((b) => b.half))
			)
		);
		expect(sizes.size).toBe(1);
		expect(hangarSolids(at[0]!).walls.length).toBeGreaterThan(3);
	});

	it('is in a quarter of the town its seed alone gives, and every quarter has its turn', () => {
		const many = Array.from({ length: 64 }, (_, k) => hangarQuarter(k + 1));
		expect(new Set(many.map((q) => `${q.x},${q.z}`)).size).toBe(4);
		// Always one, even in a town with no street to face.
		const { x, z } = hangarQuarter(3);
		const alone = layHangar({ seed: 3, streets: [], roads: [], built: [] });
		expect([Math.sign(alone.x), Math.sign(alone.z)]).toEqual([x, z]);
	});

	it('is got to from the middle of town, and walls nothing in', () => {
		expect([2, 5].flatMap(checkReach)).toEqual([]);
	});

	it('lets an Enforcer walk in and out', () => {
		expect([2, 5].flatMap(checkEnforcer)).toEqual([]);
	});

	it('asks about 30 scrap in three stages, each told as what is left of it', () => {
		const sum = ALPHA_HANGAR.stages.reduce((a: number, b) => a + b, 0);
		expect([ALPHA_HANGAR.stages.length, sum]).toEqual([3, 30]);
		expect(hangarOfferPrice({ uncoveredAt: 0, stage: 1, paid: 4 })).toBe(6);
		expect(hangarOfferPrice({ uncoveredAt: 0, stage: 3, paid: 0 })).toBeNull();
		expect(hangarOfferPrice({ stage: 0, paid: 0 })).toBeNull();
	});
});
