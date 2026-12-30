// The swarm experiment in a run (#3507): the shipped Scouts untouched, A and B what they say, and nobody told what it cannot see.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { clearLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../run';
import { FEEL, type Pulse } from './feel';
import { REFERENCE, TERMS } from './instincts';
import { ORDERS, RANK } from './invidOrders';
import { royalAt } from './royal';
import { SCOUT, scoutAt, stepScout, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { soldierAt } from './soldier';
import {
	createSwarmProfile,
	SWARM_CODE,
	withSwarm,
	type OrderEvent,
	type Swarm,
	type SwarmPlan
} from './swarm';

const MORE = '&saddlegun=off&death=off&bigger=waves&swarm=current';
const { sim, world } = townOf(5, '&saddlegun=off');
const shipped: RunRules = buildCityRules(dataOf(5, MORE), code, { sim });
const minded = (plan: SwarmPlan) => withSwarm(shipped, plan).rules;
const A = minded({ mind: 'A', tells: true });
const B = minded({ mind: 'B', tells: true });
const EAST = Math.PI / 2;
const STAND = hands();
const { rounds } = world.places;
const EYE = SCOUT.eye;

/** A run with these Invid alone, and the pilot at `pilot`: unless said, out of everybody's reach. */
const with_ = (scouts: Scout[], pilot = at(0, 560)): Run => ({
	...placePilot(startRun(shipped, { from: 'deck', speed: 0, stages: [] }), shipped, pilot, 0),
	scouts
});
function play(run: Run, rules: RunRules, ticks: number): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, STAND, rules));
	return steps;
}
const last = (run: Run, rules: RunRules, ticks: number) => play(run, rules, ticks).at(-1)!.run;

/** One standing at place `r` on its rounds, done looking about there: its next step is where to go next. */
function done(id: number, r: number, heading: number): Scout {
	const s = scoutAt(world, rounds[r]!, heading, id);
	return { ...s, mind: { ...s.mind, next: r, dwellMs: SCOUT.dwellMs.rounds } };
}
/** One exactly at `p`, that has just come `went` (m/s on plan). */
function passing(id: number, p: Vec3, went = { x: 0, z: 0 }): Scout {
	const s = scoutAt(world, p, 0, id);
	const k = STEP_MS / 1000;
	const position = { ...p, x: p.x - went.x * k, z: p.z - went.z * k };
	return { ...s, position: p, before: { position, heading: 0 } };
}
const ahead = (s: Scout, by: number, aside = 0): Vec3 => {
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	const { x, z } = s.position;
	return { x: x + sin * by + cos * aside, y: 0, z: z + cos * by - sin * aside };
};
const inSight = (s: Scout, p: Vec3) =>
	clearLine(world.sight, { ...s.position, y: s.position.y + EYE }, { ...p, y: 1.25 });

/** Every Scout that is done somewhere and faces where it would go, with a spot 9 m that way, in sight or not. */
const spots = (seen: boolean) =>
	rounds.flatMap((p, r) => {
		if (p.plant !== undefined) return [];
		const to = rounds[last(with_([done(1, r, 0)]), A, 1).scouts![0]!.mind.next]!;
		const me = done(1, r, Math.atan2(to.x - p.x, to.z - p.z));
		const by = ahead(me, seen ? 9 : 20);
		return inSight(me, by) === seen ? [{ me, by }] : [];
	});

describe('a plan (#3507)', () => {
	it('that asks for nothing leaves the very rules it was given, and clears an existing swarm on shipped', () => {
		expect(withSwarm(shipped, { mind: 'shipped' })).toEqual({ rules: shipped, why: null });
		expect(shipped.scouts!.swarm).toBeUndefined();
		const cleared = withSwarm(B, { mind: 'shipped' });
		expect(cleared.why).toBeNull();
		expect(cleared.rules.scouts!.swarm).toBeUndefined();
	});

	it.each<[string, SwarmPlan, RegExp]>([
		['weights out of range', { mind: 'B', table: bent({ crowd: 9 }) }, /crowd/],
		['weights that are no numbers', { mind: 'A', table: bent({ contact: NaN }) }, /contact/],
		['a table of another version', { mind: 'B', table: { ...REFERENCE, version: 1 } }, /version/],
		['no table at all', { mind: 'B', table: null, orders: 'muted' }, /no record/],
		['a mind nobody has', { mind: 'D' as 'B' }, /no mind/]
	])('with %s is the shipped game, and says why', (_, plan, why) => {
		const got = withSwarm(shipped, plan);
		expect(got.why).toMatch(why);
		expect(got.rules).toBe(shipped);
	});

	it('holds what it was given as data, frozen, and changes no rules but its own copy', () => {
		const swarm = B.scouts!.swarm!;
		expect(swarm).toMatchObject({ mind: 'B', muted: false, weights: REFERENCE.weights });
		expect(Object.isFrozen(swarm.weights)).toBe(true);
	});
});
function bent(more: object) {
	return { ...REFERENCE, weights: { ...REFERENCE.weights, ...more } };
}

