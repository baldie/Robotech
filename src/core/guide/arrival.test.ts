import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { cityRoam } from './cityRoam';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { roamWorld, startRoam, stepRoam, type Quarry } from './roam';

/**
 * #2085: a foe that hears you (it cannot see you) makes for the intersection
 * nearest the sound. There it twitched: `choose` sent it on to a neighbour,
 * and the next decision turned it back to the goal, every decision, for as
 * long as you kept making noise. It should stay by the goal, not flip.
 */
describe('a foe that reaches the sound it heard (#2085)', () => {
	const layout = macrossCity(3);
	const world = roamWorld(layout, cityWorld(layout));
	// The shipped rules, as the game builds them.
	const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
	const goal = { x: world.xs[4]!, y: 0, z: world.zs[0]! };

	/** A foe 90 % down street (3,3)→(4,3), a sound at (4,0) every step, for `s` seconds. */
	function listen(role: Role, s: number, quietAfter = Infinity) {
		const x = world.xs[3]! + 0.9 * (world.xs[4]! - world.xs[3]!);
		const at = { x, y: REGULT.stand, z: world.zs[3]! };
		let l = startRoam(
			{
				travelled: 0,
				position: at,
				before: at,
				orientation: lookRotation({ x: 1, y: 0, z: 0 }),
				moving: true,
				health: createHealth('heavy'),
				role,
				walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
			},
			rules
		);
		l = { ...l, roam: { ...l.roam!, node: { i: 4, j: 3 }, from: { i: 3, j: 3 }, joined: true } };
		// Far off and behind buildings: it hears, it does not see.
		const quarry: Quarry = {
			position: { x: 1e5, y: 0, z: 1e5 },
			afoot: true,
			forward: null,
			noise: [{ at: goal, reach: 1e7 }]
		};
		let reached = false;
		let flips = 0;
		let far = 0;
		let key = '';
		const quiet: Quarry = { ...quarry, noise: [] };
		for (let k = 0; k < (s * 1000) / STEP_MS; k++) {
			l = stepRoam(l, rules, k * STEP_MS < quietAfter * 1000 ? quarry : quiet, STEP_MS).lead;
			const d = Math.hypot(l.position.x - goal.x, l.position.z - goal.z);
			if (!reached && d < 12) reached = true;
			if (!reached) continue;
			const n = `${l.roam!.node.i},${l.roam!.node.j}`;
			if (key && n !== key) flips++;
			key = n;
			far = Math.max(far, d);
		}
		return { reached, flips, far, last: Math.hypot(l.position.x - goal.x, l.position.z - goal.z) };
	}

	for (const role of ['officer', 'armour', 'boss', 'tactical', 'siege'] as const)
		it(`the ${role} gets there and stays by it, not turning back every decision`, () => {
			const r = listen(role, 60);
			expect(r.reached).toBe(true);
			expect(r.flips).toBeLessThanOrEqual(4);
			expect(r.far).toBeLessThan(12);
		});

	it('and once you go quiet and it forgets the sound, it moves on', () => {
		const r = listen('officer', 60, 30);
		expect(r.reached).toBe(true);
		expect(r.last).toBeGreaterThan(20);
	});
});
