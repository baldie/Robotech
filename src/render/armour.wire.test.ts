import { describe, expect, it, vi } from 'vitest';
import { ARMOUR } from '../core/drive/armour';
import type { ArmourEvent } from '../core/drive/armourStep';
import { ARMOUR_FELT, armourSeen, type ArmourWireDeps } from './armour.wire';

const deps = () => ({
	change: vi.fn(),
	jump: vi.fn(),
	land: vi.fn(),
	launch: vi.fn(),
	empty: vi.fn(),
	burst: vi.fn(),
	blow: vi.fn(),
	gun: vi.fn()
});
const seen = (event?: ArmourEvent) => {
	const to = deps();
	armourSeen(event, to satisfies ArmourWireDeps);
	return Object.fromEntries(
		Object.entries(to).flatMap(([k, f]) => (f.mock.calls.length ? [[k, f.mock.calls]] : []))
	);
};

describe('what the Cyclone’s armour looks and sounds like (#2915)', () => {
	it('is nothing in a step where it did nothing', () => {
		expect(seen()).toEqual({});
	});
	it('says each thing once', () => {
		// Heard as its parts move (#3298), not as it is asked: at speed it brakes first.
		expect(seen({ change: 'up' })).toEqual({});
		expect(seen({ change: 'down', moves: 300, way: 'down' })).toEqual({ change: [[300, 'down']] });
		// Braking before standing up (#3447): `moves` and `way` come on a later step without `change`.
		expect(seen({ moves: 750, way: 'up' })).toEqual({ change: [[750, 'up']] });
		// Heard from ui/armourAudio.wire (#3448).
		expect(seen({ footfall: true })).toEqual({});
		expect(seen({ hurt: true })).toEqual({ blow: [[ARMOUR_FELT.blow]] });
		expect(seen({ cue: 'overheat' })).toEqual({ gun: [[{ cue: 'overheat' }]] });
		// Its panels open first (#4088, ui/armourPodsAudio.wire); the rush is the first one leaving.
		expect(seen({ salvo: true })).toEqual({});
		expect(seen({ launched: 1, away: true })).toEqual({ launch: [[]] });
		expect(seen({ empty: true })).toEqual({ empty: [[]] });
	});
	it('burns as it jumps, and shakes as hard as it lands (#3299)', () => {
		expect(seen({ jumped: true })).toEqual({ jump: [[ARMOUR_FELT.jump, ARMOUR_FELT.push]] });
		const land = (landed: number) => seen({ landed })['land']![0] as [number, number, number];
		expect(ARMOUR_FELT.landFull).toBe(ARMOUR.legs.landFull);
		expect(land(28)[0]).toBe(ARMOUR_FELT.landShake);
		expect(land(28)[1]).toBe(1);
		expect(land(7)[0]).toBeLessThan(land(20)[0]);
		expect(land(7)[1]).toBeCloseTo(7 / 28, 5);
		// Core's own speed, whole, for the knees (#3695).
		expect(land(7)[2]).toBe(7);
		expect(land(40)[2]).toBe(40);
	});
	it('bursts each missile where core says, on an Invid or on the street', () => {
		const at = { x: 1, y: 2, z: 3 };
		const burst = (more: object) => ({ at, ...more }) as NonNullable<ArmourEvent['bursts']>[number];
		expect(seen({ bursts: [burst({ foe: 4 }), burst({})] })).toEqual({
			burst: [
				[at, ARMOUR_FELT.boom, true],
				[at, ARMOUR_FELT.boom, false]
			]
		});
	});
});
