import { describe, expect, it } from 'vitest';
import { legOf } from './transform';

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
