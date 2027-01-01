// A Soldier and an Enforcer in the air (#4163): up off the street, over the houses, and down on open ground.
import { describe, expect, it } from 'vitest';
import { footprintOf } from '../city/ruin';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunStep } from '../run';
import { ENFORCER_WINGS, SOLDIER_WINGS } from './bigFly';
import { ENFORCER, enforcerAt, stepEnforcer } from './enforcer';
import { enforcerGround } from './enforcerWay';
import type { Scout, ScoutStep } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { fromSky } from './skyfall';
import { skyRules } from './skyfall.checks';
import { SOLDIER, soldierAt, soldierGround, stepSoldier } from './soldier';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const { layout } = world;
const EAST = Math.PI / 2;

const KINDS = {
	soldier: {
		wings: SOLDIER_WINGS,
		walk: SOLDIER.walk,
		stand: (x: number, z = 0) => soldierAt(world, { x, z }, EAST, 7),
		ground: () => soldierGround(layout, world.world),
		step: (s: Scout, q: Vec3 | null, players: readonly Vec3[] = []) =>
			stepSoldier(s, q && { position: q, afoot: true }, world, STEP_MS, { players })
	},
	enforcer: {
		wings: ENFORCER_WINGS,
		walk: ENFORCER.sand,
		stand: (x: number, z = 0) => enforcerAt(world, { x, z }, EAST, 7),
		ground: () => enforcerGround(layout, world.world),
		step: (s: Scout, q: Vec3 | null, players: readonly Vec3[] = []) =>
			stepEnforcer(s, q && { position: q, afoot: true }, world, STEP_MS, { players })
	}
} as const;
type Kind = keyof typeof KINDS;
const both = Object.keys(KINDS) as Kind[];

/** `kind` on its rounds for `seconds`, nobody about, till `until`. */
function rounds(
	kind: Kind,
	seconds: number,
	until: (o: ScoutStep) => boolean = () => false,
	s: Scout = KINDS[kind].stand(60)
) {
	const steps: ScoutStep[] = [];
	for (let t = 0; t < seconds * 60; t++) {
		const o = KINDS[kind].step(s, null);
		steps.push(o);
		s = o.scout;
		if (until(o)) break;
	}
	return { s, steps };
}
/** The top of whatever house is right under `p`; 0 for none. */
const roofAt = ({ x, z }: Vec3) =>
	Math.max(
		0,
		...layout.buildings.flatMap((b) => {
			const r = footprintOf(b);
			const over = x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
			return over ? b.parts.map((p) => p.y1) : [];
		})
	);

describe.each(both)('one flight of a %s (#4163)', (kind) => {
	const { wings, walk, ground } = KINDS[kind];
	const { steps } = rounds(kind, 180, (o) => !!o.landed);
	const lift = steps.findIndex((o) => o.scout.flight);
	const flown = steps.slice(lift);
	const from = flown[0]!.scout.position;
	const air = flown.filter((o) => o.scout.flight?.phase === 'air');

	it('takes off from a stand, its ball swelling first', () => {
		expect(lift).toBeGreaterThanOrEqual(0);
		const swells = flown.filter((o) => o.scout.flight?.phase === 'swell');
		expect(swells.length * STEP_MS).toBeCloseTo(wings.swellMs, -2);
		for (const { scout } of swells) expect(scout.position).toEqual(from);
	});

	it('travels through the air, higher than it stood, faster than it walks and never by a leap', () => {
		expect(Math.max(...air.map((o) => o.scout.position.y))).toBeGreaterThan(from.y + 1);
		const speeds = air.map(({ scout: s }) => apart(s.position, s.before.position) * 60);
		expect(Math.max(...speeds)).toBeGreaterThan(walk * 2);
		expect(Math.max(...speeds)).toBeLessThan(wings.speed + 0.5);
		for (const { scout: s } of air)
			expect(Math.abs(s.position.y - s.before.position.y) * 60).toBeLessThan(wings.climb + 0.5);
	});

	it('lands on its feet, on open ground, where it can walk on from, and rests', () => {
		const last = flown.at(-1)!;
		const { position: p, flight, flyMs } = last.scout;
		expect(last.landed!.speed).toBeLessThan(wings.sink);
		expect(flight!.phase).toBe('out');
		expect(flyMs).toBe(wings.restMs);
		expect(p.y).toBeCloseTo(ground().height(p.x, p.z), 5);
		expect(apart(ground().free(p), p)).toBeLessThan(0.01);
		expect(apart(p, from)).toBeGreaterThanOrEqual(wings.minHop - 0.1);
		const { s, steps: after } = rounds(kind, 15, undefined, last.scout);
		expect(after.every((o) => o.scout.flight?.phase !== 'air')).toBe(true);
		expect(s.walked).toBeGreaterThan(last.scout.walked + 5);
	});

	it('was sooner there than it could have walked', () => {
		const seconds = flown.length / 60;
		expect(apart(from, flown.at(-1)!.scout.position) / walk).toBeGreaterThan(seconds);
	});
});

