import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	announceSettled,
	BACKDROP_SETTLED,
	BREACH_SETTLED,
	settleWhileMoving,
	settleWithin,
	type SettledTarget
} from './settle';

const later = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
const never = () => new Promise<void>(() => {});

describe('settleWithin', () => {
	it('says whether a promise settled in time, and never rejects', async () => {
		expect(await settleWithin(Promise.resolve(1), 50)).toBe(true);
		expect(await settleWithin(Promise.reject(new Error('404')), 50)).toBe(true);
		expect(await settleWithin(never(), 20)).toBe(false);
	});
});

describe('settleWhileMoving (#3010)', () => {
	afterEach(() => vi.useRealTimers());

	it('waits past its time for as long as something new keeps coming in', async () => {
		vi.useFakeTimers();
		let finish!: () => void;
		const slow = new Promise<void>((resolve) => (finish = resolve));
		let loaded = 0;
		let answer: boolean | null = null;
		void settleWhileMoving(slow, 5000, () => loaded).then((a) => (answer = a));
		for (let s = 0; s < 40; s++) {
			if (s % 4 === 0) loaded++;
			await vi.advanceTimersByTimeAsync(1000);
		}
		expect(answer, 'given up on a load still coming in').toBe(null);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		expect(answer).toBe(true);
		expect(vi.getTimerCount(), 'its timer goes with it').toBe(0);
	});

	it('gives up once nothing new has come for that long', async () => {
		vi.useFakeTimers();
		let loaded = 0;
		let answer: boolean | null = null;
		void settleWhileMoving(never(), 5000, () => loaded).then((a) => (answer = a));
		await vi.advanceTimersByTimeAsync(4000);
		loaded++;
		await vi.advanceTimersByTimeAsync(4000);
		expect(answer, 'the count starts over at the last thing in').toBe(null);
		await vi.advanceTimersByTimeAsync(3000);
		expect(answer).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('announceSettled', () => {
	it('raises the flag once every decorative load has settled, failed ones too', async () => {
		const target: SettledTarget = {};
		let finish!: () => void;
		const slow = new Promise<void>((resolve) => (finish = resolve));
		const done = announceSettled([slow, Promise.reject(new Error('404')), null], target);
		await later();
		expect(target[BACKDROP_SETTLED]).toBeFalsy();
		finish();
		await done;
		expect(target[BACKDROP_SETTLED]).toBe(true);
	});

	it('raises it straight away when there is nothing to wait for (`?earth=off`)', async () => {
		const target: SettledTarget = {};
		await announceSettled([null, undefined], target);
		expect(target[BACKDROP_SETTLED]).toBe(true);
	});

	it('never raises it for a load that hangs, and never blocks the caller', async () => {
		const target: SettledTarget = {};
		void announceSettled([never()], target);
		await later();
		expect(target[BACKDROP_SETTLED]).toBeFalsy();
	});
});

describe('announceSettled, the breach flag (#201 review)', () => {
	it('raises its own flag, and leaves the backdrop flag alone', async () => {
		const target: SettledTarget = {};
		let finish!: () => void;
		const painting = new Promise<void>((resolve) => (finish = resolve));
		const done = announceSettled([painting], target, BREACH_SETTLED);
		await later();
		expect(target[BREACH_SETTLED]).toBeFalsy();
		finish();
		await done;
		expect(target[BREACH_SETTLED]).toBe(true);
		expect(target[BACKDROP_SETTLED]).toBeFalsy();
	});
});
