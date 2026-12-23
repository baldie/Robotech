// The targeting beacon in a run (#927): carried under the hand's rules,
// planted only on a roof, the Destroid's one volley on the marked.
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { boulevardZ, leadRoute } from '../guide/route';
import { STEP_MS } from '../loop';
import { buildPath } from '../mission/path';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	activeHold,
	beaconNow,
	buildingFell,
	createRun,
	handNow,
	heldBy,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import type { Vec3 } from '../math';
import { HAND } from '../hand/hand';
import { playerModeOf } from '../playerMode';
import { BEACON, type BeaconSite, type RoofPart } from './beacon';
import { HOLDS, holdMs, holdProgress, pressHold } from '../hold/hold';
import { CUT_SHOTS, cutShot, cutWatching, DESTROID_CUT } from './cutscene';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
// A building 20 m tall beside the boulevard: its roof is where the beacon plants.
const roof: RoofPart = {
	building: 9,
	x0: 100,
	x1: 140,
	z0: boulevard - 60,
	z1: boulevard - 20,
	y0: 0,
	y1: 20
};
const block = box(
	{ x: (roof.x0 + roof.x1) / 2, y: 10, z: (roof.z0 + roof.z1) / 2 },
	{ x: 20, y: 10, z: 20 }
);
const site: BeaconSite = { building: 1, at: { x: 20, y: 0, z: boulevard - 30 }, yaw: 0 };
const onRoof = { x: 120, y: 20, z: boulevard - 40 };
const post = { from: { x: 520, y: 0, z: boulevard }, post: { x: 478, y: 0, z: boulevard } };

const r: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street, block] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH,
	hand: { tuning: HAND },
	beacon: { site, roofs: [roof], post: () => post, tuning: BEACON }
};

/** Parked on the boulevard, the pilot out at `at`; the intruder at `foe` if given. */
function standing(at: Vec3, foe: Vec3 | null = null): Run {
	const run = createRun(r, 'chase', 150);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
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
		foot: onFootCode.createPilot(at, 0),
		footBefore: null,
		lead:
			foe && run.lead ? { ...run.lead, position: foe, before: foe, roam: null, drop: null } : null,
		death: { hits: 0, hitAt: 0, mia: null }
	} as Run;
}

function inputOf({ press = false, drop = false } = {}): RunInput {
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => press,
		drop: () => drop,
		foot: () => onFootCode.STAND_STILL
	};
}

function step(run: Run, input: { press?: boolean; drop?: boolean } = {}): RunStep {
	return stepRun(run, inputOf(input), r);
}

const at = (run: Run, p: Vec3) => ({ ...run, foot: onFootCode.createPilot(p, 0) });
const taken = () => step(standing(site.at), { press: true }).run;

/**
 * The Use as the device reports it (render/devices/flightInput): the press on
 * the tick it goes down, down for `downMs` (whole ticks of it), then let go. The step
 * times it (#2430, core/input/tapHold).
 */
function holdUse(
	run: Run,
	downMs: number,
	after = 30,
	rules: RunRules = r
): { run: Run; planted: number[]; step: RunStep | null } {
	const planted: number[] = [];
	let at: RunStep | null = null;
	const ticks = Math.floor(downMs / STEP_MS + 1e-6);
	for (let i = 0; i < Math.ceil(downMs / STEP_MS) + after; i++) {
		const input: RunInput = {
			...inputOf({ press: i === 0 }),
			exitDown: () => i < ticks,
			exitUp: () => i === ticks
		};
		const s = stepRun(run, input, rules);
		if (s.beacon?.planted) {
			// The press is down through its own first tick, as on the device.
			planted.push((i + 1) * STEP_MS);
			at ??= s;
		}
		run = s.run;
	}
	return { run, planted, step: at };
}

/** Planted on the roof as a player does it (#1868): the Use held past the short hold. The step it plants. */
function plantHeld(run: Run, rules: RunRules = r): RunStep {
	const s = holdUse(run, HOLDS.press, 2, rules).step;
	if (!s) throw new Error('the hold did not plant');
	return s;
}

