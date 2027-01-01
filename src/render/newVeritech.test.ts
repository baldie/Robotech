import { describe, expect, it } from 'vitest';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import { EXPERIMENTS, experimentSearch } from '../core/experiments';
import { bootNozzle, craftNozzles, pickNewVeritech } from './newVeritech';

describe('the New Veritech (#4282, standard since #4342)', () => {
	it('is what everyone flies, and only the link’s off is the way back', () => {
		expect(pickNewVeritech('')).toBe(true);
		expect(pickNewVeritech('?newveritech=on')).toBe(true);
		expect(pickNewVeritech('?newveritech=')).toBe(true);
		expect(pickNewVeritech('?newveritech=off')).toBe(false);
		expect(pickNewVeritech('?newveritech=%20OFF')).toBe(false);
	});

	it('is in no menu, and a pick stored from when it was does nothing (#4342)', () => {
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('newveritech');
		for (const pick of ['on', 'off'])
			expect(experimentSearch('?seed=3', { newveritech: pick })).toBe('?seed=3');
	});

	it('leaves today’s flames alone, and has its own out of the tail and both boots', () => {
		expect(craftNozzles(false)).toBe(CRAFTS[PLAYER_CRAFT].nozzles);
		for (const n of craftNozzles(true)) {
			expect(n.direction.z).toBe(-1);
			expect(n.position.z).toBeLessThan(-3.5);
		}
		expect(bootNozzle('Transform:Exhaust.LOWER.R_18')).not.toBeNull();
		expect(bootNozzle('Transform:Exhaust.LOWERx.L_142')).not.toBeNull();
		expect(bootNozzle('Transform:Exhaust.UPPER.R_15')).toBeNull();
	});
});
