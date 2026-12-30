// The Dev section's Keep Protoculture Full (#4044) as the device remembers it.
// What it does to a run is core/net/fullTank.test.ts.
import { describe, expect, it } from 'vitest';
import { FULL_TANK_KEY, loadFullTank, saveFullTank } from './fullTank';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}
const refuse = () => {
	throw new Error('blocked');
};
const refusing = { getItem: refuse, setItem: refuse, removeItem: refuse };

describe('Keep Protoculture Full, stored (#4044)', () => {
	it('is off by default, remembered on an unlocked device, and ignored on a locked one', () => {
		const store = memory();
		saveFullTank(store, true);
		expect(store.data.get(FULL_TANK_KEY)).toBe('1');
		expect(loadFullTank(store, true)).toBe(true);
		expect(loadFullTank(store, false)).toBe(false);
		saveFullTank(store, false);
		expect(store.data.has(FULL_TANK_KEY)).toBe(false);
		expect(loadFullTank(store, true)).toBe(false);
	});

	it('is off with no store, a refusing one or an odd value', () => {
		expect(loadFullTank(refusing, false)).toBe(false);
		for (const store of [null, refusing, memory({ [FULL_TANK_KEY]: 'yes' })])
			expect(loadFullTank(store, true)).toBe(false);
		expect(() => saveFullTank(refusing, true)).not.toThrow();
	});
});
