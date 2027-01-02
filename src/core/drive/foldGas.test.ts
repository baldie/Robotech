// The Cyclone pulls away as the armour folds with Accelerate still held (#4577, David):
// sprinting in armour and folding back into the Cyclone carries the sprint speed straight
// into the bike's pull with no fresh press, on keys, pad and phone alike, while boarding a
// car or bike still waits for a fresh press and wheelie / brake slide still need their own.
import { describe, expect, it } from 'vitest';
import { pickFoldGas } from '../city/pick';
import { citySim } from '../city/simCity';
import { footStick } from '../input/foot';
import { STEP_MS } from '../loop';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, handsOnly, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import type { FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepReads, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { ARMOUR, createArmour, inArmour, standsArmoured } from './armour';
import { forwardSpeed, type Drive } from './drive';
import { WHEELIE } from './wheelie';

const SEED = 5;
const EAST = Math.PI / 2;
const CHANGE = Math.ceil(ARMOUR.changeMs / STEP_MS);
const RADIUS = 90;

function earthRules(extra = ''): RunRules {
	const search = `?biome=earth&cityseed=${SEED}&saddlegun=off${extra}`;
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, SEED, { lowPower: false, graze: data.graze })
	});
}

const rules = earthRules();
const foot = (over: Partial<FootIntent>, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...over }), ...more });
const change = { transform: () => true };

function play(run: Run, ticks: number, input: RunInput, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput, r = rules) =>
	play(run, ticks, input, r).at(-1)!.run;
const speedOf = (d: Pick<Drive, 'vx' | 'vz'>) => Math.hypot(d.vx, d.vz);

/** Stood beside the parked Cyclone, ready to board. */
function besideBike(r = rules): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	return {
		...placePilot(run, r, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
		tank: { level: 10, max: 10 },
		scouts: []
	};
}

/** Stood in Cyclone armour on the open main street (or past town end), nobody else about. */
function armoured(r = rules, x = -120, z = 0, heading = EAST): Run {
	const on = after(besideBike(r), 1, use, r);
	expect(on.drive?.cls).toBe('cyclone');
	const armour = { ...createArmour(), k: 1, up: true };
	const drive: Drive = { ...on.drive!, x, z, heading, vx: 0, vz: 0, armour };
	const p = {
		...on.foot!,
		position: { x, y: 0, z },
		yaw: heading,
		facing: heading,
		pitch: 0
	};
	const stood: Run = { ...on, drive, foot: p, tank: { level: 10, max: 10 }, scouts: [] };
	expect(standsArmoured(stood.drive)).toBe(true);
	return stood;
}

/** Stepped through the wire record (sampleInput -> handsOnly -> latch -> replayInput -> stepRun). */
function stepWire(run: Run, input: RunInput, tick: number, r = rules): RunStep {
	const record = handsOnly(sampleInput(input, tick, stepReads(run, r)));
	const into = createLatch();
	latch(into, record);
	return stepRun(run, replayInput(into, record), r);
}

