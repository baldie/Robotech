/**
 * The fighter lands on its gear (#1513), on the run's fixed tick: the gear
 * comes down low and slow and goes up again fast or high, a touchdown on it
 * costs nothing and screeches, it taxis slowly with a wide turn, and throttle
 * up lifts it off and tucks the gear away.
 */
import { describe, expect, it } from 'vitest';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { floorBelow } from '../collision/floor';
import { box, type Box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { multiply, rotateVector, type Quat } from '../math';
import { BOOST_THRUST, BURNER, plumeShape, thrustTarget } from '../exhaust/plume';
import { defaultMissionTuning } from '../mission/sequencer';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import * as onFoot from '../onfoot';
import { STILL } from '../onfoot/exit';
import { capsOf } from '../playerMode';
import {
	bodiesOf,
	createRun,
	engineLit,
	quarryOf,
	runThrust,
	stepReads,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { SPARE } from '../spare/spare';
import { headingOn, levelAt, TAKEOFF, wheelHeight } from '../spare/takeoff';
import { defaultGearTuning } from './gear';
import { LANDING } from './landing';

const G = defaultGearTuning;
/** The street: its top at y = 0, far wider than any test flies. */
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

const fly = (intent: Partial<InputIntent> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false, ...intent })
});

/** Nose `pitchDeg` up (negative down) from level along +z. */
function pitched(pitchDeg: number): Quat {
	const h = -(pitchDeg * Math.PI) / 180 / 2;
	return multiply(levelAt(0), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

/** A free-flying fighter at height `y` over the street, `speed` m/s, its gear as given. */
function flying(y: number, speed: number, pitchDeg = 0, gearDown = false): Run {
	const run = createRun(r, 'title');
	const craft = { position: { x: 0, y, z: 0 }, orientation: pitched(pitchDeg), speed };
	return {
		...run,
		craft,
		craftBefore: craft,
		gear: gearDown ? { down: true, extension: 1 } : { down: false, extension: 0 }
	};
}

/** Steps on until `done`, collecting every step; at most `seconds`. */
function flyFor(
	run: Run,
	input: RunInput,
	seconds: number,
	done: (s: RunStep) => boolean = () => false
) {
	const out: RunStep[] = [];
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const s = stepRun(run, input, r);
		out.push(s);
		run = s.run;
		if (done(s)) break;
	}
	return { run, steps: out };
}

/** Steps a run held at one height and speed: the gear sees only those. */
function holdAt(run: Run, y: number, speed: number, seconds: number) {
	const steps: RunStep[] = [];
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const craft = { ...run.craft, position: { x: 0, y, z: 0 }, orientation: levelAt(0), speed };
		const s = stepRun(
			{ ...run, craft, craftBefore: craft, fall: 0 },
			fly({ throttle: (speed - 40) / 160 }),
			{
				...r,
				gravity: null
			}
		);
		steps.push(s);
		run = s.run;
	}
	return { run, steps };
}

const cues = (steps: readonly RunStep[]) =>
	steps.flatMap((s) => (s.landing?.gear ? [s.landing.gear] : []));

describe('the gear by height and speed, with hysteresis (#1513)', () => {
	it('comes down below the height and the speed, once, with its sound', () => {
		const { run, steps } = holdAt(flying(200, 150), G.deployHeight - 10, G.deploySpeed - 10, 2);
		expect(run.gear).toEqual({ down: true, extension: 1 });
		expect(cues(steps)).toEqual(['down']);
	});

	it('stays up when only one of them is low', () => {
		expect(
			cues(holdAt(flying(200, 150), G.deployHeight - 10, G.retractSpeed + 10, 2).steps)
		).toEqual([]);
		expect(
			cues(holdAt(flying(200, 150), G.retractHeight + 10, G.deploySpeed - 10, 2).steps)
		).toEqual([]);
	});

	it('holds where it is in the band between, either way: no flicker', () => {
		const midH = (G.deployHeight + G.retractHeight) / 2;
		const midV = (G.deploySpeed + G.retractSpeed) / 2;
		const down = holdAt(flying(20, 50, 0, true), midH, midV, 2);
		expect(down.run.gear!.down).toBe(true);
		expect(cues(down.steps)).toEqual([]);
		const up = holdAt(flying(200, 150), midH, midV, 2);
		expect(up.run.gear!.down).toBe(false);
		expect(cues(up.steps)).toEqual([]);
	});

	it('goes up above the speed, or above the height, with the same sound', () => {
		const fast = holdAt(flying(20, 50, 0, true), G.deployHeight - 10, G.retractSpeed + 10, 2);
		expect(fast.run.gear).toEqual({ down: false, extension: 0 });
		expect(cues(fast.steps)).toEqual(['up']);
		const high = holdAt(flying(20, 50, 0, true), G.retractHeight + 10, G.deploySpeed - 10, 2);
		expect(high.run.gear!.down).toBe(false);
		expect(cues(high.steps)).toEqual(['up']);
	});
});

