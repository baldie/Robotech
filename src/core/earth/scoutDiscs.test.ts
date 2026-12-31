// The Scout's discs (#3895): at one it sees and cannot reach, and at nobody else.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { HEAL } from '../onfoot/pilotHealth';
import { createArmour } from '../drive/armour';
import { code, hands, use } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunStep } from '../run';
import { DISCS } from './invidDiscs';
import { eastSide, floorSpots, HOUSE } from './peek.checks';
import { SCOUT, scoutAt, stepScout, type Scout } from './scout';
import { apart, dataOf, townOf } from './scout.checks';
import { notchesAt, SCOUT_DISCS, scoutFiring } from './scoutDiscs';
import { peekInsides } from './peek';

const { sim, world } = townOf(5);
const rules = buildCityRules(dataOf(5), code, { sim });
const STAND = hands();
const inside = peekInsides(sim.layout).inside(HOUSE);
const { wall, windowAt, besideWindow } = eastSide(inside);
const east = wall.a[0];
/** A window in its east wall, too small for a Scout; the pilot two metres in from it, the Scout out in the yard. */
const middle = floorSpots(inside).reduce((sum, p) => sum + p.z, 0) / floorSpots(inside).length;
const z = windowAt(middle);
const IN: Vec3 = { x: east - 2, y: inside.floors[0]!.y, z };
const scoutOut = (off = 9, id = 1): Scout => scoutAt(world, { x: east + off, z }, -Math.PI / 2, id);
const begin = (at: Vec3, scouts: readonly Scout[]): Run => ({
	...placePilot(startRun(rules, { from: 'deck', speed: 0, stages: [] }), rules, at, Math.PI / 2),
	scouts
});

function play(run: Run, seconds: number): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const step = stepRun(run, STAND, rules);
		steps.push(step);
		run = step.run;
		if (run.death.mia) break;
	}
	return steps;
}
const shots = (steps: readonly RunStep[]) =>
	steps.flatMap((s) =>
		(s.invidWeapons ?? []).filter((e) => e.kind === 'fire' && e.weapon === 'scoutDiscs')
	);

