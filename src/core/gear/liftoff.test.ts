/**
 * No surge at liftoff (#2279). Landed and stopped, the Fighter throttled up
 * (no boost) gathers speed down its roll at `TAKEOFF.accel`; the step its
 * wheels leave the ground the flight model had it, and that model chases its
 * throttle's speed on a 0.2 s response: from the 70 m/s rotation toward 136
 * at 60% throttle, some 300 m/s^2. The speed must carry on building as it did
 * on the roll, on every surface a Fighter lands on (the street, a roof), and
 * on the spare's own scramble, which rolls the same way (spare/takeoff).
 */
import { describe, expect, it } from 'vitest';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { box, type Box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFoot from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { levelAt, TAKEOFF } from '../spare/takeoff';
import { defaultGearTuning } from './gear';

const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rulesOn(boxes: Box[]): RunRules {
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

const fly = (intent: Partial<InputIntent> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false, ...intent })
});

/** Stopped on its wheels at (0, top + ride, z), heading +z, gear down: `taxi` after a landing, else the spare. */
function stoppedAt(rules: RunRules, top: number, z: number, taxi: boolean): Run {
	const craft = {
		position: { x: 0, y: top + TAKEOFF.rideHeight, z },
		orientation: levelAt(0),
		speed: 0
	};
	return {
		...createRun(rules, 'title'),
		craft,
		craftBefore: craft,
		gear: { down: true, extension: 1 },
		wheels: taxi ? { rolling: true, throttle: 0, taxi: true } : { rolling: false, throttle: 0 }
	};
}

/** The throttle held through the roll, the liftoff and `after` seconds past it: every step's speed and travel. */
function takeOff(run: Run, rules: RunRules, throttle: number, after = 3) {
	const input = fly({ throttle });
	const speeds: number[] = [run.craft.speed];
	const travel: number[] = [];
	let liftoff = -1;
	let landedAgain = false;
	for (let i = 0; i < (20 * 1000) / STEP_MS; i++) {
		const s = stepRun(run, input, rules);
		const was = run;
		run = s.run;
		expect(s.hit).toBeNull();
		speeds.push(run.craft.speed);
		const p = run.craft.position,
			q = was.craft.position;
		travel.push(Math.hypot(p.x - q.x, p.z - q.z));
		if (liftoff < 0 && was.wheels && !run.wheels) liftoff = i;
		if (liftoff >= 0 && s.landing?.touchdown) landedAgain = true;
		if (liftoff >= 0 && i - liftoff >= (after * 1000) / STEP_MS) break;
	}
	return { run, speeds, travel, liftoff, landedAgain };
}

/** The most speed gained in one step, m/s, over the whole take-off. */
const worstGain = (speeds: readonly number[]) =>
	Math.max(...speeds.slice(1).map((v, i) => v - speeds[i]!));

/** What the roll gains in one step without boost. */
const ROLL_GAIN = (TAKEOFF.accel * STEP_MS) / 1000;

describe('no surge at liftoff (#2279)', () => {
	const surfaces: { name: string; boxes: Box[]; top: number; taxi: boolean }[] = [
		{ name: 'the street, after a landing', boxes: [street], top: 0, taxi: true },
		{
			name: 'a roof, after a landing',
			// 20 m up, 600 m long: room for the roll.
			boxes: [street, box({ x: 0, y: 10, z: 300 }, { x: 40, y: 10, z: 300 })],
			top: 20,
			taxi: true
		},
		{ name: "the spare's street scramble", boxes: [street], top: 0, taxi: false }
	];
	for (const surface of surfaces) {
		for (const throttle of [0.6, 1]) {
			it(`${surface.name}, throttle ${throttle}: the speed builds at the roll's pace through liftoff`, () => {
				const rules = rulesOn(surface.boxes);
				const out = takeOff(stoppedAt(rules, surface.top, 10, surface.taxi), rules, throttle);
				expect(out.liftoff).toBeGreaterThan(0);
				expect(out.landedAgain).toBe(false);
				// No step gains more speed than the roll does (a hair of float slack).
				expect(worstGain(out.speeds)).toBeLessThanOrEqual(ROLL_GAIN + 1e-9);
				// Nor travels much further than the step before it: no lurch forward.
				const around = out.travel.slice(out.liftoff - 5, out.liftoff + 30);
				const lurch = Math.max(...around.slice(1).map((d, i) => d - around[i]!));
				expect(lurch).toBeLessThanOrEqual(2 * ((ROLL_GAIN * STEP_MS) / 1000) + 1e-6);
				// And it carries on climbing to its throttle's speed: not held back for good.
				expect(out.run.craft.speed).toBeGreaterThan(TAKEOFF.rotate + 20);
				expect(out.run.craft.position.y).toBeGreaterThan(surface.top + TAKEOFF.rideHeight);
			});
		}
	}
});
