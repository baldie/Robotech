import { describe, expect, it } from 'vitest';
import { apply, delta } from './delta';

describe('a delta (#2433)', () => {
	it('says what changed, and only that', () => {
		const a = { x: 1, at: { x: 1, y: 2 }, left: 3, list: [1, { hp: 5, id: 1 }, 3], hit: null };
		const b = { x: 1, at: { x: 1, y: 4 }, list: [1, { hp: 4, id: 1 }], hit: { by: [7] }, up: true };
		expect(delta(a, b)).toEqual({
			at: { y: 4 },
			left: [],
			list: { length: 2, 1: { hp: 4 } },
			hit: [{ by: [7] }],
			up: true
		});
	});

	it('says a field asked for whole, changed or not, and one that is not there not at all', () => {
		const a = { craft: { x: 1, y: 2 }, boost: false, foot: { x: 1 }, clock: 5 };
		const b = { craft: { x: 1, y: 2 }, boost: false, clock: 5 };
		const whole = new Set(['craft', 'boost', 'foot', 'drive']);
		expect(delta(a, b, whole)).toEqual({ craft: [{ x: 1, y: 2 }], boost: false, foot: [] });
	});

	it('takes a field that is undefined for one left out', () => {
		expect(delta({ x: 1, y: undefined }, { x: undefined, y: undefined })).toEqual({ x: [] });
		expect(Object.keys(apply({ x: [] }, { x: 1, y: 2 }))).toEqual(['y']);
	});

	it('leaves what it is applied to as it was, and shares what did not change', () => {
		const a = { still: { x: 1 }, list: [{ id: 1 }, { id: 2 }], moved: { x: 1, deep: { y: 1 } } };
		const was = structuredClone(a);
		const b = apply({ list: { 1: { id: 3 } }, moved: { x: 2 } }, a);
		expect(b).toEqual({ ...was, list: [{ id: 1 }, { id: 3 }], moved: { x: 2, deep: { y: 1 } } });
		expect(a).toEqual(was);
		expect(b.still).toBe(a.still);
		expect(b.list[0]).toBe(a.list[0]);
		expect(b.moved.deep).toBe(a.moved.deep);
	});
});
