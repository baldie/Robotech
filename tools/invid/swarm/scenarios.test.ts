// The swarm's obstacle course (#3504): each scenario is what it says, a bad one fails, and a leak is caught.
// One tiny case of a few kinds: ./scenarios.sweep.test.ts plays them all.
import { describe, expect, it } from 'vitest';
import { scoutAt } from '../../../src/core/earth/scout';
import { casesOf, KINDS, seedsOf, type Case } from './protocol';
import { rulesFor, runCase } from './runner';
import {
	besideOf,
	groundOf,
	planOf,
	play,
	playPair,
	PROVENANCE,
	report,
	siteFor,
	stage,
	unproven,
	type Pair,
	type Row
} from './scenarios';
import { illegal, leaks, pulsesIn } from './scenarios.events';
import { BUILDERS, CROWD, type Site } from './scenarios.sites';
import { VALIDATION } from './scenarios.validation';

const TOWN = 'development-01';
const g = groundOf(seedsOf('development', { purpose: 'course' }).get(TOWN)!);
const caseOf = (kind: string, total = 1): Case =>
	casesOf('development', [TOWN], [{ total, leaders: 0 }]).find((c) => c.kind === kind)!;
/** Their ground takes seconds to find: the sweep has them. */
const SLOW = ['choke', 'blocked', 'escape'];
const siteOf = (kind: string): Site => siteFor(caseOf(kind), 'main', g).site!;

const decoy = playPair(caseOf('decoy'), g);

describe('a pair', () => {
	it('has the lure and its control: the same throw, and nobody drawn by a sealed cell', () => {
		const { main, beside } = decoy;
		expect([main.faults, beside.faults]).toEqual([[], []]);
		expect([main.outcome, main.side, beside.side]).toEqual(['played', 'main', 'twin']);
		expect(main.truth!.cells[0]!.at).toEqual(beside.truth!.cells[0]!.at);
		expect([main.measures!.drawn, beside.measures!.drawn]).toEqual([1, 0]);
		expect(main.agents!.lured[0]!.afterMs).toBeGreaterThan(0);
		expect(beside.agents!.lured).toEqual([]);
	});

	it('says of every field whether it is truth, what a Scout had, or the plan', () => {
		expect(Object.keys(decoy.main).sort()).toEqual(Object.keys(PROVENANCE).sort());
		expect(PROVENANCE).toMatchObject({ truth: 'truth', agents: 'agents', proof: 'ground' });
	});

	it('replays by its id', () => {
		for (const row of [decoy.main, decoy.beside]) {
			const id = row.replay.split('--case ')[1]!;
			expect(id).toBe(row.id);
			const { cases, side } = planOf(['--case', id]);
			expect(cases).toEqual([caseOf('decoy')]);
			expect(side).toBe(row.side);
		}
	});
});

describe('the count', () => {
	const planned = [caseOf('decoy')];
	const changed = (row: Partial<Row>): Pair[] => [{ ...decoy, main: { ...decoy.main, ...row } }];

	it('is whole only with every side there, once, and none of them bad', () => {
		expect(report(planned, [decoy])).toMatchObject({ complete: true, planned: 2, played: 2 });
		expect(report(planned, []).wrong).toHaveLength(2);
		expect(report(planned, [decoy, decoy]).wrong[0]).toContain('counted 2 times');
		expect(report([], [decoy]).wrong[0]).toContain('nobody planned it');
		const bad = report(planned, changed({ outcome: 'invalid', faults: ['why'], measures: null }));
		expect(bad).toMatchObject({ complete: false, played: 1, invalid: 1 });
		expect(bad.wrong[0]).toContain('why');
		// No such ground is no failure, and it is still in the count.
		const none = report(planned, changed({ outcome: 'ineligible', measures: null }));
		expect(none).toMatchObject({ complete: true, planned: 2, played: 1, ineligible: 1 });
	});
});