describe('touchdown (#1513)', () => {
	/** A gentle approach: gear down, a little throttle, the nose a touch up, 15 m over the street. */
	const approach = (gearDown: boolean) => flying(15, 60, 2, gearDown);

	it('on the gear: no damage, the screech, and on its wheels at the ride height', () => {
		const { run, steps } = flyFor(
			approach(true),
			fly({ throttle: 0.1 }),
			10,
			(s) => !!s.landing?.touchdown
		);
		const down = steps.find((s) => s.landing?.touchdown);
		expect(down).toBeDefined();
		expect(down!.landing!.touchdown!.speed).toBeGreaterThan(0);
		expect(steps.every((s) => s.hit === null && s.contact === null)).toBe(true);
		expect(run.shield).toEqual(createRun(r, 'title').shield);
		expect(run.death.hits).toBe(0);
		expect(run.wheels).toMatchObject({ rolling: true, taxi: true });
		expect(run.craft.position.y).toBeCloseTo(TAKEOFF.rideHeight, 6);
		expect(run.gear).toEqual({ down: true, extension: 1 });
		// Level on its wheels.
		expect(Math.abs(rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }).y)).toBeLessThan(
			1e-9
		);
	});

	it('screeches once: rolling on, no second touchdown', () => {
		const first = flyFor(approach(true), fly({ throttle: 0.1 }), 10, (s) => !!s.landing?.touchdown);
		const after = flyFor(first.run, fly({ throttle: 0.1 }), 3);
		expect(after.steps.some((s) => s.landing?.touchdown)).toBe(false);
		expect(after.steps.every((s) => s.hit === null)).toBe(true);
	});

	it('a belly landing with the gear up still hurts, as before', () => {
		const { steps } = flyFor(approach(false), fly({ throttle: 0.1 }), 10, (s) => !!s.hit);
		expect(steps.some((s) => s.landing?.touchdown)).toBe(false);
		expect(steps.some((s) => s.hit)).toBe(true);
	});

	it('a hard dive with the gear down still hurts', () => {
		const { steps } = flyFor(flying(30, 60, -60, true), fly({ throttle: 0.1 }), 5, (s) => !!s.hit);
		expect(steps.some((s) => s.landing?.touchdown)).toBe(false);
		expect(steps.some((s) => s.hit)).toBe(true);
	});
});

/** Landed and rolling on the street. */
function landed(): Run {
	return flyFor(flying(15, 60, 2, true), fly({ throttle: 0.1 }), 10, (s) => !!s.landing?.touchdown)
		.run;
}

/** The taxi's turn radius must be at least this wide (m): like a plane on a runway. */
const TURN_FLOOR = 30;

