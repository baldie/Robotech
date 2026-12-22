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
import { sheenDefines } from './city/sheen';

const ALL = GRAPHICS.map((effect) => effect.id);
/** Every City try-out on, as David may have it: the most there is to turn off. */
const TRIED = '?citysun=long&citylights=evening&cityrough=sheen';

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

	it('offers only what the device draws: no bloom or film on a phone, no try-out left at Today', () => {
		expect(ids('', false)).toEqual(['shadows', 'bloom', 'film', 'shafts', 'glints', 'outlines']);
		expect(ids('', true)).toEqual(['shadows', 'shafts', 'glints', 'outlines']);
		expect(graphicsRows('', TRIED, false, [], []).map((row) => row.id)).toEqual(ALL);
		expect(graphicsRows('', TRIED, true, [], []).map((row) => row.id)).toEqual(
			ALL.filter((id) => id !== 'bloom' && id !== 'film')
		);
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
