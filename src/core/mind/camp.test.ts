import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { ALERT } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import { camp } from './camp.checks';
import { createLearned } from './learned';
import { netFromFile, type NetFile } from './net';
import file from './regult-mind.json';
import { REGULT } from './regult';

const net = netFromFile(file as NetFile);

/**
 * The learned Regult with no one to find (#697): it goes somewhere, and it
 * does not stand in one block firing at nothing. One city, two minutes;
 * camp.sweep.test.ts runs the issue's table (cities 7, 3, 11, five minutes).
 */
describe('the learned Regult with the player absent (#697)', () => {
	it('walks out of its block, and does not hose the street', () => {
		const c = camp(7, 2, net);
		expect(c.cells).toBeGreaterThanOrEqual(8);
		expect(c.dwellMs).toBeLessThan(20000);
		expect(c.reach).toBeGreaterThan(300);
		// The rules' havoc spells, not five rounds a second: about 1,400 in five minutes before.
		expect(c.rounds).toBeLessThan(1400 * (2 / 5) * 0.75);
		expect(c.mindShare).toBeLessThan(0.05);
	});

	it('hands back to the mind the moment it sees the pilot', () => {
		const layout = macrossCity(7);
		const world = roamWorld(layout, cityProxies(layout));
		const rules = {
			...roamRules(world, undefined, null, ALERT),
			learned: createLearned(net, layout, () => [])
		};
		const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
		let lead: Lead = startRoam(
			{
				travelled: 0,
				position: at,
				before: at,
				orientation: lookRotation({ x: 0, y: 0, z: 1 }),
				moving: true,
				health: createHealth('grunt'),
				role: 'tactical',
				walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
			},
			rules
		);
		const away: Quarry = { position: { x: 1e5, y: 0, z: 1e5 }, afoot: true, forward: null };
		lead = stepRoam(lead, rules, away, STEP_MS).lead;
		expect(lead.roam?.mind?.ruled).toBe(true);
		// The pilot steps into the street right in front of its pod.
		const p = lead.position;
		const f = lead.roam!.velocity;
		const fwd = Math.hypot(f.x, f.z) > 0.1 ? { x: f.x, z: f.z } : { x: 0, z: 1 };
		const n = Math.hypot(fwd.x, fwd.z);
		const near: Quarry = {
			position: { x: p.x + (fwd.x / n) * 25, y: 0, z: p.z + (fwd.z / n) * 25 },
			afoot: true,
			forward: null
		};
		let minded = false;
		for (let i = 0; i < 40 && !minded; i++) {
			lead = stepRoam(lead, rules, near, STEP_MS).lead;
			minded = lead.roam?.mind?.ruled !== true;
		}
		expect(minded).toBe(true);
	});
});
