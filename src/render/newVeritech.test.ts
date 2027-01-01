import { describe, expect, it } from 'vitest';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import { bootNozzle, craftNozzles, pickNewVeritech } from './newVeritech';

describe('the New Veritech switch (#4282)', () => {
	it('is off unless asked for', () => {
		expect(pickNewVeritech('')).toBe(false);
		expect(pickNewVeritech('?newveritech=off')).toBe(false);
		expect(pickNewVeritech('?newveritech=on')).toBe(true);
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