describe('taxi (#1513)', () => {
	it('slows to the taxi speed and never passes it at low throttle', () => {
		const { run, steps } = flyFor(landed(), fly({ throttle: LANDING.taxiThrottle }), 12);
		expect(run.wheels).toBeTruthy();
		expect(run.craft.speed).toBeCloseTo(LANDING.taxiSpeed, 3);
		// Rolled down from the touchdown speed, then held under the taxi speed.
		const late = steps.slice(steps.length / 2);
		expect(late.every((s) => s.run.craft.speed <= LANDING.taxiSpeed + 1e-9)).toBe(true);
		expect(late.every((s) => s.run.craft.position.y === TAKEOFF.rideHeight)).toBe(true);
	});

	it('stops with the throttle shut', () => {
		const { run } = flyFor(landed(), fly({ throttle: 0 }), 12);
		expect(run.craft.speed).toBe(0);
		expect(run.wheels).toBeTruthy();
	});

	it('cuts thruster burn to zero at 0% throttle after landing, and scales with throttle and boost (#2097)', () => {
		const { run: stopped } = flyFor(landed(), fly({ throttle: 0 }), 12);
		expect(stopped.craft.speed).toBe(0);
		expect(stopped.wheels).toMatchObject({ rolling: true, taxi: true });
		// At 0% throttle, stopped on the ground: zero thrust, zero flame, zero exit glow.
		expect(runThrust(stopped, 0)).toBe(0);
		const dark = plumeShape(runThrust(stopped, 0), 'main', BURNER.veritech);
		expect(dark.length).toBe(0);
		expect(dark.brightness).toBe(0);
		expect(dark.glow).toBe(0);
		expect(dark.diamonds.every((d) => d.brightness === 0)).toBe(true);

		// Easing throttle up through taxi and takeoff roll grows thrust and plumes, then 0% extinguishes them.
		const taxiLow = runThrust(stopped, 0.1);
		const taxiMax = runThrust(stopped, LANDING.taxiThrottle);
		const roll = runThrust(stopped, 0.7);
		expect(taxiLow).toBeCloseTo(thrustTarget(0.1, false), 9);
		expect(taxiMax).toBeCloseTo(thrustTarget(LANDING.taxiThrottle, false), 9);
		expect(roll).toBeCloseTo(thrustTarget(0.7, false), 9);
		expect(plumeShape(taxiLow, 'main', BURNER.veritech).length).toBeGreaterThan(0);
		expect(plumeShape(taxiMax, 'main', BURNER.veritech).length).toBeGreaterThan(
			plumeShape(taxiLow, 'main', BURNER.veritech).length
		);
		expect(plumeShape(roll, 'main', BURNER.veritech).length).toBeGreaterThan(
			plumeShape(taxiMax, 'main', BURNER.veritech).length
		);
		expect(runThrust(stopped, 0)).toBe(0);

		// Boost while landed lights full afterburner.
		const boosted = stepRun(stopped, fly({ throttle: 0, boost: true }), r).run;
		expect(runThrust(boosted, 0)).toBe(BOOST_THRUST);
		expect(plumeShape(runThrust(boosted, 0), 'boost', BURNER.veritech).brightness).toBeGreaterThan(
			0
		);

		// Airborne flight still follows throttle (0 at 0%, cruise at 50%, full on boost).
		const airborne = flying(80, 120);
		expect(runThrust(airborne, 0)).toBe(0);
		expect(runThrust(airborne, 0.5)).toBeCloseTo(thrustTarget(0.5, false), 9);
		const airborneBoost = stepRun(airborne, fly({ throttle: 0.5, boost: true }), r).run;
		expect(runThrust(airborneBoost, 0.5)).toBe(BOOST_THRUST);
	});

	it('turns on a wide radius at full stick', () => {
		let run = flyFor(landed(), fly({ throttle: LANDING.taxiThrottle }), 12).run;
		const psi0 = headingOn(run.craft.orientation);
		const seconds = 2;
		run = flyFor(run, fly({ throttle: LANDING.taxiThrottle, yaw: 1, roll: 1 }), seconds).run;
		const turned = Math.abs(headingOn(run.craft.orientation) - psi0);
		expect(turned).toBeGreaterThan(0);
		const radius = (run.craft.speed * seconds) / turned;
		expect(radius).toBeGreaterThanOrEqual(TURN_FLOOR);
		expect(radius).toBeCloseTo(LANDING.turnRadius, 0);
	});
});

