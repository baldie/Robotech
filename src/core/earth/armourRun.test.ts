// The Cyclone's armour at a run (#3303), as the game plays it: how fast it goes, how it
// stops and turns, what stops it, and the same for everyone in a shared world.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import type { Drive, MovedCar } from '../drive';
import { ARMOUR, createArmour, standsArmoured } from '../drive/armour';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { strideLengthAt } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { SCOUT } from './scout';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const STILL = hands();
/** Bare ground past the town's end. */
const OPEN = { x: 380, z: 0 };
const legs = (forward: number, sprint: boolean, right = 0, turn = 0) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint, turn }) });
const JOG = legs(1, false);
const SPRINT = legs(1, true);

/** `ticks` of `input` from `run`, every step of it. */
function play(run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput) => play(run, ticks, input).at(-1)!.run;
const pace = (run: Run) => Math.hypot(run.drive!.vx, run.drive!.vz);
const gone = (a: Run, b: Run) => Math.hypot(b.drive!.x - a.drive!.x, b.drive!.z - a.drive!.z);

/** Stood in armour at `x`, `z`, looking along `heading` (+x: up the main street), nobody else about. */
function armoured(x = -100, z = 0, heading = Math.PI / 2): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const on = after(placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), 1, use);
	expect(on.drive?.cls).toBe('cyclone');
	const armour = { ...createArmour(), k: 1, up: true };
	const drive: Drive = { ...on.drive!, x, z, heading, vx: 0, vz: 0, armour };
	const foot = {
		...on.foot!,
		position: { x, y: 0, z },
		yaw: heading,
		facing: heading,
		pitch: 0
	};
	const stood = { ...on, drive, foot, tank: { level: 10, max: 10 }, scouts: [] };
	expect(standsArmoured(stood.drive)).toBe(true);
	return stood;
}

describe('how fast it runs (#3303)', () => {
	it('jogs at 10 m/s and sprints at 16, there in half a second', () => {
		expect(pace(after(armoured(), 30, JOG))).toBeCloseTo(10, 1);
		expect(pace(after(armoured(), 30, SPRINT))).toBeCloseTo(16, 1);
	});

	it('leaves a Scout well behind, at a jog too (#3417)', () => {
		expect(pace(after(armoured(), 60, SPRINT))).toBeGreaterThan(SCOUT.speed.chase * 2);
		expect(pace(after(armoured(), 60, JOG))).toBeGreaterThan(SCOUT.speed.chase + 2);
	});

	it('burns by the second, not by the metre: a sprint goes further on the same Protoculture', () => {
		const spent = (input: RunInput) => 10 - after(armoured(), 60, input).tank!.level;
		expect(spent(SPRINT)).toBeCloseTo(spent(STILL), 9);
		const run = armoured();
		expect(gone(run, after(run, 60, SPRINT))).toBeGreaterThan(13);
	});

	it('takes longer steps the faster it goes, not a spin of short ones', () => {
		const falls = (input: RunInput) => {
			const up = after(armoured(), 40, input);
			return play(up, 120, input).filter((s) => s.armour?.footfall).length / 2;
		};
		// Footfalls a second: a big machine's run. At a sprint it glides (#3393) and takes none.
		expect(falls(JOG)).toBeGreaterThan(3.4);
		expect(falls(JOG)).toBeLessThan(4.6);
		expect(falls(SPRINT)).toBe(0);
		const { jog, sprint } = ARMOUR.legs;
		const long = strideLengthAt(0, ARMOUR.legs, sprint / jog);
		expect(long).toBeGreaterThan(strideLengthAt(0, ARMOUR.legs, 1) + 0.5);
	});
});