describe.each(both)('a %s about the town (#4163)', (kind) => {
	it('both walks and flies, and is never in a house or below its feet', () => {
		const { s, steps } = rounds(kind, 300);
		expect(steps.filter((o) => o.landed).length).toBeGreaterThan(2);
		expect(s.walked).toBeGreaterThan(100);
		for (const { scout } of steps)
			if (scout.flight?.phase === 'air')
				expect(scout.position.y).toBeGreaterThanOrEqual(roofAt(scout.position));
		// Over a house or two on the way, or it might as well have walked.
		expect(steps.some((o) => roofAt(o.scout.position) > 0)).toBe(true);
	});

	it('neither fires nor orders in the air, whoever it sees', () => {
		const { s } = rounds(kind, 180, (o) => o.scout.flight?.phase === 'air');
		let now = s;
		let n = 0;
		while (now.flight?.phase === 'air') {
			const { x, z } = now.position;
			const o = KINDS[kind].step(now, at(x + 12, z)) as ScoutStep & Record<string, unknown>;
			for (const does of ['fires', 'beam', 'sweeps', 'lit', 'calls', 'order'])
				expect(o[does], does).toBeUndefined();
			now = o.scout;
			n++;
		}
		expect(n).toBeGreaterThan(60);
	});

	it('never comes down on a player who has walked under it', () => {
		const { s } = rounds(kind, 180, (o) => o.scout.flight?.phase === 'air');
		const under = { ...s.flight!.to, y: 0 };
		let now = s;
		while (now.flight?.phase === 'air') now = KINDS[kind].step(now, null, [under]).scout;
		expect(apart(now.position, under)).toBeGreaterThanOrEqual(KINDS[kind].wings.room - 0.1);
	});

	it('shot out of the air, falls to what is under it and stays there', () => {
		const { s } = rounds(kind, 180, (o) => o.scout.position.y > 3 && !!o.scout.flight);
		let now: Scout = { ...s, health: { ...s.health, left: 0 } };
		const downs: ScoutStep[] = [];
		for (let t = 0; t < 240; t++) {
			const o = KINDS[kind].step(now, null);
			if (o.down) downs.push(o);
			now = o.scout;
		}
		expect(downs).toHaveLength(1);
		expect(now.flight).toBeUndefined();
		expect(now.position.y).toBeLessThan(s.position.y);
		expect(KINDS[kind].step(now, null).scout.position).toEqual(now.position);
	});

	it.each(['swell', 'out'] as const)(
		'killed on its feet in its %s, leaves no flight on the body (#4409)',
		(phase) => {
			const { s } = rounds(kind, 180, (o) => o.scout.flight?.phase === phase);
			expect(s.flight?.phase).toBe(phase);
			let now: Scout = { ...s, health: { ...s.health, left: 0 } };
			const downs: ScoutStep[] = [];
			for (let t = 0; t < 60; t++) {
				const o = KINDS[kind].step(now, null);
				if (o.down) downs.push(o);
				now = o.scout;
				expect(now.flight).toBeUndefined();
			}
			expect(downs).toHaveLength(1);
			expect(now.position).toEqual(s.position);
		}
	);
});

it('stays down, its ball swelling to go elsewhere, once it hears where somebody is', () => {
	const { s } = rounds('soldier', 60, (o) => o.scout.flight?.phase === 'swell');
	const { position: p, flight } = s;
	const lead = { x: 2 * p.x - flight!.to.x, y: 0, z: 2 * p.z - flight!.to.z };
	const told: Scout = { ...s, alert: { ...s.alert, state: 'heard', at: lead, ms: 0 } };
	const { scout } = stepSoldier(told, null, world, STEP_MS);
	expect(scout.alert.at).toEqual(lead);
	expect(scout.flight!.phase).toBe('out');
});

