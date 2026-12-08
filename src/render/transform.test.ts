import { describe, expect, it } from 'vitest';
import { BATTLOID_MARKS, clipSeconds, legOf } from './transform';

describe('legOf (#218)', () => {
	it('sorts the guardian asset leg pivots by side, and nothing else', () => {
		expect(legOf('Transform:Bone.LEG.UPPER.R_24')).toBe('R');
		expect(legOf('Transform:Bone.LEG.LOWER.R_22')).toBe('R');
		expect(legOf('Transform:Exhaust.UPPER.R_15')).toBe('R');
		expect(legOf('GearDoor.MainR')).toBe('R');
		expect(legOf('Transform:Bone.LEG.UPPER.L_148')).toBe('L');
		expect(legOf('Transform:Bone.LEG.LOWERx.L_146')).toBe('L');
		expect(legOf('Transform:Exhaust.LOWERx.L_142')).toBe('L');
		expect(legOf('GearDoor.MainL')).toBe('L');
		expect(legOf('Transform:Bone.Wing.R.Broid_117')).toBeNull();
		expect(legOf('Transform:Shoulder_Joint_R_85')).toBeNull();
		expect(legOf('Transform:GUN_Bone_8')).toBeNull();
		expect(legOf('GearDoor.NoseL')).toBeNull();
	});
});

describe('clipSeconds (#219)', () => {
	it('is unused on the Guardian clip', () => {
		expect(clipSeconds(false, 0.5, 0)).toBeNull();
	});

	it('runs the Guardian half to its mark, then skips the hold and stands', () => {
		expect(clipSeconds(true, 0, 0)).toBe(0);
		expect(clipSeconds(true, 1, 0)).toBeCloseTo(BATTLOID_MARKS.guardian, 9);
		expect(clipSeconds(true, 1, 0.001)).toBeCloseTo(BATTLOID_MARKS.stand, 1);
		expect(clipSeconds(true, 1, 1)).toBeCloseTo(BATTLOID_MARKS.battloid, 9);
	});
});
