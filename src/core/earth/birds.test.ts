// The birds on the Earth town's roofs (#3239), as a run has them: what sends a
// flock up, how it flies, and where it settles.
import { beforeAll, describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands, use } from '../players/hands.checks';
import { heardBy, stepEvents } from '../players/events';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { aloft, BIRDS, flightAt, flightMs, stepFlocks, type Flock, type Perch } from './birds';
import { BIRD_CODE } from './birdStep';
import { checkPerches } from './birds.checks';
import { after, begin, last, play, rulesFor, STAND, world } from './flowers.checks';
import { scoutAt, type Scout } from './scout';
import { apart, at } from './scout.checks';

const rules = rulesFor();
const perches = rules.birds?.at ?? [];
const SECOND = 1000;
const walk = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });

/** A run with nobody about but the birds, its pilot far off. */
const quiet = (r = rules): Run => ({ ...placePilot(begin(r), r, at(0, -400), 0), scouts: [] });
/** Which flocks are up. */
const up = (run: Run): number[] =>
	(run.birds ?? []).flatMap((f, k) => (aloft(f, perches, run.clock) ? [k] : []));
/** Where flock `k` sits as a run starts. */
const sits = (k: number): Perch => {
	const p = perches[k];
	expect(p, `flock ${k}'s perch`).toBeDefined();
	return p!;
};
/** The flocks `step` leaves up, told `more` happened in it. */
const scaredBy = (run: Run, more: Partial<RunStep>): number[] =>
	up(BIRD_CODE.startled({ run, contact: null, hit: null, ...more }, rules).run);
/** A Scout on the ground by flock `k`'s perch, `off` m from it along the street's way out. */
const scoutBy = (k: number, off = 0): Scout => {
	const p = sits(k);
	const s = scoutAt(world, { x: 0, z: 0 }, 0);
	const position = {
		...s.position,
		x: p.x + Math.sin(p.yaw) * off,
		z: p.z + Math.cos(p.yaw) * off
	};
	return { ...s, position, before: { ...s.before, position } };
};

describe('where they sit (#3239)', () => {
	it('is on roofs and in trees, spread over the town, the first by the start', () => {
		for (const seed of [5, 2]) checkPerches(seed);
	});

	it('is a perch each as a run starts, and there they stay while nothing comes', () => {
		const run = quiet();
		expect(run.birds).toEqual([0, 1, 2, 3, 4].map((k) => ({ at: k })));
		// Nothing happened, so nothing is written.
		expect(after(run, 2 * SECOND, STAND, rules).birds).toBe(run.birds);
	});
});

