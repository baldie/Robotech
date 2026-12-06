import { describe, expect, it } from 'vitest';
import { loadPrefs, PREFS_KEY, savePrefs } from './prefs';

function memory(initial?: string) {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(PREFS_KEY, initial);
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value)
	};
}

describe('control prefs (#128)', () => {
	it('defaults to W-down and the wheel forward-opens', () => {
		expect(loadPrefs(memory(), '')).toEqual({ invertPitch: false, invertWheel: false });
	});
	it('round-trips through the store', () => {
		const store = memory();
		savePrefs(store, { invertPitch: true, invertWheel: false });
		expect(loadPrefs(store, '')).toEqual({ invertPitch: true, invertWheel: false });
	});
	it('lets the URL override what is stored', () => {
		const store = memory(JSON.stringify({ invertPitch: false, invertWheel: false }));
		expect(loadPrefs(store, '?pitch=invert&wheel=invert')).toEqual({
			invertPitch: true,
			invertWheel: true
		});
	});
	it('reads defaults from a corrupt, blocked or missing store, and never throws', () => {
		expect(loadPrefs(memory('{nope'), '')).toEqual({ invertPitch: false, invertWheel: false });
		expect(loadPrefs(memory('"yes"'), '').invertPitch).toBe(false);
		expect(loadPrefs(memory('{"invertPitch":"true"}'), '').invertPitch).toBe(false);
		const refusing = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(loadPrefs(refusing, '')).toEqual({ invertPitch: false, invertWheel: false });
		expect(() => savePrefs(refusing, { invertPitch: true, invertWheel: true })).not.toThrow();
		expect(loadPrefs(null, '?pitch=invert').invertPitch).toBe(true);
	});
});
