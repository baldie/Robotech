// Flower shelter (#3586, standard and wider in #3733) in a run of the Earth town: no Invid attacks
// somebody in a Flower of Life or behind one, guns or claws, but the green Royal Command Battloid;
// shooters go round for a clear line, and Scouts wait at the edge.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { clearLine } from '../guide/alert';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import type { Vec3 } from '../math';
import { ENFORCER, enforcerAt } from './enforcer';
import { roadsOf } from './enforcerWay';
import { begin, patches, patchOf, rulesFor, world } from './flowers.checks';
import { royalAt, type RoyalHue } from './royal';
import { scoutAt, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { soldierAt, soldierGround } from './soldier';
import { trooperAt } from './trooper';

const ON = rulesFor('&bigger=waves');
const OFF = rulesFor('&bigger=waves&flowershelter=off');
const STILL = hands();

/** The expanded shelter radius (#3733): twice the 1.6 m vine spread. */
const SHELTER_RADIUS = 3.2;

const { k: K, x: X, z: Z } = patchOf('street');
const MID = at(X, Z);
const ground = soldierGround(world.layout, world.world);
const way = (a: number, by: number, y = 0) => at(X + Math.sin(a) * by, Z + Math.cos(a) * by, y);
const openAt = (p: Vec3) => apart(ground.free(p), p) < 0.01;
const clearFrom = (from: Vec3, to: Vec3) =>
	clearLine(world.sight, { ...from, y: 2 }, { ...to, y: 1.1 });

/** The bearings from the plant with open ground and a clear line right across it, `far` m out on one side and `near` on the other. */
const across = (far: number, near = 5) =>
	Array.from({ length: 48 }, (_, k) => (k / 48) * 2 * Math.PI).filter((a) => {
		const [from, to] = [way(a, far), way(a + Math.PI, near)];
		return openAt(from) && openAt(to) && clearFrom(from, to);
	});
/** A bearing with room all round the plant for the near-edge, behind-edge and outside spots too. */
const edgeBehindAt = (a: number) => {
	const bx = Math.sin(a + Math.PI) * 4.5 + Math.sin(a + Math.PI / 2) * 3.5;
	const bz = Math.cos(a + Math.PI) * 4.5 + Math.cos(a + Math.PI / 2) * 3.5;
	return at(X + bx, Z + bz);
};
const [A = 0] = across(9.5, 4.5).filter((a) => {
	const from = way(a, 9.5);
	const spots = [
		way(a + Math.PI / 2, 2.8),
		way(a + Math.PI / 2, 5.5),
		edgeBehindAt(a),
		way(a + Math.PI, 4.5)
	];
	return spots.every((p) => openAt(p) && clearFrom(from, p));
});
/** In among the vines; inside the new 3.2 m edge (outside the old 1.6 m); behind the plant; behind at the new edge (~2.3 m clearance); and clear beside it. */
const IN = way(A + Math.PI, 0.9);
const EDGE_IN = way(A + Math.PI / 2, 2.8);
const BEHIND = way(A + Math.PI, 4.5);
const EDGE_BEHIND = edgeBehindAt(A);
const BESIDE = way(A + Math.PI / 2, 5.5);

type Kind = 'soldier' | 'trooper' | 'enforcer' | RoyalHue;
/** One of `kind` `far` m from the plant on bearing `a`, facing it, that has seen somebody at `p`. */
function one(kind: Kind, p: Vec3, a = A, far = 9.5): Scout {
	const from = way(a, far);
	const yaw = Math.atan2(p.x - from.x, p.z - from.z);
	const made = (): Scout => {
		if (kind === 'soldier') return soldierAt(world, from, yaw, 50);
		if (kind === 'enforcer') return enforcerAt(world, from, yaw, 50);
		if (kind === 'trooper') {
			const s = trooperAt(world, from, yaw, 50);
			return { ...s, trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 } };
		}
		const s = royalAt(world, from, yaw, 50, 2.2, kind);
		return { ...s, royal: { ...s.royal!, roused: { ms: 5000, quietMs: 0 } } };
	};
	const s = made();
	return { ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: p, seeMs: 900 } };
}
/** A ring of Scouts `far` m round the plant, facing `p`, that have seen somebody there. */
function ringOfScouts(p: Vec3, count = 6, far = 8): Scout[] {
	return Array.from({ length: count }, (_, k) => {
		const a = A + (k / count) * 2 * Math.PI;
		const from = way(a, far);
		const yaw = Math.atan2(p.x - from.x, p.z - from.z);
		const s = scoutAt(world, from, yaw, k + 1);
		return { ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: p, seeMs: 900 } };
	});
}
/** The pilot at `p`, stood still, and `scouts`; the plant torn `tornMs` ago, or ripe. */
function met(r: RunRules, p: Vec3, scouts: readonly Scout[], tornMs: number | null = null): Run {
	const run = placePilot({ ...begin(r), clock: 400_000 }, r, p, A);
	const torn = patches.map((_, k) => (k === K && tornMs !== null ? run.clock - tornMs : null));
	return { ...run, scouts, flowers: { torn } };
}
function play(run: Run, seconds: number, r = ON) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, STILL, r);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}

