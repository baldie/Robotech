/**
 * The missile pool is the run's own (#1980, multiplayer 4a item 2): a value
 * on the run, copied on write, so two runs never share a missile object and
 * a re-step from a snapshot (4b prediction) never rewrites the snapshot's
 * missiles.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import type { Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { Missile, MissileState } from './missile';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });

const rules = (): RunRules => ({
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
	missiles: true
});

const intruder = (): Lead => {
	const at = { x: 0, y: 60, z: 800 };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: createHealth('siege')
	};
};

const input = (press: (k: number) => boolean): RunInput => {
	let k = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.3, boost: false }),
		transform: () => false,
		missile: () => press(k++)
	};
};

const steps = (run: Run, r: RunRules, n: number, press: (k: number) => boolean = () => false) => {
	const i = input(press);
	for (let k = 0; k < n; k++) run = stepRun(run, i, r).run;
	return run;
};

/** Every object the pool is made of: the state, its lock, its slots and each slot's vectors. */
function objectsOf(m: MissileState): object[] {
	const out: object[] = [m, m.lock, m.slots];
	for (const s of m.slots as readonly Missile[])
		out.push(s, s.position, s.before, s.velocity, s.checked, s.course, s.from);
	return out;
}

const shared = (a: MissileState, b: MissileState) => {
	const mine = new Set(objectsOf(a));
	return objectsOf(b).filter((o) => mine.has(o)).length;
};

describe("the missile pool is the run's own (#1980)", () => {
	it('is never one object in two runs built from one set of rules', () => {
		const r = rules();
		const a = createRun(r, 'deck');
		const b = createRun(r, 'deck');
		expect(shared(a.missiles!, b.missiles!)).toBe(0);
	});

	it('is copied on write: a step leaves the run it stepped from as it was', () => {
		const r = rules();
		// A salvo out and in the air: the pool's slots live.
		const before = steps({ ...createRun(r, 'deck'), lead: intruder() }, r, 70, (k) => k === 60);
		expect(before.missiles!.slots.some((s) => s.live)).toBe(true);
		const snapshot = structuredClone(before.missiles);
		const after = steps(before, r, 5);
		expect(before.missiles).toEqual(snapshot);
		expect(after.missiles).not.toEqual(snapshot);
	});

	it('re-stepped from one snapshot, gives two runs that share no missile in the air and agree', () => {
		const r = rules();
		const at = steps({ ...createRun(r, 'deck'), lead: intruder() }, r, 70, (k) => k === 60);
		const one = steps(at, r, 10);
		const two = steps(at, r, 10);
		// A slot neither step touched is still the snapshot's, never written in place:
		// every missile flying (or launched) is each run's own.
		const flying = (m: MissileState) =>
			(m.slots as readonly Missile[])
				.filter((s) => s.live)
				.flatMap((s) => [s, s.position, s.before, s.velocity, s.checked, s.course, s.from]);
		const mine = new Set(flying(one.missiles!));
		expect(mine.size).toBeGreaterThan(0);
		expect(flying(two.missiles!).filter((o) => mine.has(o))).toEqual([]);
		expect(flying(at.missiles!).filter((o) => mine.has(o))).toEqual([]);
		expect(one.missiles).toEqual(two.missiles);
	});
});
