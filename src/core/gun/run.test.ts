import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { TIERS } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { createHealth } from '../combat/damage';
import { leadAlive, type Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { GUN } from './gun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(battloid = false): RunRules {
	const tuning = battloid
		? { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } }
		: { ...defaultGuardianTuning };
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: { tuning, ground: [street], step: stepGuardian, aim: gunAim }
	};
}

/** The intruder hanging still ahead, up the street: +z is the craft's heading. */
const intruder = (z = 300, y = 40): Lead => {
	const at = { x: 0, y, z };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		quietMs: 0,
		calls: 0,
		health: createHealth('leader')
	};
};

function pilot(opts: { transform?: number[]; stand?: number[]; fire: (i: number) => boolean }) {
	let i = 0;
	let t = 0;
	let s = 0;
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => (opts.transform ?? []).includes(t++),
		stand: () => (opts.stand ?? []).includes(s++),
		fire: () => opts.fire(i++)
	};
	return input;
}

function play(run: Run, input: RunInput, n: number, r: RunRules) {
	let shots = 0;
	const events: string[] = [];
	for (let k = 0; k < n; k++) {
		const step = stepRun(run, input, r);
		run = step.run;
		shots += step.gun?.shots.length ?? 0;
		events.push(...(step.gun?.events ?? []).map(String));
	}
	return { run, shots, events };
}

describe('the gun pod in the run (#220)', () => {
	it('fires nothing in Fighter mode, trigger held or not', () => {
		const r = rules();
		const out = play(createRun(r, 'deck'), pilot({ fire: () => true }), 120, r);
		expect(out.run.mode?.form).toBe('fighter');
		expect(out.shots).toBe(0);
	});

	it('fires nothing while the legs are still coming down', () => {
		const r = rules();
		const out = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => true }), 20, r);
		expect(out.run.mode?.progress).toBeLessThan(1);
		expect(out.shots).toBe(0);
	});

	it('in Guardian, held for a second: twenty rounds', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		expect(landed.run.mode).toMatchObject({ form: 'guardian', progress: 1 });
		const out = play(landed.run, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
	});

	it('wears the intruder down to its kill, through the damage model, in Guardian', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const armed = { ...landed.run, lead: intruder() };
		const out = play(armed, pilot({ fire: () => true }), 60 * 4, r);
		expect(out.events[0]).toBe('hit');
		expect(out.events).toContain('smoking');
		expect(out.events.filter((e) => e === 'killed')).toHaveLength(1);
		expect(out.events).toHaveLength(TIERS.leader);
		expect(leadAlive(out.run.lead)).toBe(false);
	});

	it('the same gun in Battloid', () => {
		const r = rules(true);
		const up = play(
			createRun(r, 'deck'),
			pilot({ transform: [0], stand: [240], fire: () => false }),
			240 + 120,
			r
		);
		expect(up.run.mode).toMatchObject({ form: 'battloid', stand: 1 });
		const out = play({ ...up.run, lead: intruder() }, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
		expect(out.events.length).toBeGreaterThan(15);
	});

	it('misses an intruder off to the side: the player turns to aim', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const aside = { ...intruder(), position: { x: 200, y: 40, z: 300 } };
		const out = play({ ...landed.run, lead: aside }, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
		expect(out.events).toEqual([]);
	});

	it('reaches no further than its range', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const far = intruder(GUN.range + 200);
		const out = play({ ...landed.run, lead: far }, pilot({ fire: () => true }), 120, r);
		expect(out.events).toEqual([]);
	});
});
