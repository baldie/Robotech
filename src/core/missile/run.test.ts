import { describe, expect, it } from 'vitest';
import { foeVictim } from '../body/foes';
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
import { FOE_SHIELDS } from '../combat/foeShield';
import { METERS } from '../meters/meters';
import { length, scale, sub, type Vec3 } from '../math';
import {
	applyHit,
	contactMade,
	createRun,
	lockedAt,
	missileReady,
	missileTarget,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { AIM_UNNAMED, MISSILE } from './missile';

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

describe('a ripple cut short by a transform (#2719)', () => {
	const STEP = 1000 / 60;
	const reloadSteps = Math.ceil(MISSILE.reloadMs / STEP);

	/** Presses missiles on step 0 and every step from 2; transforms at `cut` and back 4 steps on. */
	function cutAt(cut: number) {
		const r = { ...rules(), meters: METERS };
		let run = createRun(r, 'deck');
		let k = 0;
		const input: RunInput = {
			...pilot({ missile: [] }),
			transform: () => k === cut || k === cut + 4,
			missile: () => k === 0 || k > 1
		};
		let launched = 0;
		let reload = 0;
		let left = 0;
		for (; k < 60 * 8; k++) {
			const step = stepRun(run, input, r);
			run = step.run;
			if (k > 0 && step.missiles?.salvo) return { launched, reload, left, again: k };
			launched += step.missiles?.launched ?? 0;
			reload = Math.max(reload, run.missiles!.reloadMs);
			left = run.meters!.missiles.level;
		}
		throw new Error('no second salvo');
	}

	it.each([1, 10])('at step %i, the pods still take their full reload', (cut) => {
		const out = cutAt(cut);
		// Cut: some left their rails, not all.
		expect(out.launched).toBeGreaterThan(0);
		expect(out.launched).toBeLessThan(MISSILE.salvo);
		expect(out.reload).toBe(MISSILE.reloadMs);
		expect(out.again).toBeGreaterThanOrEqual(cut + reloadSteps);
		// The press spent one salvo, and the missiles left on the rails are not given back.
		expect(out.left).toBe(METERS.missiles.base - 1);
	});

	it('once the ripple is done, a transform changes nothing', () => {
		const out = cutAt(40);
		expect(out.launched).toBe(MISSILE.salvo);
		expect(out.reload).toBe(MISSILE.reloadMs);
		expect(out.left).toBe(METERS.missiles.base - 1);
	});
});

describe('the reticle draws the lock the sim picked (#1978)', () => {
	it('marks the visible foe the salvo goes for, never the one on the nose behind a building', () => {
		// A building across the line up the street: the foe dead ahead stands behind it.
		const wall = box({ x: 0, y: 100, z: 250 }, { x: 30, y: 100, z: 10 });
		const base = rules();
		const r: RunRules = { ...base, occluders: boxOccluders([street, wall]) };
		const hidden: Lead = { ...intruder('heavy', 500), id: 1 };
		const at = { x: 120, y: 60, z: 500 };
		const seen: Lead = { ...intruder('heavy'), position: at, before: at, id: 2 };
		let run: Run = {
			...createRun(r, 'deck'),
			lead: hidden,
			waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [seen] }
		};
		const input = pilot({ missile: [60] });
		for (let k = 0; k < 60 * 4; k++) {
			run = stepRun(run, input, r).run;
			const drawn = lockedAt(run);
			if (k < 60) {
				// The page's own pick, blind to the building, marked the hidden one till the lock held.
				if (k === 0) expect(missileTarget(run)).toBe(run.lead!.position);
				expect(drawn).toBe(run.waves!.escorts[0]!.position);
				expect(run.missiles!.lock.on).toBe(2);
			}
		}
		// The salvo went where the reticle was: the seen foe took it, the hidden one nothing.
		expect(run.waves!.escorts[0]?.health.left ?? 0).toBeLessThan(seen.health.left);
		expect(run.lead!.health.left).toBe(hidden.health.left);
	});

	it('draws nothing when the sim aims at nothing', () => {
		const r = rules();
		const run = stepRun(createRun(r, 'deck'), pilot({ missile: [] }), r).run;
		expect(run.missiles!.aim).toBeNull();
		expect(lockedAt(run)).toBeNull();
	});

	it("draws space's one intruder, which has no id", () => {
		const r = rules();
		const run = createRun(r, 'deck');
		const intr = {
			position: { x: 0, y: 60, z: 600 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			visible: true
		};
		const chase = { ...run, mission: { ...run.mission, phase: 'chase' as const, intruder: intr } };
		const aimed = { ...chase, missiles: { ...chase.missiles!, aim: AIM_UNNAMED } };
		expect(lockedAt(aimed)).toBe(intr.position);
		// Gone in at the breach: the aim is stale, and nothing is drawn.
		expect(lockedAt({ ...aimed, mission: { ...aimed.mission, intruder: null } })).toBeNull();
	});
});

describe("a foe's shield flares from the hit's own side (#1978)", () => {
	// A shielded foe 300 m ahead of the craft, and blows from every side of it.
	const r = { ...rules(), foeShields: FOE_SHIELDS };
	const run: Run = { ...createRun(r, 'deck'), lead: intruder('heavy', 300) };
	const foe = run.lead!.position;
	const side = (v: Vec3) => scale(sub(v, foe), 1 / length(sub(v, foe)));
	const flare = (extra: object) => {
		const struck = applyHit(
			run,
			{ victim: foeVictim(run, 0), damage: DAMAGE.dumbfire, ...extra },
			r
		);
		return struck.run.lead!.shield!.direction;
	};
	const blast = { x: foe.x + 20, y: foe.y, z: foe.z };
	const shooter = { x: foe.x - 100, y: foe.y, z: foe.z - 100 };

	it('a blast (a dumbfire, a barrage round) flares toward the burst, not the craft', () => {
		const d = flare({ source: blast, shooter });
		expect(d.x).toBeCloseTo(1, 6);
		expect(d.z).toBeCloseTo(0, 6);
	});

	it('a shot with only a shooter flares toward the shooter', () => {
		const d = flare({ shooter });
		const want = side(shooter);
		expect(d.x).toBeCloseTo(want.x, 6);
		expect(d.z).toBeCloseTo(want.z, 6);
	});

	it('with only where it struck, toward that; with nothing, toward the craft as before', () => {
		const at = { x: foe.x, y: foe.y + 5, z: foe.z };
		expect(flare({ at }).y).toBeCloseTo(1, 6);
		const d = flare({});
		const want = side(run.craft.position);
		expect(d.x).toBeCloseTo(want.x, 6);
		expect(d.y).toBeCloseTo(want.y, 6);
		expect(d.z).toBeCloseTo(want.z, 6);
	});

	it('a gun round from the craft flares exactly as today', () => {
		const d = flare({ shooter: run.craft.position, damage: DAMAGE.round });
		const want = side(run.craft.position);
		expect(d).toEqual(want);
	});
});
