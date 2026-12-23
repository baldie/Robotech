/**
 * No hop at liftoff (#2507). The step the wheels left the ground, the nose
 * snapped up 10 degrees and the pitched hull (collision/fighterShape) reached
 * further under the pivot than the wheels: the hull test pushed the craft a
 * metre up in one 1/60 s step. The height must rise smoothly instead: no step
 * climbs further than flying at its own speed and nose angle would take it, or
 * than a slow lift on the wheels as the nose comes up, from the street, a roof
 * and a deck, landed or the spare, however it leaves.
 */
import { describe, expect, it } from 'vitest';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { box, type Box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { floorBelow } from '../collision/floor';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { PROMETHEUS_DECK } from '../intro/launch';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import { buildSpaceRules, spaceRulesData } from '../net/rules';
import * as onFoot from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { levelAt, TAKEOFF } from '../spare/takeoff';
import { defaultGearTuning } from './gear';

const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
/** A roof 20 m up, its far edge `length` m down the roll. */
const roof = (length: number): Box =>
	box({ x: 0, y: 10, z: length / 2 }, { x: 40, y: 10, z: length / 2 });

function cityOn(boxes: Box[]): RunRules {
	const hull = createGraze(boxes, defaultGrazeTuning);
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: hull, open: hull },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		shield: { ...defaultShieldTuning },
		gravity: { ...defaultGravity },
		fighterShape: FIGHTER_SHAPE,
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: boxes,
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		gear: { tuning: { ...defaultGearTuning }, ground: { sealed: boxes, open: boxes } },
		foot: {
			code: onFoot,
			tuning: { ...onFoot.PILOT },
			world: { near: () => boxes },
			facing: onFoot.USE_FACING
		}
	};
}

interface Start {
	readonly x: number;
	readonly z: number;
	readonly psi: number;
	readonly speed: number;
	readonly taxi: boolean;
}

/** On its wheels, level, gear down. */
function onItsWheels(rules: RunRules, at: Start): Run {
	const top = floorBelow(rules.gear!.ground.sealed, at.x, 400, at.z);
	const craft = {
		position: { x: at.x, y: top + TAKEOFF.rideHeight, z: at.z },
		orientation: levelAt(at.psi),
		speed: at.speed
	};
	return {
		...createRun(rules, 'title'),
		craft,
		craftBefore: craft,
		gear: { down: true, extension: 1 },
		wheels: at.taxi ? { rolling: true, throttle: 0, taxi: true } : { rolling: false, throttle: 0 }
	};
}

/** The throttle (and boost) held to a second past liftoff, or to the next touchdown: how each step moved the craft. */
function takeOff(run: Run, rules: RunRules, held: Partial<InputIntent>) {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false, ...held })
	};
	const steps: { rise: number; climb: number; noseUp: number; wheels: boolean }[] = [];
	const nose = (r: Run) => rotateVector(r.craft.orientation, { x: 0, y: 0, z: 1 }).y;
	let after = 0;
	for (let i = 0; i < 20 * 60 && after < 60; i++) {
		const was = run;
		const s = stepRun(run, input, rules);
		run = s.run;
		expect(s.hit).toBeNull();
		steps.push({
			rise: run.craft.position.y - was.craft.position.y,
			climb: (run.craft.speed * Math.max(0, nose(run)) * STEP_MS) / 1000,
			noseUp: nose(run) - nose(was),
			wheels: !!run.wheels
		});
		if (!run.wheels) after++;
		// Off a roof's edge too slow to fly, it comes down on the street: a landing, not this.
		if (after && s.landing?.touchdown) {
			steps.pop();
			break;
		}
	}
	expect(after, 'never left the ground').toBeGreaterThan(30);
	return { run, steps };
}

const city: { name: string; boxes: Box[]; at: Start }[] = [
	{
		name: 'the street, after a landing',
		boxes: [street],
		at: { x: 0, z: 10, psi: 0, speed: 0, taxi: true }
	},
	{
		name: 'the street, still rolling fast from a landing',
		boxes: [street],
		at: { x: 0, z: 10, psi: 0, speed: 85, taxi: true }
	},
	{
		name: "the spare's street scramble",
		boxes: [street],
		at: { x: 0, z: 10, psi: 0, speed: 0, taxi: false }
	},
	{
		name: 'a roof, after a landing',
		boxes: [street, roof(600)],
		at: { x: 0, z: 10, psi: 0, speed: 0, taxi: true }
	},
	{
		name: 'the spare, off a roof',
		boxes: [street, roof(600)],
		at: { x: 0, z: 10, psi: 0, speed: 0, taxi: false }
	}
];

const HELD: Partial<InputIntent>[] = [
	{ throttle: 0.6 },
	{ throttle: 1 },
	{ throttle: 1, boost: true }
];

