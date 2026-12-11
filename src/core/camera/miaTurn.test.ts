import { describe, expect, it } from 'vitest';
import { length, sub, type Vec3 } from '../math';
import { MIA_TIMELINE, type Mia } from '../death/death';
import {
	killerAngle,
	MIA_TURN,
	miaScreenMs,
	miaTurnProgress,
	turnToKiller,
	type TurnView
} from './miaTurn';

const at: Vec3 = { x: 0, y: 50, z: 0 };
const UP: Vec3 = { x: 0, y: 1, z: 0 };
/** The chase seat: 32 behind (south), 8 up, looking at the machine, heading north (+z). */
const chase: TurnView = { eye: { x: 0, y: 58, z: -32 }, target: at, up: UP };
const killedBy = (from: Vec3 | null): Mia => ({ atMs: 0, afoot: false, at, from });
/** The heading's compass bearing in degrees from +z toward +x. */
const bearing = (v: TurnView) => {
	const d = sub(v.target, v.eye);
	return (Math.atan2(d.x, d.z) * 180) / Math.PI;
};

describe('the MIA camera turns to the killer (#771)', () => {
	it('swings the view until it faces the shooter, from any side', () => {
		for (const [from, want] of [
			[{ x: 100, y: 50, z: 0 }, 90],
			[{ x: -100, y: 50, z: 0 }, -90],
			[{ x: 0, y: 50, z: -100 }, 180],
			[{ x: 70, y: 90, z: 70 }, 45]
		] as const) {
			const v = turnToKiller(chase, killedBy(from), 1);
			expect(Math.abs(((bearing(v) - want + 540) % 360) - 180)).toBeLessThan(1e-6);
		}
	});

	it('keeps the horizon level and the distance to the machine: it orbits, it does not drift', () => {
		const v = turnToKiller(chase, killedBy({ x: 100, y: 50, z: 30 }), 1);
		expect(v.eye.y).toBeCloseTo(chase.eye.y, 9);
		expect(v.up).toEqual(UP);
		expect(length(sub(v.eye, at))).toBeCloseTo(length(sub(chase.eye, at)), 9);
		expect(v.target).toEqual(at);
	});

	it('goes the short way round, and part of the way at part of the progress', () => {
		const half = turnToKiller(chase, killedBy({ x: 100, y: 50, z: 0 }), 0.5);
		expect(bearing(half)).toBeCloseTo(45, 6);
		const back = turnToKiller(chase, killedBy({ x: -100, y: 50, z: 0 }), 0.5);
		expect(bearing(back)).toBeCloseTo(-45, 6);
	});

	it('turns an on-foot shoulder seat, a street seat and a tilted up the same way', () => {
		const shoulder: TurnView = {
			eye: { x: 1, y: 52, z: -4 },
			target: { x: 0, y: 51, z: 6 },
			up: UP
		};
		const v = turnToKiller(shoulder, killedBy({ x: 0, y: 50, z: -90 }), 1);
		const d = sub(v.target, v.eye);
		expect(d.z).toBeLessThan(0);
		expect(Math.abs(d.x)).toBeLessThan(1e-6);
		// Eye-to-target pitch is kept.
		expect(d.y / Math.hypot(d.x, d.z)).toBeCloseTo(-1 / Math.hypot(1, 10), 9);
	});

	it('leaves the view alone with no killer, no progress, or a shooter straight overhead', () => {
		expect(turnToKiller(chase, killedBy(null), 1)).toBe(chase);
		expect(turnToKiller(chase, null, 1)).toBe(chase);
		expect(turnToKiller(chase, killedBy({ x: 100, y: 50, z: 0 }), 0)).toBe(chase);
		expect(killerAngle(chase, at, { x: 0, y: 500, z: 0 })).toBe(0);
	});

	it('is the same view whatever the shooter does afterwards: it reads the recorded spot', () => {
		const mia = killedBy({ x: 100, y: 50, z: 0 });
		const a = turnToKiller(chase, mia, 1);
		const b = turnToKiller(chase, { ...mia }, 1);
		expect(a).toEqual(b);
	});
});

describe('the swing’s timing', () => {
	const t = MIA_TIMELINE;
	it('runs on what the player sees: the slow blow, then real time, done by the stamp', () => {
		expect(miaScreenMs(0)).toBe(0);
		expect(miaScreenMs(t.slowMs)).toBeCloseTo(t.slowMs / t.slowScale, 9);
		expect(miaScreenMs(t.slowMs + 100)).toBeCloseTo(t.slowMs / t.slowScale + 100, 9);
		expect(miaTurnProgress(null)).toBe(0);
		expect(miaTurnProgress(0)).toBe(0);
		expect(miaTurnProgress(t.stampMs)).toBe(1);
		expect(MIA_TURN.turnMs).toBeLessThanOrEqual(miaScreenMs(t.stampMs));
	});

	it('eases in and out and never goes back', () => {
		let last = 0;
		for (let ms = 0; ms <= 900; ms += 10) {
			const k = miaTurnProgress(ms);
			expect(k).toBeGreaterThanOrEqual(last);
			last = k;
		}
		expect(miaTurnProgress(t.slowMs / 2)).toBeGreaterThan(0);
		expect(miaTurnProgress(t.slowMs / 2)).toBeLessThan(0.5);
	});

	it('cuts at once under reduced motion', () => {
		expect(miaTurnProgress(1, true)).toBe(1);
		expect(miaTurnProgress(null, true)).toBe(0);
	});
});