describe('its glide at a sprint (#3393)', () => {
	const glides = (run: Run) => !!run.drive!.armour!.hover;

	it('is up as it sets off at a sprint, and only then: never stood still or at a jog', () => {
		expect(play(armoured(), 12, SPRINT).some((s) => glides(s.run))).toBe(true);
		expect(glides(after(armoured(), 60, SPRINT))).toBe(true);
		for (const input of [JOG, STILL, legs(-1, false), legs(0, false, 1), legs(0, true)])
			expect(play(armoured(), 60, input).some((s) => glides(s.run))).toBe(false);
		// Sideways and back as well as ahead, clear of the front yards' fences (#2912).
		for (const input of [legs(-1, true), legs(0, true, 1)])
			expect(glides(after(armoured(OPEN.x, OPEN.z), 60, input))).toBe(true);
	});

	it('takes no steps, its legs where they were', () => {
		const run = after(armoured(), 30, SPRINT);
		for (const s of play(run, 90, SPRINT)) {
			expect(s.armour?.footfall).toBeUndefined();
			expect(s.run.foot!.stride).toBe(run.foot!.stride);
		}
	});

	it('goes over the ground just as its feet would: no higher, and no further off it', () => {
		for (const s of play(armoured(), 180, SPRINT)) {
			expect(s.run.foot!.grounded).toBe(true);
			expect(s.run.drive!.y).toBeLessThan(0.3);
			expect(s.run.foot!.position.y).toBe(s.run.drive!.y);
		}
	});

	it('glides out as the stick is let go, then sets its feet down before it stops', () => {
		const steps = play(after(armoured(), 60, SPRINT), 60, STILL);
		const down = steps.findIndex((s) => !glides(s.run));
		expect(down).toBeGreaterThan(5);
		expect(pace(steps[down]!.run)).toBeGreaterThan(1);
		expect(steps.slice(down).some((s) => glides(s.run))).toBe(false);
	});

	it('is down at once with the run let go, and jogs on', () => {
		const steps = play(after(armoured(), 60, SPRINT), 60, JOG);
		expect(glides(steps[0]!.run)).toBe(false);
		expect(steps.some((s) => s.armour?.footfall)).toBe(true);
	});

	it('jumps out of it as from its feet, and is back in it as it lands', () => {
		const run = after(armoured(OPEN.x, OPEN.z), 60, SPRINT);
		const hop = hands({
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, jump: true, up: true })
		});
		const hold = hands({
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, up: true })
		});
		const up = stepRun(run, hop, rules);
		expect(up.armour?.jumped).toBe(true);
		expect(glides(up.run)).toBe(false);
		const burn = play(up.run, 35, hold);
		const steps = [...burn, ...play(burn.at(-1)!.run, 165, SPRINT)];
		const land = steps.findIndex((s) => s.armour?.landed);
		expect(land).toBeGreaterThan(60);
		for (const s of steps.slice(0, land)) expect(glides(s.run)).toBe(false);
		expect(Math.max(...steps.map((s) => s.run.drive!.y))).toBeGreaterThan(13);
		expect(glides(steps[land + 10]!.run)).toBe(true);
	});

	it('is over as it folds back into a motorcycle', () => {
		const change = hands({ transform: () => true, foot: SPRINT.foot! });
		const folding = stepRun(after(armoured(), 60, SPRINT), change, rules);
		expect(folding.armour?.change).toBe('down');
		expect(folding.run.drive!.armour).not.toHaveProperty('hover');
	});
});

describe('its weight (#3303)', () => {
	it('runs on a few metres as it stops, and is stopped within a second', () => {
		const run = after(armoured(), 60, SPRINT);
		const steps = play(run, 60, STILL);
		expect(gone(run, steps.at(-1)!.run)).toBeGreaterThan(2.5);
		expect(gone(run, steps.at(-1)!.run)).toBeLessThan(5);
		expect(pace(steps.at(-1)!.run)).toBe(0);
		// Never at once: no more than a tenth of a sprint gone in a tick.
		let last = pace(run);
		for (const s of steps) {
			expect(last - pace(s.run)).toBeLessThan(1.6);
			last = pace(s.run);
		}
	});

	it('swings wide round a corner, and is round it within a second', () => {
		// Out on the sand, with room to.
		const run = after(armoured(OPEN.x, OPEN.z), 60, SPRINT);
		const turned = { ...run, foot: { ...run.foot!, yaw: 0 } };
		const steps = play(turned, 60, SPRINT);
		const early = steps[5]!.run.drive!;
		expect(early.vx, 'still going the way it was').toBeGreaterThan(6);
		const end = steps.at(-1)!.run.drive!;
		expect(end.vz).toBeGreaterThan(15);
		expect(Math.abs(end.vx)).toBeLessThan(1);
	});
});

