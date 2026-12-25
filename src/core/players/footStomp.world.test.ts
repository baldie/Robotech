/** The stomp in a shared world (#3017): whoever is at an Intruder's feet, not only the player it hunts. */
import { describe, expect, it } from 'vitest';
import { intruder, pilotAt, spot } from '../foes/footStomp.checks';
import { go, hands, rules, two } from './stepWorld.checks';
import { stepWorld } from './world';

const foe = intruder({ role: 'officer' });
const NEAR = spot(5, 2);
const CLEAR = spot(14, 0);

describe('an Intruder stomps any pilot at its feet in a shared world (#3017)', () => {
	it.each([
		['the one it hunts', 'ada', NEAR, CLEAR],
		['another player', 'ben', CLEAR, NEAR]
	] as const)('%s, and not the one standing clear', (_, lost, ada, ben) => {
		const { world, steps } = go(two(pilotAt(foe, ada), pilotAt(foe, ben)), 150, {});
		const mia = Object.keys(world.players).filter((id) => world.players[id]!.mia);
		expect(mia).toEqual([lost]);
		const at = steps.findIndex((s) => s.world.players[lost]!.mia);
		const landed = steps[at]!.events.filter((e) => e.kind === 'land');
		expect(landed.length).toBeGreaterThan(0);
	});

	it('kills both of two pilots under the one foot, on the one tick', () => {
		const beside = { ...NEAR, x: NEAR.x + 0.8 };
		const { steps } = go(two(pilotAt(foe, NEAR), pilotAt(foe, beside)), 150, {});
		const at = steps.findIndex((s) => s.world.players['ada']!.mia);
		expect(at).toBeGreaterThan(0);
		expect(steps[at]!.world.players['ben']!.mia).not.toBeNull();
		expect(steps[at - 1]!.world.players['ben']!.mia).toBeNull();
	});

	it('stomps no more on one it has already killed, and goes back to its guns', () => {
		const { steps } = go(two(pilotAt(foe, CLEAR), pilotAt(foe, NEAR)), 420, {});
		const at = steps.findIndex((s) => s.world.players['ben']!.mia);
		expect(at).toBeGreaterThan(0);
		const after = steps.slice(at + 1, at + 200);
		expect(after.flatMap((s) => s.events).filter((e) => e.kind === 'land')).toEqual([]);
		expect(after.some((s) => s.steps['ada']?.intruderFire?.shots.length)).toBe(true);
	});

	it('wastes no stomp on a player nobody is stepping, whom nothing can hurt', () => {
		const start = two(pilotAt(foe, CLEAR), pilotAt(foe, NEAR));
		const lands = (still: ReadonlySet<string>) => {
			let world = start;
			let n = 0;
			for (let t = 0; t < 150; t++) {
				const out = stepWorld(world, { ada: hands(), ben: hands() }, rules, still);
				world = out.world;
				n += out.events.filter((e) => e.kind === 'land').length;
			}
			return n;
		};
		expect(lands(new Set())).toBe(1);
		expect(lands(new Set(['ben']))).toBe(0);
	});
});
