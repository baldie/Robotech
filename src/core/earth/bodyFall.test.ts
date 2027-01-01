// An Invid's body hitting the ground, and the blows that put it there (#4333): each told once, for the crash, the dust and the debris.
import { describe, expect, it } from 'vitest';
import { length, sub, type Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { heardBy, stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Hit, type Run, type RunRules, type RunStep } from '../run';
import { BODY_FALL, type InvidCrash } from './bodyFall';
import { enforcerAt } from './enforcer';
import { royalAt } from './royal';
import { scoutAt, scoutBody, type Scout } from './scout';
import { at, dataOf, townOf } from './scout.checks';
import { fromSky } from './skyfall';
import { skyRules, skyRun } from './skyfall.checks';
import { soldierAt } from './soldier';
import { trooperAt } from './trooper';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
const EAST = Math.PI / 2;
const start = placePilot(
	startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 }),
	rules,
	at(0, 0),
	EAST
);
const SPOT = { x: 180, z: 0 };
/** With its waves, which come down out of the sky. */
const wave = skyRules(5, '&wave=1');

/** Each kind but the Enforcer, stood on the ground. */
const KINDS: Record<InvidCrash['who'], () => Scout> = {
	scout: () => scoutAt(world, SPOT, EAST, 7),
	soldier: () => soldierAt(world, SPOT, EAST, 7),
	shockTrooper: () => trooperAt(world, SPOT, EAST, 7, true),
	royalCommand: () => {
		const s = royalAt(world, SPOT, EAST, 7, 0);
		const { flight: _, ...rest } = s;
		void _;
		return { ...rest, royal: { ...s.royal!, phase: 'ground' } };
	}
};
const WHO = Object.keys(KINDS) as InvidCrash['who'][];

const stood = (...scouts: Scout[]): Run => ({ ...start, scouts });
function play(
	run: Run,
	seconds: number,
	until: (s: RunStep) => boolean = () => false,
	by: RunRules = rules
) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60; t++) {
		const step = stepRun(run, hands(), by);
		steps.push(step);
		run = step.run;
		if (until(step)) break;
	}
	return { run, steps };
}
/** `s` on its way down with a wave, out over the sand. */
const skied = (s: Scout): Run => ({
	...skyRun(wave),
	scouts: [fromSky({ ...s, position: at(0, 478) }, 0)]
});
const strike = (run: Run, more: Partial<Hit> = {}, id = 7): Run =>
	applyHit(run, { victim: { kind: 'scout', id }, damage: 1, ...more }, rules).run;
const kill = (run: Run, id = 7): Run =>
	strike(run, { damage: run.scouts!.find((s) => s.id === id)!.health.max * 4 }, id);
const crashes = (steps: readonly RunStep[]) => steps.flatMap((s) => s.scouts?.crashes ?? []);
const struck = (steps: readonly RunStep[]) => steps.flatMap((s) => s.invidStruck ?? []);
const when = (steps: readonly RunStep[]) => steps.findIndex((s) => s.scouts?.crashes);

