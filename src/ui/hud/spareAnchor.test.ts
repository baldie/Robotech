import { describe, expect, it } from 'vitest';
import type { Bunker } from '../../core/city/bunker';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { OVER_DEPOT, OVER_DOOR, spareAnchor } from './spareAnchor';

const hangar = { building: 3, ground: 0, at: { x: 40, y: 0, z: 10 } } as SpacyHangar;
const bunker = {
	top: 5,
	door: { a: [50, 18], b: [54, 18] }
} as unknown as Bunker;
const craft = { x: 40, y: -18, z: 10 };
const bunkers = (i: number) => (i === 3 ? bunker : undefined);

describe('spareAnchor (#2335)', () => {
	it('marks the depot over its blast door from the street, not the machine down the shaft', () => {
		const at = spareAnchor(craft, 0, [hangar], bunkers, { x: 0, y: 0, z: 0 });
		expect(at).toEqual({ x: 52, y: 5 + OVER_DEPOT, z: 18 });
	});

	it('stays at street level whatever the deck depth', () => {
		const deeper = spareAnchor({ ...craft, y: -60 }, 0, [hangar], bunkers, null);
		expect(deeper.y).toBe(5 + OVER_DEPOT);
	});

	it('marks the machine once the pilot is below the street', () => {
		expect(spareAnchor(craft, 0, [hangar], bunkers, { x: 50, y: -8, z: 20 })).toBe(craft);
	});

	it('marks the machine at a street bay, with no hangar', () => {
		expect(spareAnchor(craft, undefined, [hangar], bunkers, null)).toBe(craft);
		expect(spareAnchor(craft, 0, null, bunkers, null)).toBe(craft);
	});

	it('floats over the lift door at a depot with no blockhouse', () => {
		expect(spareAnchor(craft, 0, [hangar], () => undefined, null)).toEqual({
			x: 40,
			y: OVER_DOOR,
			z: 10
		});
	});
});
