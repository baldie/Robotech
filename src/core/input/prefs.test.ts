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
const desk = { tilt: false };
const phone = { tilt: true };
const saved = (store: ReturnType<typeof memory>) => JSON.parse(store.data.get(PREFS_KEY)!);

describe('control prefs (#128)', () => {
	it('defaults to W-down and the wheel forward-opens', () => {
		expect(loadSaved(memory())).toEqual({ invertPitch: false, invertWheel: false, tilt: null });
	});
	it('round-trips through the store', () => {
		const store = memory();
		savePrefs(store, { invertPitch: true, invertWheel: false, tilt: false });
		expect(loadSaved(store)).toEqual({ invertPitch: true, invertWheel: false, tilt: false });
	});
	it('reads defaults from a corrupt, blocked or missing store, and never throws', () => {
		expect(loadSaved(memory('{nope'))).toEqual({
			invertPitch: false,
			invertWheel: false,
			tilt: null
		});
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
		expect(loadSaved(refusing)).toEqual({ invertPitch: false, invertWheel: false, tilt: null });
		expect(() =>
			savePrefs(refusing, { invertPitch: true, invertWheel: true, tilt: true })
		).not.toThrow();
		expect(loadSaved(null)).toEqual({ invertPitch: false, invertWheel: false, tilt: null });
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
		const stored = { invertPitch: true, invertWheel: false, tilt: null };
		expect(effectivePrefs(stored, urlOverrides('?pitch=normal&wheel=invert'), desk)).toEqual({
			invertPitch: false,
			invertWheel: true,
			tilt: false
		});
		expect(effectivePrefs(stored, {}, desk)).toEqual({ ...stored, tilt: false });
	});
	it('never leaks into storage: toggling the other setting keeps the overridden one as stored', () => {
		const store = memory(JSON.stringify({ invertPitch: false, invertWheel: false }));
		const overrides = urlOverrides('?pitch=invert');
		const next = togglePref(loadSaved(store), overrides, 'invertWheel', desk);
		expect(next).toEqual({ invertPitch: false, invertWheel: true, tilt: null });
		savePrefs(store, next!);
		expect(saved(store)).toEqual({ invertPitch: false, invertWheel: true });
		expect(effectivePrefs(next!, overrides, desk)).toEqual({
			invertPitch: true,
			invertWheel: true,
			tilt: false
		});
	});
	it('refuses to toggle a setting the link holds', () => {
		const stored = { invertPitch: false, invertWheel: false, tilt: null };
		expect(togglePref(stored, { invertPitch: true }, 'invertPitch', desk)).toBeNull();
		expect(togglePref(stored, { tilt: false }, 'tilt', phone)).toBeNull();
	});
});

describe('tilt to steer (#182)', () => {
	const fresh = { invertPitch: false, invertWheel: false, tilt: null };
	it('is on by default on a phone and off elsewhere, until the player chooses', () => {
		expect(effectivePrefs(fresh, {}, phone).tilt).toBe(true);
		expect(effectivePrefs(fresh, {}, desk).tilt).toBe(false);
	});
	it('a stored choice beats the device default, either way', () => {
		expect(effectivePrefs({ ...fresh, tilt: false }, {}, phone).tilt).toBe(false);
		expect(effectivePrefs({ ...fresh, tilt: true }, {}, desk).tilt).toBe(true);
	});
	it('toggling stores an explicit choice, flipped from what the player sees', () => {
		const store = memory();
		const off = togglePref(loadSaved(store), {}, 'tilt', phone);
		expect(off).toEqual({ ...fresh, tilt: false });
		savePrefs(store, off!);
		expect(loadSaved(store).tilt).toBe(false);
		expect(effectivePrefs(loadSaved(store), {}, phone).tilt).toBe(false);
		const on = togglePref(off!, {}, 'tilt', phone);
		expect(on!.tilt).toBe(true);
	});
	it('toggling another setting leaves the tilt choice to the device', () => {
		const next = togglePref(fresh, {}, 'invertPitch', phone);
		expect(next!.tilt).toBeNull();
		const store = memory();
		savePrefs(store, next!);
		expect(saved(store)).not.toHaveProperty('tilt');
	});
	it('reads a corrupt tilt value as no choice', () => {
		expect(loadSaved(memory('{"tilt":"yes"}')).tilt).toBeNull();
		expect(loadSaved(memory('{"tilt":true}')).tilt).toBe(true);
	});
	it('?touch=tilt and ?touch=drag force it for the visit', () => {
		expect(urlOverrides('?touch=tilt')).toEqual({ tilt: true });
		expect(urlOverrides('?touch=drag')).toEqual({ tilt: false });
		expect(urlOverrides('?touch=nonsense')).toEqual({});
		expect(effectivePrefs({ ...fresh, tilt: true }, urlOverrides('?touch=drag'), phone).tilt).toBe(
			false
		);
	});
});