describe('a site', () => {
	it.each(Object.keys(KINDS).filter((k) => !SLOW.includes(k)))(
		'for %s is what it promises, with room for a full wave',
		(kind) => {
			const site = siteOf(kind);
			expect(site.starts.length).toBeGreaterThanOrEqual(CROWD);
			expect(unproven(kind, g.town, site)).toEqual([]);
		}
	);

	it('is there for every kind the protocol has', () => {
		expect(Object.keys(BUILDERS).sort()).toEqual(Object.keys(KINDS).sort());
	});

	it('gone bad is not played as something else', () => {
		const sealed = siteOf('sealed');
		// The quarry out in the open, before the house, is not sealed in.
		const out = { ...sealed, player: { ...sealed.player, ...g.town.ground.free(sealed.player) } };
		const { row, encounter } = play(caseOf('sealed'), 'main', g, 'shipped', out);
		expect([row.outcome, encounter, row.measures]).toEqual(['invalid', null, null]);
		expect(row.faults.join()).toContain('m from the quarry');
		// Nobody can start inside a house.
		const inside = { ...sealed, starts: [{ ...sealed.player, heading: 0 }, ...sealed.starts] };
		expect(unproven('sealed', g.town, inside).join()).toContain('nobody can stand at start 1');
		const few = { ...sealed, starts: sealed.starts.slice(0, 3) };
		expect(unproven('sealed', g.town, few).join()).toContain('room for 3');
		// A pulse the second of them would feel too is no pulse for one alone.
		const pulse = siteOf('cascade');
		const [a, b, ...rest] = pulse.starts;
		const near = { ...pulse, starts: [a!, { ...a!, x: a!.x + 0.5 }, ...rest, b!] };
		expect(unproven('cascade', g.town, near).join()).toContain('end of the pulse');
	});

	it('whose script does not come off is a fault', () => {
		const site = siteOf('decoy');
		const quiet = { ...site, script: [] };
		const { row } = play(caseOf('decoy'), 'main', g, 'shipped', quiet);
		expect(row.outcome).toBe('invalid');
		expect(row.faults).toContain('0 cells cracked, not one');
	});

	it('with too few places for a stress size says so', () => {
		const site = siteOf('pursuit');
		const c = caseOf('pursuit', 20);
		const { row } = play(c, 'main', g, 'shipped', { ...site, starts: site.starts.slice(0, 16) });
		expect(row).toMatchObject({ outcome: 'invalid', measures: null });
		expect(row.faults[0]).toContain('20 Invid, and room for 16');
	});
});

// On development ground: no test opens a validation town (#3512).
describe("validation's scripts", () => {
	const theirs = (kind: string) =>
		casesOf('validation', ['validation-01'], [{ total: 1, leaders: 0 }]).find(
			(c) => c.kind === kind
		)!;

	it('are there for every kind, and no script of the reserve is', () => {
		expect(Object.keys(VALIDATION).sort()).toEqual(Object.keys(KINDS).sort());
		const [shut] = casesOf('reserve', ['reserve-01'], [{ total: 1, leaders: 0 }]);
		expect(() => siteFor(shut!, 'main', g)).toThrow('Nobody has written the reserve script');
	});

	it.each(['pursuit', 'tend', 'lost', 'decoy', 'sealed'])('come off for %s', (kind) => {
		const c = theirs(kind);
		const { site } = siteFor(c, 'main', g);
		expect(site!.starts.length).toBeGreaterThanOrEqual(CROWD);
		const { row } = play(c, 'main', g);
		expect([row.outcome, row.faults]).toEqual(['played', []]);
		expect(site!.script).not.toEqual(siteOf(kind).script);
	});
});

describe('an arm (#3507, #3509)', () => {
	const c = caseOf('pursuit', 3);
	const led: Case = { ...c, total: 3, leaders: 1 };

	it('plays the case the shipped Scouts do, the Soldier muted, and is clean', () => {
		const [was, a, b] = (['shipped', 'A', 'B'] as const).map((arm) => play(led, 'main', g, arm));
		for (const p of [was!, a!, b!]) expect([p.row.outcome, p.row.faults]).toEqual(['played', []]);
		expect(b!.encounter!.inputs).toBe(was!.encounter!.inputs);
		expect(b!.encounter!.shared).toBe(was!.encounter!.shared);
		expect([was, a, b].map((p) => p!.encounter!.weights === null)).toEqual([true, false, false]);
		expect(b!.encounter!.weights).toBe(a!.encounter!.weights);
		expect(b!.row.replay).toContain('--arm B');
		expect(stage(led, 'main', siteOf('pursuit'), g.seed, 'B')).toMatchObject({
			...{ mind: 'B', orders: 'muted' }
		});
		expect(b!.row.agents!.orders.received).toBe(0);
	});

	it('plays arm C live with B’s weights and spawn, and is clean', () => {
		const [b, armC] = (['B', 'C'] as const).map((arm) => play(led, 'main', g, arm));
		for (const p of [b!, armC!]) expect([p.row.outcome, p.row.faults]).toEqual(['played', []]);
		expect(armC!.encounter!.inputs).toBe(b!.encounter!.inputs);
		expect(armC!.encounter!.shared).toBe(b!.encounter!.shared);
		expect(armC!.encounter!.weights).toBe(b!.encounter!.weights);
		expect(armC!.row.replay).toContain('--arm C');
		expect(stage(led, 'main', siteOf('pursuit'), g.seed, 'C')).toMatchObject({ mind: 'B' });
		expect(stage(led, 'main', siteOf('pursuit'), g.seed, 'C').orders).toBeUndefined();
	});
});

