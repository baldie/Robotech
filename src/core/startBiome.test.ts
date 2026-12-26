import { describe, expect, it } from 'vitest';
import { pickBiome, wantsChase } from './city/pick';
import {
	DEFAULT_START_BIOME,
	LEGACY_START_CITY_KEY,
	loadStartBiome,
	saveStartBiome,
	START_BIOME_KEY,
	START_BIOMES,
	startBiomeRow,
	startBiomeSearch,
	startBiomeShown,
	stepStartBiome
} from './startBiome';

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

describe('Start in biome picker (#2160)', () => {
	it('is hidden on a locked device and shown on an unlocked device', () => {
		expect(startBiomeShown(false)).toBe(false);
		expect(startBiomeShown(true)).toBe(true);
	});

	it('builds the menu choices from one table of biomes with Space (arrival) default and Macross City', () => {
		expect(START_BIOMES.map((b) => [b.id, b.label])).toEqual([
			['space', 'Space (arrival)'],
			['city', 'Macross City'],
			['earth', 'Earth'],
			['yard', 'Earth (yard)'],
			['opening', 'Earth (opening)']
		]);
		expect(DEFAULT_START_BIOME).toBe('space');
		expect(stepStartBiome('space')).toBe('city');
		expect(stepStartBiome('city')).toBe('earth');
		expect(stepStartBiome('earth')).toBe('yard');
		expect(stepStartBiome('yard' as never)).toBe('opening');
		expect(stepStartBiome('opening' as never)).toBe('space');
	});

	it('is Space (arrival) by default, and remembered on the device', () => {
		const store = memory();
		expect(loadStartBiome(store, true)).toBe('space');
		saveStartBiome(store, 'city');
		expect(store.data.get(START_BIOME_KEY)).toBe('city');
		expect(loadStartBiome(store, true)).toBe('city');
		saveStartBiome(store, 'space');
		expect(store.data.has(START_BIOME_KEY)).toBe(false);
		expect(loadStartBiome(store, true)).toBe('space');
	});

	it('is ignored on a locked device, so a friend never keeps a stored pick', () => {
		expect(loadStartBiome(memory({ [START_BIOME_KEY]: 'city' }), false)).toBe('space');
		expect(loadStartBiome(memory({ [LEGACY_START_CITY_KEY]: '1' }), false)).toBe('space');
	});

	it('migrates the old robotech.startcity=1 flag to Macross City', () => {
		const store = memory({ [LEGACY_START_CITY_KEY]: '1' });
		expect(loadStartBiome(store, true)).toBe('city');
		// Saving a new pick clears the legacy key.
		saveStartBiome(store, 'space');
		expect(store.data.has(LEGACY_START_CITY_KEY)).toBe(false);
		expect(loadStartBiome(store, true)).toBe('space');
	});

	it('reads an unknown stored value, blocked store, or missing store as the default', () => {
		expect(loadStartBiome(memory({ [START_BIOME_KEY]: 'moon' }), true)).toBe('space');
		expect(
			loadStartBiome(memory({ [START_BIOME_KEY]: 'moon', [LEGACY_START_CITY_KEY]: '1' }), true)
		).toBe('space');
		expect(loadStartBiome(refusing, true)).toBe('space');
		expect(loadStartBiome(null, true)).toBe('space');
		expect(() => saveStartBiome(refusing, 'city')).not.toThrow();
	});

	it('each option boots the matching biome (city keeps the waves via at=chase)', () => {
		const spaceSearch = startBiomeSearch('', 'space');
		expect(spaceSearch).toBe('');
		expect(pickBiome(spaceSearch)).toBe('space');
		expect(wantsChase(spaceSearch)).toBe(false);
		expect(startBiomeSearch('?seed=4', 'space')).toBe('?seed=4');

		const citySearch = startBiomeSearch('', 'city');
		expect(pickBiome(citySearch)).toBe('city');
		expect(wantsChase(citySearch)).toBe(true);
		const kept = new URLSearchParams(startBiomeSearch('?seed=4', 'city'));
		expect(kept.get('seed')).toBe('4');
		expect(pickBiome(`?${kept}`)).toBe('city');
	});

	it('Earth boots the town, and a link that asks for it wins over other city words (#2889)', () => {
		const search = startBiomeSearch('?seed=4', 'earth');
		expect(pickBiome(search)).toBe('earth');
		// Riding in, hunted (#2906): the played start, as the city's word is.
		expect(new URLSearchParams(search).get('at')).toBe('chase');
		expect(new URLSearchParams(search).get('seed')).toBe('4');
		expect(pickBiome('?biome=earth&interior=on')).toBe('earth');
	});

	it('Earth (yard) boots beyond the mesa, and a link to the yard shows its own row (#2905)', () => {
		const search = startBiomeSearch('?seed=4', 'yard');
		expect(pickBiome(search)).toBe('earth');
		expect(new URLSearchParams(search).get('at')).toBe('yard');
		expect(startBiomeRow('?biome=earth&at=yard', 'space', 'space').label).toBe('Earth (yard)');
		expect(startBiomeRow('?biome=earth&at=edge', 'space', 'space').label).toBe('Earth');
		expect(startBiomeRow('?biome=earth&at=chase', 'space', 'space').label).toBe('Earth');
	});

	it('a biome= or at= word in the link wins over the stored pick', () => {
		expect(startBiomeSearch('?biome=space', 'city')).toBe('?biome=space');
		expect(pickBiome(startBiomeSearch('?biome=space', 'city'))).toBe('space');
		expect(startBiomeSearch('?biome=city', 'city')).toBe('?biome=city');
		expect(startBiomeSearch('?at=arrival&biome=city', 'city')).toBe('?at=arrival&biome=city');
	});

	it('the menu row: the stored pick, a pending reload, and the link locking it', () => {
		expect(startBiomeRow('', 'space', 'space')).toMatchObject({
			label: 'Space (arrival)',
			locked: false,
			pending: false
		});
		const flipped = startBiomeRow('', 'space', 'city');
		expect(flipped).toMatchObject({
			label: 'Macross City',
			locked: false,
			pending: true
		});
		expect(flipped.about).toContain('Macross City after reload');
		const linkedCity = startBiomeRow('?biome=city', 'space', 'space');
		expect(linkedCity).toMatchObject({
			label: 'Macross City',
			locked: true,
			pending: false
		});
		expect(linkedCity.about).toContain('set by the link (?biome=city)');
		expect(startBiomeRow('?biome=space', 'space', 'city')).toMatchObject({
			label: 'Space (arrival)',
			locked: true,
			pending: false
		});
	});
});
