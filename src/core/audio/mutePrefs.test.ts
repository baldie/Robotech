import { describe, expect, it } from 'vitest';
import { loadMute, MUTE_KEY, saveMute } from './mutePrefs';

const memory = (initial?: string) => {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(MUTE_KEY, initial);
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v)
	};
};

describe('mute prefs', () => {
	it('reads nothing muted from an empty, missing or corrupt store', () => {
		const none = { music: false, sound: false };
		expect(loadMute(memory())).toEqual(none);
		expect(loadMute(null)).toEqual(none);
		expect(loadMute(memory('{nope'))).toEqual(none);
		expect(loadMute(memory('7'))).toEqual(none);
	});
	it('keeps the two apart and round-trips them', () => {
		const store = memory();
		saveMute(store, { music: true, sound: false });
		expect(loadMute(store)).toEqual({ music: true, sound: false });
		saveMute(store, { music: false, sound: true });
		expect(loadMute(store)).toEqual({ music: false, sound: true });
	});
	it('never throws when the store refuses', () => {
		const refusing = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('quota');
			}
		};
		expect(() => saveMute(refusing, { music: true, sound: true })).not.toThrow();
		expect(loadMute(refusing)).toEqual({ music: false, sound: false });
	});
});
