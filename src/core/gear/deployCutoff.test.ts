/**
 * The gear stays up above 70 m/s (#2271): deployment starts only at the
 * deploy speed or below, judged on the craft's actual speed over the ground
 * (its travel along the nose, the gravity sink and any drift), on a real run.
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
import { multiply, type Quat } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFoot from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { levelAt } from '../spare/takeoff';
import { defaultGearTuning, heightAbove } from './gear';

const G = defaultGearTuning;
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const hull = createGraze([street], defaultGrazeTuning);

const r: RunRules = {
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
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	gear: { tuning: { ...G }, ground: { sealed: [street], open: [street] } },
	foot: {
		code: onFoot,
		tuning: { ...onFoot.PILOT },
		world: { near: () => [street] },
		facing: onFoot.USE_FACING
	}
};

/** The throttle whose settled airspeed is `speed` m/s. */
const throttleFor = (speed: number) =>
	(speed - defaultTuning.minSpeed) / (defaultTuning.maxSpeed - defaultTuning.minSpeed);

const fly = (intent: Partial<InputIntent> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false, ...intent })
});

/** Nose `pitchDeg` up (negative down) from level along +z. */
function pitched(pitchDeg: number): Quat {
	const h = -(pitchDeg * Math.PI) / 180 / 2;
	return multiply(levelAt(0), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

/** A free-flying fighter, gear up, at height `y` over the street. */
function flying(y: number, speed: number, pitchDeg = 0): Run {
	const run = createRun(r, 'title');
	const craft = { position: { x: 0, y, z: 0 }, orientation: pitched(pitchDeg), speed };
	return { ...run, craft, craftBefore: craft, gear: { down: false, extension: 0 } };
}

/** How fast the craft really moved this step, m/s. */
const actual = (run: Run) => {
	const a = run.craftBefore.position;
	const b = run.craft.position;
	return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (STEP_MS / 1000);
};

interface Deploy {
	readonly actual: number;
	readonly airspeed: number;
	readonly height: number;
}

/** Flies `seconds` and returns each step where the gear started down, with its speeds. */
function deploys(run: Run, input: RunInput, seconds: number, rules = r) {
	const out: Deploy[] = [];
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const was = run.gear?.down ?? false;
		run = stepRun(run, input, rules).run;
		if (!was && run.gear?.down) {
			out.push({
				actual: actual(run),
				airspeed: run.craft.speed,
				height: heightAbove([street], run.craft.position)
			});
		}
	}
	return { run, out };
}

describe('the gear stays up above the deploy speed (#2271)', () => {
	it('stays up on a low pass at 71 m/s', () => {
		const { out } = deploys(flying(20, 71), fly({ throttle: throttleFor(71) }), 1);
		expect(out).toEqual([]);
	});

	it('does not lower while the actual speed, sink included, is above 70 m/s', () => {
		// Throttle cut to an airspeed just under the cutoff, low over the street:
		// under gravity the craft sinks as it slows, so it is really still moving
		// faster than 70 m/s when its airspeed reads 69.
		const { out } = deploys(flying(30, 90), fly({ throttle: throttleFor(69) }), 3);
		for (const d of out) expect(d.actual, JSON.stringify(d)).toBeLessThanOrEqual(G.deploySpeed);
	});

	it('stays up on a fast pass gliding down to a few metres over the street', () => {
		// Nose 3 degrees down at 100 m/s from 15 m: the fighter's own shape lets
		// it skim under the 6 m where a craft counts as on its wheels.
		const { out } = deploys(flying(15, 100, -3), fly({ throttle: throttleFor(100) }), 2);
		expect(out).toEqual([]);
	});

	it('lowers once really at 70 m/s or below, low over the street', () => {
		// Weightless, so airspeed is the whole speed: 69 m/s, 20 m up.
		const { out, run } = deploys(flying(20, 69), fly({ throttle: throttleFor(69) }), 0.5, {
			...r,
			gravity: null
		});
		expect(out.length).toBe(1);
		expect(run.gear?.down).toBe(true);
	});

	it('does not lower at altitude however slow', () => {
		const { out } = deploys(flying(200, 90), fly({ throttle: 0 }), 3);
		expect(out).toEqual([]);
	});
});
