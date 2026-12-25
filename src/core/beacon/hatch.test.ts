// The Destroid's floor hatch (#1030): a sample of seeded cities. Every seed is in hatch.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { hatchPropChecks, hatchChecks, hatchFoeClearChecks } from './hatch.checks';
import { HATCH, pickHatch, type HatchSite } from './hatch';

describe('the floor hatch site (#1030), a sample', () => {
	hatchChecks([5], [true]);

	it('none far enough: null; none in range: the farthest past the minimum', () => {
		const near: HatchSite[] = [{ at: { x: 100, y: 0, z: 0 }, yaw: 0 }];
		expect(pickHatch(near, { x: 0, y: 0, z: 0 })).toBeNull();
		const far: HatchSite[] = [
			{ at: { x: 1500, y: 0, z: 0 }, yaw: 0 },
			{ at: { x: 2000, y: 0, z: 0 }, yaw: 0 }
		];
		expect(pickHatch(far, { x: 0, y: 0, z: 0 })!.at.x).toBe(2000);
	});
});

describe('the hatch clear of foes (#1181)', () => {
	hatchFoeClearChecks();
	const beacon = { x: 0, y: 0, z: 0 };
	const site = (x: number): HatchSite => ({ at: { x, y: 0, z: 0 }, yaw: 0 });
	const sites = [site(480), site(600), site(1000), site(1400)];
	const foe = (x: number, z = 0) => ({ x, y: 9, z });

	it('a foe on the best site moves the pick to the next best in the band', () => {
		expect(pickHatch(sites, beacon)!.at.x).toBe(480);
		expect(pickHatch(sites, beacon, [foe(480, 5)])!.at.x).toBe(600);
		// Just outside the clear radius: no matter.
		expect(pickHatch(sites, beacon, [foe(480, HATCH.clear + HATCH.foeClear)])!.at.x).toBe(480);
	});

	it('every site in the band blocked: the nearest clear one farther out', () => {
		expect(pickHatch(sites, beacon, [foe(480), foe(600)])!.at.x).toBe(1000);
		expect(pickHatch(sites, beacon, [foe(480), foe(600), foe(1000)])!.at.x).toBe(1400);
	});

	it("every site blocked: today's pick, foes or not", () => {
		const all = sites.map((s) => foe(s.at.x));
		expect(pickHatch(sites, beacon, all)).toEqual(pickHatch(sites, beacon));
	});
});

describe('nothing on the hatch (#1129, #3077), a sample', () => {
	// City 4's picks have cars on them: the bug, before they were cleared.
	hatchPropChecks([4], { picksHaveCars: true });
});
