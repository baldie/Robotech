// What a Flower of Life torn brings (#3227), through `stepRun`: every Invid in
// town, to the plant and never to whoever tore it; and in the lull, the next wave.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import type { Run, RunStep } from '../run';
import {
	after,
	away,
	before,
	begin,
	last,
	patchOf,
	play,
	pulled,
	rules,
	rulesFor,
	STAND,
	world
} from './flowers.checks';
import { scoutAt, scoutUp, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { invidCount } from './waveCounts';

const street = patchOf('street');
/** Four about the town, each corner and facing away so none sees the pilot before the tear. */
const about = (): Scout[] =>
	[
		{ x: -270, z: -180, h: -Math.PI * 0.75 },
		{ x: 270, z: 180, h: Math.PI * 0.25 },
		{ x: 270, z: -180, h: Math.PI * 0.75 },
		{ x: -270, z: 180, h: -Math.PI * 0.25 }
	].map((s, k) => scoutAt(world, s, s.h, k + 1));
const near = (): Scout[] => [scoutAt(world, { x: 60, z: 0 }, 0)];
/** The first step a plant tore on: none, and the test has failed. */
function torn(steps: readonly RunStep[]): number {
	const k = steps.findIndex((s) => s.flowers);
	expect(k, 'a plant tears').toBeGreaterThan(0);
	return k;
}
/** How near each Scout ever got to `to` (m). */
const nearest = (steps: readonly RunStep[], to: { x: number; z: number }) =>
	steps[0]!.run.scouts!.map((_, k) =>
		Math.min(...steps.map((s) => apart(s.run.scouts![k]!.position, to)))
	);

describe('a plant torn (#3227)', () => {
	it.each(['street', 'yard', 'ruins'] as const)(
		'in the %s, turns every Invid in town in the same breath, and each comes to it and looks round it',
		(kind) => {
			const steps = pulled(before(kind, about()));
			const k = torn(steps);
			const states = (n: number) => steps[n]!.run.scouts!.map((s) => s.alert.state);
			expect(new Set(states(k - 1))).toEqual(new Set(['unaware']));
			expect(new Set(states(k + 2))).toEqual(new Set(['heard']));
			const on = play(away(last(steps)), 145_000);
			const plant = patchOf(kind);
			for (const d of nearest(on, plant)) expect(d).toBeLessThan(16);
			// They share the places round it out, so not each of them has one to itself.
			const looking = new Set(
				on.flatMap((s) =>
					s.run
						.scouts!.filter((i) => i.mind.looked.length && apart(i.position, plant) < 40)
						.map((i) => i.id)
				)
			);
			expect(looking.size).toBeGreaterThan(1);
		},
		20_000
	);

	it('tells them where the plant is, never where a silent pilot is', () => {
		const steps = pulled(before('street', near()));
		torn(steps);
		// Two pilots out of sight and far apart: the Invid do the very same.
		const from = (x: number, z: number) =>
			play(placePilot(last(steps), rules, at(x, z), 0), 40_000).map((s) => s.run.scouts);
		expect(from(0, -400)).toEqual(from(20, 420));
	}, 20_000);

	it('gives nobody a hiding place among its own vines', () => {
		const got = last(pulled(before('street')));
		expect(got.cells?.pod).toBe(8);
		for (const turn of [0, 1, 2, 3, 4, 5]) {
			const [s, c] = [Math.sin(turn), Math.cos(turn)];
			const by = placePilot(got, rules, at(street.x + s * 1.5, street.z + c * 1.5), 0);
			// Across the plant from the pilot, and after them.
			const seen = scoutAt(world, { x: street.x - s * 8, z: street.z - c * 8 }, turn);
			const alert = { ...seen.alert, state: 'spotted' as const, at: by.foot!.position };
			const chased = { ...by, scouts: [{ ...seen, alert }] };
			expect(after(chased, 30_000).death.mia, `from ${turn}`).not.toBeNull();
		}
	}, 20_000);

	it('is a trap when it was mined first', () => {
		const run = before('street', about());
		const mine = { id: 0, at: at(street.x + 3, street.z + 3), yaw: 0, setAt: run.clock };
		const mined: Run = { ...run, mines: { held: false, set: [mine], next: 1 } };
		const steps = pulled(mined);
		torn(steps);
		const on = play(away(last(steps)), 60_000);
		expect(on.some((s) => s.mines?.blew)).toBe(true);
		expect(last(on).scouts!.filter(scoutUp).length).toBeLessThan(4);
		// It shrugs the blast off.
		expect(last(on).flowers).toEqual(last(steps).flowers);
	}, 20_000);

	it('is the same run from the same seed and presses', () => {
		const once = () => {
			const steps = pulled(before('street', about()));
			torn(steps);
			return after(away(last(steps)), 15_000);
		};
		expect(once()).toEqual(once());
	}, 20_000);
});

describe('pulled in the lull (#3227)', () => {
	const lull = rulesFor('&at=yard&wave=lull');
	const quiet = () => begin(lull);

	it('ends it: the wave that was coming anyway comes now, and makes for the plant', () => {
		expect(quiet().waves).toMatchObject({ index: 0, phase: 'quiet' });
		const steps = pulled(before('street', [], lull, quiet()), lull);
		const at = torn(steps);
		const { run, waves } = steps[at]!;
		expect(waves?.breach).toBe(1);
		expect(run.waves).toMatchObject({ index: 1, phase: 'fighting' });
		expect(run.scouts).toHaveLength(invidCount(1));
		// The very Invid that Ready would have brought there and then.
		const ready = hands({ ready: () => true });
		const called = play(before('street', [], lull, quiet()), 50, ready, lull).find(
			(s) => s.waves?.breach
		)!.run;
		const spots = (r: Run) => r.scouts!.map((s) => s.position);
		expect(spots(run)).toEqual(spots(called));
		expect(new Set(called.scouts!.map((s) => s.alert.state))).toEqual(new Set(['unaware']));
		// Each gets to it, all the way in from where it comes down (#3431).
		for (const d of nearest(play(away(run, lull), 165_000, STAND, lull), street))
			expect(d).toBeLessThan(16);
	}, 45_000);

	it('brings nobody new while a wave is on', () => {
		const on = rulesFor('&at=yard&wave=3');
		const run = begin(on);
		const steps = pulled(before('street', run.scouts, on, run), on);
		torn(steps);
		expect(last(steps).scouts).toHaveLength(run.scouts!.length);
		expect(steps.some((s) => s.waves?.breach !== undefined)).toBe(false);
		expect(steps.length * STEP_MS).toBeGreaterThan(2000);
	});
});
