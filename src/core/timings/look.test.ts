// What a stretch says was being played (#3864), and what it leaves out.
import { describe, expect, it } from 'vitest';
import type { Run } from '../run';
import { lookAt } from './look';

const v = (x: number, z = 0) => ({ x, y: 0, z });
const scout = (x: number, left = 3, kind?: string) => ({
	position: v(x),
	health: { left },
	...(kind && { kind })
});
const run = (over: object = {}): Run =>
	({
		craft: { position: v(0) },
		mode: null,
		foot: null,
		lead: null,
		waves: null,
		...over
	}) as unknown as Run;

describe('what is being played (#3864)', () => {
	it('counts the live Invid near the player by kind, and not the far or the down', () => {
		const foot = { position: v(1000) };
		const scouts = [
			...Array.from({ length: 16 }, (_, i) => scout(1000 + i)),
			scout(1010, 3, 'soldier'),
			scout(1010, 0),
			scout(1400)
		];
		expect(lookAt(run({ foot, scouts, waves: { index: 8, escorts: [] } }), 'earth', 1)).toEqual({
			place: 'earth',
			body: 'foot',
			wave: 9,
			players: 1,
			near: { scout: 16, soldier: 1 },
			shown: 0
		});
	});

	it('counts how many of those near are on screen (Mach, #3864)', () => {
		const scouts = [scout(10), scout(20), scout(-10), scout(900)];
		expect(lookAt(run({ scouts }), 'earth', 1, (p) => p.x > 0).shown).toBe(2);
		expect(lookAt(run({ scouts }), 'earth', 1).shown).toBe(0);
	});

	it("counts the city's foes by their part in the wave", () => {
		const foe = (role: string | undefined, left = 5, look?: string) => ({
			position: v(20),
			health: { left },
			...(role && { role }),
			...(look && { look })
		});
		const waves = { index: 0, escorts: [foe('tactical'), foe('tactical'), foe('boss', 0)] };
		expect(
			lookAt(run({ lead: foe(undefined), waves, mode: { form: 'battloid' } }), 'city', 1)
		).toMatchObject({ body: 'battloid', wave: 1, near: { intruder: 1, tactical: 2 } });
	});

	it('says what the player is in: the craft, a car or the Cyclone', () => {
		const foot = { position: v(0) };
		expect(lookAt(run(), 'space', 1).body).toBe('fighter');
		expect(lookAt(run(), 'space', 1).wave).toBeNull();
		expect(lookAt(run({ mode: { form: 'guardian' } }), 'city', 1).body).toBe('guardian');
		expect(lookAt(run({ foot, drive: { cls: 'van' } }), 'city', 1).body).toBe('car');
		expect(lookAt(run({ foot, drive: { cls: 'cyclone' } }), 'earth', 1).body).toBe('cyclone');
	});

	it('gives how many play in a shared world, and nothing about them', () => {
		const others = { around: [{ id: 'seat-2', name: 'Minmei', quarry: {} }], playing: 2 };
		const seen = lookAt(run({ others, you: 'seat-1' }), 'city', 3);
		expect(seen.players).toBe(3);
		expect(Object.keys(seen).sort()).toEqual(['body', 'near', 'place', 'players', 'shown', 'wave']);
		expect(JSON.stringify(seen)).not.toMatch(/Minmei|seat/);
	});
});