/** Whether `s` is firing, clawing, or winding up to. */
const attacks = (s: Scout): boolean =>
	(s.claw !== null && s.claw.phase !== 'rest') ||
	s.soldier?.laser?.phase === 'aim' ||
	(s.trooper?.gun.heldMs ?? null) !== null ||
	(!!s.enforcer && (s.enforcer.phase === 'lights' || s.enforcer.gun.heldMs !== null)) ||
	(!!s.royal?.act && s.royal.act.kind !== 'guard');
const attacked = (steps: readonly RunStep[]) => steps.some((s) => s.run.scouts!.some(attacks));
/** Whether the way from `s` to somebody at `p`, on plan, goes through the plant's shelter zone. Worked out here, not by ./flowers. */
function through(s: Spotted, p: Vec3, radius = SHELTER_RADIUS): boolean {
	const [dx, dz] = [p.x - s.x, p.z - s.z];
	const long = dx * dx + dz * dz;
	const t = long ? ((X - s.x) * dx + (Z - s.z) * dz) / long : 0;
	const k = Math.min(1, Math.max(0, t));
	return Math.hypot(s.x + dx * k - X, s.z + dz * k - Z) < radius - 0.05;
}
type Spotted = Pick<Vec3, 'x' | 'z'>;
/** Every time (s) one was attacking, or winding up to, with the plant between them. */
const wrongs = (steps: readonly RunStep[]): string[] =>
	steps.flatMap(({ run }, k) =>
		run
			.scouts!.filter((s) => attacks(s) && through(s.position, run.foot!.position))
			.map((s) => `${s.kind ?? 'scout'} at ${(k / 60).toFixed(1)}`)
	);

const HOLDS = ['soldier', 'trooper', 'enforcer', 'pink'] as const;

