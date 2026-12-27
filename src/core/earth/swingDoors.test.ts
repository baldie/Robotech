// The Earth town's swing doors (#3366), as the game plays them: shut until
// somebody runs into one, off them whichever side they come from, and shut again.
import { describe, expect, it } from 'vitest';
import type { Drive } from '../drive';
import { ARMOUR, createArmour } from '../drive/armour';
import { STEP_MS } from '../loop';
import { createWorld, joinWorld, seatOf, stepWorld } from '../players/world';
import { use } from '../players/stepWorld.checks';
import { placePilot } from '../onfoot/placePilot';
import type { Run } from '../run';
import {
	begin,
	doors,
	gapAt,
	idle,
	leavesOf,
	outOf,
	play,
	rules,
	running,
	spotAt,
	stoodAt,
	throughDoor
} from './swingDoors.checks';
import { SWING } from './swingDoors';

/** A house's front door with bare floor behind it. */
const K = 2;
const at = (out: number, along = 0) => stoodAt(K, spotAt(K, out, along), spotAt(K, 0, along));
const angles = (run: Run) => leavesOf(run, K).map((l) => l.angle);

describe('a swing door (#3366)', () => {
	it('stays shut with somebody standing near, and opens only as they touch it', () => {
		for (const out of [0.6, -1]) {
			const near = play(at(out), 60).at(-1)!.run;
			expect(near.swingDoors, `${out} m out`).toBeUndefined();
			const steps = play(near, 40, running());
			const first = steps.find((s) => s.run.swingDoors)?.run;
			expect(first, `run into from ${out}`).toBeDefined();
			expect(gapAt(first!, K)).toBeLessThan(0.33 + SWING.reach + 0.01);
		}
	});

	it('swings away from whoever pushes it, in from the street and out from the hall', () => {
		const [a, b] = angles(play(at(1), 24, running()).at(-1)!.run);
		expect(
			[a, b].every((v) => v! < -0.3),
			`${a}, ${b}`
		).toBe(true);
		const [c, d] = angles(play(at(-1.2), 24, running()).at(-1)!.run);
		expect(
			[c, d].every((v) => v! > 0.3),
			`${c}, ${d}`
		).toBe(true);
	});

	it('gives with one leaf to somebody who takes one side of it', () => {
		const [a, b] = angles(play(at(1, -0.75), 24, running()).at(-1)!.run);
		expect(a).toBeLessThan(-0.5);
		expect(b).toBe(0);
	});

	it('is no obstacle, square or at an angle, at a jog or a sprint, from either side', () => {
		expect(rules.swingDoors?.at.length).toBe(doors.length);
		const bad: string[] = [];
		for (const out of [2.4, -2.4])
			for (const slant of [0, 45, -45])
				for (const sprint of [false, true]) bad.push(...throughDoor(K, out, slant, sprint));
		expect(bad).toEqual([]);
	});

	it('falls shut behind them within a few seconds, and is then at rest and forgotten', () => {
		const through = play(at(1.5), 45, running()).at(-1)!.run;
		expect(outOf(through, K)).toBeLessThan(-1.5);
		const steps = play(through, 300);
		expect(steps[0]!.run.swingDoors).toHaveLength(1);
		expect(steps.at(-1)!.run.swingDoors).toBeUndefined();
	});

	it('rests on somebody who stops in the doorway, and lets them back out', () => {
		const inside = play(at(1), 14, running()).at(-1)!.run;
		const waited = play(inside, 240).at(-1)!.run;
		expect(Math.abs(angles(waited)[0]!)).toBeGreaterThan(0.2);
		expect(gapAt(waited, K)).toBeGreaterThan(0.3);
		const { yaw } = waited.foot!;
		const turned = { ...waited, foot: { ...waited.foot!, yaw: yaw + Math.PI, vx: 0, vz: 0 } };
		const out = play(turned, 60, running());
		expect(outOf(out.at(-1)!.run, K)).toBeGreaterThan(1);
		expect(Math.min(...out.map((s) => gapAt(s.run, K)))).toBeGreaterThan(0.2);
	});

	it('says when it is shoved, and when it claps shut, where it hangs', () => {
		const through = play(at(1.5), 45, running());
		const steps = [...through, ...play(through.at(-1)!.run, 200)];
		const swings = steps.flatMap((s) => s.swings ?? []);
		expect(swings[0]?.kind).toBe('push');
		expect(swings.some((s) => s.kind === 'shut')).toBe(true);
		const { x, z } = spotAt(K, 0);
		for (const s of swings) expect(Math.hypot(s.at.x - x, s.at.z - z)).toBeLessThan(2.5);
	});

	it('gives way to the Cyclone’s armour as it does to a pilot', () => {
		const start = begin();
		const left = start.cars![0]!;
		const beside = placePilot(start, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		const on = play(beside, 1, use).at(-1)!.run;
		const stood = at(2);
		const foot = stood.foot!;
		const drive: Drive = {
			...on.drive!,
			...foot.position,
			heading: foot.yaw,
			vx: 0,
			vz: 0,
			armour: { ...createArmour(), k: 1, up: true }
		};
		const steps = play({ ...on, drive, foot, scouts: [] }, 40, running());
		const pushed = steps.filter((s) => s.run.swingDoors);
		expect(pushed.length).toBeGreaterThan(0);
		expect(Math.min(...pushed.map((s) => gapAt(s.run, K)))).toBeGreaterThan(
			ARMOUR.legs.radius - 0.1
		);
	});

	it('swings once a tick, however many play, and off either of them', () => {
		const ada = at(1);
		const alone = play(ada, 90, running()).at(-1)!.run;
		let world = joinWorld(createWorld(ada, 'ada'), 'ben', stoodAt(9, spotAt(9, 8), spotAt(9, 0)));
		for (let t = 0; t < 90; t++)
			world = stepWorld(world, { ada: running(), ben: idle }, rules).world;
		expect(alone.swingDoors).toBeDefined();
		expect(seatOf(world, 'ada').swingDoors).toEqual(alone.swingDoors);
		let theirs = joinWorld(
			createWorld(stoodAt(9, spotAt(9, 8), spotAt(9, 0)), 'ada'),
			'ben',
			at(1)
		);
		for (let t = 0; t < 30; t++)
			theirs = stepWorld(theirs, { ada: idle, ben: running() }, rules).world;
		expect(seatOf(theirs, 'ada').swingDoors?.map((d) => d.at)).toEqual([K]);
	});

	it('never turns faster than it was flung, nor folds past its stop', () => {
		const steps = play(at(2), Math.round(3000 / STEP_MS), running(true));
		const all = steps.flatMap((s) => leavesOf(s.run, K));
		expect(Math.max(...all.map((l) => Math.abs(l.angle)))).toBeGreaterThan(0.5);
		for (const l of all) {
			expect(Math.abs(l.angle)).toBeLessThanOrEqual(SWING.most + 1e-9);
			expect(Math.abs(l.speed)).toBeLessThanOrEqual(SWING.fling + 1e-9);
		}
	});
});
