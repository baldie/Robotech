import { expect, it } from 'vitest';
import { LOCK_FAR, LOCK_NEAR, LOCK_WIDE, lockDim, lockFar, lockPose } from './lockReticle';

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

it('gives way with range so a far intruder shows through (David, 2026-12-09)', () => {
	expect(lockFar(null)).toBe(0);
	expect(lockFar(LOCK_NEAR)).toBe(0);
	expect(lockFar(LOCK_FAR)).toBe(1);
	expect(lockFar(LOCK_FAR * 3)).toBe(1);
	const near = lockDim(lockFar(100));
	const far = lockDim(lockFar(2000));
	expect(near).toEqual({ opacity: 1, size: 1 });
	expect(far.opacity).toBeLessThan(near.opacity);
	expect(far.size).toBeLessThan(near.size);
	expect(far.opacity).toBeGreaterThan(0.3);
});
