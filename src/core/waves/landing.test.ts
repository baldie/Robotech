/**
 * Touchdown (#1033): every wave's arrival cutscene ends with its foes standing
 * on the street, dust and a thud at each touchdown, then they lift off (or
 * walk off) into play when control returns.
 */
import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { wallBreach } from '../arrival/wall';
import { CITY, cityLayout, withOldCars } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { standOf } from '../foes/bodies';
import { foeModel, PODS } from '../foes/pods';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { landingGround, pickTouchdown, RAID, raidView } from './raid';
import { clear } from '../world/occlusion';
import { LANDING, stepDrop, WAVES } from './waves';
import { unlandable } from './landing.checks';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
// The old cars (#1044's `?cars=old`): the walk-off below is timed on the street they
// stood in. With River City's a car stands in the Glaug's way and it is mid-hop over it
// at the check: a walker's own booster hop, not a landing left unfinished.
const layout = withOldCars(cityLayout(7));
const doors = wallBreach(layout);
const route = leadRoute(doors, boulevardZ(layout, doors));
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const roam = roamRules(roamWorld(layout, cityWorld(layout)));
const occ = roam.world.occluders;

function rules(seed: number, over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: doors,
		lead: route,
		roam,
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		waves: WAVES,
		raid: { hall: CITY, seed: () => seed, landing: true },
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const pilot: RunInput = { launch: () => false, intent: () => level };
const foes = (run: Run): Lead[] => [run.lead!, ...run.waves!.escorts];

/** A run opened on wave `wave` (1-based, past the first), stepped to its cutscene's blast. */
function toBlast(r: RunRules): Run {
	let run = createRun(r, 'chase', 150);
	for (let i = 0; i < 60 * 60 && !run.raid?.scene; i++) run = stepRun(run, pilot, r).run;
	expect(run.raid?.scene).toBeTruthy();
	return run;
}

/** Steps the cutscene through, noting each foe's touchdown and every landing heard. */
function watch(run: Run, r: RunRules) {
	const touched = new Map<number, { y: number; at: Lead }>();
	let lands = 0;
	let lastLandStep = -1;
	let steps = 0;
	while (run.raid!.scene && steps < 60 * 30) {
		const step = stepRun(run, pilot, r);
		lands += step.events?.filter((e) => e.kind === 'land').length ?? 0;
		if (step.events?.some((e) => e.kind === 'land')) lastLandStep = steps;
		run = step.run;
		foes(run).forEach((foe, k) => {
			if (foe.drop?.stage === 'landed' && !touched.has(k))
				touched.set(k, { y: foe.position.y, at: foe });
		});
		steps++;
	}
	return { run, touched, lands, lastLandStep, steps };
}

describe('wave touchdown (#1033)', () => {
	for (const [name, over] of [
		['battle pods, wave 2 (Glaug, Regults)', { pods: PODS, waves: { ...WAVES, start: 1 } }],
		['battle pods, wave 3 (power armour, Glaugs)', { pods: PODS, waves: { ...WAVES, start: 2 } }],
		['pods off, wave 2', { waves: { ...WAVES, start: 1 } }]
	] as const)
		it(`${name}: each stands its feet on the street at its spot, and the cutscene ends after`, () => {
			const r = rules(11, over as Partial<RunRules>);
			const blast = toBlast(r);
			const { run, touched, lands, lastLandStep, steps } = watch(blast, r);
			const all = foes(run);
			expect(touched.size).toBe(all.length);
			// One landing heard per foe, and the shot holds on them standing after the last.
			expect(lands).toBe(all.length);
			expect((steps - lastLandStep) * STEP_MS).toBeGreaterThanOrEqual(RAID.tailMs - STEP_MS);
			for (const [k, { y, at }] of touched) {
				const model = foeModel(at.role, r.pods);
				const ground = landingGround(occ, at.position.x, at.position.z, Infinity);
				expect(ground, `foe ${k}`).not.toBeNull();
				// Its soles on the street under it: the surface there, not a flat y.
				expect(y - standOf(model), `foe ${k} ${model}`).toBeCloseTo(ground!, 5);
			}
			// It ended on them standing in the street: every one still landed, upright.
			for (const foe of all) {
				expect(foe.drop?.stage).toBe('landed');
				expect(Math.abs(foe.orientation.x) + Math.abs(foe.orientation.z)).toBeLessThan(1e-9);
			}
			// A battle pod is on its legs.
			if (r.pods)
				for (const foe of all)
					if (foeModel(foe.role, r.pods) !== 'queadluun') expect(foe.walker?.grounded).toBe(true);
		});

	it('its last shot looks down the street at the lead standing there, no roof in the way', () => {
		for (const seed of [3, 11, 19]) {
			const r = rules(seed, { pods: PODS, waves: { ...WAVES, start: 1 } });
			const blast = toBlast(r);
			const hole = blast.raid!.holes[0]!;
			const to = blast.raid!.scene!.to;
			const { touched } = watch(blast, r);
			const lead = touched.get(0)!.at.position;
			const { eye, target } = raidView(hole, to, lead, RAID.maxMs);
			expect(clear(occ, eye, target, 'lock'), `run ${seed}`).toBe(true);
			// On the street's own line through the crossing.
			expect(Math.min(Math.abs(eye.x - lead.x), Math.abs(eye.z - lead.z))).toBeLessThan(1e-6);
		}
	});

	it('lifts off into the usual roam when control returns, quickly', () => {
		const r = rules(11, { pods: PODS, waves: { ...WAVES, start: 2 } });
		let { run } = watch(toBlast(r), r);
		const liftMs = (LANDING.rise / LANDING.lift) * 1000;
		for (let ms = 0; ms <= liftMs + 2 * STEP_MS; ms += STEP_MS) run = stepRun(run, pilot, r).run;
		for (const foe of foes(run)) {
			expect(foe.drop ?? null).toBeNull();
			expect(foe.roam).toBeTruthy();
			// The power armour flew up off the street; the pods walked off on their legs.
			if (foeModel(foe.role, r.pods) === 'queadluun') expect(foe.walker ?? null).toBeNull();
			else expect(foe.walker?.grounded).toBe(true);
		}
	});

	it('`?landing=off` keeps the hover end over the roofs', () => {
		expect(pickTouchdown('')).toBe(true);
		expect(pickTouchdown('?landing=off')).toBe(false);
		const r = rules(11, {
			pods: PODS,
			waves: { ...WAVES, start: 1 },
			raid: { hall: CITY, seed: () => 11, landing: false }
		});
		const { run, touched } = watch(toBlast(r), r);
		expect(touched.size).toBe(0);
		for (const foe of foes(run)) {
			expect(foe.drop ?? null).toBeNull();
			expect(foe.position.y).toBeGreaterThan(WAVES.settle - 30);
		}
	});
});

describe('landing spots (#1033)', () => {
	it('are clear street, never on a car, planter, tram beam, footbridge or roof (a sample; the sweep has every city)', () => {
		expect(unlandable(7, [1, 2, 3, 4, 5, 6])).toEqual([]);
	});
});

describe('stepDrop lands (#1033)', () => {
	const base: Lead = {
		travelled: 0,
		position: { x: 0, y: WAVES.settle, z: 0 },
		before: { x: 0, y: WAVES.settle, z: 0 },
		orientation: { x: 0.3, y: 0, z: 0, w: Math.sqrt(1 - 0.09) },
		moving: true,
		health: { tier: 'grunt', left: 3, max: 3 } as Lead['health'],
		drop: {
			delayMs: 0,
			to: { x: 0, y: WAVES.settle, z: 0 },
			speed: 150,
			land: 13,
			stage: 'down',
			pace: 150
		}
	};

	it('comes down onto the street, eases to a thud, stands while held, then lifts off', () => {
		let foe = base;
		let steps = 0;
		while (foe.drop?.stage === 'down' && steps++ < 600) foe = stepDrop(foe, STEP_MS, WAVES, true);
		expect(foe.drop?.stage).toBe('landed');
		expect(foe.position.y).toBe(13);
		expect(foe.drop!.speed).toBeLessThanOrEqual(LANDING.touch + 1e-9);
		expect(foe.drop!.speed).toBeGreaterThanOrEqual(LANDING.touch - 1e-9);
		// Quick: a couple of seconds down from the roofs.
		expect(steps * STEP_MS).toBeLessThan(4000);
		for (let i = 0; i < 120; i++) foe = stepDrop(foe, STEP_MS, WAVES, true);
		expect(foe.position.y).toBe(13);
		expect(foe.drop!.landedMs).toBeCloseTo(120 * STEP_MS);
		steps = 0;
		while (foe.drop && steps++ < 600) foe = stepDrop(foe, STEP_MS, WAVES, false);
		expect(foe.drop).toBeNull();
		expect(foe.position.y).toBeCloseTo(13 + LANDING.rise);
		expect(steps * STEP_MS).toBeLessThan(1000);
	});

	it('on its legs, it walks off at once', () => {
		const landed: Lead = {
			...base,
			position: { x: 0, y: 13, z: 0 },
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 0 },
			drop: { ...base.drop!, stage: 'landed', landedMs: 500 }
		};
		const out = stepDrop(landed, STEP_MS, WAVES, false);
		expect(out.drop).toBeNull();
		expect(out.position.y).toBe(13);
	});
});
