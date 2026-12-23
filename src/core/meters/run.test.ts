import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { MISSILE } from '../missile/missile';
import { defaultMissionTuning } from '../mission/sequencer';
import {
	collectProtoculture,
	createRun,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import {
	createShield,
	defaultShieldTuning,
	shieldCapacity,
	shieldFraction
} from '../collision/shield';
import {
	baseMeters,
	FRESH_TICK,
	METERS,
	pickMeters,
	PROTOCULTURE_TICKS,
	type MeterTuning
} from './meters';
import { SUPPLIES, SUPPLY_KINDS, type Supply, type SupplyKind } from './supplies';
import { createPilot } from '../onfoot/pilot';
import { deepest, shapeOf } from '../world/contact';
import { supplyBox } from '../world/pickups';
import { lootNow, type LootCity } from '../onfoot/lootNow';

const NO_CITY: LootCity = {
	protoculture: null,
	buildings: 0,
	fallen: () => false,
	every: true,
	cassette: []
};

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
		missiles: true,
		occluders: boxOccluders([street]),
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

	it('hold no fuel (#1135): Fighter on the afterburner for minutes stays a fighter, at speed', () => {
		const r = rules();
		const start = createRun(r, 'deck');
		expect(start.meters).not.toHaveProperty('fuel');
		// Well past the old tank's 40 seconds of afterburner.
		const early = play(start, pilot({ boost: true }), 20 * SECOND, r).run;
		const late = play(early, pilot({ boost: true }), 160 * SECOND, r).run;
		expect(early.mode?.form).toBe('fighter');
		expect(late.mode?.form).toBe('fighter');
		expect(late.mode?.progress ?? 0).toBe(0);
		expect(late.boost).toBe(true);
		expect(late.craft.speed).toBeGreaterThanOrEqual(early.craft.speed - 1e-6);
	});

	it('count the missiles: the base salvos, then a press does nothing', () => {
		const r = rules();
		const gap = Math.ceil((MISSILE.reloadMs + 1000) / (1000 / SECOND));
		const presses = Array.from({ length: METERS.missiles.base + 2 }, (_, i) => i * gap);
		const out = play(createRun(r, 'deck'), pilot({ missile: presses }), presses.at(-1)! + gap, r);
		expect(out.salvos).toBe(METERS.missiles.base);
		expect(out.run.meters!.missiles.level).toBe(0);
	});

	describe('the out-of-missiles click (#989)', () => {
		const gap = Math.ceil((MISSILE.reloadMs + 1000) / (1000 / SECOND));
		/** The steps whose press met an empty bay, and the salvos that went. */
		function empties(run: Run, input: RunInput, n: number, r: RunRules) {
			const at: number[] = [];
			let salvos = 0;
			for (let k = 0; k < n; k++) {
				const step = stepRun(run, input, r);
				run = step.run;
				if (step.missiles?.empty) at.push(k);
				if (step.missiles?.salvo) salvos++;
			}
			return { run, at, salvos };
		}
		const emptied = (run: Run): Run => ({
			...run,
			meters: { ...run.meters!, missiles: { ...run.meters!.missiles, level: 0 } }
		});

		it('never clicks while missiles remain, then clicks once for each press after the last', () => {
			const r = rules();
			const presses = Array.from({ length: METERS.missiles.base + 3 }, (_, i) => i * gap);
			const out = empties(
				createRun(r, 'deck'),
				pilot({ missile: presses }),
				presses.at(-1)! + 2,
				r
			);
			expect(out.salvos).toBe(METERS.missiles.base);
			expect(out.at).toEqual(presses.slice(METERS.missiles.base));
		});

		it('clicks once per press, not again for the steps after it, and again for the next press', () => {
			const r = rules();
			const run = emptied(createRun(r, 'deck'));
			// A press is one step's true (flightInput consumes it): held keys and buttons do not repeat it.
			const out = empties(run, pilot({ missile: [3, 4, 40] }), 2 * SECOND, r);
			expect(out.at).toEqual([3, 4, 40]);
			expect(empties(run, pilot({}), 2 * SECOND, r).at).toEqual([]);
		});

		it('clicks in every form that carries missiles: the city fighter and the space fighter', () => {
			const city = rules();
			expect(
				empties(emptied(createRun(city, 'deck')), pilot({ missile: [5] }), 10, city).at
			).toEqual([5]);
			const space: RunRules = { ...rules(), guardian: null };
			const run = emptied(createRun(space, 'deck'));
			expect(run.mode).toBeNull();
			expect(empties(run, pilot({ missile: [5] }), 10, space).at).toEqual([5]);
		});

		it('stays quiet in Guardian, which carries none (Battloid is grounded the same), and a spent dumbfire bay clicks too', () => {
			const r = rules();
			const landed = emptied(
				play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run
			);
			expect(landed.mode?.form).toBe('guardian');
			expect(empties(landed, pilot({ missile: [5] }), 10, r).at).toEqual([]);
			const start = emptied(createRun(r, 'deck'));
			const spent: Run = { ...start, meters: { ...start.meters!, bay: 'dumbfire' } };
			expect(empties(spent, pilot({ missile: [5] }), 10, r).at).toEqual([5]);
		});

		it('never clicks with the meters off: the missiles are endless', () => {
			const r = rules(null);
			expect(empties(createRun(r, 'deck'), pilot({ missile: [5, 200] }), 300, r).at).toEqual([]);
		});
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
		// Six seconds of rounds, then locked (#799) until the charge is full again: far short of twelve seconds' worth.
		expect(held.shots).toBeGreaterThanOrEqual(charge);
		expect(held.shots).toBeLessThan(charge + 60);
		const rested = play(held.run, pilot({}), 5 * SECOND, r).run;
		expect(rested.meters!.gun.level).toBe(METERS.gun.base);
	});

	describe('the gun overheat lock (#799)', () => {
		function landedRun(r: RunRules) {
			return play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		}
		/** The step the loop is on, for an input that follows it. */
		const tick = { n: 0 };
		function cues(run: Run, input: RunInput, n: number, r: RunRules) {
			const out: { at: number; cue: string }[] = [];
			let shots = 0;
			for (let k = 0; k < n; k++) {
				tick.n = k;
				const step = stepRun(run, input, r);
				run = step.run;
				shots += step.gun?.shots.length ?? 0;
				if (step.gun?.cue) out.push({ at: k, cue: step.gun.cue });
			}
			return { run, out, shots };
		}

		it('sounds the overheat once as the charge runs out, and locks the gun', () => {
			const r = rules();
			const got = cues(landedRun(r), pilot({ fire: () => true }), 8 * SECOND, r);
			expect(got.out[0]!.cue).toBe('overheat');
			expect(got.out.filter((c) => c.cue === 'overheat')).toHaveLength(1);
			expect(got.run.meters!.gunLocked).toBe(true);
		});

		it('fires nothing and says so once per press while locked, until the charge is full', () => {
			const r = rules();
			const landed = landedRun(r);
			const charge = METERS.gun.base * METERS.gun.roundsPerTick;
			const burst = cues(landed, pilot({ fire: () => true }), 7 * SECOND, r);
			expect(burst.shots).toBe(charge);
			// Pulse the trigger (down 2 steps, up 2) through the lock: each press is one dry cue.
			// The input is read more than once a step, so the pulse follows the step, not the call.
			const ticking: RunInput = { ...pilot({}), fire: () => tick.n % 4 < 2 };
			const pulse = cues(burst.run, ticking, SECOND, r);
			expect(pulse.shots).toBe(0);
			const dries = pulse.out.filter((c) => c.cue === 'dry');
			expect(dries.length).toBeGreaterThanOrEqual(10);
			expect(dries.length).toBeLessThanOrEqual(SECOND / 4 + 1);
			expect(pulse.run.meters!.gunLocked).toBe(true);
		});

		it('a held trigger on the lock sounds once, not every step', () => {
			const r = rules();
			const burst = cues(landedRun(r), pilot({ fire: () => true }), 7 * SECOND, r);
			const held = cues(
				{ ...burst.run, meters: { ...burst.run.meters!, gunHeld: false } },
				pilot({ fire: () => true }),
				SECOND / 2,
				r
			);
			expect(held.out.filter((c) => c.cue === 'dry')).toHaveLength(1);
		});

		it('stays locked part-way charged, and unlocks only at full', () => {
			const r = rules();
			const burst = cues(landedRun(r), pilot({ fire: () => true }), 7 * SECOND, r);
			// Rested to a few ticks: a round would be charged, yet the gun stays locked.
			const part = cues(burst.run, pilot({ fire: () => false }), 1.5 * SECOND, r).run;
			expect(part.meters!.gun.level).toBeGreaterThan(1);
			expect(part.meters!.gun.level).toBeLessThan(METERS.gun.base);
			expect(part.meters!.gunLocked).toBe(true);
			const trigger = cues(part, pilot({ fire: () => true }), 3, r);
			expect(trigger.shots).toBe(0);
			expect(trigger.out.map((c) => c.cue)).toEqual(['dry']);
			const full = cues(part, pilot({}), 5 * SECOND, r).run;
			expect(full.meters!.gun.level).toBe(METERS.gun.base);
			expect(full.meters!.gunLocked).toBe(false);
			expect(cues(full, pilot({ fire: () => true }), SECOND / 4, r).shots).toBeGreaterThan(0);
		});

		it('is as it was with ?overheat=old: no lock, no cue', () => {
			const old: MeterTuning = pickMeters('?overheat=old')!;
			expect(old.gun.locks).toBe(false);
			const r = rules(old);
			const got = cues(landedRun(r), pilot({ fire: () => true }), 12 * SECOND, r);
			expect(got.out).toEqual([]);
			expect(got.run.meters!.gunLocked ?? false).toBe(false);
		});

		it('stays quiet when the gun cannot fire anyway: mid-transform', () => {
			const r = rules();
			const burst = cues(landedRun(r), pilot({ fire: () => true }), 7 * SECOND, r);
			// Back to Fighter folding up: the gun is not ready, so a press is not told.
			const turned = cues(burst.run, pilot({ transform: [0], fire: () => true }), 20, r);
			expect(turned.out.filter((c) => c.cue === 'dry')).toHaveLength(0);
		});
	});

	it('fire one dumbfire a press with the bay holding it, and spend the bay (#445, #582)', () => {
		const r = rules();
		const run = createRun(r, 'deck');
		const loaded = { ...run, meters: { ...run.meters!, bay: 'dumbfire' as const } };
		let launched = 0;
		let load = '';
		let cur: Run = loaded;
		for (let k = 0; k < 10; k++) {
			const step = stepRun(cur, pilot({ missile: k === 0 ? [0] : [] }), r);
			cur = step.run;
			launched += step.missiles?.launched ?? 0;
			if (step.missiles?.salvo) load = step.missiles.load;
		}
		expect(launched).toBe(1);
		expect(load).toBe('dumbfire');
		// A dumbfire is the whole bay (#582): one shot empties it.
		expect(cur.meters!.missiles.level).toBe(0);
	});

	it('catch the player who fires a dumbfire into a wall too close (#445)', () => {
		const wall = box({ x: 0, y: 200, z: 60 }, { x: 80, y: 80, z: 2 });
		const r: RunRules = {
			...rules(),
			missiles: true,
			occluders: boxOccluders([street, wall]),
			shield: { ...defaultShieldTuning }
		};
		const run = createRun(r, 'deck');
		const loaded = { ...run, meters: { ...run.meters!, bay: 'dumbfire' as const } };
		let cur: Run = loaded;
		let hit = false;
		let blew = false;
		for (let k = 0; k < 40 && !blew; k++) {
			const step = stepRun(cur, pilot({ missile: k === 0 ? [0] : [] }), r);
			cur = step.run;
			blew = !!step.missiles?.bursts.some((b) => b.dumb);
			hit ||= blew && step.hit !== null;
		}
		expect(blew).toBe(true);
		expect(hit).toBe(true);
		expect(shieldFraction(cur.shield, cur.clock, r.shield!)).toBeLessThan(0.5);
	});

	it('leave the gun endless with the switch off', () => {
		const r = rules(null);
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		expect(play(landed, pilot({ fire: () => true }), 12 * SECOND, r).shots).toBe(240);
	});
});