describe('take-off (#1513)', () => {
	it('throttle up rolls it off the street, and the gear tucks away above its height', () => {
		const taxiing = flyFor(landed(), fly({ throttle: LANDING.taxiThrottle }), 6).run;
		const off = flyFor(taxiing, fly({ throttle: 0.9, pitch: 0.3 }), 8, (s) => !s.run.wheels);
		expect(off.run.wheels).toBeNull();
		expect(off.run.craft.speed).toBeGreaterThanOrEqual(TAKEOFF.rotate);
		const climb = flyFor(off.run, fly({ throttle: 0.9, pitch: 0.3 }), 6);
		expect(climb.run.craft.position.y).toBeGreaterThan(G.retractHeight);
		expect(climb.run.gear).toEqual({ down: false, extension: 0 });
		expect(cues(climb.steps)).toEqual(['up']);
		// Never back on its wheels, never a scrape on the way out.
		expect(climb.steps.some((s) => s.landing?.touchdown || s.hit)).toBe(false);
	});
});

/**
 * A roof 20 m up, 60 m across, its far edge at z = 90 (#1630 review): the
 * taxi follows the ground under its wheels. Off the edge it drops, the gear
 * hands it back to flight and gravity, never rolling on at roof height in
 * mid-air; a kerb's-height step down or up it simply rides.
 */