describe('a body hitting the ground (#4333)', () => {
	it.each(WHO)('%s, killed on its feet: once, as it is drawn lying down', (who) => {
		const { steps } = play(kill(stood(KINDS[who]())), 12);
		expect(crashes(steps).map((c) => c.who)).toEqual([who]);
		const down = steps.findIndex((s) => s.scouts?.down);
		const ms = ((when(steps) - down) * 1000) / 60;
		expect(Math.abs(ms - BODY_FALL[who].hitMs)).toBeLessThan(40);
		const [{ at: where }] = crashes(steps) as [InvidCrash];
		const feet = steps[when(steps)]!.run.scouts![0]!.position;
		expect(length(sub(where, feet))).toBeCloseTo(Math.abs(BODY_FALL[who].ahead), 3);
	});

	it.each(WHO)('%s, shot out of the sky: once, on the ground, and no landing beside it', (who) => {
		const up =
			who === 'royalCommand'
				? stood(royalAt(world, SPOT, EAST, 7, 14))
				: play(skied(KINDS[who]()), 40, (s) => s.run.scouts![0]!.position.y < 30, wave).run;
		const high = up.scouts![0]!.position.y;
		const { steps } = play(kill(up), 30, (s) => !!s.scouts?.crashes, wave);
		steps.push(...play(steps.at(-1)!.run, 5, undefined, wave).steps);
		expect(crashes(steps).map((c) => c.who)).toEqual([who]);
		const crash = steps[when(steps)]!;
		const body = crash.run.scouts![0]!;
		expect(body.position.y).toBeLessThan(high - 5);
		expect([body.flight, body.drop || undefined]).toEqual([undefined, undefined]);
		for (const s of steps)
			expect([s.scouts?.touched, s.scouts?.steps]).toEqual([undefined, undefined]);
	});

	it('an Enforcer’s is told as its own alone', () => {
		const { steps } = play(kill(stood(enforcerAt(world, SPOT, EAST, 7))), 12);
		expect(steps.filter((s) => s.scouts?.heavy?.crash)).toHaveLength(1);
		expect(crashes(steps)).toEqual([]);
	});

	it('several of them: one each', () => {
		const near = (id: number, z: number) => scoutAt(world, { x: 180, z }, EAST, id);
		const run = kill(kill(stood(near(7, 0), near(8, 12))), 8);
		expect(crashes(play(run, 5).steps)).toHaveLength(2);
	});

	it('one still up, walking, landing with its wave or hurt, has none', () => {
		const up = skied(KINDS.soldier());
		const { steps, run } = play(up, 40, (s) => !!s.scouts?.touched, wave);
		expect(steps.at(-1)!.scouts?.touched).toHaveLength(1);
		expect(
			crashes([...steps, ...play(strike(run, { damage: 0.3 }), 5, undefined, wave).steps])
		).toEqual([]);
	});

	it('killed under the ground, it has nowhere to fall', () => {
		const run = stood(trooperAt(world, SPOT, EAST, 7));
		expect(run.scouts![0]!.trooper!.sunk).toBeGreaterThan(1);
		expect(crashes(play(kill(run), 5).steps)).toEqual([]);
	});

	it('is told to everybody in the world', () => {
		const { steps } = play(kill(stood(KINDS.scout())), 5);
		for (const k of [0, when(steps)]) {
			const was = k ? steps[k - 1]!.run : start;
			const events = stepEvents('p1', was, steps[k]!, rules);
			const told = { run: steps[k]!.run, events };
			const heard = heardBy('p2', JSON.parse(JSON.stringify(told)) as typeof told);
			expect(heard.scouts?.crashes).toEqual(steps[k]!.scouts?.crashes);
			expect(heard.invidStruck).toEqual(steps[k]!.invidStruck);
		}
	});
});

describe('a blow that hurts one (#4333)', () => {
	const all = { ...KINDS, enforcer: () => enforcerAt(world, SPOT, EAST, 7) };
	const from: Vec3 = { x: 150, y: 1, z: 0 };

	it.each(Object.keys(all) as (keyof typeof all)[])(
		'%s: told once, where it landed and the way out, whether or not it kills',
		(who) => {
			const s = all[who]();
			const { center } = scoutBody(s);
			const shot = { ...center, x: center.x - 0.4 };
			for (const damage of [0.5, 1000]) {
				const { steps, run } = play(strike(stood(s), { at: shot, shooter: from, damage }), 1);
				expect(struck(steps)).toHaveLength(1);
				expect(steps[0]!.invidStruck![0]).toMatchObject({ who, at: shot });
				expect(steps[0]!.invidStruck![0]!.out.x).toBeCloseTo(-1, 3);
				expect(run.scouts![0]).not.toHaveProperty('chips');
			}
		}
	);

	it('a blast’s is on the side of it that faces the blast', () => {
		const s = KINDS.royalCommand();
		const [one] = struck(play(strike(stood(s), { source: from }), 0.1).steps);
		expect(one!.out.x).toBeLessThan(-0.3);
		expect(one!.at.x).toBeLessThan(s.position.x);
		expect(one!.at.x).toBeGreaterThan(s.position.x - 4);
	});

	it('two in one step are two', () => {
		const run = strike(strike(stood(KINDS.royalCommand())));
		expect(struck(play(run, 0.1).steps)).toHaveLength(2);
	});

	it('nothing for a miss, a blow that does no harm, one on a wreck, or a beam’s every tick', () => {
		const s = KINDS.soldier();
		expect(struck(play(stood(s), 1).steps)).toEqual([]);
		expect(struck(play(strike(stood(s), { damage: 0 }), 0.1).steps)).toEqual([]);
		const wreck = play(kill(stood(s)), 1).run;
		expect(struck(play(strike(wreck), 0.1).steps)).toEqual([]);
		expect(struck(play(strike(stood(s), { damage: 0.1, burns: true }), 0.1).steps)).toEqual([]);
		// ...but for the one that kills it.
		expect(struck(play(strike(stood(s), { damage: 1000, burns: true }), 0.1).steps)).toHaveLength(
			1
		);
	});
});
