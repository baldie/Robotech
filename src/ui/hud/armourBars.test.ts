import { describe, expect, it } from 'vitest';
import { ARMOUR, createArmour } from '../../core/drive/armour';
import { armourBars, armourLoaded, cycloneBars } from './armourBars';
import { barState } from './meterBars';

describe('the Cyclone’s bars in armour (#2915)', () => {
	const armour = createArmour();
	it('are none for a motorcycle that never folded', () => {
		expect(armourBars({ health: 3 }, 3, ARMOUR)).toBeNull();
	});
	it('show the blows left, the gun’s rounds and a full salvo', () => {
		const bars = armourBars({ health: 2, armour }, 3, ARMOUR)!;
		expect(bars.hull).toEqual({ level: 2, max: 3 });
		expect(bars.missiles).toEqual({ level: 4, max: 4 });
		expect(bars.gun.level).toBe(ARMOUR.gun.gun.base);
		// It has no shield: nothing drawn, and nothing said to be empty.
		expect(barState(bars.shield)).toEqual({ lit: 0, max: 0, state: 'ok' });
	});
	it('fill the missiles back up one at a time as they reload', () => {
		const at = (reloadMs: number, queued = 0) => ({
			health: 3,
			armour: { ...armour, missiles: { ...armour.missiles, reloadMs, queued } }
		});
		const level = (ms: number, queued = 0) => armourBars(at(ms, queued), 3, ARMOUR)!.missiles.level;
		expect([level(5000), level(3750), level(2500), level(1), level(0)]).toEqual([0, 1, 2, 3, 4]);
		expect(level(0, 2)).toBe(0);
		expect(armourLoaded(at(2500), ARMOUR)).toBe(0.5);
	});
	it('grows the missiles bar to an upgraded salvo size (#3439)', () => {
		const bars = (
			armourBars as (
				d: unknown,
				h: number,
				t: typeof ARMOUR,
				salvo?: number
			) => ReturnType<typeof armourBars>
		)({ health: 3, armour }, 3, ARMOUR, 8)!;
		expect(bars.missiles).toEqual({ level: 8, max: 8 });
	});
});

describe('the Cyclone’s bars as a motorcycle (#4335)', () => {
	const armour = createArmour();
	it('are its hull alone, with nothing to show for missiles or gun', () => {
		const bars = cycloneBars({ health: 2, armour }, 3, ARMOUR)!;
		expect(bars.hull).toEqual({ level: 2, max: 3 });
		expect(bars.missiles.max).toBe(0);
		expect(bars.gun.max).toBe(0);
		expect(bars.shield.max).toBe(0);
	});
	it('keep the same hull through the fold into armour', () => {
		const folded = { health: 2, armour: { ...armour, k: 1, up: true } };
		expect(cycloneBars(folded, 3, ARMOUR)!.hull).toEqual({ level: 2, max: 3 });
		expect(cycloneBars(folded, 3, ARMOUR)!.missiles.max).toBe(4);
	});
	it('show the hull before it ever folded', () => {
		expect(cycloneBars({ health: 3 }, 3, ARMOUR)!.hull).toEqual({ level: 3, max: 3 });
	});
});
