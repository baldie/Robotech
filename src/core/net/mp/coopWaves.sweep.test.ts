/**
 * The waves of a shared world in the real city (#3030): single player's own
 * three, foe for foe, hole for hole and tick for tick, but that nobody is held.
 */
import { describe, expect, it } from 'vitest';
import { allFoes } from '../../body/foes';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import { STEP_MS } from '../../loop';
import * as foot from '../../onfoot';
import { createWorld, joinWorld, stepWorld, type World } from '../../players/world';
import type { RunRules } from '../../run';
import { buildCityRules } from '../cityRules';
import type { GuardianCode } from '../rules';
import { startRun } from '../start';
import { hostedRules, worldData, WAVES_START } from './hostedWorld';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot };
const SEED = 5;
const hands = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

/** The run's three waves from the way in, each brought down `FIGHT` ticks after it breaks in: what came, how and when. */
const FIGHT = 30;
function played(rules: RunRules, players: number) {
	const deathless = { ...rules, death: null };
	let world: World = createWorld(startRun(deathless, WAVES_START), 'ada');
	if (players > 1) world = joinWorld(world, 'ben', startRun(deathless, WAVES_START));
	const said: unknown[] = [];
	let fought = 0;
	for (let t = 0; t < 6000 && said.length < 6; t++) {
		const was = world.waves!;
		if (was.phase === 'fighting' && ++fought === FIGHT) {
			const down = <F extends NonNullable<World['lead']>>(f: F): F => ({
				...f,
				health: { ...f.health, left: 0 }
			});
			said.push(
				allFoes(world as never).map((f) => ({
					role: f!.role,
					tier: f!.health.max,
					hole: f!.drop?.hole,
					delayMs: f!.drop?.delayMs
				}))
			);
			world = {
				...world,
				lead: down(world.lead!),
				waves: { ...was, escorts: was.escorts.map(down) }
			};
		}
		// The countdown between two waves is not what is compared.
		if (was.phase === 'quiet') world = { ...world, waves: { ...was, phaseMs: 1e9 } };
		world = stepWorld(world, { ada: hands, ben: hands }, deathless).world;
		const now = world.waves!;
		if (now.phase === 'fighting' && was.phase !== 'fighting') {
			fought = 0;
			said.push({ wave: now.index, holes: world.raid!.holes, seed: world.raid!.seed });
		}
		if (now.phase === 'won') said.push('won');
	}
	return said;
}

describe('the waves of a shared world in the real city (#3030)', () => {
	it('are single player’s: the same foes through the same holes, with the same waits', () => {
		const alone = buildCityRules(worldData(SEED, true), code);
		const coop = hostedRules(SEED, code, true);
		const own = played(alone, 1);
		expect(own).toHaveLength(6);
		expect(own.at(-1)).toBe('won');
		expect(played(coop, 1)).toEqual(own);
		expect(played(coop, 2)).toEqual(own);
	});

	it('two pages come in by the doors and are told of one wave, to the last field', () => {
		const rules = hostedRules(SEED, code, true);
		const h = createSharedRoom({
			rules,
			pipe: { delay: 50 },
			world: { start: (r) => startRun(r, WAVES_START) },
			script: (_, t) => record(t)
		});
		h.run(300);
		const [a, b] = h.pages;
		expect(h.inside.world!.waves).toMatchObject({ index: 0, phase: 'fighting' });
		expect(h.inside.world!.clock).toBeGreaterThan(280 * STEP_MS);
		for (const p of [a!, b!]) {
			expect(p.wrong).toBe(0);
			expect(p.run!.arrival?.phase).not.toBe('descent');
			expect(p.run!.lead!.id).toBe(h.inside.world!.lead!.id);
			expect(p.client.drift!.desyncs).toBe(0);
		}
	});
});
