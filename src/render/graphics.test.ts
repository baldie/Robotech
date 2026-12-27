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
import { pickCityInk } from '../core/city/pick';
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
		saveGraphics(store, toggleGraphics(toggleGraphics([], 'glints'), 'shadows'));
		expect(loadGraphics(store)).toEqual(['shadows', 'glints']);
		expect(toggleGraphics(['shadows', 'glints'], 'shadows')).toEqual(['glints']);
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
		const off = loadGraphics(memory('["glints","outlines","lights"]'));
		expect(off).toEqual(['glints']);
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
			const booted = bootGraphicsSearch(link, link, ['glints']);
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
		const glints = (booted: string[], off: string[]) =>
			graphicsRows('', '', false, booted, off).find((row) => row.id === 'glints')!;
		expect(glints([], ['glints'])).toMatchObject({ on: false, pending: true });
		expect(glints([], ['glints']).about).toMatch(/ · off after reload$/);
		expect(glints(['glints'], []).about).toMatch(/ · on after reload$/);
		expect(glints(['glints'], ['glints'])).toMatchObject({ on: false, pending: false });
	});

	it('compiles the glints out of the city’s materials when they are off', () => {
		expect(sheenDefines({ inkDepth: true })).toContain('#define GLINTS');
		expect(sheenDefines({ inkDepth: true, glints: false })).toEqual(['#define INK_DEPTH']);
	});
});
