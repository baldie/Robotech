import { describe, expect, it } from 'vitest';
import { effectivePrefs, loadSaved, PREFS_KEY, savePrefs, togglePref, urlOverrides } from './prefs';

function memory(initial?: string) {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(PREFS_KEY, initial);
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value)
	};
}
const saved = (store: ReturnType<typeof memory>) => JSON.parse(store.data.get(PREFS_KEY)!);

describe('control prefs (#128)', () => {
	it('defaults to W-down and the wheel forward-opens', () => {
		expect(loadSaved(memory())).toEqual({ invertPitch: false, invertWheel: false });
	});
	it('round-trips through the store', () => {
		const store = memory();
		savePrefs(store, { invertPitch: true, invertWheel: false });
		expect(loadSaved(store)).toEqual({ invertPitch: true, invertWheel: false });
	});
	it('reads defaults from a corrupt, blocked or missing store, and never throws', () => {
		expect(loadSaved(memory('{nope'))).toEqual({ invertPitch: false, invertWheel: false });
		expect(loadSaved(memory('"yes"')).invertPitch).toBe(false);
		expect(loadSaved(memory('{"invertPitch":"true"}')).invertPitch).toBe(false);
		const refusing = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(loadSaved(refusing)).toEqual({ invertPitch: false, invertWheel: false });
		expect(() => savePrefs(refusing, { invertPitch: true, invertWheel: true })).not.toThrow();
		expect(loadSaved(null)).toEqual({ invertPitch: false, invertWheel: false });
	});
});

describe('URL overrides (#128 review)', () => {
	it('forces either way: invert and normal', () => {
		expect(urlOverrides('')).toEqual({});
		expect(urlOverrides('?pitch=invert')).toEqual({ invertPitch: true });
		expect(urlOverrides('?pitch=normal&wheel=invert')).toEqual({
			invertPitch: false,
			invertWheel: true
		});
		expect(urlOverrides('?wheel=normal')).toEqual({ invertWheel: false });
		expect(urlOverrides('?pitch=sideways')).toEqual({});
	});
	it('wins over what is stored, in both directions', () => {
		const stored = { invertPitch: true, invertWheel: false };
		expect(effectivePrefs(stored, urlOverrides('?pitch=normal&wheel=invert'))).toEqual({
			invertPitch: false,
			invertWheel: true
		});
		expect(effectivePrefs(stored, {})).toEqual(stored);
	});
	it('never leaks into storage: toggling the other setting keeps the overridden one as stored', () => {
		const store = memory(JSON.stringify({ invertPitch: false, invertWheel: false }));
		const overrides = urlOverrides('?pitch=invert');
		const next = togglePref(loadSaved(store), overrides, 'invertWheel');
		expect(next).toEqual({ invertPitch: false, invertWheel: true });
		savePrefs(store, next!);
		expect(saved(store)).toEqual({ invertPitch: false, invertWheel: true });
		expect(effectivePrefs(next!, overrides)).toEqual({ invertPitch: true, invertWheel: true });
	});
	it('refuses to toggle a setting the link holds', () => {
		const stored = { invertPitch: false, invertWheel: false };
		expect(togglePref(stored, { invertPitch: true }, 'invertPitch')).toBeNull();
	});
});