describe('Flower shelter (#3586, #3733)', () => {
	it('is on by default on Earth, off with ?flowershelter=off, and gone from Experimental', () => {
		expect(across(11, 5).length).toBeGreaterThan(0);
		expect(ON.flowers).toHaveProperty('shelter', true);
		expect(OFF.flowers).not.toHaveProperty('shelter');
		expect(EXPERIMENTS.some((e) => e.param === 'flowershelter')).toBe(false);
	});

	it.each(HOLDS)(
		'in the plant nobody is shot at by it: %s; with the switch off they are',
		(kind) => {
			expect(attacked(play(met(OFF, IN, [one(kind, IN)]), 12, OFF).steps)).toBe(true);
			const { run, steps } = play(met(ON, IN, [one(kind, IN)]), 12);
			expect(attacked(steps)).toBe(false);
			expect(run.death.mia).toBeNull();
			// It has not lost interest: it is that it will not.
			expect(run.scouts![0]!.alert.state).not.toBe('unaware');
		}
	);

	it.each(HOLDS)('at the new wider edge, in the plant, it holds fire: %s', (kind) => {
		expect(attacked(play(met(OFF, EDGE_IN, [one(kind, EDGE_IN)]), 12, OFF).steps)).toBe(true);
		const { run, steps } = play(met(ON, EDGE_IN, [one(kind, EDGE_IN)]), 12);
		expect(attacked(steps)).toBe(false);
		expect(run.death.mia).toBeNull();
	});

	it.each(HOLDS)(
		'at the new wider edge, behind the plant, it holds fire through it: %s',
		(kind) => {
			expect(
				wrongs(play(met(OFF, EDGE_BEHIND, [one(kind, EDGE_BEHIND)]), 12, OFF).steps)
			).not.toEqual([]);
			expect(wrongs(play(met(ON, EDGE_BEHIND, [one(kind, EDGE_BEHIND)]), 12).steps)).toEqual([]);
		}
	);

	it.each(HOLDS)('behind the plant nobody is shot at through it: %s', (kind) => {
		expect(wrongs(play(met(OFF, BEHIND, [one(kind, BEHIND)]), 12, OFF).steps)).not.toEqual([]);
		const { steps } = play(met(ON, BEHIND, [one(kind, BEHIND)]), 25);
		expect(wrongs(steps)).toEqual([]);
		// From all round, near and far, and with them near its edge.
		for (const far of [7, 11, 24])
			for (const a of across(far, 5).filter((_, k) => k % 6 === 0))
				for (const side of [-0.3, 0, 0.3]) {
					const p = way(a + Math.PI + side, 5);
					const all = play(met(ON, p, [one(kind, p, a, far)]), 5).steps;
					expect(wrongs(all), `${far} m off at ${a.toFixed(1)}, ${side}`).toEqual([]);
				}
	});

	it.each(HOLDS)('shoots once they step out from it, and once it is torn: %s', (kind) => {
		const held = play(met(ON, IN, [one(kind, IN)]), 2);
		expect(attacked(held.steps)).toBe(false);
		const out = placePilot(held.run, ON, BESIDE, A);
		expect(attacked(play(out, 20).steps)).toBe(true);
		const torn = patches.map((_, k) => (k === K ? held.run.clock : null));
		expect(attacked(play({ ...held.run, flowers: { torn } }, 20).steps)).toBe(true);
	});

	it('a bare plant hides nobody; one growing back does', () => {
		const shot = (ms: number) => attacked(play(met(ON, IN, [one('soldier', IN)], ms), 4).steps);
		expect([0, 20_000, 210_000].map(shot)).toEqual([true, true, false]);
	});

	it('the green Royal Command Battloid shoots all the same, where the pink one will not', () => {
		for (const p of [IN, BEHIND]) {
			expect(wrongs(play(met(ON, p, [one('green', p)]), 8).steps)).not.toEqual([]);
			expect(wrongs(play(met(ON, p, [one('pink', p)]), 8).steps)).toEqual([]);
		}
	});

	it('the arm comes down, and the lights go out, as they dive in', () => {
		for (const kind of HOLDS) {
			let run = met(ON, BESIDE, [one(kind, BESIDE)]);
			for (let t = 0; t < 1200 && !run.scouts!.some(attacks); t++) run = play(run, 1 / 60).run;
			expect(run.scouts!.some(attacks), kind).toBe(true);
			const { steps } = play(placePilot(run, ON, at(X, Z), A), 3);
			expect(attacked(steps), kind).toBe(false);
			expect(
				steps.flatMap((s) => s.scouts?.beams ?? []),
				kind
			).toEqual([]);
		}
	});

	it('a Soldier walks round to a clear line, and shoots from there', () => {
		const { run, steps } = play(met(ON, BEHIND, [one('soldier', BEHIND)]), 25);
		expect(wrongs(steps)).toEqual([]);
		expect(steps.some((s) => s.scouts?.beams?.length)).toBe(true);
		expect(apart(run.scouts![0]!.position, way(A, 9.5))).toBeGreaterThan(2);
	});

	it('a Soldier goes on round somebody in the plant, near and turned to them now and then', () => {
		const { run, steps } = play(met(ON, IN, [one('soldier', IN)]), 30);
		expect(attacked(steps)).toBe(false);
		expect(run.scouts![0]!.walked).toBeGreaterThan(10);
		for (const { run: r } of steps) expect(apart(r.scouts![0]!.position, IN)).toBeLessThan(18);
		expect(steps.filter((s) => s.run.scouts![0]!.alert.sees).length).toBeGreaterThan(300);
	});

	it('a Shock Trooper stays above ground, walks round to a clear line, and shoots from there', () => {
		const { run, steps } = play(met(ON, BEHIND, [one('trooper', BEHIND)]), 25);
		expect(wrongs(steps)).toEqual([]);
		expect(steps.some((s) => s.scouts?.digs)).toBe(false);
		expect(steps.some((s) => s.scouts?.fired?.length)).toBe(true);
		expect(apart(run.scouts![0]!.position, way(A, 11))).toBeGreaterThan(2);
	});

	it('an Enforcer walks to where its beam reaches them past the plant', () => {
		// Up the street from them, the plant between.
		const road = roadsOf(world.layout).spots.filter((p) => {
			const far = apart(p, MID);
			const a = Math.atan2(p.x - X, p.z - Z);
			const hid = way(a + Math.PI, 5);
			return (
				far > 20 &&
				far < 40 &&
				clearLine(world.sight, { ...p, y: ENFORCER.eye }, { ...hid, y: 1.1 })
			);
		});
		expect(road.length).toBeGreaterThan(0);
		road.sort((u, v) => apart(u, MID) - apart(v, MID));
		const p = road[0]!;
		const a = Math.atan2(p.x - X, p.z - Z);
		const hid = way(a + Math.PI, 5);
		const s = one('enforcer', hid, a, apart(p, MID));
		expect(wrongs(play(met(OFF, hid, [s]), 5, OFF).steps)).not.toEqual([]);
		const { steps } = play(met(ON, hid, [s]), 90);
		expect(wrongs(steps)).toEqual([]);
		expect(steps.some((x) => x.scouts?.heavy?.beam)).toBe(true);
	});

	it('Scouts all round a pilot in the plant wait at the edge and never claw; they do once the pilot steps out or tears off the pod', () => {
		for (const spot of [IN, EDGE_IN]) {
			const crowd = ringOfScouts(spot, 6, 8);
			const { run, steps } = play(met(ON, spot, crowd), 15);
			expect(attacked(steps), 'no claw in zone').toBe(false);
			expect(run.death.mia, 'alive in zone').toBeNull();
			// They still know you are there, and came up toward the edge.
			for (const s of run.scouts!) {
				expect(s.alert.state).toBe('spotted');
				expect(apart(s.position, MID)).toBeLessThan(7.5);
			}
			// Step out: they immediately go for you and claw.
			const out = play(placePilot(run, ON, BESIDE, A), 15);
			expect(out.run.death.mia, 'claws once stepped out').not.toBeNull();
			// Tear off the pod: the bare plant hides nobody.
			const torn = patches.map((_, k) => (k === K ? run.clock : null));
			const bare = play({ ...run, flowers: { torn } }, 15);
			expect(bare.run.death.mia, 'claws once pod torn').not.toBeNull();
		}
	});

	it('a Scout calls off a claw already going up when the pilot dives into the plant', () => {
		const near = way(A + Math.PI / 2, 7.5);
		const yaw = Math.atan2(BESIDE.x - near.x, BESIDE.z - near.z);
		const s = scoutAt(world, near, yaw, 1);
		let run = met(ON, BESIDE, [
			{ ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: BESIDE, seeMs: 900 } }
		]);
		for (let t = 0; t < 600 && run.scouts![0]!.claw?.phase !== 'raise'; t++)
			run = play(run, 1 / 60).run;
		expect(run.scouts![0]!.claw?.phase).toBe('raise');
		const { run: after, steps } = play(placePilot(run, ON, MID, A), 3);
		expect(attacked(steps)).toBe(false);
		expect(after.death.mia).toBeNull();
	});

	it.each(['', '&swarm=a', '&swarm=b', '&swarm=c'])(
		'Scouts hold off under every Invid swarm mode (%s)',
		(swarm) => {
			const r = rulesFor(swarm);
			const crowd = ringOfScouts(IN, 4, 8);
			const { run, steps } = play(met(r, IN, crowd), 12, r);
			expect(attacked(steps)).toBe(false);
			expect(run.death.mia).toBeNull();
			for (const s of run.scouts!) expect(s.alert.state).toBe('spotted');
		}
	);
});
