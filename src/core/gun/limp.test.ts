/**
 * A round lames the leg it was fired at (#2722): where it struck is judged by
 * its line when it was fired, never by where the gun points when it lands.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createHealth } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { MIEN } from '../foes/mien';
import { FOE_LOOKS, PODS } from '../foes/pods';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { boxOccluders } from '../world/occlusion';
import { aimLimits, clampAim, screenToAim, type Sight } from './aim';
import { fighterAim } from './gun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
	occluders: boxOccluders([street]),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: gunAim,
		fighterAim
	},
	pods: PODS,
	mien: MIEN
};

const lens = { fov: 0.83, aspect: 16 / 9, vertical: true };
const limits = aimLimits(lens);
/** The reticle's line dropped `drop` metres at 600 m: the view looks down a little, so it is searched for. */
function sightDown(drop: number): Sight {
	const at = (y: number): Sight => ({
		point: clampAim(screenToAim({ x: 0, y }, lens), limits),
		limits
	});
	const { craft, mode } = GUARDIAN;
	const slope = (y: number) => {
		const { direction } = gunAim(craft, mode!.stand, at(y).point);
		return -direction.y / direction.z;
	};
	let [lo, hi] = [-1, 1];
	for (let k = 0; k < 40; k++) {
		const mid = (lo + hi) / 2;
		if (slope(mid) < drop / 600) lo = mid;
		else hi = mid;
	}
	return at(lo);
}

const input = (sight: Sight, fire = false, transform = false): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	transform: () => transform,
	fire: () => fire,
	aim: () => sight
});

/** A Guardian landed on its legs. */
const GUARDIAN = ((): Run => {
	const level: Sight = { point: { x: 0, y: 0 }, limits };
	let run = createRun(rules, 'deck');
	for (let k = 0; k < 240; k++) run = stepRun(run, input(level, false, k === 0), rules).run;
	return run;
})();

/** The pod's egg, and its legs: under its hips, still inside the gun's hit sphere. */
const BODY = sightDown(0);
const LEGS = sightDown(6.5);

/** ...and a bare Regult 600 m up the street, its egg on the gun's level line. */
function facing(): Run {
	const run = GUARDIAN;
	expect(run.mode).toMatchObject({ form: 'guardian', progress: 1 });
	const { origin } = gunAim(run.craft, run.mode!.stand);
	const at = { x: origin.x, y: origin.y, z: origin.z + 600 };
	const lead: Lead = {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: createHealth('leader'),
		role: 'tactical',
		walker: { stand: FOE_LOOKS.regult.stand!, grounded: true, stride: 0, hopMs: 0 }
	};
	return { ...run, lead };
}

/** One round fired at `fired`, then `after` each step until it lands: the leg it lamed. */
function limpOf(fired: Sight, after: Sight, opts: { transform?: boolean; drift?: number } = {}) {
	let run = facing();
	let hits = 0;
	for (let k = 0; k < 40 && !hits; k++) {
		const step = stepRun(
			run,
			input(k === 0 ? fired : after, k === 0, k === 1 && !!opts.transform),
			rules
		);
		run = step.run;
		if (k === 0) expect(step.gun?.shots.map((s) => s.lands)).toEqual(['target']);
		hits += step.gun?.events.length ?? 0;
		const { x, y, z } = run.lead!.position;
		if (opts.drift) run = { ...run, lead: { ...run.lead!, position: { x: x + opts.drift, y, z } } };
	}
	expect(hits).toBe(1);
	return run.lead!.mien?.limp ?? null;
}

describe('a limp is judged by the line the round was fired down (#2722)', () => {
	it('a body shot lames nothing when the aim drops to the legs before it lands', () => {
		// The aim held: the body does not limp.
		expect(limpOf(BODY, BODY)).toBeNull();
		expect(limpOf(BODY, LEGS)).toBeNull();
	});

	it('a leg shot still lames when the aim rises to the body before it lands', () => {
		// The aim held: the legs do.
		expect(limpOf(LEGS, LEGS)).not.toBeNull();
		expect(limpOf(LEGS, BODY)).not.toBeNull();
	});

	it('a transform started before it lands (the gun has no line then) changes neither', () => {
		expect(limpOf(BODY, BODY, { transform: true })).toBeNull();
		expect(limpOf(LEGS, LEGS, { transform: true })).not.toBeNull();
	});

	it('lames the same leg of a foe that walked across the line meanwhile', () => {
		const still = limpOf(LEGS, LEGS);
		for (const drift of [-0.4, 0.4]) expect(limpOf(LEGS, LEGS, { drift })).toBe(still);
	});
});