/** The most (m) a step may rise that its own climb does not explain: the pivot coming up with the nose, 4.8 m/s. */
const LIFT = 0.08;
/** A hair for the flight model's own response. */
const SLACK = 0.02;

function expectSmooth(out: ReturnType<typeof takeOff>) {
	const over = Math.max(...out.steps.map((s) => s.rise - Math.max(s.climb, LIFT)));
	expect(over, 'the largest rise in one step past what it may climb, m').toBeLessThanOrEqual(SLACK);
	expect(Math.max(...out.steps.map((s) => s.noseUp))).toBeLessThan(Math.sin(Math.PI / 90));
	expect(out.run.death.hits).toBe(0);
}

describe('no hop at liftoff (#2507)', () => {
	for (const { name, boxes, at } of city)
		for (const held of HELD)
			it(`${name}, throttle ${held.throttle}${held.boost ? ', boost' : ''}`, () => {
				const rules = cityOn(boxes);
				expectSmooth(takeOff(onItsWheels(rules, at), rules, held));
			});

	describe("the Prometheus's deck", () => {
		const rules = buildSpaceRules(spaceRulesData('?intro=0'), {
			core: { stepGuardian },
			view: { gunAim }
		});
		for (const taxi of [true, false])
			for (const held of HELD)
				it(`${taxi ? 'a landed Fighter' : 'the spare'}, throttle ${held.throttle}${held.boost ? ', boost' : ''}`, () => {
					const at = { x: PROMETHEUS_DECK.islandX + 100, z: PROMETHEUS_DECK.z, psi: Math.PI / 2 };
					expectSmooth(takeOff(onItsWheels(rules, { ...at, speed: 0, taxi }), rules, held));
				});
	});

	// Over the edge before its nose is up, at every speed from a crawl to the rotation.
	for (const speed of [20, 40, 60, 66, 68])
		it(`off a roof's edge at ${speed} m/s`, () => {
			const rules = cityOn([street, roof(30)]);
			const at = { x: 0, z: 25, psi: 0, speed, taxi: true };
			expectSmooth(takeOff(onItsWheels(rules, at), rules, { throttle: 0.6 }));
		});

	// Its tail swings down onto the edge as the pilot pulls up over it (review of #2615).
	for (const pitch of [1, 0.5])
		it(`off a roof's edge with the stick ${pitch} back: no hit, no jump forward, at any speed or place`, () => {
			const rules = cityOn([street, roof(30)]);
			const hits: string[] = [];
			let jump = 0;
			for (let speed = 12; speed <= 68; speed += 4)
				for (let z = 20; z < 28; z++) {
					let run = onItsWheels(rules, { x: 0, z, psi: 0, speed, taxi: true });
					const input: RunInput = {
						launch: () => false,
						intent: () => ({ pitch, yaw: 0, roll: 0, throttle: 0.6, boost: false })
					};
					for (let i = 0; i < 90; i++) {
						const was = run;
						const s = stepRun(run, input, rules);
						run = s.run;
						if (s.hit) hits.push(`${speed} m/s from ${z}`);
						const went = run.craft.position.z - was.craft.position.z;
						jump = Math.max(
							jump,
							went - (Math.max(was.craft.speed, run.craft.speed) * STEP_MS) / 1000
						);
						if (was.wheels == null && s.landing?.touchdown) break;
					}
				}
			expect(hits).toEqual([]);
			expect(jump, 'the furthest a step went past its own speed, m').toBeLessThan(0.1);
		});

	// Rolling as it goes over, the wing swings down onto the edge (#2639): some catch it, but
	// no more of them than before the hull was eased out there (#2615, counted at 9c75af2).
	for (const { throttle, before } of [
		{ throttle: 0.6, before: 117 + 41 + 12 },
		{ throttle: 0, before: 148 + 94 + 50 }
	])
		it(`off a roof's edge with a roll key held, throttle ${throttle}: no more hits than before #2615`, () => {
			const rules = cityOn([street, roof(60)]);
			let hits = 0;
			for (const roll of [1, 0.75, 0.5])
				for (let speed = 4; speed <= 61.5; speed += 2.5)
					for (let k = 0; k < 20; k++) {
						let run = onItsWheels(rules, { x: 0, z: 30 + k * 1.4, psi: 0, speed, taxi: true });
						const input: RunInput = {
							launch: () => false,
							intent: () => ({ pitch: 0, yaw: 0, roll, throttle, boost: false })
						};
						// Until it is well below the roof (20 m up), or down again.
						for (let i = 0; i < 400 && (run.wheels || run.craft.position.y > 12); i++) {
							const was = run;
							const s = stepRun(run, input, rules);
							run = s.run;
							if (s.hit) {
								hits++;
								break;
							}
							if (!was.wheels && s.landing?.touchdown) break;
						}
					}
			expect(hits).toBeLessThanOrEqual(before);
		});
});