describe('alone', () => {
	it('a Scout plays the same in A and B, and says what it weighed', () => {
		const run = with_([done(1, 0, 0)]);
		const [a, b] = [play(run, A, 300), play(run, B, 300)];
		expect(b.at(-1)!.run).toEqual(a.at(-1)!.run);
		const { weighed, neighbors } = b[0]!.minds![0]!;
		expect(weighed).toHaveLength(1);
		expect(neighbors).toEqual([]);
		expect(Object.keys(weighed[0]!.best[0]!.parts).sort()).toEqual([...TERMS].sort());
		expect(weighed[0]!.best[0]!.choice.goal).toBe(b[0]!.run.scouts![0]!.mind.next);
	});

	it('takes the shipped place on its rounds and in its search, with nobody in sight', () => {
		rounds.forEach((p, r) => {
			if (p.plant !== undefined) return;
			const run = with_([done(1, r, 0)]);
			const [now, was] = [last(run, A, 1), last(run, shipped, 1)];
			expect(now.scouts, `from ${r}`).toEqual(was.scouts);
		});
		// It lost somebody here, and has just looked.
		const s = scoutAt(world, { x: -60, z: 0 }, EAST);
		const from = s.position;
		const search = { from, goal: null, left: 4, ms: 2000 };
		const alert = { ...s.alert, state: 'heard' as const, at: from };
		const fled = { x: 5, z: 1 };
		const lost = { ...s, alert, mind: { ...s.mind, search, fled, dwellMs: SCOUT.dwellMs.search } };
		const [now, was] = [A, shipped].map((r) => last(with_([lost]), r, 1).scouts![0]!);
		expect(was!.mind.place).not.toBeNull();
		expect(now).toEqual(was);
	});

	it('has its claw go up and come down on the very ticks it does as shipped', () => {
		const run = with_([scoutAt(world, { x: -40, z: 0 }, EAST)], at(-20, 0));
		const claws = (rules: RunRules) =>
			play(run, rules, 600).map((s) => [s.run.scouts![0]!.claw, s.invidHits ?? null]);
		const was = claws(shipped);
		expect(was.filter(([c]) => c).length).toBeGreaterThan(100);
		expect(claws(B)).toEqual(was);
	});
});

describe('a quarry in sight, and a cell cracked open', () => {
	const me = scoutAt(world, { x: -60, z: 0 }, EAST);
	const cell: Pulse = { at: at(-100, 0, EYE), reach: FEEL.engine, runs: true, loose: true };
	/** Whether it is still after a pilot `off` m ahead that it has made out, once the cell is felt. */
	function after(off: number, swarm?: Swarm) {
		const position = ahead(me, off);
		const quarry = { position, afoot: true };
		const alert = { ...me.alert, state: 'spotted' as const, sees: true, at: position };
		const s = { ...me, alert };
		const picks = swarm?.code.picksOf(swarm, [s], world, undefined)?.[0];
		const pulses = [cell];
		return (
			stepScout(s, quarry, world, STEP_MS, undefined, pulses, [], undefined, [], [], [], picks)
				.scout.alert.sees === true
		);
	}
	it('is weighed by the table past what it is always after, and as shipped without one', () => {
		const swarm = B.scouts!.swarm!;
		expect([8, 13, 30].map((d) => after(d))).toEqual([true, false, false]);
		expect([8, 13, 30].map((d) => after(d, swarm))).toEqual([true, true, false]);
		const keen = minded({ mind: 'B', table: bent({ protoculture: 0 }) }).scouts!.swarm!;
		expect(after(30, keen)).toBe(true);
	});
});