describe('the supplies (#443)', () => {
	const near = (run: Run, kind: SupplyKind, dx = 2): Supply => ({
		id: 0,
		kind,
		x: run.craft.position.x + dx,
		// The street under the machine's soles, wherever it stands.
		y: run.craft.position.y - 10,
		z: run.craft.position.z,
		yaw: 0
	});
	const withSupplies = (place: () => Supply[], meters: MeterTuning | null = METERS): RunRules => ({
		...rules(meters),
		shield: { ...defaultShieldTuning },
		supplies: { place }
	});
	/** Landed in Guardian, standing, low on everything. */
	function landed(r: RunRules): Run {
		const run = play(createRun(r, 'deck'), pilot({ transform: [0] }), 6 * SECOND, r).run;
		const m = run.meters!;
		return {
			...run,
			meters: { ...m, missiles: { ...m.missiles, level: 0 } }
		};
	}
	const stand = (): RunInput => ({
		...pilot({}),
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
	});

	it('are laid out afresh for every run, and absent without the meters', () => {
		let calls = 0;
		const r = withSupplies(() => [{ id: calls++, kind: 'missiles', x: 0, y: 0, z: 0, yaw: 0 }]);
		expect(createRun(r, 'deck').supplies).toEqual([
			{ id: 0, kind: 'missiles', x: 0, y: 0, z: 0, yaw: 0 }
		]);
		expect(createRun(r, 'deck').supplies![0]!.id).toBe(1);
		expect(
			createRun(
				withSupplies(() => [], null),
				'deck'
			).supplies
		).toBeNull();
	});

	it('a missile crate puts salvos back in the bay', () => {
		const r = withSupplies(() => []);
		const run = landed(r);
		const step = stepRun({ ...run, supplies: [near(run, 'missiles')] }, stand(), r);
		expect(step.run.meters!.missiles.level).toBe(
			Math.min(METERS.missiles.base, SUPPLIES.fill.missiles)
		);
	});

	it('a dumbfire crate swaps the salvos out for a dumbfire, and a missile crate swaps back (#445)', () => {
		const r = withSupplies(() => []);
		const run = { ...landed(r), meters: baseMeters(METERS) };
		const dumb = stepRun({ ...run, supplies: [near(run, 'dumbfire')] }, stand(), r).run;
		expect(dumb.meters!.bay).toBe('dumbfire');
		expect(dumb.meters!.missiles.level).toBe(METERS.missiles.base);
		expect(dumb.supplies).toEqual([]);
		const back = stepRun({ ...dumb, supplies: [near(dumb, 'missiles')] }, stand(), r).run;
		expect(back.meters!.bay).toBe('salvo');
		expect(back.meters!.missiles.level).toBe(SUPPLIES.fill.missiles);
	});

	it('a Heavy Rocket crate is taken after protoculture only if the rocket was spent (#2711)', () => {
		const r = withSupplies(() => []);
		const max = METERS.missiles.base + 1;
		const after = (level: number) => {
			const bay = { ...baseMeters(METERS), bay: 'dumbfire' as const };
			const run = { ...landed(r), meters: { ...bay, missiles: { ...bay.missiles, level } } };
			// The disc went down with its tick spent (#2710), and is taken up again.
			const got = collectProtoculture(run, r, { ...FRESH_TICK, missiles: 0 });
			return stepRun({ ...got, supplies: [near(got, 'dumbfire')] }, stand(), r).run;
		};
		const spent = after(0);
		expect(spent.supplies).toEqual([]);
		expect(spent.meters!.missiles).toEqual({ level: max, max });
		// One taken with a rocket aboard would add nothing: it stays on the street.
		const loaded = after(METERS.missiles.base);
		expect(loaded.supplies).toHaveLength(1);
		expect(loaded.meters!.missiles).toEqual({ level: max, max });
	});

	it('leaves one lying while its bar is full', () => {
		const r = withSupplies(() => []);
		const run = { ...landed(r), meters: baseMeters(METERS) };
		const crate = near(run, 'missiles');
		const step = stepRun({ ...run, supplies: [crate] }, stand(), r);
		expect(step.supplied).toBeUndefined();
		expect(step.run.supplies).toEqual([crate]);
		// ...and says it is in reach, for its "full" word (#868).
		expect(step.full).toEqual([crate]);
	});

	it('reports no full supply when the one in reach is taken, or none is in reach (#868)', () => {
		const r = withSupplies(() => []);
		const run = landed(r);
		expect(stepRun({ ...run, supplies: [near(run, 'missiles')] }, stand(), r).full).toBeUndefined();
		const full = { ...run, meters: baseMeters(METERS) };
		expect(
			stepRun({ ...full, supplies: [near(full, 'missiles', 40)] }, stand(), r).full
		).toBeUndefined();
	});

	it('is out of reach a street away', () => {
		const r = withSupplies(() => []);
		const run = landed(r);
		const step = stepRun({ ...run, supplies: [near(run, 'missiles', 40)] }, stand(), r);
		expect(step.run.supplies).toHaveLength(1);
	});

	it('is taken by the machine on its legs in every walking form, every kind (#987)', () => {
		const r = withSupplies(() => []);
		const guardian = landed(r);
		let held = 0;
		const hold: RunInput = { ...stand(), battloid: () => held++ === 0 };
		const battloid = play(guardian, hold, 6 * SECOND, r).run;
		for (const [run, form] of [
			[guardian, 'guardian'],
			[battloid, 'battloid']
		] as const) {
			expect(run.mode!.form, form).toBe(form);
			const hurt = { ...run, shield: { ...createShield(), hitAt: run.clock, spent: 4 } };
			for (const kind of SUPPLY_KINDS) {
				const s = { ...near(hurt, kind), y: hurt.craft.position.y - 12 };
				const step = stepRun({ ...hurt, supplies: [s] }, stand(), r);
				expect(step.supplied, `${form} ${kind}`).toEqual([s]);
				expect(step.run.supplies, `${form} ${kind}`).toEqual([]);
			}
		}
	});

	it('is solid to the pilot on foot: walked into, every kind pushes them out, taken or left full (#987)', () => {
		const r = withSupplies(() => []);
		const run = landed(r);
		const hurt = { ...run, shield: { ...createShield(), hitAt: run.clock, spent: 4 } };
		const full = { ...run, meters: baseMeters(METERS) };
		for (const kind of SUPPLY_KINDS)
			for (const [base, taken] of [
				[hurt, true],
				[full, false]
			] as const) {
				// Full is a bar at its max: a dumbfire is always wanted (#445).
				if (!taken && kind === 'dumbfire') continue;
				const at = { x: base.craft.position.x + 40, y: 0, z: base.craft.position.z };
				const s: Supply = { id: 3, kind, ...at, yaw: 0.5 };
				// A step into it: the pilot stands in its middle.
				const foot = createPilot({ ...at, x: at.x + 0.2 }, 0);
				const before = createPilot({ ...at, x: at.x + 1.2 }, 0);
				const step = stepRun({ ...base, foot, footBefore: before, supplies: [s] }, stand(), r);
				const label = `${kind}, ${taken ? 'wanted' : 'full'}`;
				const p = step.run.foot!.position;
				const pilotBox = shapeOf('pilot', p, 0);
				expect(deepest(pilotBox, [supplyBox(s)])?.depth ?? 0, label).toBeLessThan(1e-6);
				expect(step.run.supplies, label).toEqual(taken ? [] : [s]);
			}
	});

	it('is never taken by the fighter flying over', () => {
		const r = withSupplies(() => []);
		const run = createRun(r, 'deck');
		const low = { ...run, meters: { ...run.meters!, missiles: { level: 0, max: 3 } } };
		const under = { ...near(low, 'missiles', 0), y: low.craft.position.y - 1 };
		const step = stepRun({ ...low, supplies: [under] }, pilot({}), r);
		expect(step.run.supplies).toHaveLength(1);
		// Nor is a full one reported to it (#868).
		const full = { ...run, meters: baseMeters(METERS) };
		expect(stepRun({ ...full, supplies: [under] }, pilot({}), r).full).toBeUndefined();
	});

	/*
	 * Who may take a supply (#1400), today's rule: the pilot on foot walking
	 * into it, or the machine with its legs fully down (Guardian or Battloid,
	 * hovering Guardian included, within SUPPLIES.machineOver of it). Never the
	 * fighter, nor one partway through the transform: it flies over, and the
	 * crate and its beam stay.
	 */
	const beamOn = (run: Run, s: Supply) =>
		lootNow(run, {}, NO_CITY).some((p) => p.id === `supply.${s.id}`);

	it('is never taken partway through the transform, either way: crate and beam stay (#1400)', () => {
		const r = withSupplies(() => []);
		const legs = landed(r);
		for (const [progress, form] of [
			[0.02, 'guardian'],
			[0.5, 'guardian'],
			[0.5, 'fighter'],
			[0.98, 'fighter']
		] as const) {
			const run = { ...legs, mode: { ...legs.mode!, form, progress, stand: 0 } };
			const s = { ...near(run, 'missiles', 0), y: run.craft.position.y - 2 };
			const step = stepRun({ ...run, supplies: [s] }, stand(), r);
			expect(step.supplied, `${form} ${progress}`).toBeUndefined();
			expect(step.run.supplies, `${form} ${progress}`).toEqual([s]);
			expect(beamOn(step.run, s), `${form} ${progress}`).toBe(true);
		}
	});

	it('taken from the legs, takes its beam on the same step (#1400)', () => {
		const r = withSupplies(() => []);
		const run = landed(r);
		const s = near(run, 'missiles');
		expect(beamOn({ ...run, supplies: [s] }, s)).toBe(true);
		const step = stepRun({ ...run, supplies: [s] }, stand(), r);
		expect(step.supplied).toEqual([s]);
		expect(beamOn(step.run, s)).toBe(false);
	});
});

