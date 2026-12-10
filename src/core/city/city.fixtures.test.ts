import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from 'node:v8';
import {
	cityLayout,
	deepFreeze,
	dressCity,
	interiorFor,
	macrossCity,
	reshape,
	snapshotKey
} from './city.fixtures';
import { dressCity as buildDressing } from './dressing';
import { interiorFor as buildInterior } from './interior';
import { cityLayout as buildLayout } from './layout';
import { macrossCity as buildMacross } from './levels';

describe('the shared city fixtures (#530)', () => {
	it('are the cities the builders make, snapshot or not', () => {
		expect(cityLayout(1)).toStrictEqual(buildLayout(1));
		expect(macrossCity(5)).toStrictEqual(buildMacross(5));
	});

	it('build each city once a file, and hand the same one back', () => {
		expect(cityLayout(1)).toBe(cityLayout(1));
		expect(macrossCity(5)).toBe(macrossCity(5));
		expect(macrossCity(5)).not.toBe(cityLayout(5));
	});

	it('share insides and dressing, the same as the builders make them', () => {
		const city = macrossCity(5);
		expect(interiorFor(city, 3)).toBe(interiorFor(city, 3));
		expect(interiorFor(city, 3)).toStrictEqual(buildInterior(city, 3));
		expect(dressCity(city, { lowPower: true })).toBe(dressCity(city, { lowPower: true }));
		expect(dressCity(city, { lowPower: false })).toStrictEqual(
			buildDressing(city, { lowPower: false })
		);
	});

	it('cannot be written to', () => {
		const city = cityLayout(1);
		expect(Object.isFrozen(city)).toBe(true);
		expect(Object.isFrozen(city.buildings[0])).toBe(true);
		expect(() => (city.buildings as unknown[]).push(null)).toThrow(TypeError);
		expect(Object.isFrozen(interiorFor(city, 0))).toBe(true);
		expect(Object.isFrozen(dressCity(city, { lowPower: true })[0])).toBe(true);
	});

	it('freezes all a value holds, maps and sets too', () => {
		const inner = { n: 1 };
		const v = deepFreeze({ a: [inner], m: new Map([['k', { x: 1 }]]), s: new Set([{ y: 2 }]) });
		expect(Object.isFrozen(inner)).toBe(true);
		expect(Object.isFrozen(v.m.get('k'))).toBe(true);
		expect(Object.isFrozen([...v.s][0])).toBe(true);
	});

	it('read a snapshot back as the same value, one shared object still one', () => {
		const shared = { x: 1 };
		const v = { a: [shared, shared], m: new Map([[shared, new Set([shared])]]), n: null };
		const back = reshape(deserialize(serialize(v)) as typeof v);
		expect(back).toStrictEqual(v);
		expect(back.a[0]).toBe(back.a[1]);
		expect([...back.m.keys()][0]).toBe(back.a[0]);
		expect(reshape(deserialize(serialize(buildLayout(2))))).toStrictEqual(buildLayout(2));
	});

	it('key the snapshots by the builders’ source, so an edit is a fresh build', () => {
		expect(snapshotKey()).toMatch(/^[0-9a-f]{16}$/);
		expect(snapshotKey()).toBe(snapshotKey());
	});
});