describe('what no Scout may have', () => {
	const c = caseOf('sealed', 3);
	const site = siteOf('sealed');

	it('does nothing to them: a quarry none can sense may be anywhere', () => {
		// Two places out on the sand at the far end of the town, out of all sight.
		const poses = (x: number) => {
			const player = { x, z: 560, yaw: 0 };
			const out: string[] = [];
			runCase({ ...stage(c, 'main', site, g.seed), player, horizon: 600 }, (t, { step }) => {
				expect(t.invid.some((f) => f.sees)).toBe(false);
				out.push(JSON.stringify(step.run.scouts));
			});
			return out;
		};
		expect(poses(40)).toEqual(poses(-40));
	});

	const rules = rulesFor(stage(c, 'main', site, g.seed));
	const { world } = rules.scouts!;
	const s = scoutAt(world, site.starts[0]!, 0);
	const q = { x: s.position.x, y: 0, z: s.position.z };
	const sure = (at: typeof q) => ({
		...s,
		alert: { ...s.alert, state: 'spotted' as const, sees: true, at }
	});

	it('is a leak if one acts on it', () => {
		// Behind its back, and out past the end of its eyes.
		expect(leaks(s, sure({ ...q, z: q.z - 10 }), [], [], rules)).toHaveLength(1);
		expect(leaks(s, sure({ ...q, z: q.z + 500 }), [], [], rules)).toHaveLength(1);
		const told = { ...s, alert: { ...s.alert, state: 'heard' as const, at: { ...q, x: q.x + 9 } } };
		expect(leaks(s, told, [], [], rules)).toHaveLength(1);
		const felt = { at: told.alert.at, reach: 30 };
		expect(leaks(s, told, [felt], [], rules)).toEqual([]);
		expect(leaks(s, told, [{ ...felt, reach: 5 }], [], rules)).toHaveLength(1);
		// A Cyclone rolling on after its rider jumped off (#3816, #4068) is a real pulse in `others`, not a leak.
		const bike = { x: told.alert.at.x, y: 0, z: told.alert.at.z, running: true };
		const looseRules = {
			...rules,
			drive: {
				...rules.drive!,
				code: { ...rules.drive!.code, runsLoose: (c: { running?: boolean }) => !!c.running }
			}
		} as unknown as typeof rules;
		const { quarry, others } = pulsesIn({ run: { cars: [bike] } } as never, looseRules);
		expect(quarry).toEqual([]);
		expect(others).toEqual([
			{ at: { x: bike.x, y: 0, z: bike.z }, reach: 260, runs: true, empty: true }
		]);
		expect(leaks(s, told, quarry, others, rules)).toEqual([]);
	});

	it('is illegal if its body cannot do it', () => {
		const to = (x: number, z: number) => ({ ...s, position: { ...s.position, x, z } });
		expect(illegal(s, to(q.x + 0.1, q.z), g.town.ground)).toEqual([]);
		expect(illegal(s, to(q.x + 9, q.z), g.town.ground)[0]).toContain('in a tick');
		expect(illegal(s, { ...s, speed: 20 }, g.town.ground)[0]).toContain('ran at');
		// Put across a trunk it is up against is the game's doing (#3554); as far out in the open is not.
		const trunk = { x0: q.x + 2.5, x1: q.x + 3, z0: q.z - 0.3, z1: q.z + 0.3, top: 5 };
		const bare = { ...g.town.ground, standing: [], out: (p: { x: number; z: number }) => p };
		expect(illegal(s, to(q.x + 5, q.z), { ...bare, standing: [trunk] })).toEqual([]);
		expect(illegal(s, to(q.x + 5, q.z), bare)[0]).toContain('in a tick');
		const { x, z } = site.player;
		expect(illegal(to(x, z), to(x, z), g.town.ground)).toEqual(['stood inside something']);
	});
});

describe('the command', () => {
	it('takes development towns alone, and what it does not know it refuses', () => {
		expect(planOf([]).cases.every((c) => c.split === 'development')).toBe(true);
		expect(planOf([]).cases).toHaveLength(2 * Object.keys(KINDS).length);
		for (const args of [
			['--case', 'final-01/pursuit-weave/n1l0'],
			['--case', `${TOWN}/pursuit-weave/n1l0`],
			['--case', `${TOWN}/pursuit-straight/n1l0/twin`],
			['--split', 'final'],
			['--towns', '25'],
			['--sizes', '4'],
			['--kinds', 'nothing'],
			['--arm']
		])
			expect(() => planOf(args), args.join(' ')).toThrow();
		expect(planOf(['--arm', 'C', '--leaders', '1', '--sizes', '5', '--kinds', 'pursuit']).arm).toBe(
			'C'
		);
	});

	it('sets a decoy and a pulse beside their controls, and the rest beside themselves', () => {
		const twins = Object.keys(KINDS).filter((k) => besideOf(caseOf(k)) === 'twin');
		expect(twins).toEqual(['decoy', 'cascade']);
	});
});