describe('what sends them up (#3239)', () => {
	it('the Cyclone starting, and nobody walking to it', () => {
		const start = { ...begin(rules), scouts: [] };
		const bike = start.cars![0]!;
		const beside = placePilot(start, rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
		expect(apart(sits(0), bike)).toBeLessThan(BIRDS.engine);
		const waited = after(beside, SECOND, STAND, rules);
		expect(up(waited)).toEqual([]);
		const on = stepRun(waited, use, rules).run;
		expect(on.drive?.cls).toBe('cyclone');
		expect(up(on)).toEqual([0]);
	});

	it('an Invid passing under them, and none that is down or further off', () => {
		const run = quiet();
		const with1 = (scout: Scout) => up(stepRun({ ...run, scouts: [scout] }, STAND, rules).run);
		expect(with1(scoutBy(1, 6))).toEqual([1]);
		expect(with1(scoutBy(1, 40))).toEqual([]);
		const { health } = scoutBy(1);
		const dead = { ...scoutBy(1, 6), health: { ...health, left: 0 } };
		expect(scaredBy({ ...run, scouts: [dead] }, {})).toEqual([]);
	});

	it('a shot from the hand blaster, and not the pilot walking about under them', () => {
		const { x, z, yaw } = sits(0);
		const under = at(x + Math.sin(yaw) * 5, z + Math.cos(yaw) * 5);
		const run = { ...placePilot(quiet(), rules, under, yaw), scouts: [] };
		const walked = after(run, 1.5 * SECOND, walk, rules);
		expect(apart(walked.foot!.position, run.foot!.position)).toBeGreaterThan(2);
		expect(up(walked)).toEqual([]);
		const shot = last(play(walked, 0.5 * SECOND, hands({ shoot: () => true }), rules));
		expect(up(shot)).toContain(0);
	});

	it('anything that blows up, from further off than a shot', () => {
		const run = quiet();
		const p = sits(2);
		const near = { x: p.x + 80, y: 0, z: p.z };
		for (const bang of [
			{ mines: { blew: [near] } },
			{ carBlasts: [{ id: 1, at: near }] },
			{ street: { blasts: [{ id: 1, at: near }] } },
			{ missiles: { launched: 0, salvo: false, load: 'swarm', bursts: [{ at: near }], events: [] } }
		])
			expect(scaredBy(run, bang as Partial<RunStep>), Object.keys(bang)[0]).toContain(2);
		const from = { from: near, to: { x: p.x + 400, y: 0, z: p.z } };
		const shot = { ...from, travelMs: 1, lands: 'none' as const };
		expect(scaredBy(run, { blaster: { shot } })).not.toContain(2);
	});

	it('the house or the tree they are on coming down', () => {
		const run = quiet();
		const down = (kind: Perch['kind']) => {
			const k = perches.findIndex((p) => p.kind === kind);
			const birds: Flock[] = [{ at: k }];
			return stepFlocks(birds, perches, [], (p) => p === perches[k], run.clock)[0]!;
		};
		for (const kind of ['roof', 'tree'] as const) {
			const f = down(kind);
			expect(f.from, kind).toBeDefined();
			expect(f.at, kind).not.toBe(f.from);
		}
		// In a run: a tree, down as the street has it.
		const tree = perches.findIndex((p) => p.kind === 'tree');
		const street = run.street!;
		const felled: Run = {
			...run,
			birds: [{ at: tree }],
			street: {
				...street,
				breaks: { ...street.breaks, gone: { ...street.breaks.gone, [perches[tree]!.of]: 'blown' } }
			}
		};
		expect(scaredBy(felled, {})).toEqual([0]);
	});
});

describe('the way they fly (#3239)', () => {
	let a: Perch, b: Perch;
	beforeAll(() => {
		[a, b] = [perches[0] ?? NOWHERE, perches[3] ?? NOWHERE];
	});
	const NOWHERE: Perch = { x: 0, y: 0, z: 0, kind: 'roof', of: 0, yaw: 0, half: 0 };

	it('is off one perch, up over every roof, and down on the other, never in a jump', () => {
		const ms = flightMs(a, b);
		expect(ms).toBeGreaterThan(5000);
		const steps = Array.from({ length: Math.ceil(ms / STEP_MS) + 1 }, (_, k) =>
			flightAt(a, b, (k * STEP_MS) / ms)
		);
		const foot = ({ x, y, z }: Perch) => ({ x, y, z });
		const near = (p: Perch, q = steps[0]!) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
		expect(steps[0]).toEqual(foot(a));
		expect(near(b, steps.at(-1))).toBeLessThan(0.01);
		steps.slice(1).forEach((p, k) => {
			const was = steps[k]!;
			// The burst is the quickest of it.
			expect(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)).toBeLessThan(k < 10 ? 1.5 : 0.6);
		});
		expect(Math.max(...steps.map((p) => p.y))).toBeGreaterThan(12 + 5);
		// Up at once.
		expect(flightAt(a, b, 1000 / ms).y - a.y).toBeGreaterThan(4);
	});

	it('is once round, not straight there', () => {
		const at = Array.from({ length: 101 }, (_, k) => flightAt(a, b, k / 100));
		const way = Math.atan2(b.x - a.x, b.z - a.z);
		const back = at
			.slice(1)
			.filter((p, k) => Math.cos(Math.atan2(p.x - at[k]!.x, p.z - at[k]!.z) - way) < 0);
		expect(back.length).toBeGreaterThan(5);
	});
});