describe('the Cyclone pulls away as the armour folds with Accelerate held (#4577)', () => {
	const SPRINT_GAS = { forward: 1, sprint: true, gas: true };

	it('sprint in armour, fold with Accelerate held: speed never falls below the sprint, while button-up coasts as today', () => {
		const running = after(armoured(), 60, foot(SPRINT_GAS));
		const pace = speedOf(running.drive!);
		expect(pace).toBeCloseTo(ARMOUR.legs.sprint, 1);

		// Fold with Accelerate still held (through the wire record too).
		const heldSteps: RunStep[] = [];
		let cur = running;
		for (let t = 0; t < CHANGE + 60; t++) {
			const input = t === 0 ? foot(SPRINT_GAS, change) : foot(SPRINT_GAS);
			const s = stepWire(cur, input, t);
			heldSteps.push(s);
			cur = s.run;
		}
		// Change still takes the 0.75 s David picked (45 ticks at 60 Hz).
		expect(inArmour(heldSteps[CHANGE - 5]!.run.drive)).toBe(true);
		expect(inArmour(heldSteps[CHANGE]!.run.drive)).toBe(false);
		// No speed dip between the last stride and the first pull, or at any point after.
		for (let i = 0; i < heldSteps.length; i++)
			expect(speedOf(heldSteps[i]!.run.drive!), `tick ${i}`).toBeGreaterThanOrEqual(pace - 0.05);
		// Already pulling while still finishing the fold (past halfway), and shooting away after.
		expect(forwardSpeed(heldSteps[CHANGE - 2]!.run.drive!)).toBeGreaterThan(pace + 3);
		expect(forwardSpeed(heldSteps.at(-1)!.run.drive!)).toBeGreaterThan(pace + 20);
		expect(heldSteps.at(-1)!.run.drive!.boost).toBe(1);

		// The same change with the button up coasts as today.
		const upFirst = stepRun(running, hands(change), rules).run;
		const coasted = after(upFirst, CHANGE + 60, hands());
		expect(inArmour(coasted.drive)).toBe(false);
		expect(coasted.drive!.boost).toBe(0);
		expect(forwardSpeed(coasted.drive!)).toBeLessThan(pace - 3);
	});

	it('sprinting sideways or diagonally in armour carries the speed straight into the pull', () => {
		for (const [forward, right] of [
			[1, 1],
			[0, 1]
		] as const) {
			// Open sand past the town's end so turning never meets a house.
			const running = after(
				armoured(rules, 380, 0, EAST),
				60,
				foot({ forward, right, sprint: true, gas: true })
			);
			const pace = speedOf(running.drive!);
			expect(pace, `${forward},${right}`).toBeGreaterThan(14);
			const first = stepRun(running, foot({ forward: 1, sprint: true, gas: true }, change), rules);
			const steps = [
				first,
				...play(first.run, CHANGE + 45, foot({ forward: 1, sprint: true, gas: true }))
			];
			for (let i = 0; i < steps.length; i++)
				expect(
					speedOf(steps[i]!.run.drive!),
					`${forward},${right} tick ${i}`
				).toBeGreaterThanOrEqual(pace - 0.05);
			expect(forwardSpeed(steps.at(-1)!.run.drive!), `${forward},${right}`).toBeGreaterThan(
				pace + 12
			);
		}
	});

	it('on a phone, the left sprint thumb held through the change pulls away the same, and stops when eased or braked', () => {
		const thumbSprint = footStick(0, -RADIUS * 1.8, RADIUS);
		const thumbEase = footStick(0, -RADIUS * 0.5, RADIUS);
		const thumbBack = footStick(0, RADIUS * 1.8, RADIUS);
		expect(thumbSprint).toMatchObject({ forward: 1, sprint: true });
		expect(thumbEase).toMatchObject({ sprint: false });
		expect(thumbBack).toMatchObject({ forward: -1, sprint: true });

		// Sprinting up to the bike with the phone thumb does not launch it on boarding.
		const boarded = after(besideBike(), 1, foot(thumbSprint, { exit: () => true }));
		expect(boarded.drive?.cls).toBe('cyclone');
		expect(forwardSpeed(after(boarded, 60, foot(thumbSprint)).drive!)).toBe(0);

		// Sprinting in armour on the phone thumb (gas: false, since #gas is hidden in armour).
		const running = after(armoured(), 60, foot(thumbSprint));
		const pace = speedOf(running.drive!);
		expect(pace).toBeCloseTo(ARMOUR.legs.sprint, 1);

		const steps: RunStep[] = [];
		let cur = running;
		for (let t = 0; t < CHANGE + 45; t++) {
			const input = t === 0 ? foot(thumbSprint, change) : foot(thumbSprint);
			const s = stepWire(cur, input, t);
			steps.push(s);
			cur = s.run;
		}
		for (let i = 0; i < steps.length; i++)
			expect(speedOf(steps[i]!.run.drive!), `phone tick ${i}`).toBeGreaterThanOrEqual(pace - 0.05);
		const fast = steps.at(-1)!.run;
		expect(forwardSpeed(fast.drive!)).toBeGreaterThan(pace + 12);

		// Easing the thumb back coasts; pushing it far up again later no longer drives (use #gas).
		const eased = after(fast, 10, foot(thumbEase));
		const afterEase = forwardSpeed(eased.drive!);
		const pushedAgain = after(eased, 45, foot(thumbSprint));
		expect(forwardSpeed(pushedAgain.drive!)).toBeLessThan(afterEase - 1);

		// Pulling the thumb back brakes immediately (even with sprint: true) and never wheelies.
		const brakedSteps = play(fast, 45, foot(thumbBack));
		for (const s of brakedSteps) expect(s.run.drive!.wheelie ?? 0).toBeLessThanOrEqual(0);
		expect(forwardSpeed(brakedSteps.at(-1)!.run.drive!)).toBeLessThan(
			forwardSpeed(fast.drive!) - 10
		);
	});

	it('pulls away on a full tank, and an empty tank still does not drive on Accelerate or the phone thumb', () => {
		const running = after(armoured(), 60, foot(SPRINT_GAS));
		const pace = speedOf(running.drive!);
		const wetFirst = stepRun(running, foot(SPRINT_GAS, change), rules).run;
		const wet = after(wetFirst, CHANGE + 45, foot(SPRINT_GAS));
		expect(forwardSpeed(wet.drive!)).toBeGreaterThan(pace + 12);

		// Same fold with an empty tank: neither Accelerate nor the phone thumb drives it.
		for (const held of [SPRINT_GAS, footStick(0, -RADIUS * 1.8, RADIUS)]) {
			const dryRun: Run = {
				...running,
				drive: { ...running.drive!, dry: true },
				tank: { level: 0, max: 10 }
			};
			const dryFirst = stepRun(dryRun, foot(held, change), rules).run;
			const dryEnd = after(dryFirst, CHANGE + 60, foot(held));
			expect(dryEnd.drive?.boost ?? 0).toBe(0);
			if (dryEnd.drive) expect(forwardSpeed(dryEnd.drive)).toBeLessThan(pace - 3);
		}
	});

	it('getting onto the Cyclone with Accelerate held still needs a fresh press, unlike folding out of armour', () => {
		const held = { sprint: true, gas: true };
		const on = after(besideBike(), 1, foot(held, { exit: () => true }));
		expect(on.drive?.cls).toBe('cyclone');
		const waiting = after(on, 60, foot(held));
		expect(forwardSpeed(waiting.drive!)).toBe(0);
		expect(waiting.drive!.gasSpent).toBe(true);

		// Standing up into armour and folding back with the same button held pulls away.
		const up = after(after(waiting, 1, foot(held, change)), CHANGE + 5, foot(held));
		expect(standsArmoured(up.drive)).toBe(true);
		const down = after(after(up, 1, foot(SPRINT_GAS, change)), CHANGE + 45, foot(SPRINT_GAS));
		expect(inArmour(down.drive)).toBe(false);
		expect(forwardSpeed(down.drive!)).toBeGreaterThan(15);
	});

	it('coming out of armour, the brake wins over the button, and wheelie and brake slide still need their own fresh presses', () => {
		const running = after(armoured(), 60, foot(SPRINT_GAS));
		const pace = speedOf(running.drive!);

		// 1. Holding Back + Accelerate out of armour: brake wins, and no wheelie fires or flips the bike.
		const backAndGas = { forward: -1, sprint: true, gas: true };
		const foldBack = stepRun(running, foot(backAndGas, change), rules).run;
		const heldBack = play(foldBack, CHANGE + 90, foot(backAndGas));
		for (const s of heldBack) {
			expect(s.run.drive, 'never flipped off the bike').toBeTruthy();
			expect(s.run.drive!.wheelie ?? 0, 'no accidental wheelie').toBeLessThanOrEqual(0);
		}
		expect(forwardSpeed(heldBack.at(-1)!.run.drive!)).toBeLessThan(pace - 10);

		// Releasing Back lets Accelerate pull up to speed, and a fresh Back press pops a wheelie.
		const spedUp = after(heldBack.at(-1)!.run, 90, foot({ gas: true }));
		expect(forwardSpeed(spedUp.drive!)).toBeGreaterThan(WHEELIE.front.from + 3);
		const popped = after(spedUp, 45, foot({ forward: -1, gas: true }));
		expect(popped.drive!.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.low);

		// 2. Holding Back + full steer (off Accelerate) out of armour: brakes without snapping into a brake slide.
		const slideKeys = { forward: -1, right: 1, sprint: false, gas: false };
		const foldSlide = stepRun(running, foot(slideKeys, change), rules).run;
		const heldSlide = play(foldSlide, CHANGE + 30, foot(slideKeys));
		expect(heldSlide.some((s) => !!s.run.drive?.slide)).toBe(false);

		// Releasing Back and pressing Back + steer fresh at speed starts a brake slide normally.
		const fastAgain = after(after(heldSlide.at(-1)!.run, 5, hands()), 90, foot({ gas: true }));
		expect(forwardSpeed(fastAgain.drive!)).toBeGreaterThan(20);
		const freshSlide = play(fastAgain, 20, foot(slideKeys));
		expect(freshSlide.some((s) => !!s.run.drive?.slide)).toBe(true);
	});

	it('folding in mid-air with Accelerate held waits for ground, then pulls as soon as the wheels land', () => {
		const running = after(armoured(rules, 380, 0, EAST), 60, foot(SPRINT_GAS));
		const jumped = stepRun(running, foot({ ...SPRINT_GAS, jump: true, up: true }), rules).run;
		const aloft = after(jumped, 15, foot({ ...SPRINT_GAS, up: true }));
		expect(aloft.drive!.air).toBe(true);

		// Fold in mid-air with Accelerate held.
		const foldAir = stepRun(aloft, foot(SPRINT_GAS, change), rules).run;
		const steps = play(foldAir, 120, foot(SPRINT_GAS));
		const landAt = steps.findIndex((s) => !s.run.drive!.air);
		expect(landAt).toBeGreaterThan(5);
		// Airborne: no wheel pull.
		for (const s of steps.slice(0, landAt)) expect(s.run.drive!.gas).toBe(0);
		// Once wheels touch down, Accelerate pulls without a new press.
		const afterLand = steps.at(-1)!.run.drive!;
		expect(forwardSpeed(afterLand)).toBeGreaterThan(speedOf(steps[landAt]!.run.drive!) + 10);
	});

	it('the ?foldgas=off sim kill switch restores today’s fresh-press rule, while default is on', () => {
		expect(pickFoldGas('')).toBe(true);
		expect(pickFoldGas('?foldgas=on')).toBe(true);
		expect(pickFoldGas('?foldgas=off')).toBe(false);
		expect(pickFoldGas('?foldgas=0')).toBe(false);
		expect(rules.drive!.tuning.foldGas).toBe(true);

		const oldRules = earthRules('&foldgas=off');
		expect(oldRules.drive!.tuning.foldGas).toBe(false);

		const running = after(armoured(oldRules), 60, foot(SPRINT_GAS), oldRules);
		const pace = speedOf(running.drive!);
		const folding = stepRun(running, foot(SPRINT_GAS, change), oldRules).run;
		const down = after(folding, CHANGE + 60, foot(SPRINT_GAS), oldRules);
		expect(inArmour(down.drive)).toBe(false);
		expect(down.drive!.gasSpent).toBe(true);
		expect(down.drive!.boost).toBe(0);
		expect(forwardSpeed(down.drive!)).toBeLessThan(pace - 3);

		// A fresh press after letting go drives again under ?foldgas=off.
		const free = after(down, 1, hands(), oldRules);
		expect(free.drive!.gasSpent).toBeUndefined();
		expect(forwardSpeed(after(free, 60, foot(SPRINT_GAS), oldRules).drive!)).toBeGreaterThan(
			forwardSpeed(free.drive!) + 8
		);

		// Phone thumb also coasts under ?foldgas=off.
		const thumbSprint = footStick(0, -RADIUS * 1.8, RADIUS);
		const phoneRun = after(armoured(oldRules), 60, foot(thumbSprint), oldRules);
		const phoneDown = after(
			stepRun(phoneRun, foot(thumbSprint, change), oldRules).run,
			CHANGE + 60,
			foot(thumbSprint),
			oldRules
		);
		expect(forwardSpeed(phoneDown.drive!)).toBeLessThan(speedOf(phoneRun.drive!) - 3);
	});
});
