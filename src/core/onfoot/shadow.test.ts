import { describe, expect, it } from 'vitest';
import { contactShadow, floorUnder, FOOT_CONTACT, pickPilotShadow } from './shadow';

describe("the pilot's shadow on foot (#935)", () => {
	it('is standard, with ?pilotshadow=off the kill switch', () => {
		expect(pickPilotShadow('')).toBe(true);
		expect(pickPilotShadow('?pilotshadow=on')).toBe(true);
		for (const off of ['off', '0', 'false', ' OFF '])
			expect(pickPilotShadow(`?pilotshadow=${encodeURIComponent(off)}`)).toBe(false);
	});

	it('keeps the floor through a jump and lets it go once the pilot is below it', () => {
		let floor = floorUnder(null, 4, true);
		expect(floor).toBe(4);
		// Up and down again, over the same floor.
		for (const y of [4.5, 5.2, 5.6, 5, 4.2]) {
			floor = floorUnder(floor, y, false);
			expect(floor).toBe(4);
		}
		expect(floorUnder(floor, 4, true)).toBe(4);
		// Off a roof's edge: below the floor it left, none until landing.
		floor = floorUnder(4, 3.5, false);
		expect(floor).toBeNull();
		expect(floorUnder(floor, 2, false)).toBeNull();
		expect(floorUnder(floor, 0, true)).toBe(0);
	});

	it('is darkest on the floor, softer and wider up a jump, and gone by its fade height', () => {
		const ground = contactShadow(0)!;
		expect(ground.alpha).toBe(FOOT_CONTACT.alpha);
		expect(ground.scale).toBe(1);
		expect(ground.alpha).toBeLessThan(0.6);
		let last = ground;
		for (let h = 0.2; h < FOOT_CONTACT.fade; h += 0.2) {
			const c = contactShadow(h)!;
			expect(c.alpha).toBeLessThan(last.alpha);
			expect(c.scale).toBeGreaterThan(last.scale);
			last = c;
		}
		expect(contactShadow(FOOT_CONTACT.fade)).toBeNull();
		// A pose a hair under its floor (a slab's rounding) still has it.
		expect(contactShadow(-0.01)?.alpha).toBe(FOOT_CONTACT.alpha);
	});
});
