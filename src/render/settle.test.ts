import { describe, expect, it } from 'vitest';
import {
	announceSettled,
	BACKDROP_SETTLED,
	BREACH_SETTLED,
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