describe('an Invid Scout that sees somebody it cannot reach (#3895)', () => {
	it('fires at a pilot behind a window: from its two notches, through the opening, a little harm each', () => {
		expect(Math.max(...wall.glass.map((g) => g.u1 - g.u0))).toBeLessThan(SCOUT.size.x);
		const steps = play(begin(IN, [scoutOut()]), 5.5);
		const first = steps.findIndex((s) => s.run.discs?.length);
		expect(first, 'it fired').toBeGreaterThan(0);
		// The ball first: the whole warning.
		const pulled = steps.findIndex((s) => scoutFiring(s.run.scouts![0]!));
		expect((first - pulled) * STEP_MS).toBeGreaterThan(DISCS.warnMs - 2 * STEP_MS);
		const from = steps[first]!.run.discs!.map((d) => d.from);
		const notches = notchesAt(steps[first]!.run.scouts![0]!);
		expect(from).toHaveLength(2);
		from.forEach((p, k) => {
			expect(
				Math.hypot(p.x - notches[k]!.x, p.y - notches[k]!.y, p.z - notches[k]!.z)
			).toBeLessThan(0.01);
		});
		// The glass goes, and what comes after goes in through the hole.
		const landed = steps.flatMap((s) => s.scouts?.discs ?? []);
		expect(landed.some((d) => d.pane)).toBe(true);
		const hits = landed.filter((d) => d.hit);
		expect(hits.length).toBeGreaterThan(0);
		const end = steps.at(-1)!.run;
		expect(end.death.mia).toBeNull();
		expect(end.pilotHurt!.damage).toBeCloseTo(hits.length * SCOUT_DISCS.damage);
		expect(end.pilotHurt!.damage).toBeLessThanOrEqual(SCOUT.claw.damage + 1e-9);
		expect(steps.filter((s) => s.death?.pilot).length).toBeGreaterThan(0);
		// Nor thrown back, nor any safer for it.
		expect(end.pilotHurt!.safeUntil).toBe(0);
		expect(apart(end.foot!.position, IN)).toBeLessThan(0.1);
	});

	it('is stopped by a solid wall', () => {
		const run = begin(IN, []);
		const notches = notchesAt({ position: { x: east + 6, y: 0, z }, heading: -Math.PI / 2 });
		/** Two on their way at `at`, let go by hand. */
		const sent = (at: Vec3) =>
			play(
				{
					...run,
					scouts: [{ ...scoutOut(200, 9) }],
					discs: notches.map((from, k) => {
						const way = [at.x - from.x, at.y - from.y, at.z - from.z] as const;
						const far = Math.hypot(...way);
						const dir = { x: way[0] / far, y: way[1] / far, z: way[2] / far };
						return {
							id: `t:${k}`,
							from,
							dir,
							side: 0 as const,
							ageMs: 0,
							beforeMs: 0,
							who: 'scout' as const
						};
					})
				},
				1
			);
		// Between its first window and the next: the door is further along.
		const steps = sent({ x: east, y: 1.2, z: besideWindow(-Infinity) });
		const landed = steps.flatMap((s) => s.scouts?.discs ?? []);
		expect(landed).toHaveLength(2);
		for (const d of landed) {
			expect(d.pane).toBeUndefined();
			expect(d.hit).toBeUndefined();
			expect(d.at.x).toBeGreaterThan(east - 0.3);
		}
		expect(steps.at(-1)!.run.pilotHurt).toBeUndefined();
		// The wall takes a little, said as a Scout's.
		expect(steps.flatMap((s) => s.invidHits ?? [])).toContainEqual(
			expect.objectContaining({ who: 'scout', damage: SCOUT_DISCS.harm })
		);
	});

	it('stops at once when it loses sight of them, mid-burst or as the ball grows', () => {
		for (const when of [DISCS.warnMs / 2, DISCS.warnMs + DISCS.gapMs / 2]) {
			let s = scoutOut();
			let gone = false;
			let after = 0;
			let fired = 0;
			for (let t = 0; t < 60 * 8; t++) {
				gone ||= (s.discs?.gun.heldMs ?? 0) >= when;
				// Out of sight: down behind the wall, a room away.
				const q = gone ? null : { position: IN, afoot: true };
				const step = one(s, q);
				s = step.scout;
				if (step.fires) fired++;
				if (gone) {
					expect(scoutFiring(s)).toBe(false);
					if (step.fires) after++;
				}
			}
			expect(gone, 'it had begun').toBe(true);
			expect(after).toBe(0);
			expect(fired).toBe(when > DISCS.warnMs ? 1 : 0);
		}
	});

	it('calls it off when a way opens, and goes for them with its claws', () => {
		let s = scoutOut();
		while (!scoutFiring(s)) s = one(s, { position: IN, afoot: true }).scout;
		// Out in the yard, in the open.
		const out = { x: east + 18, y: 0, z };
		let struck = false;
		let fired = 0;
		for (let t = 0; t < 60 * 8 && !struck; t++) {
			const step = one(s, { position: out, afoot: true });
			s = step.scout;
			fired += step.fires ? 1 : 0;
			struck = !!step.struck;
		}
		expect(struck).toBe(true);
		expect(fired).toBe(0);
	});

	it('never fires at one it can walk up to, nor where there is no run to carry its discs', () => {
		const steps = play(
			begin({ x: -20, y: 0, z: 0 }, [scoutAt(world, { x: -50, z: 0 }, Math.PI / 2)]),
			8
		);
		expect(steps.some((s) => s.death?.pilot || s.death?.mia)).toBe(true);
		expect(shots(steps)).toEqual([]);
		let s = scoutOut();
		for (let t = 0; t < 300; t++) {
			s = stepScout(s, { position: IN, afoot: true }, world, STEP_MS).scout;
			expect(s.discs).toBeUndefined();
		}
	});

	it('says its charge, its shots, and its being called off by a death', () => {
		const run = begin(IN, [scoutOut()]);
		const steps = play(run, 5.5);
		const said = steps.flatMap((s) => s.invidWeapons ?? []);
		expect(said[0]).toMatchObject({ kind: 'charge', who: 'scout', weapon: 'scoutDiscs' });
		expect(shots(steps).length % DISCS.pairs).toBe(0);
		const at = steps.findIndex((s) => scoutFiring(s.run.scouts![0]!));
		const shot = applyHit(
			steps[at + 5]!.run,
			{ victim: { kind: 'scout', id: 1 }, damage: 99 },
			rules
		).run;
		// Killed between two steps: the next has nothing of it left.
		const next = stepRun(shot, STAND, rules);
		expect(next.run.scouts![0]!.discs).toBeUndefined();
		expect(next.run.discs ?? []).toEqual([]);
	});

	it('neither knocks a pilot back nor makes them safe, and enough of them kill', () => {
		const run = begin({ x: -20, y: 0, z: 0 }, []);
		const hit = {
			victim: { kind: 'pilot' as const },
			damage: SCOUT_DISCS.damage,
			source: { x: -30, y: 2, z: 0 },
			invid: 'scout' as const,
			light: true as const
		};
		const hurt = applyHit(run, hit, rules).run;
		expect(hurt.foot!.vx).toBe(run.foot!.vx);
		expect(hurt.pilotHurt).toEqual({
			damage: SCOUT_DISCS.damage,
			safeUntil: 0,
			healsAt: run.clock + HEAL.waitMs
		});
		// As many as it takes, they do kill.
		let now = run;
		for (let n = 0; n < Math.round(1 / SCOUT_DISCS.damage); n++) {
			expect(now.death.mia).toBeNull();
			now = applyHit(now, hit, rules).run;
		}
		expect(now.death.mia).not.toBeNull();
		// Just after a claw they are safe from these too; and one after these is as hard as ever.
		const { victim, source, invid } = hit;
		const swipe = { victim, source, invid, damage: SCOUT.claw.damage };
		const struck = applyHit(run, swipe, rules).run;
		expect(applyHit(struck, hit, rules).run).toBe(struck);
		expect(applyHit(hurt, swipe, rules).run.pilotHurt!.damage).toBeCloseTo(
			SCOUT_DISCS.damage + SCOUT.claw.damage
		);
	});

	it('marks neither a car nor the Cyclone’s armour, but its rider in the saddle', () => {
		const run = begin({ x: -20, y: 0, z: 0 }, []);
		const left = run.cars![0]!;
		const on = stepRun(
			placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
			use,
			rules
		).run;
		expect(on.drive?.cls).toBe('cyclone');
		const hit = {
			victim: { kind: 'pilot' as const },
			damage: SCOUT_DISCS.damage,
			source: { x: left.x, y: 2, z: left.z - 9 },
			invid: 'scout' as const,
			light: true as const
		};
		const rider = applyHit(on, hit, rules).run;
		expect(rider.pilotHurt!.damage).toBeCloseTo(SCOUT_DISCS.damage);
		expect(rider.drive).toEqual(on.drive);
		const suited: Run = {
			...on,
			drive: { ...on.drive!, armour: { ...createArmour(), k: 1, up: true } }
		};
		expect(applyHit(suited, hit, rules).run).toBe(suited);
		const car: Run = { ...on, drive: { ...on.drive!, cls: 'car', health: 3 } };
		expect(applyHit(car, hit, rules).run).toBe(car);
	});

	it('still tears at the wall between bursts, as before', () => {
		// Right up against it, at the window.
		const steps = play(begin(IN, [scoutOut(3)]), 9);
		expect(shots(steps).length).toBeGreaterThan(0);
		expect(steps.some((s) => s.run.scouts![0]!.claw)).toBe(true);
		for (const { run } of steps) {
			const s = run.scouts![0]!;
			expect(scoutFiring(s) && !!s.claw && s.claw.phase !== 'rest').toBe(false);
		}
	});
});

function one(s: Scout, q: { position: Vec3; afoot: boolean } | null) {
	return stepScout(
		s,
		q,
		world,
		STEP_MS,
		undefined,
		[],
		[],
		undefined,
		[],
		[],
		[],
		undefined,
		undefined,
		true
	);
}
