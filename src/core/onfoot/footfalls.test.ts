import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { ALERT } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { STEP_MS } from '../loop';
import { METERS } from '../meters/meters';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { FOE_LOOKS, FOE_MODELS, GAIT, PODS } from '../foes/pods';
import { WAVES, type Role } from '../waves/waves';
import { footShakeOf } from './footShake';
import { allFoes } from '../body/foes';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = roamWorld(layout, cityWorld(layout));

const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	roam: roamRules(world, undefined, null, ALERT),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	meters: METERS,
	pods: PODS,
	waves: WAVES
};

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => false,
	foot: () => onFootCode.STAND_STILL
};

/** The roles whose model walks on legs. */
const walking = (Object.keys(FOE_MODELS) as Role[]).filter(
	(role) => FOE_LOOKS[FOE_MODELS[role]].stand !== null
);

/** A foe of `role` on its feet on the boulevard, `away` metres from the pilot, loose in the city. */
function walker(base: Lead, role: Role, away: number, salt: number): Lead {
	const stand = FOE_LOOKS[FOE_MODELS[role]].stand!;
	const at = { x: away, y: stand, z: boulevard };
	return {
		...startRoam(
			{ ...base, role, position: at, before: at, travelled: route.total },
			rules.roam!,
			salt
		),
		walker: { stand, grounded: true, stride: 0, hopMs: 9000 }
	};
}

/** The pilot out on the boulevard, the Veritech parked, the given foes loose. */
function onFoot(lead: (base: Lead) => Lead, escorts: (base: Lead) => Lead[] = () => []): Run {
	const run = createRun(rules, 'chase', 150);
	const craft = {
		position: { x: -40, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	return {
		...run,
		arrival: { ...run.arrival!, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			vy: 0,
			grounded: true,
			stride: 0,
			gait: 0,
			park: 1,
			canopy: 1
		},
		foot: onFootCode.createPilot({ x: 0, y: 0, z: boulevard }, 0),
		footBefore: null,
		lead: lead(run.lead!),
		waves: { index: 1, phase: 'fighting', phaseMs: 0, escorts: escorts(run.lead!) }
	} as Run;
}

/** Every foe in `run`: the lead, then the wave's (core/body/foes). */
const foes = allFoes;

/**
 * Steps `run` for `ms`, and what its foes' feet did: each footfall reported,
 * with the shake it gives the pilot, and for each foe the strides its legs
 * crossed on the street against the footfalls reported where it stood.
 */
function walk(run: Run, ms: number) {
	const falls: { at: number; shake: number }[] = [];
	const crossed = foes(run).map(() => 0);
	const reported = foes(run).map(() => 0);
	for (let k = 0; k < Math.floor(ms / STEP_MS); k++) {
		const was = foes(run);
		const s = stepRun(run, still, rules);
		run = s.run;
		const pilot = run.foot!.position;
		const steps = (s.events ?? []).flatMap((e) =>
			e.kind === 'step' || e.kind === 'land' ? [e.at] : []
		);
		foes(run).forEach((foe, i) => {
			const w = was[i]?.walker;
			if (!foe?.walker?.grounded || !w?.grounded) return;
			if (Math.floor(foe.walker.stride / GAIT.stride) > Math.floor(w.stride / GAIT.stride))
				crossed[i]!++;
			if (steps.some((at) => at === foe.position)) reported[i]!++;
		});
		for (const at of steps)
			falls.push({
				at: Math.hypot(at.x - pilot.x, at.z - pilot.z),
				shake: footShakeOf(pilot, { hits: [], blasts: [], steps: [at] })
			});
	}
	return { run, falls, crossed, reported };
}

describe('intruder footfalls on foot (#960)', () => {
	it('walks the real step: a grunt 20 m from the pilot shakes the view on its footfalls', () => {
		const { falls } = walk(
			onFoot((base) => walker(base, 'tactical', 20, 0)),
			10_000
		);
		expect(falls.length).toBeGreaterThan(0);
		const close = falls.filter((f) => f.at < 40);
		expect(close.length).toBeGreaterThan(0);
		// A footfall that close is a lurch, not a tremor (core/onfoot/footShake).
		for (const f of close) expect(f.shake).toBeGreaterThan(0.5);
	});

	it('every kind that walks is checked: the Regult grunt and the Glaug officer', () => {
		expect(walking).toEqual(expect.arrayContaining(['tactical', 'officer']));
	});

	it('an escort that spots the pilot reports its own alert, and its steps are its own (#971 S4)', () => {
		let run = onFoot(
			(base) => walker(base, 'tactical', 900, 0),
			(base) => [walker(base, 'officer', 30, 1)]
		);
		const alerts: number[] = [];
		const steps: number[] = [];
		for (let k = 0; k < Math.floor(8000 / STEP_MS); k++) {
			const s = stepRun(run, still, rules);
			run = s.run;
			for (const e of s.events ?? []) {
				if (e.kind === 'alert' && e.level === 'spotted') alerts.push(e.who.foe);
				if (e.kind === 'step') {
					steps.push(e.who.foe);
					expect(e.weight).toBe(FOE_LOOKS[e.who.model].weight);
				}
			}
		}
		// The escort (slot 1, the Glaug) spotted the pilot beside it: the sting's event,
		// under the escort's own id (#1540).
		const escort = run.waves!.escorts[0]!.id;
		expect(alerts).toContain(escort);
		expect(steps).toContain(escort);
	});

	for (const role of walking) {
		it(`a ${role} reports every footfall its legs make, as the lead or a wave's foe`, () => {
			const asLead = walk(
				onFoot((base) => walker(base, role, 300, 0)),
				15_000
			);
			const asEscort = walk(
				onFoot(
					(base) => walker(base, 'tactical', 900, 0),
					(base) => [walker(base, role, 300, 1), walker(base, role, -300, 2)]
				),
				15_000
			);
			for (const { crossed, reported } of [asLead, asEscort]) {
				// Its feet moved...
				expect(crossed.reduce((a, b) => a + b, 0)).toBeGreaterThan(3);
				// ...and every stride its legs crossed on the street was reported (a landing adds more).
				crossed.forEach((n, i) => expect(reported[i]).toBeGreaterThanOrEqual(n));
			}
		});
	}
});
