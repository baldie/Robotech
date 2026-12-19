import { describe, expect, it } from 'vitest';
import { pickBiome, wantsChase } from './city/pick';
import {
	loadStartCity,
	saveStartCity,
	START_CITY_KEY,
	startCityRow,
	startCitySearch,
	startCityShown
} from './startCity';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

const refusing = {
	getItem: () => {
		throw new Error('blocked');
	},
	setItem: () => {
		throw new Error('blocked');
	},
	removeItem: () => {
		throw new Error('blocked');
	}
};

describe('Start in city (#2024)', () => {
	it('shows only on an unlocked device', () => {
		expect(startCityShown(false)).toBe(false);
		expect(startCityShown(true)).toBe(true);
	});

	it('is off by default, and remembered on the device', () => {
		const store = memory();
		expect(loadStartCity(store, true)).toBe(false);
		saveStartCity(store, true);
		expect(store.data.get(START_CITY_KEY)).toBe('1');
		expect(loadStartCity(store, true)).toBe(true);
		saveStartCity(store, false);
		expect(store.data.has(START_CITY_KEY)).toBe(false);
		expect(loadStartCity(store, true)).toBe(false);
	});

	it('is ignored on a locked device, so a friend never keeps it', () => {
		expect(loadStartCity(memory({ [START_CITY_KEY]: '1' }), false)).toBe(false);
	});

	it('reads a blocked or missing store as off, and never throws', () => {
		expect(loadStartCity(refusing, true)).toBe(false);
		expect(loadStartCity(null, true)).toBe(false);
		expect(() => saveStartCity(refusing, true)).not.toThrow();
	});

	it('on: the run opens in the city, with the waves (the chase start)', () => {
		const search = startCitySearch('', true);
		expect(pickBiome(search)).toBe('city');
		expect(wantsChase(search)).toBe(true);
		// Other link words stay.
		const kept = new URLSearchParams(startCitySearch('?seed=4', true));
		expect(kept.get('seed')).toBe('4');
		expect(pickBiome(`?${kept}`)).toBe('city');
	});

	it('off: the run opens in space, the link untouched', () => {
		expect(startCitySearch('', false)).toBe('');
		expect(startCitySearch('?seed=4', false)).toBe('?seed=4');
		expect(pickBiome(startCitySearch('', false))).toBe('space');
	});

	it('a biome= or at= word in the link wins over the stored pick', () => {
		expect(startCitySearch('?biome=space', true)).toBe('?biome=space');
		expect(pickBiome(startCitySearch('?biome=space', true))).toBe('space');
		expect(startCitySearch('?biome=city', true)).toBe('?biome=city');
		expect(startCitySearch('?at=arrival&biome=city', true)).toBe('?at=arrival&biome=city');
	});

	it('the menu row: the stored pick, a pending reload, the link locking it', () => {
		expect(startCityRow('', false, false)).toMatchObject({
			checked: false,
			locked: false,
			pending: false
		});
		const flipped = startCityRow('', false, true);
		expect(flipped).toMatchObject({ checked: true, locked: false, pending: true });
		expect(flipped.about).toContain('on after reload');
		const linked = startCityRow('?biome=city', false, false);
		expect(linked).toMatchObject({ checked: true, locked: true, pending: false });
		expect(linked.about).toContain('set by the link (?biome=city)');
		expect(startCityRow('?biome=space', false, true)).toMatchObject({
			checked: false,
			locked: true,
			pending: false
		});
	});
});
