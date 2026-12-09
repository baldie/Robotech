import { expect, it } from 'vitest';
import { LOCK_WIDE, lockPose } from './lockReticle';

it('shows nothing with no lock building (#221)', () => {
	expect(lockPose(null)).toBeNull();
	expect(lockPose({ progress: 0, locked: false })).toBeNull();
});

it('closes in from wide and turns as the lock builds, then snaps tight', () => {
	const start = lockPose({ progress: 0.01, locked: false })!;
	const half = lockPose({ progress: 0.5, locked: false })!;
	expect(start.scale).toBeCloseTo(LOCK_WIDE, 1);
	expect(half.scale).toBeLessThan(start.scale);
	expect(half.turn).toBeCloseTo(45);
	expect(lockPose({ progress: 1, locked: true })).toEqual({ scale: 1, turn: 0, locked: true });
});