describe('protoculture (#444)', () => {
	const shielded = (meters: MeterTuning | null = METERS): RunRules => ({
		...rules(meters),
		shield: { ...defaultShieldTuning }
	});

	it('adds a tick to every bar, the new tick filled, the rest as they were', () => {
		const r = shielded();
		const start = createRun(r, 'deck');
		const m = start.meters!;
		const low = {
			...start,
			meters: { ...m, missiles: { ...m.missiles, level: 1 } },
			shield: { ...createShield(), hitAt: 0, spent: 2 }
		};
		const got = collectProtoculture(low, r);
		expect(got.meters!.missiles).toEqual({
			level: 2,
			max: METERS.missiles.base + PROTOCULTURE_TICKS
		});
		expect(got.meters!.gun).toEqual({
			level: METERS.gun.base + PROTOCULTURE_TICKS,
			max: METERS.gun.base + PROTOCULTURE_TICKS
		});
		expect(shieldCapacity(got.shield, r.shield!)).toBe(
			defaultShieldTuning.capacity + PROTOCULTURE_TICKS
		);
		expect(shieldFraction(got.shield, 0, r.shield!)).toBeCloseTo(
			1 - 2 / (defaultShieldTuning.capacity + PROTOCULTURE_TICKS),
			9
		);
	});

	it('keeps its ticks as the run goes on, and a new run starts at the base bars', () => {
		const r = shielded();
		let run = createRun(r, 'deck');
		for (let i = 0; i < 3; i++) run = collectProtoculture(run, r);
		const flown = play(run, pilot({}), 2 * SECOND, r).run;
		expect(flown.meters!.missiles.max).toBe(METERS.missiles.base + 3);
		expect(shieldCapacity(flown.shield, r.shield!)).toBe(defaultShieldTuning.capacity + 3);
		const retry = createRun(r, 'deck');
		expect(retry.meters).toEqual(baseMeters(METERS));
		expect(shieldCapacity(retry.shield, r.shield!)).toBe(defaultShieldTuning.capacity);
	});

	it('does nothing with the meters off', () => {
		const r = shielded(null);
		const run = createRun(r, 'deck');
		expect(collectProtoculture(run, r)).toBe(run);
	});
});
