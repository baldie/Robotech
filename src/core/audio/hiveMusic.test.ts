// How long somebody has been about the Invid hive (#4520): in, out and through its ways in.
import { describe, expect, it } from 'vitest';
import { HIVE } from '../earth/hive';
import { STEP_MS } from '../loop';
import { HIVE_MUSIC, NO_LINGER, stepHiveLinger } from './hiveMusic';

const hive = { x: -120, z: 300 };
/** `sec` seconds on from `was`, `off(s)` m out from its middle at each moment. */
const spend = (was: typeof NO_LINGER, sec: number, off: (s: number) => number, y = 0) => {
	for (let ms = 0; ms < sec * 1000; ms += STEP_MS)
		was = stepHiveLinger(was, hive, { x: hive.x + off(ms / 1000), y, z: hive.z }, STEP_MS);
	return was;
};
const long = HIVE_MUSIC.lingerMs / 1000 + 0.1;

describe('lingering about the hive (#4520)', () => {
	it('counts outside it, inside it, and straight on through a way in', () => {
		const outside = HIVE.reach - 5;
		expect(spend(NO_LINGER, long, () => outside).on).toBe(true);
		expect(spend(NO_LINGER, long, () => 5).on).toBe(true);
		const half = spend(NO_LINGER, long / 2, () => outside);
		expect(half.on).toBe(false);
		expect(spend(half, long / 2, () => 5).on).toBe(true);
	});

	it('is nothing to a quick ride past, to anybody far off or high over it, or with no hive', () => {
		// Right across all of it at 20 m/s, and away.
		const across = (s: number) => -150 + 20 * s;
		let was = NO_LINGER;
		for (let s = 0; s < 15; s += 0.5) {
			was = spend(was, 0.5, (t) => across(s + t));
			expect(was.on).toBe(false);
		}
		expect(spend(was, 10, () => 150)).toBe(NO_LINGER);
		expect(spend(NO_LINGER, long, () => HIVE_MUSIC.near + 1)).toBe(NO_LINGER);
		expect(spend(NO_LINGER, long, () => 0, HIVE_MUSIC.up + 1)).toBe(NO_LINGER);
		expect(stepHiveLinger(NO_LINGER, undefined, { x: 0, y: 0, z: 0 }, STEP_MS)).toBe(NO_LINGER);
	});

	it('outlasts a step outside, and is over once they have gone', () => {
		const on = spend(NO_LINGER, long, () => 5);
		const away = spend(on, HIVE_MUSIC.leaveMs / 2000, () => 200);
		expect(away.on).toBe(true);
		expect(spend(away, 1, () => 5).on).toBe(true);
		expect(spend(on, HIVE_MUSIC.leaveMs / 1000 + 0.1, () => 200)).toEqual(NO_LINGER);
	});
});
