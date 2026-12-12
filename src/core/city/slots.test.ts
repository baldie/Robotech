// Tint slots (#1043): every slot has a code the bake writes and the game reads back.
import { describe, expect, it } from 'vitest';
import { SLOTS, slotCode, slotOf, slotWeights } from './slots';

describe('tint slots', () => {
	it('round-trips every slot through its code, 0 being none', () => {
		expect(slotOf(0)).toBeNull();
		for (const slot of SLOTS) {
			expect(slotCode(slot)).toBeGreaterThan(0);
			expect(slotOf(slotCode(slot))).toBe(slot);
			// Draco quantises the code: anything within half a step reads back.
			expect(slotOf(slotCode(slot) + 0.4)).toBe(slot);
			expect(slotOf(slotCode(slot) - 0.4)).toBe(slot);
		}
		expect(slotOf(SLOTS.length + 1)).toBeNull();
		expect(new Set(SLOTS.map(slotCode)).size).toBe(SLOTS.length);
	});

	it('weighs 1 exactly the vertices of the tinted slots, for every slot', () => {
		const uv2 = [0, 0, ...SLOTS.flatMap((s) => [slotCode(s), 0])];
		const count = SLOTS.length + 1;
		for (const slot of SLOTS) {
			const w = [...slotWeights(uv2, count, [slot])];
			expect(w).toEqual([0, ...SLOTS.map((s) => (s === slot ? 1 : 0))]);
		}
		expect([...slotWeights(uv2, count, [])]).toEqual(new Array(count).fill(0));
		expect([...slotWeights(null, count, ['wall'])]).toEqual(new Array(count).fill(0));
	});
});