describe('where they settle (#3239)', () => {
	it('is another perch, well clear of what scared them, and they sit there again', () => {
		const p = sits(1);
		const run = quiet();
		const scared = BIRD_CODE.startled(
			{ run, contact: null, hit: null, mines: { blew: [{ x: p.x, y: 0, z: p.z }] } },
			rules
		).run;
		const f = scared.birds![1]!;
		expect(f).toMatchObject({ from: 1, upAt: run.clock });
		const to = perches[f.at]!;
		expect(apart(to, p)).toBeGreaterThanOrEqual(BIRDS.clear);
		const ms = flightMs(p, to);
		expect(up(after(scared, ms - SECOND, STAND, rules))).toContain(1);
		const down = after(scared, ms + SECOND, STAND, rules);
		expect(up(down)).not.toContain(1);
		expect(down.birds![1]).toEqual(f);
	});

	it('is never where another flock sits, however many go up at once, again and again', () => {
		const all = { x: 0, z: 0, reach: 1000 };
		let flocks: readonly Flock[] = BIRD_CODE.flocksAtStart(perches);
		expect(flocks).toHaveLength(BIRDS.flocks);
		for (let k = 1; k <= 40; k++) {
			flocks = stepFlocks(flocks, perches, [all], () => false, k * 60_000);
			expect(flocks.every((f) => f.upAt === k * 60_000)).toBe(true);
			expect(new Set(flocks.map((f) => f.at)).size).toBe(flocks.length);
		}
	});

	it('is nowhere that has come down; with nowhere left, back where they were', () => {
		const flocks: readonly Flock[] = [{ at: 0 }];
		const only = (n: number) => (p: Perch) => p !== perches[n];
		const go = (n: number) => stepFlocks(flocks, perches, [], only(n), 500)[0];
		expect(go(7)).toEqual({ at: 7, from: 0, upAt: 500 });
		const none = stepFlocks(flocks, perches, [], () => true, 500)[0];
		expect(none).toEqual({ at: 0, from: 0, upAt: 500 });
	});
});

describe('the Invid (#3239)', () => {
	it('take no notice of them: the same Scout, the same steps, with a flock up over it or with none', () => {
		const off = rulesFor();
		const seconds = (r: RunRules) =>
			after({ ...quiet(r), scouts: [scoutBy(1, 4)] }, 6 * SECOND, STAND, r);
		const [without, among] = [seconds(off), seconds(rules)];
		expect(up(among)).toContain(1);
		expect(among.scouts).toEqual(without.scouts);
	});
});

describe('startled-bird step events (#3467)', () => {
	it('reports each perch a flock burst off this step, and nothing when none did', () => {
		const run = quiet();
		const idle = stepRun(run, STAND, rules);
		expect(idle.birds).toBeUndefined();

		const p1 = sits(1);
		const step = stepRun({ ...run, scouts: [scoutBy(1, 6)] }, STAND, rules);
		expect(step.birds).toEqual({ startled: [{ x: p1.x, y: p1.y, z: p1.z }] });

		// Already aloft on the next tick: no repeat event.
		const next = stepRun(step.run, STAND, rules);
		expect(next.birds).toBeUndefined();
	});

	it('reports every flock startled in the same step and forwards them as world events', () => {
		const run = quiet();
		const p0 = sits(0);
		const p1 = sits(1);
		const both = BIRD_CODE.startled(
			{
				run,
				contact: null,
				hit: null,
				mines: {
					blew: [
						{ x: p0.x, y: 0, z: p0.z },
						{ x: p1.x, y: 0, z: p1.z }
					]
				}
			},
			rules
		);
		expect(both.birds?.startled).toContainEqual({ x: p0.x, y: p0.y, z: p0.z });
		expect(both.birds?.startled).toContainEqual({ x: p1.x, y: p1.y, z: p1.z });

		const worldEvents = stepEvents('ada', run, both, rules);
		const birdEvents = worldEvents.filter((e) => e.kind === 'birds');
		expect(birdEvents).toHaveLength(1);
		expect(birdEvents[0]!.who).toBeNull();
		expect(heardBy('ben', { run: both.run, events: worldEvents }).birds).toEqual(both.birds);
	});
});
