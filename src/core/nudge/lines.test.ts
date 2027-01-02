import { expect, it } from 'vitest';
import { HOW } from './lines';

it('says how the Cyclone is refuelled, with the control of whatever is in hand (#4330)', () => {
	expect(HOW.refuel!('F')).toBe('Stand beside it and hold F to pour in a canister');
	expect(HOW.refuel!('B')).toContain('hold B to');
	expect(HOW.refuel!(null)).toContain('hold the Fill tank button');
	// Picking one up takes no press (#4505).
	expect(HOW.fuel!('F')).toBe('Walk up to one to pick it up');
	expect(Object.keys(HOW)).toEqual(['fuel', 'refuel']);
});
