import { describe, expect, it } from 'vitest';
import {
	BACKDROP_WAIT_MS,
	BREACH_WAIT_FRAME,
	breachWaitFrame,
	shotDeadlineMs,
	waitForBackdrop,
	waitForFlag
} from './capture.ts';
import { shardOf } from './shard.ts';
import { SHOTS } from './shots.ts';

describe('shotDeadlineMs', () => {
	it('scales with the frames a shot steps, so long shots get room (#150)', () => {
		// The deck shot stepped 60 frames and took up to 190 s on a slow runner;
		// at 48 ms a frame it steps 23 (#287), each costing what a frame did.
		const deck = SHOTS.find((s) => s.name === 'deck')!;
		expect(shotDeadlineMs(deck)).toBeGreaterThanOrEqual(30_000 + 23 * 6_400);
		const title = SHOTS.find((s) => s.name === 'title')!;
		expect(shotDeadlineMs(title)).toBeLessThan(shotDeadlineMs(deck));
	});

	it('gives every shot at least 2x what the slowest runner measured per frame (~3.2 s)', () => {
		for (const shot of SHOTS) {
			expect(shotDeadlineMs(shot) / shot.frame).toBeGreaterThanOrEqual(2 * 3_200);
		}
	});

	it('the shots of every shard fit inside its visual job with room for setup', () => {
		// Each shard job's timeout-minutes is 40 (ci.yml): 10 left for npm ci,
		// the browser install and the build. Raised from 25 of 35 for the city's
		// three shots (#244); real runs take a third of their deadlines. The
		// shots split over three shard jobs (ci.yml's matrix), so the budget is
		// a shard's, not the whole list's (#1046).
		for (let i = 1; i <= 3; i++) {
			const total = shardOf(SHOTS, i, 3).reduce((sum, s) => sum + shotDeadlineMs(s), 0);
			expect(total).toBeLessThanOrEqual(30 * 60_000);
		}
	});
});

describe('waitForBackdrop (#161 review)', () => {
	/** Just the part of a Playwright page it uses: the flag, read per poll. */
	const page = (raisedAfter: number) => {
		let polls = 0;
		return { evaluate: async () => ++polls > raisedAfter };
	};

	it('returns once the game raises the backdrop flag', async () => {
		expect(await waitForBackdrop(page(2), 2_000, 5)).toBe(true);
	});

	it('gives up after its timeout rather than hang on a stalled image', async () => {
		const start = Date.now();
		expect(await waitForBackdrop(page(Infinity), 100, 5)).toBe(false);
		expect(Date.now() - start).toBeLessThan(1_000);
	});

	it('waits about 8 s at most, well inside every shot deadline', () => {
		expect(BACKDROP_WAIT_MS).toBeLessThanOrEqual(8_000);
		for (const shot of SHOTS) expect(BACKDROP_WAIT_MS).toBeLessThan(shotDeadlineMs(shot) / 4);
	});
});

describe('the breach wait (#201 review)', () => {
	it('waits for the named flag, and gives up on time', async () => {
		const seen: string[] = [];
		const page = {
			evaluate: async (expression: string) => {
				seen.push(expression);
				return seen.length > 2;
			}
		};
		expect(await waitForFlag(page, '__robotechBreachSettled', 2_000, 5)).toBe(true);
		expect(seen[0]).toContain('__robotechBreachSettled');
		const stalled = { evaluate: async () => false };
		expect(await waitForFlag(stalled, '__robotechBreachSettled', 100, 5)).toBe(false);
	});

	it('waits once every paint job has been queued, before any shot input or shot frame', () => {
		// The breach queues its four texture jobs one a frame from the first frame.
		expect(BREACH_WAIT_FRAME).toBeGreaterThanOrEqual(5);
		for (const shot of SHOTS) {
			const at = breachWaitFrame(shot);
			expect(at).not.toBeNull();
			expect(at!).toBeLessThanOrEqual(shot.frame);
			for (const step of shot.steps ?? []) expect(at!).toBeLessThanOrEqual(step.frame);
		}
	});

	it('does not wait in a shot too short to have queued the jobs', () => {
		expect(breachWaitFrame({ frame: 3, steps: [] })).toBeNull();
		// Nor one with input before it: stepping past that input would overshoot.
		expect(breachWaitFrame({ frame: 30, steps: [{ frame: 2, press: ['Space'] }] })).toBeNull();
	});
});