describe('the targeting beacon in a run (#927)', () => {
	it('lies on its shelf every run, and not at all without its rules', () => {
		expect(createRun(r, 'chase', 150).beacon?.phase).toBe('shelf');
		expect(createRun({ ...r, beacon: null }, 'chase', 150).beacon).toBeUndefined();
	});

	it('is taken into the hand on foot, one item at a time', () => {
		const s = step(standing(site.at), { press: true });
		expect(s.beacon?.taken).toBe(true);
		expect(heldBy(s.run, r)).toEqual({ kind: 'beacon' });
		// Still beside the shelf with it in hand: nothing more to take.
		expect(beaconNow(s.run, r)).toBe('roof');
	});

	it('drops with G, and lies there to be picked up again', () => {
		let run = taken();
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'beacon' });
		expect(s.run.beacon!.phase).toBe('dropped');
		expect(heldBy(s.run, r)).toBeNull();
		run = at(s.run, s.run.hand!.dropped[0]!.at);
		expect(handNow(run, r)).toBe('pick');
		const again = step(run, { press: true });
		expect(again.hand).toEqual({ picked: 'beacon' });
		expect(again.run.beacon!.phase).toBe('carried');
	});

	it('with the hand full, taking it off its shelf swaps: the kit put down as a drop would (#1254)', () => {
		const base = standing(site.at);
		const full: Run = { ...base, repair: { toolkit: true, heldMs: 400, rack: 3 } };
		expect(beaconNow(full, r)).toBe('take');
		const manual = step(full, { drop: true }).run.hand!.dropped;
		const s = step(full, { press: true });
		expect(s.beacon?.taken).toBe(true);
		expect(s.hand).toEqual({ dropped: 'kit' });
		expect(heldBy(s.run, r)).toEqual({ kind: 'beacon' });
		expect(s.run.repair!.toolkit).toBe(false);
		expect(s.run.hand!.dropped).toEqual(manual);
		expect(manual[0]!.item).toEqual({ kind: 'kit', heldMs: 400, rack: 3 });
	});

	it('left lying goes back to its shelf, unless its building has fallen', () => {
		const dropped = step(taken(), { drop: true }).run;
		const later = { ...dropped, clock: dropped.clock + HAND.homeMs + STEP_MS };
		expect(step(later).run.beacon!.phase).toBe('shelf');
		const fallen = buildingFell(dropped, r, site.building);
		expect(step({ ...fallen, clock: later.clock }).run.beacon!.phase).toBe('dropped');
		// Its building down while it is still on the shelf: no strike this run.
		expect(buildingFell(standing(site.at), r, site.building).beacon!.phase).toBe('spent');
	});

	it('plants only on a rooftop: the Use on the street does nothing', () => {
		const street = at(taken(), { x: 60, y: 0, z: boulevard - 30 });
		expect(beaconNow(street, r)).toBe('roof');
		const s = step(street, { press: true });
		expect(s.run.beacon!.phase).toBe('carried');
		expect(s.beacon?.planted).toBeUndefined();
		// Held there too (#1868): the prompt says it needs a roof, and the hold does nothing.
		expect(holdUse(street, 600).run.beacon!.phase).toBe('carried');
		const up = plantHeld(at(taken(), onRoof));
		expect(up.beacon?.planted).toBe(true);
		expect(up.run.beacon!.phase).toBe('planted');
		expect(up.run.beacon!.planted!.building).toBe(roof.building);
		expect(heldBy(up.run, r)).toBeNull();
	});

	it('is set down a step ahead on the roof, crouched, not dropped at the feet (#1255)', () => {
		// Facing +z, mid-roof: plantAhead in front, on the roof's top.
		const up = plantHeld(at(taken(), onRoof));
		const spot = up.run.beacon!.planted!.at;
		expect(spot.x).toBeCloseTo(onRoof.x, 6);
		expect(spot.z - onRoof.z).toBeCloseTo(BEACON.plantAhead, 6);
		expect(spot.y).toBeCloseTo(roof.y1, 6);
		// The pilot goes down into the crouch, then stands once the beat is over.
		let run = up.run;
		for (let i = 0; i * STEP_MS < BEACON.plantCrouchMs / 2; i++) run = step(run).run;
		expect(run.foot!.crouch ?? 0).toBeGreaterThan(0.9);
		for (let i = 0; i * STEP_MS < BEACON.plantCrouchMs + 1000; i++) run = step(run).run;
		expect(run.foot!.crouch ?? 0).toBeLessThan(0.05);
	});

	it('at the roof edge, ahead is off the roof: at the feet instead (#1255)', () => {
		const edge = { ...onRoof, z: roof.z1 - 0.3 };
		const up = plantHeld(at(taken(), edge));
		expect(up.run.beacon!.planted!.at).toEqual(edge);
	});

	it('marks the foe, and the volley badly hurts it; used once; the roof stays safe', () => {
		const foe = { x: onRoof.x + 100, y: 9, z: onRoof.z };
		// Its route a point where it stands: held still for the test.
		const still: RunRules = { ...r, lead: buildPath([foe, { ...foe, x: foe.x + 1e-3 }]) };
		const hold = (run: Run, input = {}) => stepRun(run, inputOf(input), still);
		let run = plantHeld(at(taken(), onRoof), still).run;
		run = { ...run, lead: { ...standing(onRoof, foe).lead!, travelled: 1 } };
		const before = run.lead!.health;
		let landed = 0;
		let marked = false;
		for (let i = 0; i < 4000 && run.beacon!.phase === 'planted'; i++) {
			const s = hold(run);
			run = s.run;
			if (run.beacon!.marked.includes(run.lead!.id!)) marked = true;
			landed += s.beacon?.landed?.length ?? 0;
			for (const at of s.beacon?.landed ?? [])
				expect(Math.hypot(at.x - onRoof.x, at.z - onRoof.z)).toBeGreaterThanOrEqual(
					BEACON.safe - 1e-6
				);
		}
		expect(marked).toBe(true);
		expect(landed).toBe(BEACON.perFoe + BEACON.extra);
		expect(run.beacon!.phase).toBe('spent');
		expect(run.lead!.health.left).toBeLessThan(before.left / 2);
		// The pilot on the roof lived through it.
		expect(run.death.mia).toBeNull();
		// Spent: nothing more to plant or take.
		expect(beaconNow(run, r)).toBeNull();
	});

	it("hits for whoever planted it, whoever's step its rounds land in (#2428)", () => {
		const foe = { x: onRoof.x + 100, y: 9, z: onRoof.z };
		const still: RunRules = { ...r, lead: buildPath([foe, { ...foe, x: foe.x + 1e-3 }]) };
		let run = plantHeld({ ...at(taken(), onRoof), you: 'ada' }, still).run;
		run = { ...run, you: 'ben', lead: { ...standing(onRoof, foe).lead!, travelled: 1 } };
		for (let i = 0; i < 4000 && run.beacon!.phase === 'planted'; i++)
			run = stepRun(run, inputOf(), still).run;
		expect(run.lead!.hitBy).toBe('ada');
	});
});

