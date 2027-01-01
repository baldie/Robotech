// The swarm runner (#3501): it is the game, it plays the same twice, and it never runs with fewer than it says.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { citySim } from '../../../src/core/city/simCity';
import { REFERENCE } from '../../../src/core/earth/instincts';
import { herless } from '../../../src/core/earth/regis';
import { invidCount } from '../../../src/core/earth/waveCounts';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun, type StartStage } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { stepRun, type RunInput } from '../../../src/core/run';
import { faultsOf, isStress, type SwarmCase } from './cases';
import { BASELINE, handsAt, make, replayOf, rulesFor, roleOf, runCase, type Tick } from './runner';

const short = (c: SwarmCase, ticks: number): SwarmCase => ({ ...c, horizon: ticks });
const five = make({ scenario: 'stand', town: 5, rng: 1, scouts: 5 });
const rider = make({ scenario: 'ride', town: 5, rng: 1, scouts: 5 });
const watched = (c: SwarmCase) => {
	const ticks: Tick[] = [];
	return { summary: runCase(c, (t) => ticks.push(t)), ticks };
};

describe('a run played twice', () => {
	it('goes the same way, watched or not, whatever ran in between', () => {
		const [a, b] = [short(five, 480), short(rider, 480)];
		const first = [runCase(a), runCase(b)];
		expect([watched(a).summary, watched(b).summary]).toEqual(first);
		expect(first[0]!.digest).not.toBe(first[1]!.digest);
	});

	it('is laid out alike by the same words, and otherwise by another stream', () => {
		const again = make({ scenario: 'stand', town: 5, rng: 1, scouts: 5 });
		expect(again).toEqual(five);
		expect(JSON.parse(JSON.stringify(five))).toEqual(five);
		expect(make({ scenario: 'stand', town: 5, rng: 2, scouts: 5 }).invid).not.toEqual(five.invid);
	});
});

describe('beside the game itself', () => {
	const WORDS = '&saddlegun=off';
	const STILL: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		foot: () => onFoot.STAND_STILL
	};
	/** The page's own rules, but for the Regis (#4340), and start for one of its stages: none of the runner's code. */
	function own(stage: StartStage, more: string) {
		const search = `?biome=earth&cityseed=5&death=off${more}${WORDS}`;
		const city = { seed: 5, lowPower: false, arrival: false, supplySeed: 7 };
		const data = cityRulesData(search, city);
		const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
		const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
		const rules = herless(buildCityRules(data, code, { sim }));
		return { rules, run: startRun(rules, { from: 'deck', speed: 0, stages: [stage] }) };
	}
	it.each([
		[
			'on foot, five Scouts and a Soldier (default Directed)',
			{ kind: 'soldier', off: 60 },
			'&bigger=waves',
			'B'
		],
		['on the Cyclone, five Scouts (default Directed)', { kind: 'bunch', count: 5 }, '', 'B'],
		[
			'on foot, five Scouts and a Soldier (pre-swarm current)',
			{ kind: 'soldier', off: 60 },
			'&bigger=waves&swarm=current',
			'shipped'
		],
		[
			'on the Cyclone, five Scouts (pre-swarm current)',
			{ kind: 'bunch', count: 5 },
			'&swarm=current',
			'shipped'
		]
	] as const)('goes step for step as it does: %s', (_, stage, more, mind) => {
		const game = own(stage, more);
		const { foot, drive, scouts } = game.run;
		const soldiers = scouts!.filter((s) => s.kind).length;
		const c: SwarmCase = {
			...{ id: 'parity', scenario: 'parity', town: 5, words: WORDS, rng: 7, mind },
			...{ death: false, scouts: scouts!.length - soldiers, soldiers, horizon: 1200 },
			player: {
				...{ x: foot!.position.x, z: foot!.position.z, yaw: foot!.yaw },
				...(drive ? { x: drive.x, z: drive.z, ride: 0 } : {})
			},
			invid: scouts!.map((s) => ({
				...{ role: roleOf(s), heading: s.heading },
				...{ x: s.position.x, z: s.position.z }
			})),
			script: []
		};
		let { run } = game;
		let calls = 0;
		const { contacts } = runCase(c, (t, { step }) => {
			const theirs = stepRun(run, STILL, game.rules);
			run = theirs.run;
			calls += theirs.scouts?.calls?.length ?? 0;
			if (JSON.stringify(step.run.scouts) !== JSON.stringify(run.scouts))
				expect(step.run.scouts, `tick ${t.tick}`).toEqual(run.scouts);
		});
		expect(contacts, 'they got there').toBeGreaterThan(1);
		expect(calls > 0).toBe(soldiers > 0);
	});
});

