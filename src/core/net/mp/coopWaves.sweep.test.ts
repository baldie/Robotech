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
import type { ToldEvent } from '../../players/events';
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
		if (was.phase === 'fighting' && ++fought >= FIGHT) {
			const down = <F extends NonNullable<World['lead']>>(f: F): F => ({
				...f,
				health: { ...f.health, left: 0 }
			});
			// ...and any that waited outside (#3034), as they come.
			if (fought === FIGHT)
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
	it('are single player’s for one, the same foes through the same holes with the same waits, and more of them for two', () => {
		const alone = buildCityRules(worldData(SEED, true), code);
		const coop = hostedRules(SEED, code, true);
		const own = played(alone, 1);
		expect(own).toHaveLength(6);
		expect(own.at(-1)).toBe('won');
		// ...and then the fourth wave, where single player's are won (#3034).
		const one = played(coop, 1);
		expect(one.slice(0, 5)).toEqual(own.slice(0, 5));
		expect(one[5]).toMatchObject({ wave: 3 });
		const two = played(coop, 2);
		const sizes = (said: unknown[]) => [0, 2, 4].map((k) => (said[k] as unknown[]).length);
		expect([sizes(own), sizes(two)]).toEqual([
			[1, 3, 3],
			[1, 4, 6]
		]);
		// The third is 7 for two, one of them waiting outside: it comes, and the fourth follows.
		expect(two[5]).toMatchObject({ wave: 3 });
		expect(two[1]).toEqual(own[1]);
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

	it('a beacon one player plants holds nobody: the other flies on, and the strike lands', () => {
		// Not SEED's city: the pose stands over an opening in that roof.
		const rules = { ...hostedRules(7, code, true), death: null };
		// On a roof, the beacon back in hand: Use plants it, as in play.
		const posed = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'beacon', pose: 'strike', fireIn: 1200, shot: 'hatch' }]
		});
		const carrying = {
			...posed,
			beacon: { ...posed.beacon!, phase: 'carried' as const, planted: null, strike: null }
		};
		let world = joinWorld(createWorld(carrying, 'ada'), 'ben', startRun(rules, WAVES_START));
		const ben = () => Object.values(world.machines).find((m) => m.owner === 'ben')!.craft.position;
		let planted = false;
		let landed = false;
		let still = 0;
		for (let t = 0; t < 1800 && !landed; t++) {
			const was = ben();
			const ada = {
				...hands,
				foot: () => foot.STAND_STILL,
				exit: () => t === 5,
				exitDown: () => t >= 5 && t < 40
			};
			const out = stepWorld(world, { ada, ben: hands }, rules);
			world = out.world;
			planted ||= world.beacon?.phase === 'planted';
			landed = out.events.some(
				(e) => e.kind === 'beacon' && !!(e as Extract<ToldEvent, { kind: 'beacon' }>).said.landed
			);
			if (Math.hypot(ben().x - was.x, ben().y - was.y, ben().z - was.z) === 0) still++;
		}
		expect(planted).toBe(true);
		expect(still).toBe(0);
		expect(landed).toBe(true);
	});
});