describe('the Destroid strike as a cutscene (#1030)', () => {
	const hatch = { at: { x: onRoof.x + 520, y: 0, z: boulevard }, yaw: Math.PI / 2 };
	const foe = { x: onRoof.x + 100, y: 9, z: onRoof.z };
	const held = (rules: RunRules): RunRules => ({
		...rules,
		lead: buildPath([foe, { ...foe, x: foe.x + 1e-3 }])
	});
	const walkOut = held(r);
	const cutRules = held({
		...r,
		beacon: { ...r.beacon!, cut: { hatch: () => hatch, tuning: DESTROID_CUT } }
	});
	/** Planted on the roof with the foe standing in the marked zone. */
	const planted = (rules: RunRules): Run => {
		const run = plantHeld(at(taken(), onRoof), rules).run;
		return { ...run, lead: { ...standing(onRoof, foe).lead!, travelled: 1 } };
	};
	const sorted = (ps: readonly Vec3[]) => [...ps].sort((a, b) => a.x - b.x || a.z - b.z);
	/** Played out to the end, pressing on the step `skipAt` if given. */
	function play(rules: RunRules, skipAt = -1) {
		let run = planted(rules);
		const landed: Vec3[] = [];
		/** Rounds down by the end of each step that said it had the first (#2774). */
		const firsts: number[] = [];
		const shots: string[] = [];
		const watched: Run[] = [];
		for (let i = 0; i < 6000 && run.beacon!.phase === 'planted'; i++) {
			const s = stepRun(run, inputOf({ press: i === skipAt }), rules);
			const strike = s.run.beacon!.strike!;
			const shot = cutShot(strike, s.run.clock);
			if (shot && shots[shots.length - 1] !== shot) shots.push(shot);
			if (cutWatching(run.beacon, run.clock)) watched.push(s.run);
			landed.push(...(s.beacon?.landed ?? []));
			if (s.beacon?.first) firsts.push(landed.length);
			run = s.run;
		}
		return { run, landed, firsts, shots, watched };
	}

	it('picks the hatch, on the step it plants, clear of the live foes where they stand (#1181)', () => {
		const seen: (readonly Vec3[])[] = [];
		// The foe held where it stands through the hold (#1868), as `held` does.
		const rules: RunRules = {
			...held(r),
			beacon: {
				...r.beacon!,
				cut: {
					hatch: (_, foes) => {
						seen.push(foes);
						return hatch;
					},
					tuning: DESTROID_CUT
				}
			}
		};
		const carrying = { ...at(taken(), onRoof), lead: standing(onRoof, foe).lead };
		const s = plantHeld(carrying, rules);
		expect(s.beacon?.planted).toBe(true);
		expect(seen.length).toBe(1);
		expect(seen[0]).toHaveLength(1);
		expect(Math.hypot(seen[0]![0]!.x - foe.x, seen[0]![0]!.z - foe.z)).toBeLessThan(5);
		// None: none passed.
		seen.length = 0;
		plantHeld(at(taken(), onRoof), rules);
		expect(seen).toEqual([[]]);
	});

	it('comes up through the hatch, far from the beacon, and plays its six shots in order', () => {
		const run = planted(cutRules);
		const s = run.beacon!.strike!;
		expect(s.cut).toBeDefined();
		expect(s.post).toEqual(hatch.at);
		expect(s.cut!.at).toBe(run.beacon!.planted!.clock + DESTROID_CUT.leadMs);
		expect(play(cutRules).shots).toEqual(CUT_SHOTS);
	});

	it('lands the same rounds, as hard, as the walk-out strike', () => {
		const cut = play(cutRules);
		const walk = play(walkOut);
		expect(cut.run.beacon!.phase).toBe('spent');
		// The same rounds on the same spots; the cut's longer flight only lands them in another order.
		expect(sorted(cut.landed)).toEqual(sorted(walk.landed));
		// The first of them says so, once (#2774).
		expect(walk.firsts).toEqual([1]);
		expect(cut.run.lead!.health).toEqual(walk.run.lead!.health);
		expect(cut.run.lead!.health.left).toBeLessThan(walk.run.lead!.health.max / 2 + 1e-9);
	});

	it('holds the player, unhurt, and the foes where they stand', () => {
		const { watched } = play(cutRules);
		expect(watched.length).toBeGreaterThan(1000);
		for (const w of watched) {
			expect(w.death.mia).toBeNull();
			expect(w.death.hits).toBe(0);
			expect(w.foot!.position).toEqual(watched[0]!.foot!.position);
			if (w.lead && !w.lead.health.left) continue;
			expect(w.lead!.position).toEqual(watched[0]!.lead!.position);
		}
	});

	it('a press skips it: every round down at once, the outcome applied, control back', () => {
		const skipAt = Math.round((DESTROID_CUT.leadMs + DESTROID_CUT.liftAt) / STEP_MS);
		const skipped = play(cutRules, skipAt);
		const full = play(cutRules);
		expect(skipped.run.beacon!.phase).toBe('spent');
		expect(sorted(skipped.landed)).toEqual(sorted(full.landed));
		// All of them at once are still the first (#2774).
		expect(skipped.firsts).toEqual([full.landed.length]);
		expect(skipped.run.lead!.health).toEqual(full.run.lead!.health);
		expect(skipped.shots).toEqual(['hatch', 'lift']);
		expect(cutWatching(skipped.run.beacon, skipped.run.clock)).toBe(false);
	});

	it('with `?destroidcut=off` (no cut rules) the strike walks out as before', () => {
		const s = planted(walkOut).beacon!.strike!;
		expect(s.cut).toBeUndefined();
		expect(s.post).toEqual(post.post);
	});
});

