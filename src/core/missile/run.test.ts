import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createHealth, DAMAGE, TIERS, type Tier } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import {
	contactMade,
	createRun,
	missileReady,
	missileTarget,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { MISSILE } from './missile';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		occluders: boxOccluders([street])
	};
}

/** The intruder hanging still ahead, up the street: +z is the craft's heading. */
const intruder = (tier: Tier = 'leader', z = 800, y = 60): Lead => {
	const at = { x: 0, y, z };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: createHealth(tier)
	};
};

function pilot(opts: { transform?: number[]; missile: number[] }): RunInput {
	let t = 0;
	let m = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.3, boost: false }),
		transform: () => (opts.transform ?? []).includes(t++),
		missile: () => opts.missile.includes(m++)
	};
}

function play(run: Run, input: RunInput, n: number, r: RunRules) {
	let launched = 0;
	let salvos = 0;
	const events: string[] = [];
	for (let k = 0; k < n; k++) {
		const step = stepRun(run, input, r);
		run = step.run;
		launched += step.missiles?.launched ?? 0;
		if (step.missiles?.salvo) salvos++;
		events.push(...(step.missiles?.events ?? []).map(String));
	}
	return { run, launched, salvos, events };
}

describe('the missiles in the run (#221)', () => {
	it('lock the intruder ahead and land the swarm on it, through the damage model', () => {
		const r = rules();
		const run = { ...createRun(r, 'deck'), lead: intruder('heavy') };
		// Held on the nose for a second: locked. Then the press.
		const locked = play(run, pilot({ missile: [] }), 60, r);
		expect(locked.run.missiles?.lock.locked).toBe(true);
		const out = play(locked.run, pilot({ missile: [0] }), 60 * 4, r);
		expect(out.salvos).toBe(1);
		expect(out.launched).toBe(MISSILE.salvo);
		expect(out.events[0]).toBe('hit');
		// Twelve missiles of three (#638): an officer's pod's eighteen, so the sixth brings it down.
		// (The boss, sixty, takes twenty: a salvo and most of a second.)
		expect(out.events).toContain('smoking');
		expect(out.events).toContain('killed');
		expect(out.events.length).toBe(TIERS.heavy / DAMAGE.missile);
		expect(out.run.lead!.health.left).toBe(0);
	});

	it('fires nothing in Guardian, pressed or not', () => {
		const r = rules();
		const down = play(createRun(r, 'deck'), pilot({ transform: [0], missile: [] }), 240, r);
		expect(down.run.mode).toMatchObject({ form: 'guardian', progress: 1 });
		expect(missileReady(down.run)).toBe(false);
		const out = play({ ...down.run, lead: intruder() }, pilot({ missile: [0, 30, 60] }), 120, r);
		expect(out.launched).toBe(0);
		expect(out.run.missiles?.lock.progress).toBe(0);
	});

	it('targets the city intruder while it flies, and nothing once it is down', () => {
		const r = rules();
		const run = createRun(r, 'deck');
		const lead = intruder();
		expect(missileTarget({ ...run, lead })).toBe(lead.position);
		const down = { ...lead, health: { ...lead.health, left: 0 } };
		expect(missileTarget({ ...run, lead: down })).toBeNull();
	});

	it('targets the space intruder through contact and the chase only', () => {
		const run = createRun(rules(), 'deck');
		const intr = {
			position: { x: 1, y: 2, z: 3 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			visible: true
		};
		const at = (phase: Run['mission']['phase']) =>
			missileTarget({ ...run, mission: { ...run.mission, phase, intruder: intr } });
		expect(at('contact')).toBe(intr.position);
		expect(at('chase')).toBe(intr.position);
		expect(at('entry')).toBeNull();
		expect(at('free-flight')).toBeNull();
	});

	it('is not ready on the catapult rails', () => {
		const r = { ...rules(), intro: null };
		const run = createRun(r, 'deck');
		expect(missileReady(run)).toBe(true);
		expect(missileReady({ ...run, autopilot: {} as Run['autopilot'] })).toBe(false);
	});

	it('has first contact once a target has existed, and keeps it (#221 review)', () => {
		const run = createRun(rules(), 'deck');
		// Free flight: no intruder yet, so the Missiles button waits.
		expect(contactMade(false, run)).toBe(false);
		const intr = {
			position: { x: 1, y: 2, z: 3 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			visible: true
		};
		const contact = {
			...run,
			mission: { ...run.mission, phase: 'contact' as const, intruder: intr }
		};
		expect(contactMade(false, contact)).toBe(true);
		// Gone in at the breach, or shot down: still made, so the button does not blink.
		expect(contactMade(true, run)).toBe(true);
	});
});
