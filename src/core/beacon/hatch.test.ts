// The Destroid's floor hatch (#1030): a sample of seeded cities. Every seed is in hatch.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { hatchCarChecks, hatchChecks } from './hatch.checks';
import { pickHatch, type HatchSite } from './hatch';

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

describe('no car on the hatch (#1129), a sample', () => {
	// City 4's picks have cars on them: the bug, before they were cleared.
	hatchCarChecks([4], { picksHaveCars: true });
});
