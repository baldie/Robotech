import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { MISSILE } from '../missile/missile';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { baseMeters, METERS, type MeterTuning } from './meters';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(meters: MeterTuning | null = METERS): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 200, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: { boxes: [street] },
		meters
	};
}

interface Pilot {
	boost?: boolean;
	transform?: number[];
	missile?: number[];
	fire?: (i: number) => boolean;
}

function pilot(opts: Pilot): RunInput {
	let t = 0;
	let m = 0;
	let f = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: !!opts.boost }),
		transform: () => (opts.transform ?? []).includes(t++),
		missile: () => (opts.missile ?? []).includes(m++),
		fire: () => opts.fire?.(f++) ?? false
	};
}

function play(run: Run, input: RunInput, n: number, r: RunRules) {
	let salvos = 0;
	let shots = 0;
	for (let k = 0; k < n; k++) {
		const step = stepRun(run, input, r);
		run = step.run;
		if (step.missiles?.salvo) salvos++;
		shots += step.gun?.shots.length ?? 0;
	}
	return { run, salvos, shots };
}

const SECOND = 60;

describe('the run meters (#442)', () => {
	it('start at the base bars, and are absent with the switch off', () => {
		expect(createRun(rules(), 'deck').meters).toEqual(baseMeters(METERS));
		expect(createRun(rules(null), 'deck').meters).toBeNull();
	});

	it('burn fuel in Fighter, faster on the afterburner', () => {
		const r = rules();
		const cruise = play(createRun(r, 'deck'), pilot({}), 10 * SECOND, r).run.meters!;
		const boost = play(createRun(r, 'deck'), pilot({ boost: true }), 10 * SECOND, r).run.meters!;
		expect(cruise.fuel.level).toBeCloseTo(METERS.fuel.base - 10 * METERS.fuel.cruisePerSecond, 1);
		expect(boost.fuel.level).toBeLessThan(cruise.fuel.level);
	});

	it('burn no fuel in Guardian', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		expect(landed.mode).toMatchObject({ form: 'guardian', progress: 1 });
		const fuel = landed.meters!.fuel.level;
		const walked = play(landed, pilot({ boost: true }), 10 * SECOND, r).run;
		expect(walked.meters!.fuel.level).toBe(fuel);
	});

	it('out of fuel, the fighter drops into Guardian on its own, and will not fly again', () => {
		const r = rules();
		const start = createRun(r, 'deck');
		const dry = { ...start, meters: { ...start.meters!, fuel: { level: 0.01, max: 10 } } };
		const out = play(dry, pilot({}), 6 * SECOND, r).run;
		expect(out.meters!.fuel.level).toBe(0);
		expect(out.mode).toMatchObject({ form: 'guardian', progress: 1 });
		const tapped = play(out, pilot({ transform: [0] }), 3 * SECOND, r).run;
		expect(tapped.mode?.form).toBe('guardian');
	});

	it('count the missiles: the base salvos, then a press does nothing', () => {
		const r = rules();
		const gap = Math.ceil((MISSILE.reloadMs + 1000) / (1000 / SECOND));
		const presses = Array.from({ length: METERS.missiles.base + 2 }, (_, i) => i * gap);
		const out = play(createRun(r, 'deck'), pilot({ missile: presses }), presses.at(-1)! + gap, r);
		expect(out.salvos).toBe(METERS.missiles.base);
		expect(out.run.meters!.missiles.level).toBe(0);
	});

	it('leave the missiles endless with the switch off', () => {
		const r = rules(null);
		const gap = Math.ceil((MISSILE.reloadMs + 1000) / (1000 / SECOND));
		const presses = Array.from({ length: 5 }, (_, i) => i * gap);
		const out = play(createRun(r, 'deck'), pilot({ missile: presses }), presses.at(-1)! + gap, r);
		expect(out.salvos).toBe(5);
	});

	it('run the gun pod dry on a held trigger, and refill it once let go', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		const charge = METERS.gun.base * METERS.gun.roundsPerTick;
		const held = play(landed, pilot({ fire: () => true }), 12 * SECOND, r);
		// Six seconds of rounds, then a sputter as each round comes back: far short of twelve seconds' worth.
		expect(held.shots).toBeGreaterThanOrEqual(charge);
		expect(held.shots).toBeLessThan(charge + 30);
		const rested = play(held.run, pilot({}), 5 * SECOND, r).run;
		expect(rested.meters!.gun.level).toBe(METERS.gun.base);
	});

	it('leave the gun endless with the switch off', () => {
		const r = rules(null);
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		expect(play(landed, pilot({ fire: () => true }), 12 * SECOND, r).shots).toBe(240);
	});
});