describe('planting takes a short hold of the Use (#1868)', () => {
	it('the short hold is the transform’s, Battloid to Fighter (HOLDS.press)', () => {
		expect(HOLDS.beacon).toBe(HOLDS.press);
		expect(holdMs('beacon')).toBe(350);
	});

	it('a press alone on a roof does not plant it', () => {
		const s = step(at(taken(), onRoof), { press: true });
		expect(s.beacon?.planted).toBeUndefined();
		expect(s.run.beacon!.phase).toBe('carried');
	});

	it('held 349 ms plants nothing; 350 ms plants, once, counted from the press', () => {
		const short = holdUse(at(taken(), onRoof), 349);
		expect(short.planted).toEqual([]);
		expect(short.run.beacon!.phase).toBe('carried');
		const full = holdUse(at(taken(), onRoof), 350);
		expect(full.planted).toHaveLength(1);
		// From the press, not past it: the tick 350 ms after it, not ~700.
		expect(full.planted[0]).toBeCloseTo(350, 0);
		expect(full.run.beacon!.phase).toBe('planted');
		expect(heldBy(full.run, r)).toBeNull();
	});

	it('a tap and its release plant nothing, drop nothing and do nothing else', () => {
		const before = at(taken(), onRoof);
		const s = holdUse(before, 80);
		expect(s.planted).toEqual([]);
		expect(s.run.beacon!.phase).toBe('carried');
		expect(heldBy(s.run, r)).toEqual({ kind: 'beacon' });
		expect(s.run.hand?.dropped ?? []).toEqual([]);
		expect(playerModeOf(s.run)).toBe('foot');
		// The next hold still plants: the tap left nothing armed or spent.
		expect(holdUse(s.run, 400).planted).toHaveLength(1);
	});

	it('a hold that began off the roof, or on the pick-up, never plants it', () => {
		// Held while walking up onto the roof: no press there, no plant.
		let run: Run = at(taken(), onRoof);
		for (let i = 0; i < 40; i++) run = stepRun(run, { ...inputOf(), exitHeld: () => true }, r).run;
		expect(run.beacon!.phase).toBe('carried');
		// Picked up off the roof with the press, still held: picked up, not planted.
		const dropped = step(at(taken(), onRoof), { drop: true }).run;
		const lying = at(dropped, dropped.hand!.dropped[0]!.at);
		expect(handNow(lying, r)).toBe('pick');
		const picked = holdUse(lying, 600);
		expect(picked.planted).toEqual([]);
		expect(picked.run.beacon!.phase).toBe('carried');
	});

	it('the ring fills over the hold, from core’s one record (activeHold)', () => {
		const run = at(taken(), onRoof);
		expect(activeHold(run, r)).toBeNull();
		const pressed = step(run, { press: true }).run;
		expect(activeHold(pressed, r)).toEqual({ action: 'beacon', heldMs: 0 });
		// The device's share of the press, before `held`, as the lift's (#1842).
		expect(holdProgress(pressHold(activeHold(pressed, r), 0.5))).toBeCloseTo(0.5, 6);
		// Off a roof: the "needs a rooftop" prompt, no hold.
		const street = at(taken(), { x: 60, y: 0, z: boulevard - 30 });
		expect(activeHold(step(street, { press: true }).run, r)).toBeNull();
	});
});
