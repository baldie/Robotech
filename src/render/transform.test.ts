import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { BATTLOID_MARKS, clipSeconds, legOf, solveReach } from './transform';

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

describe('the reach (#701): two bones carry the fist to the opening', () => {
	const s = new Vector3(0, 0, 0);
	const e = new Vector3(0, -2, 0);
	const f = new Vector3(0, -2, -3);
	const apply = (t: Vector3) => {
		const upper = new Quaternion();
		const fore = new Quaternion();
		const elbow = new Vector3();
		solveReach(s, e, f, t, upper, fore, elbow);
		// The forearm turns about the old elbow, then lands on the new one.
		const fist = elbow.add(f.subtract(e).rotateByQuaternionToRef(fore, new Vector3()));
		return { upper, elbow, fist };
	};

	it('lands the fist on a point within reach, the bones their own length', () => {
		const t = new Vector3(1, -1, -3);
		const { elbow, fist, upper } = apply(t);
		expect(Vector3.Distance(fist, t)).toBeLessThan(1e-4);
		expect(Vector3.Distance(s, elbow)).toBeCloseTo(2, 4);
		expect(Vector3.Distance(elbow, fist)).toBeCloseTo(3, 4);
		// The upper arm's turn takes the old elbow to the new.
		const turned = e.rotateByQuaternionToRef(upper, new Vector3());
		expect(Vector3.Distance(turned, elbow)).toBeLessThan(1e-4);
	});

	it('stops at the arm’s length toward a point past it', () => {
		const t = new Vector3(0, 0, -20);
		const { fist } = apply(t);
		expect(fist.length()).toBeCloseTo(5, 2);
		expect(fist.z).toBeLessThan(-4.9);
	});

	it('leaves the arm as it is aimed at where the fist already is', () => {
		const { elbow, fist } = apply(f.clone());
		expect(Vector3.Distance(elbow, e)).toBeLessThan(1e-3);
		expect(Vector3.Distance(fist, f)).toBeLessThan(1e-3);
	});
});