describe('one that it sees', () => {
	/** The first place where one coming back the way it would go turns it elsewhere. */
	const met = () => {
		for (const { me, by } of spots(true)) {
			const back = { x: -Math.sin(me.heading) * 5, z: -Math.cos(me.heading) * 5 };
			const run = with_([me, passing(2, by, back)]);
			const [a, b] = [last(run, A, 1), last(run, B, 1)];
			if (a.scouts![0]!.mind.next !== b.scouts![0]!.mind.next) return { run, me };
		}
		throw new Error('nobody was ever turned');
	};

	it('changes where it goes in B, and where its body really is after', () => {
		const { run } = met();
		const [a, b] = [play(run, A, 180), play(run, B, 180)];
		expect(a[0]!.minds![0]!.neighbors).toEqual([]);
		expect(b[0]!.minds![0]!.neighbors).toEqual([2]);
		const { parts } = b[0]!.minds![0]!.weighed[0]!.best[0]!;
		expect(Object.values(parts).every(Number.isFinite)).toBe(true);
		const [x, y] = [a, b].map((s) => s.at(-1)!.run.scouts![0]!.position);
		expect(apart(x!, y!)).toBeGreaterThan(3);
	});

	it('is where it stood as the step began, whichever of them goes first', () => {
		const { run } = met();
		const [one, two] = run.scouts!;
		// It moves in the step: were that seen, its separation would be less.
		const goes = { ...two!, speed: 5 };
		const both = [with_([one!, goes]), with_([goes, one!])].map((r) => {
			const told = stepRun(r, STAND, B).minds!.find((m) => m.id === 1)!;
			return told.weighed[0]!;
		});
		expect(both[1]).toEqual(both[0]);
		const off = apart(one!.position, two!.position) / 30;
		expect(both[0]!.view.neighbors[0]!.separation).toBeCloseTo(off, 9);
	});

	it('behind a wall changes nothing', () => {
		const hidden = spots(false);
		expect(hidden.length).toBeGreaterThan(5);
		for (const { me, by } of hidden) {
			const run = with_([me, passing(2, by, { x: 5, z: 0 })]);
			const [a, b] = [play(run, A, 1)[0]!, play(run, B, 1)[0]!];
			expect(b.minds![0]!.neighbors).toEqual([]);
			expect(b.run.scouts![0]).toEqual(a.run.scouts![0]);
			expect(b.minds![0]!.weighed).toEqual(a.minds![0]!.weighed);
		}
	});
});

describe('a player nobody can see', () => {
	it('is nowhere in what they choose, till there is something to see', () => {
		const scouts = [done(1, 0, 0), done(2, 1, 0), done(3, 2, 0)];
		// Two ways to be out of reach of all of them, and moving differently.
		const paths = [
			(t: number) => at(0, 560 + t * 0.05),
			(t: number) => at(60 - t * 0.05, 600)
		] as const;
		const go = (path: (t: number) => Vec3) => {
			let run = with_(scouts, path(0));
			return Array.from({ length: 240 }, (_, t) => {
				const step = stepRun(placePilot(run, B, path(t), 0), STAND, B);
				run = step.run;
				return [step.minds, step.run.scouts];
			});
		};
		const [one, other] = paths.map(go);
		expect(other).toEqual(one);
		// ...and once in sight, there is.
		const [first] = scouts;
		const near = with_([first!], ahead(first!, 6));
		const seen = play(near, B, 120).map((s) => s.minds![0]!.stimulus);
		expect(seen).toContain('quarry');
	});
});