describe('taxi follows the ground (#1513, #1630 review)', () => {
	const ROOF_TOP = 20;
	const EDGE = 90;
	const roof: Box = box({ x: 0, y: ROOF_TOP / 2, z: 60 }, { x: 30, y: ROOF_TOP / 2, z: 30 });
	const withGround = (boxes: Box[]): RunRules => {
		const hull = createGraze(boxes, defaultGrazeTuning);
		return {
			...r,
			hull: { sealed: hull, open: hull },
			guardian: { ...r.guardian!, ground: boxes },
			gear: { tuning: { ...G }, ground: { sealed: boxes, open: boxes } },
			foot: { ...r.foot!, world: { near: () => boxes } }
		};
	};

	/** On its wheels at (0, top + ride, z), heading +z, taxiing at `speed`. */
	function onWheelsAt(rules: RunRules, top: number, z: number, speed: number): Run {
		const run = createRun(rules, 'title');
		const craft = {
			position: { x: 0, y: top + TAKEOFF.rideHeight, z },
			orientation: levelAt(0),
			speed
		};
		return {
			...run,
			craft,
			craftBefore: craft,
			gear: { down: true, extension: 1 },
			wheels: { rolling: true, throttle: LANDING.taxiThrottle, taxi: true }
		};
	}

	function roll(run: Run, rules: RunRules, seconds: number) {
		const steps: RunStep[] = [];
		const input = fly({ throttle: LANDING.taxiThrottle });
		for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
			const s = stepRun(run, input, rules);
			steps.push(s);
			run = s.run;
		}
		return { run, steps };
	}

	it('lands on the roof on its gear, as on the street', () => {
		const rules = withGround([street, roof]);
		const craft = {
			position: { x: 0, y: ROOF_TOP + 6, z: 40 },
			orientation: pitched(2),
			speed: 30
		};
		let run: Run = {
			...createRun(rules, 'title'),
			craft,
			craftBefore: craft,
			gear: { down: true, extension: 1 }
		};
		let down: RunStep | undefined;
		for (let i = 0; i < 600 && !down; i++) {
			const s = stepRun(run, fly({ throttle: 0.1 }), rules);
			run = s.run;
			if (s.landing?.touchdown) down = s;
			expect(s.hit).toBeNull();
		}
		expect(down).toBeDefined();
		expect(run.craft.position.z).toBeLessThan(EDGE);
		expect(run.craft.position.y).toBeCloseTo(ROOF_TOP + TAKEOFF.rideHeight, 6);
	});

	describe('lands on a slanted roof, then rolls and takes off (#2960)', () => {
		const slants: [string, Box['slope']][] = [['flat', undefined]];
		// The city's own slants run from about 1 in 7 to 1 in 2.
		for (const drop of [6, 18])
			for (const axis of ['x', 'z'] as const)
				for (const sign of [-1, 1] as const)
					slants.push([`${drop} m to ${sign < 0 ? '-' : '+'}${axis}`, { axis, sign, drop }]);

		for (const [name, slope] of slants)
			it(name, () => {
				const top: Box = { ...roof, ...(slope ? { slope } : {}) };
				const rules = withGround([street, top]);
				const under = (z: number) => floorBelow([top], 0, 100, z);
				const craft = {
					position: { x: 0, y: under(36) + 4, z: 36 },
					orientation: pitched(2),
					speed: 30
				};
				let run: Run = {
					...createRun(rules, 'title'),
					craft,
					craftBefore: craft,
					gear: { down: true, extension: 1 }
				};
				const step = (throttle: number) => (run = stepRun(run, fly({ throttle }), rules).run);
				for (let i = 0; i < 120 && !run.wheels; i++) step(0.1);
				expect(run.wheels, 'it never landed').toMatchObject({ taxi: true });
				const from = run.craft.position;
				expect(from.z).toBeLessThan(EDGE - 15);
				expect(from.y).toBeCloseTo(under(from.z) + TAKEOFF.rideHeight, 6);
				let last = run.craft.speed;
				expect(last).toBeGreaterThan(20);
				// Down the roof under full throttle, faster every step, on the slant all the way.
				for (let i = 0; i < 300 && run.wheels; i++) {
					step(1);
					if (!run.wheels) break;
					expect(run.craft.speed).toBeGreaterThan(last);
					last = run.craft.speed;
					const p = run.craft.position;
					if (p.z < EDGE)
						expect(p.y).toBeCloseTo(under(p.z) + wheelHeight(run.craft.orientation), 6);
				}
				// Off its far edge and into the air, unhurt.
				expect(run.wheels ?? null).toBeNull();
				expect(run.craft.position.z).toBeGreaterThan(EDGE - 1);
				expect(run.death.hits).toBe(0);
			});
	});

	it('still stops at a wall standing on a slanted roof (#2960)', () => {
		const wall: Box = box({ x: 0, y: 20, z: 80 }, { x: 30, y: 10, z: 1 });
		const slant: Box = { ...roof, slope: { axis: 'z', sign: -1, drop: 18 } };
		const rules = withGround([street, slant, wall]);
		const top = floorBelow([slant], 0, 100, 45);
		const { run } = roll(onWheelsAt(rules, top, 45, LANDING.taxiSpeed), rules, 6);
		expect(run.wheels).toBeTruthy();
		expect(run.craft.speed).toBe(0);
		expect(run.craft.position.z).toBeGreaterThan(65);
		expect(run.craft.position.z).toBeLessThan(79 - 6);
	});

	it('taxiing off the roof edge, it drops: off its wheels, under the roof top, never rolling on in mid-air', () => {
		const rules = withGround([street, roof]);
		const { steps } = roll(onWheelsAt(rules, ROOF_TOP, EDGE - 20, LANDING.taxiSpeed), rules, 6);
		// Never on its wheels with nothing under them.
		const floating = steps.filter(
			(s) => s.run.wheels && s.run.craft.position.z > EDGE + 8 && s.run.craft.position.y > ROOF_TOP
		);
		expect(floating).toEqual([]);
		// Past the edge it is in the air, falling; within 2 s it is well under the roof top.
		const off = steps.findIndex((s) => s.run.craft.position.z > EDGE + 8);
		expect(off).toBeGreaterThan(0);
		expect(steps[off]!.run.wheels ?? null).toBeNull();
		const later = steps[off + 120]!;
		expect(later.run.craft.position.y).toBeLessThan(ROOF_TOP);
	});

	it('rides a kerb-height step down and up, still on its wheels', () => {
		const STEP = 0.5;
		// The street at 0 beyond z = 60, a terrace STEP up before it, and STEP up again past z = 120.
		const terrace: Box = box({ x: 0, y: STEP / 2, z: 0 }, { x: 200, y: STEP / 2, z: 60 });
		const rise: Box = box({ x: 0, y: STEP / 2, z: 200 }, { x: 200, y: STEP / 2, z: 80 });
		const rules = withGround([street, terrace, rise]);
		const { run, steps } = roll(onWheelsAt(rules, STEP, 40, LANDING.taxiSpeed), rules, 8);
		expect(steps.every((s) => s.run.wheels && s.hit === null)).toBe(true);
		const at = (z0: number, z1: number) =>
			steps.filter((s) => s.run.craft.position.z > z0 && s.run.craft.position.z < z1);
		expect(at(70, 110).every((s) => s.run.craft.position.y === TAKEOFF.rideHeight)).toBe(true);
		expect(run.craft.position.z).toBeGreaterThan(130);
		expect(run.craft.position.y).toBeCloseTo(STEP + TAKEOFF.rideHeight, 6);
	});

	describe('getting out of a landed Fighter and back in (#2107)', () => {
		/** One step through the local-server input record, as the shipped game plays it. */
		function netStep(
			run: Run,
			act: {
				throttle?: number;
				pitch?: number;
				exit?: boolean;
				foot?: onFoot.FootIntent;
			},
			rules: RunRules = r,
			tick = 0
		): RunStep {
			const device: RunInput = {
				launch: () => false,
				intent: () => ({
					pitch: act.pitch ?? 0,
					yaw: 0,
					roll: 0,
					throttle: act.throttle ?? 0,
					boost: false
				}),
				exit: () => !!act.exit,
				foot: () => act.foot ?? onFoot.STAND_STILL
			};
			const record = sampleInput(device, tick, stepReads(run, rules));
			const held = createLatch();
			latch(held, record);
			return stepRun(run, replayInput(held, record), rules);
		}

		it('never offers Get out in flight or while still rolling on its wheels', () => {
			const airborne = flying(30, 50, 0, true);
			expect(useOffer(airborne, r)).toBeNull();
			expect(netStep(airborne, { exit: true }).run.foot).toBeNull();
			const rolling = landed();
			expect(rolling.craft.speed).toBeGreaterThan(STILL);
			expect(useOffer(rolling, r)).toBeNull();
			expect(netStep(rolling, { exit: true }).run.foot).toBeNull();
		});

		it('once landed and stopped, offers Get out on the side button, exits beside the Fighter, and climbs back in to take off', () => {
			const stopped = flyFor(landed(), fly({ throttle: 0 }), 12).run;
			expect(stopped.craft.speed).toBe(0);
			expect(stopped.wheels).toBeTruthy();
			expect(useOffer(stopped, r)).toBe('out');
			expect(capsOf(stopped).side).toContain('out');

			const outStep = netStep(stopped, { throttle: 0, exit: true });
			expect(outStep.foot?.exited).toBe(true);
			let run = outStep.run;
			expect(run.foot).not.toBeNull();
			expect(run.foot!.position.y).toBeCloseTo(0, 6);
			expect(run.craft.position.y).toBeCloseTo(TAKEOFF.rideHeight, 6);
			expect(run.gear).toEqual({ down: true, extension: 1 });
			expect(run.wheels).toBeTruthy();

			// Parked on its wheels with the pilot out: canopy swings open, thrusters idle, body grounded at street level.
			for (let i = 0; i < 90; i++) run = netStep(run, { throttle: 0 }, r, i + 1).run;
			expect(run.mode!.canopy).toBe(1);
			expect(engineLit(run, SPARE)).toBe(true);
			expect(runThrust(run, 0)).toBe(0);
			const parkedBody = bodiesOf(run, run, r).bodies.find((b) => b.kind === 'parked')!;
			expect(parkedBody.base).toBeCloseTo(0, 6);
			expect(parkedBody.grounded).toBe(true);
			const withHangar: Run = {
				...run,
				hangar: { spares: 1, bay: null, wreck: null, firedAt: null }
			};
			expect(quarryOf(withHangar, SPARE).parked).toEqual(run.craft.position);

			// Solid fuselage on its wheels: walking straight into it stops outside machineBox.
			const box0 = onFoot.machineBox(run.craft, run.mode!, r.guardian!.tuning);
			expect(box0.center.y - box0.half.y).toBeCloseTo(0, 6);
			const walkIn: onFoot.FootIntent = {
				...onFoot.STAND_STILL,
				right: run.foot!.position.x < run.craft.position.x ? 1 : -1
			};
			let bumped = run;
			for (let i = 0; i < 60; i++) bumped = netStep(bumped, { foot: walkIn }, r, 100 + i).run;
			expect(Math.abs(bumped.foot!.position.x - run.craft.position.x)).toBeGreaterThan(box0.half.x);

			// Beside and facing it: Get in is offered, boarding closes the canopy, and throttle up takes off.
			expect(useOffer(run, r)).toBe('in');
			const inStep = netStep(run, { throttle: 0, exit: true });
			expect(inStep.foot?.boarded).toBe(true);
			run = inStep.run;
			expect(run.foot).toBeNull();
			expect(run.wheels).toBeTruthy();
			for (let i = 0; i < 90; i++) run = netStep(run, { throttle: 0 }, r, 200 + i).run;
			expect(run.mode!.canopy).toBe(0);
			expect(run.craft.speed).toBe(0);

			const off = flyFor(run, fly({ throttle: 0.9, pitch: 0.3 }), 8, (s) => !s.run.wheels);
			expect(off.run.wheels).toBeNull();
			expect(off.run.craft.speed).toBeGreaterThanOrEqual(TAKEOFF.rotate);
		});

		it('exits onto a rooftop when the Fighter lands and stops on one', () => {
			const rules = withGround([street, roof]);
			const stopped = onWheelsAt(rules, ROOF_TOP, 50, 0);
			expect(useOffer(stopped, rules)).toBe('out');
			const out = netStep(stopped, { exit: true }, rules).run;
			expect(out.foot).not.toBeNull();
			expect(out.foot!.position.y).toBeCloseTo(ROOF_TOP, 6);
			expect(useOffer(out, rules)).toBe('in');
		});

		describe('left on a roof, it comes down with the building (#2961)', () => {
			const PILE = 2;
			/** The roof's top brought to `top` in place, as a falling building's boxes are (city/ruin sinkBoxes). */
			const sinkTo = (b: Box, top: number) => {
				b.center = { ...b.center, y: top / 2 };
				b.half = { ...b.half, y: top / 2 };
			};
			/** Got out of the Fighter stopped on a roof of its own, and that roof. */
			function leftOnRoof() {
				const own = box({ ...roof.center }, { ...roof.half });
				const rules = withGround([street, own]);
				const run = netStep(onWheelsAt(rules, ROOF_TOP, 50, 0), { exit: true }, rules).run;
				expect(run.foot).not.toBeNull();
				return { own, rules, run };
			}

			it('rides a sinking roof down to the rubble, and can be climbed back into', () => {
				const left = leftOnRoof();
				let run = left.run;
				for (let i = 1; i <= 240; i++) {
					const top = Math.max(PILE, ROOF_TOP - i * 0.1);
					sinkTo(left.own, top);
					run = netStep(run, {}, left.rules, i).run;
					// Never through the roof under it.
					expect(run.craft.position.y).toBeGreaterThanOrEqual(top + TAKEOFF.rideHeight - 1e-9);
				}
				expect(run.craft.position.y).toBeCloseTo(PILE + TAKEOFF.rideHeight, 6);
				expect(run.wheels).toBeTruthy();
				expect(run.craft.speed).toBe(0);
				expect(useOffer(run, left.rules)).toBe('in');
			});

			it('falls to the rubble when the roof goes from under it at once', () => {
				const left = leftOnRoof();
				let run = left.run;
				sinkTo(left.own, PILE);
				const heights = [run.craft.position.y];
				for (let i = 1; i <= 240; i++) {
					run = netStep(run, {}, left.rules, i).run;
					heights.push(run.craft.position.y);
				}
				expect(heights.at(-1)).toBeCloseTo(PILE + TAKEOFF.rideHeight, 6);
				// A fall, not a jump: no step takes it more than 1 m.
				for (let i = 1; i < heights.length; i++)
					expect(heights[i - 1]! - heights[i]!).toBeLessThan(1);
				expect(run.wheels).toBeTruthy();
			});
		});
	});
});
