import { describe, expect, it } from 'vitest';
import {
	bootGraphicsSearch,
	GRAPHICS,
	GRAPHICS_KEY,
	graphicsRows,
	loadGraphics,
	saveGraphics,
	toggleGraphics
} from './graphics';
import { pickCityInk, pickGlints } from '../core/city/pick';
import { pickCityRough } from './city/roughness';
import { pickCityLights } from './city/cityLights';
import { sheenDefines } from './city/sheen';

const ALL = GRAPHICS.map((effect) => effect.id);
/** A stored experiment beside them, as David may have one: it must survive a switch. */
const TRIED = '?hitring=on';

function memory(raw: string | null = null) {
	let kept = raw;
	return {
		getItem: (key: string) => (key === GRAPHICS_KEY ? kept : null),
		setItem: (_: string, value: string) => void (kept = value)
	};
}
const ids = (search: string, lowPower: boolean) =>
	graphicsRows(search, search, lowPower, [], []).map((row) => row.id);

describe('Options > Graphics (#2445)', () => {
	it('changes nothing for a player who never opens it', () => {
		const off = loadGraphics(memory());
		expect(off).toEqual([]);
		for (const search of ['', '?biome=city', TRIED])
			expect(bootGraphicsSearch(search, search, off)).toBe(search);
	});

	it('offers only what the device draws: no bloom or film on a phone', () => {
		expect(ids('', false)).toEqual(ALL);
		expect(ids('', true)).toEqual(ALL.filter((id) => id !== 'bloom' && id !== 'film'));
	});

	it('names a phone’s shafts by what it draws of them: the fog', () => {
		const label = (lowPower: boolean) =>
			graphicsRows('', '', lowPower, [], []).find((row) => row.id === 'shafts')?.label;
		expect(label(false)).toBe('Light shafts and street fog');
		expect(label(true)).toBe('Street fog');
	});

	it('turns each effect off, and no other, over a stored experiment too', () => {
		for (const lowPower of [false, true])
			for (const search of ['', TRIED])
				for (const { id } of GRAPHICS) {
					const booted = bootGraphicsSearch('', search, [id]);
					if (search) expect(booted).toContain('hitring=on');
					for (const other of GRAPHICS)
						expect(other.drawn(booted, lowPower), `${other.id} with ${id} off`).toBe(
							other.id !== id && other.drawn(search, lowPower)
						);
				}
	});

	it('survives a restart, and drops what is not an effect', () => {
		const store = memory();
		saveGraphics(store, toggleGraphics(toggleGraphics([], 'shafts'), 'shadows'));
		expect(loadGraphics(store)).toEqual(['shadows', 'shafts']);
		expect(toggleGraphics(['shadows', 'shafts'], 'shadows')).toEqual(['shafts']);
		for (const odd of ['{', 'null', '7', '{"shadows":true}', '["gone",3]'])
			expect(loadGraphics(memory(odd))).toEqual([]);
		const refusing = {
			getItem: (): string => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(loadGraphics(refusing)).toEqual([]);
		expect(() => saveGraphics(refusing, ['bloom'])).not.toThrow();
	});

	it('gives city outlines and city lights back to a player who had turned them off (#2769)', () => {
		const off = loadGraphics(memory('["shafts","outlines","lights"]'));
		expect(off).toEqual(['shafts']);
		// Even an id that got past the store turns nothing off.
		for (const stored of [off, ['outlines', 'lights']]) {
			const booted = bootGraphicsSearch('', TRIED, stored);
			expect(pickCityInk(booted)).toBe(true);
			for (const lowPower of [false, true]) expect(pickCityLights(booted, lowPower)).not.toBeNull();
		}
	});

	it('has no row for city outlines or city lights, whose debug words still work (#2769)', () => {
		const link = '?cityink=off&citylights=off';
		for (const lowPower of [false, true]) {
			for (const search of ['', link]) {
				expect(ids(search, lowPower)).not.toContain('outlines');
				expect(ids(search, lowPower)).not.toContain('lights');
			}
			const booted = bootGraphicsSearch(link, link, ['shafts']);
			expect(pickCityInk(booted)).toBe(false);
			expect(pickCityLights(booted, lowPower)).toBeNull();
		}
	});

	it('lets a word in the link win, and locks its row', () => {
		expect(bootGraphicsSearch('?bloom=b', '?bloom=b', ['bloom'])).toBe('?bloom=b');
		const row = (link: string, lowPower: boolean) =>
			graphicsRows(link, link, lowPower, ['bloom'], ['bloom']).find((r) => r.id === 'bloom');
		expect(row('?bloom=b', true)).toMatchObject({ on: true, locked: true, pending: false });
		expect(row('?bloom=off', false)).toMatchObject({ on: false, locked: true });
		expect(row('?bloom=off', false)!.about).toContain('set by the link (?bloom=off)');
	});

	it('says a change waits for the reload', () => {
		const shafts = (booted: string[], off: string[]) =>
			graphicsRows('', '', false, booted, off).find((row) => row.id === 'shafts')!;
		expect(shafts([], ['shafts'])).toMatchObject({ on: false, pending: true });
		expect(shafts([], ['shafts']).about).toMatch(/ · off after reload$/);
		expect(shafts(['shafts'], []).about).toMatch(/ · on after reload$/);
		expect(shafts(['shafts'], ['shafts'])).toMatchObject({ on: false, pending: false });
	});

	describe('road and concrete wear and glints are always on (#3394)', () => {
		const WORN = ['rough', 'glints'];

		it('have no row, on any device, for a fresh profile', () => {
			for (const lowPower of [false, true]) {
				expect(ids('', lowPower)).not.toContain('rough');
				expect(ids('', lowPower)).not.toContain('glints');
			}
			expect(GRAPHICS.map((effect) => effect.id)).not.toEqual(expect.arrayContaining(WORN));
			const off = loadGraphics(memory());
			expect(off).toEqual([]);
			const booted = bootGraphicsSearch('', TRIED, off);
			expect(booted).toBe(TRIED);
			for (const lowPower of [false, true]) {
				expect(pickGlints(booted)).toBe(true);
				expect(pickCityRough(booted, lowPower)).toEqual({ lite: lowPower });
			}
		});

		it('are not switched off by a profile that had saved them off, whatever it also turned off', () => {
			for (const saved of ['["rough","glints"]', '["glints"]', '["rough","shafts","glints"]']) {
				const off = loadGraphics(memory(saved));
				expect(off).not.toContain('rough');
				expect(off).not.toContain('glints');
				for (const lowPower of [false, true]) {
					const booted = bootGraphicsSearch('', TRIED, off);
					expect(booted).not.toContain('glints');
					expect(booted).not.toContain('cityrough');
					expect(pickGlints(booted)).toBe(true);
					expect(pickCityRough(booted, lowPower)).toEqual({ lite: lowPower });
					expect(ids(booted, lowPower)).not.toContain('glints');
				}
				// Even an id that got past the store turns nothing off.
				const booted = bootGraphicsSearch('', '', ['rough', 'glints']);
				expect(pickGlints(booted)).toBe(true);
				expect(pickCityRough(booted, false)).not.toBeNull();
			}
			// What else they turned off still holds, and is saved over the old ids.
			expect(loadGraphics(memory('["rough","shafts","glints"]'))).toEqual(['shafts']);
		});

		it('keep the low-power form of wear, one read of the noise instead of two', () => {
			expect(pickCityRough('', true)).toEqual({ lite: true });
			expect(pickCityRough('', false)).toEqual({ lite: false });
		});

		it('leave the other controls working', () => {
			for (const { id } of GRAPHICS) {
				const booted = bootGraphicsSearch('', '', [id]);
				expect(GRAPHICS.find((e) => e.id === id)!.drawn(booted, false)).toBe(false);
			}
		});
	});

	it('compiles the glints out of the city’s materials when they are off', () => {
		expect(sheenDefines({ inkDepth: true })).toContain('#define GLINTS');
		expect(sheenDefines({ inkDepth: true, glints: false })).toEqual(['#define INK_DEPTH']);
	});
});