describe('the rest of them', () => {
	const calls = () =>
		with_(
			[
				scoutAt(world, { x: -80, z: 0 }, -EAST, 1),
				scoutAt(world, { x: -86, z: 0 }, -EAST, 2),
				soldierAt(world, { x: -60, z: 0 }, EAST, 3)
			],
			at(-20, 0)
		);
	it('a Soldier alone is the same Invid under any mind', () => {
		const run = with_([soldierAt(world, { x: -60, z: 0 }, EAST, 1)], at(-20, 0));
		const was = last(run, shipped, 300).scouts;
		expect(last(run, B, 300).scouts).toEqual(was);
		expect(last(run, minded({ mind: 'B', orders: 'muted' }), 300).scouts).toEqual(was);
	});

	it('a Soldier’s word reaches Scouts of any mind, but for muted ones, which hear nothing', () => {
		const told = (plan: SwarmPlan) =>
			play(calls(), minded({ ...plan, tells: true }), 480).map((s) => ({
				order: s.minds!.some((m) => m.order?.by === 3),
				called: !!s.scouts?.calls?.length
			}));
		const heard = (plan: SwarmPlan) => told(plan).some((t) => t.order);
		expect(heard({ mind: 'shipped' })).toBe(true);
		expect(heard({ mind: 'B' })).toBe(true);
		for (const mind of ['shipped', 'B'] as const) {
			const muted = told({ mind, orders: 'muted' });
			expect(muted.some((t) => t.order)).toBe(false);
			expect(muted.some((t) => t.called)).toBe(true);
		}
	});

	it('asking what they went by changes nothing, and nobody is told unless asked', () => {
		const quiet = play(calls(), minded({ mind: 'B' }), 240);
		const loud = play(calls(), B, 240);
		expect(quiet.every((s) => !('minds' in s))).toBe(true);
		expect(quiet.every((s) => !('orders' in s))).toBe(true);
		expect(loud.at(-1)!.run).toEqual(quiet.at(-1)!.run);
		expect(loud[0]!.minds!.map((m) => m.id)).toEqual([1, 2]);
	});

	it('logs both issued and received order events without changing the run, and suppresses delivery before mutating Scout memory when muted (#3509)', () => {
		const base = calls();
		const livePlain = play(base, minded({ mind: 'B' }), 180);
		const liveLogged = play(base, minded({ mind: 'B', orderLog: true }), 180);
		const mutedLogged = play(base, minded({ mind: 'B', orders: 'muted', orderLog: true }), 180);

		// Logging changes nothing in the simulation.
		expect(liveLogged.at(-1)!.run).toEqual(livePlain.at(-1)!.run);

		const events = (steps: readonly RunStep[]): OrderEvent[] =>
			steps.flatMap((s) => (s.orders ? [...s.orders] : []));
		const liveEv = events(liveLogged);
		const mutedEv = events(mutedLogged);

		expect(liveEv.some((e) => e.kind === 'call' && !e.muted && e.received.length === 2)).toBe(true);
		expect(
			liveEv.some(
				(e) =>
					e.kind === 'give' &&
					!e.muted &&
					e.received.length === 2 &&
					e.received.every((r) => r.phase === 'go' && r.via)
			)
		).toBe(true);

		// Muted still logs issued call and give, with zero deliveries and untouched Scout memory.
		expect(mutedEv.some((e) => e.kind === 'call' && e.muted && e.received.length === 0)).toBe(true);
		expect(mutedEv.some((e) => e.kind === 'give' && e.muted && e.received.length === 0)).toBe(true);
		for (const step of mutedLogged)
			for (const s of step.run.scouts!) if (!s.kind) expect(s.told).toBeUndefined();
	});

	it('logs cutStrings on leader death and preserves higher-rank precedence (#3509, #3432)', () => {
		const rules = minded({ mind: 'B', orderLog: true });
		// Kill the Soldier after it issues a call, verifying cut event and no stale authority.
		const before = play(calls(), rules, 50);
		const killed = applyHit(
			before.at(-1)!.run,
			{ victim: { kind: 'scout', id: 3 }, damage: TIERS.grunt },
			rules
		).run;
		const after = play(killed, rules, Math.ceil((ORDERS.lostMs + 400) / STEP_MS));
		const cut = after
			.flatMap((s) => s.orders ?? [])
			.find((e) => e.kind === 'cut' && e.by === 3 && !e.muted);
		expect(cut).toBeDefined();
		expect(cut!.received.map((r) => r.id).sort()).toEqual([1, 2]);
		expect(
			after
				.at(-1)!
				.run.scouts!.slice(0, 2)
				.every((s) => !s.told)
		).toBe(true);

		// Royal Command Battloid (rank 2) + Soldier (rank 1) + Scouts (rank 0): rank 2 wins.
		const royalRun = with_(
			[
				scoutAt(world, { x: -30, z: -3 }, -EAST, 1),
				scoutAt(world, { x: -34, z: 3 }, -EAST, 2),
				soldierAt(world, { x: -48, z: 0 }, EAST, 3),
				royalAt(world, { x: -56, z: 0 }, EAST, 4)
			],
			at(0, 0)
		);
		const steps = play(royalRun, rules, 240);
		const all = steps.flatMap((s) => s.orders ?? []);
		const royal = all.filter((e) => e.rank === RANK.royalCommand);
		const soldier = all.filter((e) => e.rank === RANK.soldier);
		expect(royal.some((e) => e.received.some((r) => r.role === 'soldier'))).toBe(true);
		expect(royal.some((e) => e.received.some((r) => r.role === 'scout'))).toBe(true);
		const firstRoyal = steps.findIndex((s) =>
			(s.orders ?? []).some((e) => e.rank === RANK.royalCommand && e.received.length > 0)
		);
		expect(firstRoyal).toBeGreaterThanOrEqual(0);
		const soldierAfter = steps
			.slice(firstRoyal)
			.flatMap((s) => s.orders ?? [])
			.filter((e) => e.rank === RANK.soldier);
		expect(soldierAfter.some((e) => e.received.some((r) => r.role === 'scout'))).toBe(false);
		expect(soldier.every((e) => e.by === 3)).toBe(true);
	});
});