describe('in a run of the Earth town (#4163)', () => {
	const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
	const begin = placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 }),
		rules,
		at(0, 0),
		EAST
	);
	const play = (run: Run, seconds: number, until: (s: RunStep) => boolean, by = rules) => {
		const steps: RunStep[] = [];
		for (let t = 0; t < seconds * 60; t++) {
			const step = stepRun(run, hands(), by);
			steps.push(step);
			run = step.run;
			if (until(step)) break;
		}
		return { run, steps };
	};

	it.each(both)('a %s takes off, flies and lands, and each is told', (kind) => {
		// Out of sight of the pilot, on its rounds.
		const run = { ...begin, scouts: [KINDS[kind].stand(180)] };
		const { steps } = play(run, 90, (s) => !!s.tremors?.some((t) => t.kind === 'land'));
		expect(steps.filter((s) => s.scouts?.takeoffs?.length)).toHaveLength(1);
		expect(steps.some((s) => s.run.scouts![0]!.flight?.phase === 'air')).toBe(true);
		const lands = steps.at(-1)!.tremors!.find((t) => t.kind === 'land')!;
		expect(lands.who).toBe(kind);
		// The jolt of a landing, and no footfall besides.
		expect(steps.at(-1)!.scouts?.heavy?.steps).toBeUndefined();
	});

	/** Where an Enforcer's landings are heard and seen over `steps`, each with its jolt and no footfall. */
	const thuds = (steps: readonly RunStep[]) =>
		steps.flatMap((s) => {
			const jolts = s.tremors?.filter((t) => t.kind === 'land') ?? [];
			expect(s.scouts?.touched ?? []).toEqual(jolts.map((t) => t.at));
			if (jolts.length) expect(s.scouts?.heavy?.steps).toBeUndefined();
			return s.scouts?.touched ?? [];
		});

	it('an Enforcer coming down from a hop is heard as it is felt, once a landing (#4393)', () => {
		let landed = 0;
		const run = { ...begin, scouts: [KINDS.enforcer.stand(180)] };
		// Two hops, and a while on its feet after the second.
		const { run: after, steps } = play(run, 180, (s) => {
			if (s.tremors?.some((t) => t.kind === 'land')) landed++;
			return landed === 2;
		});
		expect(landed).toBe(2);
		expect(thuds([...steps, ...play(after, 2, () => false).steps])).toHaveLength(2);
	});

	it('an Enforcer coming down with its wave still thuds once (#4393)', () => {
		const run = { ...begin, scouts: [fromSky(KINDS.enforcer.stand(0, 470), 0)] };
		const wave = skyRules(5, '&wave=1');
		const { run: after, steps } = play(run, 60, (s) => !!s.scouts?.touched, wave);
		expect(thuds([...steps, ...play(after, 2, () => false, wave).steps])).toHaveLength(1);
	});

	it.each(['swell', 'out'] as const)(
		'a Soldier shot in its %s goes down clean (#4409)',
		(phase) => {
			const run = { ...begin, scouts: [KINDS.soldier.stand(180)] };
			const { run: now } = play(run, 90, (s) => s.run.scouts![0]!.flight?.phase === phase);
			const { id, health, flight } = now.scouts![0]!;
			expect(flight?.phase).toBe(phase);
			const hit = { victim: { kind: 'scout' as const, id }, damage: health.max * 4 };
			const { steps } = play(applyHit(now, hit, rules).run, 1, () => false);
				const body = steps.at(-1)!.run.scouts![0]!;
			expect(body.fell).toBe(true);
			expect(body.flight).toBeUndefined();
		}
	);

	it('an Enforcer killed over the town comes down, once', () => {
		const run = { ...begin, scouts: [KINDS.enforcer.stand(180)] };
		const up = play(run, 90, (s) => s.run.scouts![0]!.position.y > 3).run;
		const { id, health } = up.scouts![0]!;
		const hit = { victim: { kind: 'scout' as const, id }, damage: health.max * 4 };
		const { steps } = play(applyHit(up, hit, rules).run, 6, () => false);
		expect(steps.filter((s) => s.scouts?.bigDown?.length)).toHaveLength(1);
		const body = steps.at(-1)!.run.scouts?.[0];
		if (body) expect(body.position.y).toBeLessThan(up.scouts![0]!.position.y);
	});
});