describe('what stops it at a sprint (#3303)', () => {
	/** `run` sprinting for `ticks`: how fast it ever went, and every place it was. */
	function charge(run: Run, ticks: number, input = SPRINT) {
		const steps = play(run, ticks, input);
		return {
			top: Math.max(...steps.map((s) => pace(s.run))),
			at: steps.map((s) => s.run.drive!)
		};
	}
	const boxesNear = (x: number, z: number, r: number) => rules.foot!.world.near(x, z, r, 0.6, 1.8);
	const upright = (b: Box) => Math.abs(b.orientation.x) + Math.abs(b.orientation.z) < 1e-6;
	/** Whether the ground from `x0` to `x1` at `z` is clear of everything, as wide as it is. */
	const clear = (x0: number, x1: number, z: number, but?: Box) =>
		boxesNear((x0 + x1) / 2, z, (x1 - x0) / 2 + 2).every((b) => {
			const r = reachOf(b);
			return (
				b === but ||
				Math.abs(b.center.z - z) > r.z + 0.6 ||
				b.center.x + r.x < x0 - 0.6 ||
				b.center.x - r.x > x1 + 0.6
			);
		});

	it('a wall', () => {
		const wall = boxesNear(0, 0, 160).find(
			(b) =>
				upright(b) &&
				b.half.x > 3 &&
				b.half.z > 3 &&
				clear(b.center.x - b.half.x - 14, b.center.x - b.half.x - 1, b.center.z, b)
		);
		expect(wall, 'a house with open ground before it').toBeDefined();
		const face = wall!.center.x - Math.hypot(wall!.half.x, wall!.half.z);
		const { top, at } = charge(armoured(face - 13, wall!.center.z), 120);
		expect(top).toBeGreaterThan(15);
		for (const d of at) expect(d.x).toBeLessThan(wall!.center.x);
		// Held up against it, its feet are down (#3393).
		expect(at.at(-1)!.armour).not.toHaveProperty('hover');
	});

	it('a parked car', () => {
		const kit = rules.drive!;
		const car = kit.cars.find((c) => !kit.tuning.classes[c.cls].bike)!;
		const run = armoured();
		// Side on across the street.
		const shoved: MovedCar = {
			...{ id: car.id, x: run.drive!.x + 20, y: 0, z: 0, heading: 0 },
			...{ health: 100, dead: false }
		};
		const { top, at } = charge({ ...run, cars: [...(run.cars ?? []), shoved] }, 150);
		expect(top).toBeGreaterThan(15);
		for (const d of at) expect(d.x).toBeLessThan(shoved.x);
	});

	it('a thin prop: it goes round one, never through', () => {
		const thin = boxesNear(0, 0, 310).filter(
			(b) =>
				upright(b) &&
				Math.hypot(b.half.x, b.half.z) < 0.45 &&
				clear(b.center.x - 14, b.center.x + 2, b.center.z, b)
		);
		expect(thin.length, 'posts with open ground before them').toBeGreaterThan(0);
		for (const post of thin.slice(0, 5)) {
			const { x, z } = post.center;
			const { top, at } = charge(armoured(x - 13, z + 0.05), 70);
			expect(top).toBeGreaterThan(15);
			for (const d of at) {
				const off = Math.hypot(d.x - x, d.z - z);
				expect(off, `post at ${x}, ${z}`).toBeGreaterThan(ARMOUR.legs.radius * 0.9);
			}
		}
	});
});

describe('in a shared world (#3303)', () => {
	it('runs, stops and turns the very same as alone, with a friend about and over the wire', () => {
		const run = armoured();
		const script = (t: number) =>
			t < 40 ? SPRINT : t < 70 ? legs(1, true, 0, 0.03) : t < 100 ? legs(-1, false, 1) : STILL;
		const alone: Run[] = [];
		for (let t = 0; t < 140; t++) alone.push(stepRun(alone.at(-1) ?? run, script(t), rules).run);
		expect(Math.max(...alone.map(pace))).toBeGreaterThan(15);
		const friend = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		let world = joinWorld(createWorld(run, SOLO), 'ben', friend);
		for (let t = 0; t < 140; t++) {
			world = stepWorld(world, { [SOLO]: script(t), ben: STILL }, rules).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const { x, z, vx, vz, heading } = seatOf(world, SOLO).drive!;
			const mine = alone[t]!.drive!;
			expect({ x, z, vx, vz, heading }, `tick ${t}`).toEqual({
				...{ x: mine.x, z: mine.z, vx: mine.vx, vz: mine.vz, heading: mine.heading }
			});
			expect(seatOf(world, SOLO).foot!.stride).toBe(alone[t]!.foot!.stride);
			expect(seatOf(world, SOLO).drive!.armour!.hover).toBe(mine.armour!.hover);
		}
	});
});