describe('the arms (#3507)', () => {
	const digest = (c: SwarmCase) => runCase(c).digest;

	it('has one Scout play the same in A and in B, and five not', () => {
		// Nobody to be found, so all they have to settle is where to go next.
		const as = (scouts: number, mind: 'A' | 'B') => {
			const c = make({ scenario: 'ride', town: 5, rng: 4, scouts, mind });
			return digest({ ...short(c, 300), player: { x: 0, z: 560, yaw: 0 }, script: [] });
		};
		expect(as(1, 'B')).toBe(as(1, 'A'));
		expect(as(5, 'B')).not.toBe(as(5, 'A'));
	});

	it('plays the shipped mind the same whether or not anybody listens in', () => {
		const c = short(make({ scenario: 'stand', town: 5, rng: 1, scouts: 5, soldiers: 1 }), 900);
		const lines: number[] = [];
		const told = runCase(c, (_, { step }) => lines.push(step.minds!.length), true);
		expect(told).toEqual(runCase(c));
		expect(new Set(lines)).toEqual(new Set([5]));
		expect(digest({ ...c, orders: 'muted' })).not.toBe(told.digest);
		// Logging leader order events (#3509) changes nothing either.
		const orderEvents: number[] = [];
		const logged = runCase(
			c,
			(_, { step }) => {
				if (step.orders) orderEvents.push(step.orders.length);
			},
			false,
			true
		);
		expect(logged).toEqual(told);
		expect(orderEvents.length).toBeGreaterThan(0);
	});

	it('will not play a table that is not right, nor call it what it is not', () => {
		const table = { ...REFERENCE, weights: { ...REFERENCE.weights, crowd: 7 } };
		expect(() => runCase({ ...five, mind: 'B', table })).toThrow('crowd is not a number');
		expect(() => runCase({ ...five, table: REFERENCE })).toThrow('the shipped mind has no table');
	});

	it('names each by its mind, with the command that plays it', () => {
		const w = {
			scenario: 'stand',
			town: 5,
			rng: 1,
			scouts: 5,
			mind: 'B',
			orders: 'muted'
		} as const;
		expect(make(w).id).toBe('stand/t5/r1/n5l0/90s/B/muted');
		expect(replayOf(w)).toContain('--scouts 5 --mind B --orders muted');
		expect(five.id).toBe('stand/t5/r1/n5l0/90s');
	});
});

describe('who is in it', () => {
	it('has every one from start to end by its own id, fifty of them too', () => {
		const c = short(make({ scenario: 'stand', town: 5, rng: 1, scouts: 50, soldiers: 1 }), 60);
		const { summary, ticks } = watched(c);
		expect(summary.started).toEqual({ scouts: 50, soldiers: 1 });
		expect(summary.left).toEqual(summary.started);
		const ids = Array.from({ length: 51 }, (_, k) => k + 1);
		for (const t of ticks) expect(t.invid.map((f) => f.id)).toEqual(ids);
		expect(isStress(c)).toBe(true);
	});

	it('calls only what is past the biggest wave a stress test', () => {
		const most = Math.max(...Array.from({ length: 60 }, (_, k) => invidCount(k)));
		expect(isStress({ scouts: most, soldiers: 0 })).toBe(false);
		expect(isStress({ scouts: most, soldiers: 1 })).toBe(true);
	});

	it('will not start one short, on top of another, or inside a house', () => {
		const [first] = five.invid;
		const less = { ...five, invid: five.invid.slice(1) };
		expect(() => runCase(less)).toThrow('5 scouts asked for, 4 placed');
		const doubled = { ...five, invid: [first!, ...five.invid.slice(0, 4)] };
		expect(() => runCase(doubled)).toThrow('1 and 2 are 0.00 m apart');
		const { lot } = rulesFor(five).scouts!.world.layout.buildings[0]!;
		const inside = { ...first!, x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		expect(() => runCase({ ...five, invid: [inside, ...five.invid.slice(1)] })).toThrow(
			'scout 1 cannot stand at'
		);
		expect(() => make({ scenario: 'stand', town: 5, rng: 1, scouts: 2000 })).toThrow(
			/2000 Invid asked for, and room for \d+ at most/
		);
		expect(faultsOf({ ...five, horizon: Infinity })).toHaveLength(1);
	});
});

describe('how it ends', () => {
	it('with the player, three damaging claws in, when they can die', () => {
		const { summary, ticks } = watched({ ...five, death: true });
		expect(summary.end).toBe('killed');
		expect(summary.landed).toBeGreaterThanOrEqual(3);
		expect(ticks.at(-1)!.player.killed).toBe(true);
		expect(summary.ticks).toBeLessThan(five.horizon);
	});

	it('at its horizon when nobody finds anybody', () => {
		// Its back to somebody the whole length of the town away.
		const away = { x: 0, z: 560, yaw: 0 };
		const summary = runCase(
			short({ ...five, scouts: 1, invid: five.invid.slice(0, 1), player: away }, 600)
		);
		expect(summary).toMatchObject({ end: 'horizon', ticks: 600, contacts: 0, spotted: 0 });
	});
});

describe('the script and the record', () => {
	it('is read by the tick alone, a press once', () => {
		const script = [{ from: 3, ticks: 4, press: ['exit'], foot: { forward: 1 } }] as const;
		const did = [2, 3, 4, 6, 7].map((t) => {
			const h = handsAt(script, t);
			return [h.foot!().forward, h.exit!()];
		});
		expect(did).toEqual([
			[0, false],
			[1, true],
			[1, false],
			[1, false],
			[0, false]
		]);
	});

	// Not their digests: those move with any retune of a Scout, and `--check` is what compares them.
	it('keeps the control’s summaries, each with the command that makes it', () => {
		const file = new URL('./golden.json', import.meta.url);
		const { revision, cases } = JSON.parse(readFileSync(file, 'utf8'));
		expect(revision).toMatch(/^[0-9a-f]{40}$/);
		expect(cases.map((c: { replay: string }) => c.replay)).toEqual(BASELINE.map(replayOf));
	});
});