describe('kept, and begun again', () => {
	it('goes on from a saved run as it would have, and the same way twice', () => {
		const run = with_([done(1, 0, 0), done(2, 1, 0), done(3, 2, 0)], at(-20, 0));
		const whole = last(run, B, 400);
		const half: Run = structuredClone(last(run, B, 200));
		expect(last(half, B, 200).scouts).toEqual(whole.scouts);
		expect(last(run, B, 400).scouts).toEqual(whole.scouts);
	});

	it('changes nothing it is given', () => {
		const scouts = [done(1, 0, 0), done(2, 1, 0)];
		const kept = structuredClone(scouts);
		const swarm = B.scouts!.swarm!;
		SWARM_CODE.picksOf(swarm, scouts, world, undefined)![0]!.round([{ k: 3, worth: 9 }]);
		play(with_(scouts), B, 30);
		expect(scouts).toEqual(kept);
	});
});

describe('profiling and disabled path (#3508)', () => {
	it('avoids social queries on shipped and A, counts them on B, and changes no simulated outcome', () => {
		const scouts = [done(1, 0, 0), passing(2, ahead(done(1, 0, 0), 8), { x: 2, z: 0 })];
		const run = with_(scouts);

		const pShipped = createSwarmProfile();
		const rShipped = minded({ mind: 'shipped', profile: pShipped });
		const outShipped = last(run, rShipped, 60);
		expect(outShipped).toEqual(last(run, shipped, 60));
		expect(pShipped).toEqual(createSwarmProfile());

		const pA = createSwarmProfile();
		const rA = minded({ mind: 'A', profile: pA });
		const outA = last(run, rA, 60);
		expect(outA).toEqual(last(run, minded({ mind: 'A' }), 60));
		expect(pA.steps).toBe(60);
		expect(pA.policyCalls).toBeGreaterThan(0);
		expect(pA.neighbors).toEqual({ views: 0, checks: 0, rays: 0, seen: 0 });

		const pB = createSwarmProfile();
		const rB = minded({ mind: 'B', profile: pB });
		const outB = last(run, rB, 60);
		expect(outB).toEqual(last(run, minded({ mind: 'B' }), 60));
		expect(pB.steps).toBe(60);
		expect(pB.policyCalls).toBeGreaterThan(0);
		expect(pB.neighbors.views).toBeGreaterThan(0);
		expect(pB.neighbors.checks).toBeGreaterThan(0);
	});

	it('adds no serialized fields to Run or Scout in A or B', () => {
		const scouts = [done(1, 0, 0), passing(2, ahead(done(1, 0, 0), 8))];
		const run = with_(scouts);
		const endShipped = last(run, shipped, 30);
		const endA = last(run, minded({ mind: 'A' }), 30);
		const endB = last(run, minded({ mind: 'B' }), 30);
		expect(Object.keys(endA).sort()).toEqual(Object.keys(endShipped).sort());
		expect(Object.keys(endB).sort()).toEqual(Object.keys(endShipped).sort());
		expect(Object.keys(endA.scouts![0]!).sort()).toEqual(
			Object.keys(endShipped.scouts![0]!).sort()
		);
		expect(Object.keys(endB.scouts![0]!).sort()).toEqual(
			Object.keys(endShipped.scouts![0]!).sort()
		);
	});
});
