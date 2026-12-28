// A wave staged part of its way down out of the sky, for a capture (#3431): plain data on the start.
import { describe, expect, it } from 'vitest';
import { inSky } from '../earth/arrivals';
import { play, skyRules } from '../earth/skyfall.checks';
import { pickShotSky } from '../earth/skyPose';
import { isRunStart, startRun, type RunStart } from './start';

const from = (...stages: unknown[]) => ({ from: 'deck', speed: 0, stages }) as RunStart;

describe('`?shotsky=N`, for a capture (#3431)', () => {
	it('is so many seconds, and nothing else', () => {
		expect(pickShotSky('?shotsky=20')).toEqual({ kind: 'sky', s: 20 });
		expect(['', '?shotsky=x', '?shotsky=-2', '?shotsky=500'].map(pickShotSky)).toEqual([
			null,
			null,
			null,
			null
		]);
		expect(isRunStart(from({ kind: 'sky', s: 12 }))).toBe(true);
		expect(isRunStart(from({ kind: 'sky', s: 'late' }))).toBe(false);
	});

	it('has the wave just where it would be by then', () => {
		const rules = skyRules(5, '&wave=3');
		const staged = startRun(rules, from({ kind: 'sky', s: 12 })).scouts!;
		expect(staged.every(inSky)).toBe(true);
		const played = play(startRun(rules, from()), 12, rules).scouts!;
		staged.forEach((s, k) => {
			const [a, b] = [s.position, played[k]!.position];
			expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.5);
		});
	});
});
