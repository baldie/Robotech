import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning, shieldFraction } from '../collision/shield';
import { box } from '../collision/proxy';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { boulevardZ, leadRoute } from '../guide/route';
import { loadBay, METERS, salvoLoaded, spendSalvo } from '../meters/meters';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	buildingFell,
	createRun,
	handNow,
	heldBy,
	raiseSpare,
	racksOut,
	repairNow,
	stepRun,
	tapeNow,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import type { Vec3 } from '../math';
import { CASSETTE } from '../cassette/cassette';
import type { CassetteSites, Shop } from '../cassette/sites';
import { REPAIR, type Rack } from '../depot/repair';
import { repairPose, repairPoseKind } from '../depot/pose';
import { createHangar, SPARE } from '../spare/spare';
import { HAND } from './hand';
import { BEACON, type BeaconSite } from '../beacon/beacon';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

const shop = (building: number, at: Vec3): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2.6],
		b: [at.x + 1, at.z + 2.6],
		out: [0, 1],
		y0: 0,
		y1: 2.4,
		shop: true,
		street: true
	},
	at,
	out: { x: 0, z: 1 },
	sign: 'RADIO',
	top: 0.758,
	yaw: 0
});
// Fakes: the tape's shop, the stereo's, and a depot's rack, each a short walk apart.
const sites: CassetteSites = {
	stores: [shop(1, { x: 20, y: 0, z: boulevard - 30 })],
	stereos: [shop(2, { x: 60, y: 0, z: boulevard - 30 })]
};
const racks: Rack[] = [{ building: 3, at: { x: 40, y: 0, z: boulevard - 20 } }];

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
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH,
	meters: METERS,
	cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, leadMs: 0 } },
	repair: { racks, tuning: REPAIR },
	hand: { tuning: HAND }
};
/** `?hand=off`: as before #918. */
const off: RunRules = { ...r, hand: null };

/** Parked on the boulevard with `hits` on the hull, the pilot out at `at`. */
function standing(at: Vec3, rules = r, hits = 2): Run {
	const run = createRun(rules, 'chase', 150);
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
		lead: null,
		death: { hits, hitAt: 0, mia: null }
	} as Run;
}

/** One step: the context press if `press`, the drop if `drop`, the button held if `held`. */
function step(run: Run, { press = false, drop = false, held = false } = {}, rules = r): RunStep {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => press,
		exitHeld: () => held,
		drop: () => drop,
		foot: () => onFootCode.STAND_STILL
	};
	return stepRun(run, input, rules);
}

const at = (run: Run, p: Vec3) => ({ ...run, foot: onFootCode.createPilot(p, 0) });
const kitHeld = () => step(standing(racks[0]!.at), { press: true }).run;

describe("the pilot's hand in a run (#918)", () => {
	it('starts empty every run, and not at all with `?hand=off`', () => {
		expect(createRun(r, 'chase', 150).hand).toEqual({ dropped: [], next: 0 });
		expect(createRun(off, 'chase', 150).hand).toBeUndefined();
	});

	it('holds one item at most: with the kit in hand, taking the tape swaps (#1254)', () => {
		let run = kitHeld();
		expect(heldBy(run, r)).toEqual({ kind: 'kit', heldMs: 0, rack: 3 });
		run = at(run, sites.stores[0]!.at);
		expect(tapeNow(run, r)).toBe('take');
		expect(handNow(run, r)).toBeNull();
		const manual = step(run, { drop: true }).run.hand!.dropped;
		const s = step(run, { press: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		expect(s.cassette?.taken).toBe(true);
		expect(s.run.cassette!.phase).toBe('carried');
		expect(heldBy(s.run, r)).toEqual({ kind: 'tape' });
		// The kit lies where the drop would have put it, and its rack stays empty (#925).
		expect(s.run.hand!.dropped).toEqual(manual);
		expect(s.run.hand!.dropped[0]!.item).toEqual({ kind: 'kit', heldMs: 0, rack: 3 });
		expect(racksOut(s.run)).toEqual([3]);
	});

	it('…and with the tape in hand, taking a kit from the rack swaps too', () => {
		const base = standing(sites.stores[0]!.at);
		let run = step(base, { press: true }).run;
		expect(run.cassette!.phase).toBe('carried');
		run = at(run, racks[0]!.at);
		expect(repairNow(run, r)).toBe('kit');
		const s = step(run, { press: true });
		expect(s.repair?.taken).toBe(true);
		expect(heldBy(s.run, r)).toEqual({ kind: 'kit', heldMs: 0, rack: 3 });
		expect(s.run.cassette!.phase).toBe('dropped');
		expect(s.run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
		// The tape's tick of protoculture went down with it (#444).
		expect(s.run.meters!.gun.max).toBe(base.meters!.gun.max);
	});

	it('drops the held item at the pilot’s feet, settled on the street, as a pickup in the run', () => {
		const run = kitHeld();
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		expect(s.run.repair!.toolkit).toBe(false);
		expect(heldBy(s.run, r)).toBeNull();
		const [lying] = s.run.hand!.dropped;
		expect(lying!.item.kind).toBe('kit');
		// On the street's top (y 0), within a pace of the pilot's soles.
		expect(lying!.at.y).toBe(0);
		const feet = s.run.foot!.position;
		expect(Math.hypot(lying!.at.x - feet.x, lying!.at.z - feet.z)).toBeLessThanOrEqual(
			HAND.ahead + 1e-6
		);
		// Nothing to drop with an empty hand.
		expect(step(s.run, { drop: true }).hand).toBeUndefined();
	});

	it('picks a dropped item up again; with the hand full, one press swaps (#1254)', () => {
		// The tape put down at the store, then the kit taken from the rack.
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		expect(run.cassette!.phase).toBe('dropped');
		const tapeAt = run.hand!.dropped[0]!.at;
		run = step(at(run, racks[0]!.at), { press: true }).run;
		expect(run.repair!.toolkit).toBe(true);
		// Back at the tape with the kit: the press puts the kit down and takes the tape.
		run = at(run, tapeAt);
		expect(handNow(run, r)).toBe('pick');
		const manual = step(run, { drop: true }).run.hand!.dropped.at(-1)!;
		const s = step(run, { press: true });
		expect(s.hand).toEqual({ dropped: 'kit', picked: 'tape' });
		expect(s.cassette?.taken).toBe(true);
		expect(s.run.cassette!.phase).toBe('carried');
		expect(s.run.repair!.toolkit).toBe(false);
		// The kit where a manual drop would put it: a pickup in the run, the tape gone from the ground.
		expect(s.run.hand!.dropped).toEqual([manual]);
		// The next press swaps back: the kit is at the feet now.
		const back = step(s.run, { press: true });
		expect(back.hand).toEqual({ dropped: 'tape', picked: 'kit' });
		expect(back.run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
	});

	it('swaps a held kit for a dropped one, each keeping its own repair progress (#1254)', () => {
		let run = kitHeld();
		run = { ...run, repair: { ...run.repair!, heldMs: 700 } };
		const other = {
			id: 9,
			item: { kind: 'kit' as const, heldMs: 1800, rack: 4 },
			at: { ...run.foot!.position, x: run.foot!.position.x + 1 },
			yaw: 0,
			downAt: 0
		};
		run = { ...run, hand: { dropped: [other], next: 10 } };
		const s = step(run, { press: true });
		expect(s.hand).toEqual({ dropped: 'kit', picked: 'kit' });
		expect(s.run.repair).toMatchObject({ toolkit: true, heldMs: 1800, rack: 4 });
		expect(s.run.hand!.dropped).toHaveLength(1);
		expect(s.run.hand!.dropped[0]).toMatchObject({
			id: 10,
			item: { kind: 'kit', heldMs: 700, rack: 3 }
		});
	});

	it('puts the tape’s tick of protoculture down with it, and picks it up again (#444)', () => {
		const base = standing(sites.stores[0]!.at);
		const taken = step(base, { press: true }).run;
		const dropped = step(taken, { drop: true }).run;
		const again = step(dropped, { press: true }).run;
		expect(taken.meters!.gun.max).toBeGreaterThan(base.meters!.gun.max);
		expect(dropped.meters!.gun.max).toBe(base.meters!.gun.max);
		expect(again.meters!.gun.max).toBe(taken.meters!.gun.max);
	});

	// #2710: the tick comes back holding what it held when it went down, never a fresh one.
	describe('putting the tape down and taking it again refills nothing (#2710)', () => {
		const hitsLeft = (run: Run) =>
			shieldFraction(run.shield, run.clock, defaultShieldTuning) *
			(run.shield.capacity ?? defaultShieldTuning.capacity);
		/** The disc in hand, `salvos` left, the gun at `gun`, and `spent` hits drained off the shield just now. */
		const carrying = (salvos: number, gun: number, spent: number): Run => {
			const run = step(standing(sites.stores[0]!.at), { press: true }).run;
			expect(run.cassette!.phase).toBe('carried');
			return {
				...run,
				meters: {
					...run.meters!,
					missiles: { ...run.meters!.missiles, level: salvos },
					gun: { ...run.meters!.gun, level: gun },
					gunIdleMs: 0
				},
				shield: { ...run.shield, spent, hitAt: run.clock, calmAt: run.clock }
			};
		};

		it('an empty missile bay stays empty, however often', () => {
			let run = carrying(0, 0, 0);
			const max = run.meters!.missiles.max;
			const levels: number[] = [];
			for (let k = 0; k < 4; k++) {
				run = step(run, { drop: true }).run;
				run = step(run, { press: true }).run;
				expect(run.cassette!.phase).toBe('carried');
				expect(run.meters!.missiles.max).toBe(max);
				levels.push(run.meters!.missiles.level);
			}
			expect(levels).toEqual([0, 0, 0, 0]);
		});

		it('a drained gun pod and shield gain nothing either', () => {
			const run = carrying(0, 0, defaultShieldTuning.capacity + 1);
			expect(hitsLeft(run)).toBe(0);
			const again = step(step(run, { drop: true }).run, { press: true }).run;
			expect(again.cassette!.phase).toBe('carried');
			expect(again.meters!.gun.level).toBe(0);
			expect(hitsLeft(again)).toBeCloseTo(0, 9);
		});

		it('full or part-spent bars come back exactly as they went down', () => {
			for (const [salvos, gun, spent] of [
				[4, 11, 0],
				[3, 10.25, 2],
				[1, 4, 5.5]
			] as const) {
				const run = carrying(salvos, gun, spent);
				const again = step(step(run, { drop: true }).run, { press: true }).run;
				expect(again.meters!.missiles).toEqual(run.meters!.missiles);
				expect(again.meters!.gun.level).toBeCloseTo(gun, 9);
				expect(again.meters!.gun.max).toBe(run.meters!.gun.max);
				expect(hitsLeft(again)).toBeCloseTo(hitsLeft(run), 9);
			}
		});

		it('nor does letting it go home to its shelf (#924) and taking it from there', () => {
			let run = step(carrying(0, 11, 0), { drop: true }).run;
			run = step({ ...run, clock: run.clock + HAND.homeMs }).run;
			expect(run.cassette!.phase).toBe('shelf');
			run = step(run, { press: true }).run;
			expect(run.cassette!.phase).toBe('carried');
			expect(run.meters!.missiles).toEqual({ level: 0, max: METERS.missiles.base + 1 });
		});
	});

	// #2711: the Heavy Rocket is the whole bay (#582), so the disc's tick is never a rocket of its own.
	describe('the disc with the Heavy Rocket in the bay (#2711)', () => {
		const max = METERS.missiles.base;
		/** At the record store with the Heavy Rocket's bay at `level`. */
		const rocket = (level: number): Run => {
			const run = standing(sites.stores[0]!.at);
			return { ...run, meters: { ...run.meters!, bay: 'dumbfire', missiles: { level, max } } };
		};
		const fired = (run: Run): Run => ({ ...run, meters: spendSalvo(run.meters!) });

		it('gives a spent bay a longer bar and no rocket', () => {
			const { run } = step(rocket(0), { press: true });
			expect(run.cassette!.phase).toBe('carried');
			expect(salvoLoaded(run.meters!)).toBe(false);
			expect(run.meters!.missiles).toEqual({ level: 0, max: max + 1 });
		});

		it('keeps a loaded bay full, down and up again', () => {
			let { run } = step(rocket(max), { press: true });
			expect(run.meters!.missiles).toEqual({ level: max + 1, max: max + 1 });
			run = step(run, { drop: true }).run;
			run = step(run, { press: true }).run;
			expect(run.meters!.missiles).toEqual({ level: max + 1, max: max + 1 });
		});

		it('gives no rocket when it was fired with the disc lying in the street', () => {
			let { run } = step(rocket(max), { press: true });
			run = fired(step(run, { drop: true }).run);
			run = step(run, { press: true }).run;
			expect(run.cassette!.phase).toBe('carried');
			expect(run.meters!.missiles).toEqual({ level: 0, max: max + 1 });
		});

		it('fills the bar when a rocket was loaded with the disc lying in the street', () => {
			let { run } = step(rocket(0), { press: true });
			run = step(run, { drop: true }).run;
			run = { ...run, meters: loadBay(run.meters!, 'dumbfire', 1) };
			run = step(run, { press: true }).run;
			expect(run.meters!.missiles).toEqual({ level: max + 1, max: max + 1 });
		});
	});

	// Absent, the shield's capacity is the tuning's (#444).
	const cap = (run: Run) => run.shield.capacity ?? defaultShieldTuning.capacity;
	it('gives the carried tape’s tick back when the stereo’s building falls (#1565)', () => {
		const base = standing(sites.stores[0]!.at);
		const taken = step(base, { press: true }).run;
		expect(taken.cassette!.phase).toBe('carried');
		expect(taken.meters!.gun.max).toBeGreaterThan(base.meters!.gun.max);
		const fallen = buildingFell(taken, r, sites.stereos[0]!.building);
		expect(fallen.cassette!.phase).toBe('silent');
		const after = step(fallen).run;
		expect(after.meters!.gun.max).toBe(base.meters!.gun.max);
		expect(after.meters!.missiles.max).toBe(base.meters!.missiles.max);
		expect(cap(after)).toBe(cap(base));
		// Once only: a second fall, or a drop press, takes nothing more.
		const again = step(buildingFell(after, r, sites.stereos[0]!.building), { drop: true }).run;
		expect(again.meters!.gun.max).toBe(base.meters!.gun.max);
		expect(cap(again)).toBe(cap(base));
	});

	it('gives no tick back when the stereo falls on a tape already dropped or played (#1565)', () => {
		const base = standing(sites.stores[0]!.at);
		const dropped = step(step(base, { press: true }).run, { drop: true }).run;
		const fallen = buildingFell(dropped, r, sites.stereos[0]!.building);
		expect(fallen.meters!.gun.max).toBe(base.meters!.gun.max);
		const shelf = buildingFell(base, r, sites.stereos[0]!.building);
		expect(shelf.meters!.gun.max).toBe(base.meters!.gun.max);
	});

	it('keeps a dropped kit’s repair progress, and carries on from there', () => {
		let run = kitHeld();
		const beside = { ...run.craft.position, x: run.craft.position.x + 3, y: 0 };
		run = at(run, beside);
		for (let k = 0; k < 60; k++) run = step(run, { held: true }).run;
		const progress = run.repair!.heldMs;
		expect(progress).toBeGreaterThan(900);
		run = step(run, { drop: true }).run;
		expect(run.repair!.heldMs).toBe(0);
		expect(run.hand!.dropped[0]!.item).toEqual({ kind: 'kit', heldMs: progress, rack: 3 });
		run = step(run, { press: true }).run;
		expect(run.repair).toMatchObject({ toolkit: true, heldMs: progress });
	});

	it('beside the Veritech, the swap wins over Get in, as Pick up does with an empty hand', () => {
		let run = kitHeld();
		run = step(run, { drop: true }).run;
		const lying = run.hand!.dropped[0]!;
		// Another kit, then back to the machine with the first one lying beside it.
		run = step(at(run, racks[0]!.at), { press: true }).run;
		const beside = { ...run.craft.position, x: run.craft.position.x + 3, y: 0 };
		run = {
			...at(run, beside),
			hand: { ...run.hand!, dropped: [{ ...lying, at: beside }] },
			death: { ...run.death, hits: 0 }
		};
		expect(handNow(run, r)).toBe('pick');
		const s = step(run, { press: true });
		expect(s.foot?.boarded).toBeUndefined();
		expect(s.hand).toEqual({ dropped: 'kit', picked: 'kit' });
	});

	it('keeps what the pilot holds when the Veritech is lost: the item is theirs (David)', () => {
		const spare = { tuning: SPARE, bays: [], seed: 1 };
		const rules: RunRules = { ...r, spare };
		let run = kitHeld();
		run = { ...run, hangar: createHangar(SPARE), repair: { ...run.repair!, heldMs: 1500 } };
		const up = raiseSpare(run, { x: 500, y: 0, z: 0 }, run.clock, run.craft.position, rules);
		expect(up.hangar!.spares).toBe(0);
		expect(up.repair).toMatchObject({ toolkit: true, heldMs: 1500 });
		// `?hand=off`: as #446 had it, the spare comes up with no toolkit.
		const old = raiseSpare(run, { x: 500, y: 0, z: 0 }, run.clock, run.craft.position, {
			...off,
			spare
		});
		expect(old.repair).toMatchObject({ toolkit: false, heldMs: 0 });
	});

	it('keeps the held item through boarding: it is in the pilot’s hand in the machine too', () => {
		let run = kitHeld();
		const beside = { ...run.craft.position, x: run.craft.position.x + 3, y: 0 };
		run = { ...at(run, beside), death: { ...run.death, hits: 0 } };
		const s = step(run, { press: true });
		expect(s.foot?.boarded).toBe(true);
		expect(heldBy(s.run, r)).toEqual({ kind: 'kit', heldMs: 0, rack: 3 });
	});

	it('loses a dropped tape with the stereo’s building: nothing left to play it on (#531)', () => {
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		run = buildingFell(run, r, sites.stereos[0]!.building);
		expect(run.cassette!.phase).toBe('silent');
		expect(run.hand!.dropped).toEqual([]);
	});

	it('`?hand=off`: no drop, and the kit and the tape held at once as before', () => {
		let run = step(standing(sites.stores[0]!.at, off), { press: true }, off).run;
		run = step(at(run, racks[0]!.at), { press: true }, off).run;
		expect(run.cassette!.phase).toBe('carried');
		expect(run.repair!.toolkit).toBe(true);
		const s = step(run, { drop: true }, off);
		expect(s.hand).toBeUndefined();
		expect(s.run.repair!.toolkit).toBe(true);
		expect(handNow(s.run, off)).toBeNull();
	});

	it('`?repairpose=tape` (capture only): the pose with the tape in hand instead of the kit', () => {
		expect(repairPoseKind('?at=chase&repairpose=tape')).toBe('tape');
		expect(repairPoseKind('?at=chase&repairpose=1')).toBe('craft');
		expect(repairPoseKind('?at=chase')).toBeNull();
		const posed = repairPose(createRun(r, 'chase', 150), r, 'tape')!;
		expect(heldBy(posed, r)).toEqual({ kind: 'tape' });
		expect(posed.repair!.toolkit).toBe(false);
		// And it drops, as any held item does.
		const s = step(posed, { drop: true });
		expect(s.hand).toEqual({ dropped: 'tape' });
		expect(s.run.cassette!.phase).toBe('dropped');
	});

	it('`?repairpose=stereo` (#993, test only): the tape in hand a step from the boombox, one press plays it', () => {
		expect(repairPoseKind('?at=chase&repairpose=stereo')).toBe('stereo');
		const posed = repairPose(createRun(r, 'chase', 150), r, 'stereo')!;
		expect(heldBy(posed, r)).toEqual({ kind: 'tape' });
		expect(tapeNow(posed, r)).toBe('play');
		const stereo = r.cassette!.sites.stereos[0]!.at;
		expect(
			Math.hypot(posed.foot!.position.x - stereo.x, posed.foot!.position.z - stereo.z)
		).toBeCloseTo(1.2);
	});
});

describe('a rack holds one kit at a time (#925)', () => {
	const rack = racks[0]!;
	/** Beside the Veritech, the button held until the kit is spent on the hull. */
	const repaired = (run: Run): Run => {
		run = at(run, { ...run.craft.position, x: run.craft.position.x + 3, y: 0 });
		for (let k = 0; k < 2000 && run.repair!.toolkit; k++) run = step(run, { held: true }).run;
		return run;
	};

	it('empties the rack its kit came from while the kit is in hand', () => {
		const run = kitHeld();
		expect(run.repair!.rack).toBe(rack.building);
		expect(racksOut(run)).toEqual([rack.building]);
	});

	it('with its kit lying dropped, the rack offers nothing and the press takes nothing', () => {
		let run = step(kitHeld(), { drop: true }).run;
		expect(run.hand!.dropped[0]!.item).toMatchObject({ kind: 'kit', rack: rack.building });
		expect(racksOut(run)).toEqual([rack.building]);
		// Step off the dropped kit, still at the rack: no second kit.
		run = at(run, { ...rack.at, x: rack.at.x - 2.3 });
		expect(handNow(run, r)).toBeNull(); // out of the dropped kit's reach, in the rack's
		expect(repairNow(run, r)).toBeNull();
		const s = step(run, { press: true });
		expect(s.run.repair!.toolkit).toBe(false);
		expect(s.repair?.taken).toBeUndefined();
	});

	it('picking the dropped kit up keeps its rack empty, until the kit is spent on a repair', () => {
		let run = step(kitHeld(), { drop: true }).run;
		run = step(run, { press: true }).run;
		expect(run.repair).toMatchObject({ toolkit: true, rack: rack.building });
		run = repaired(run);
		expect(run.death.hits).toBe(0);
		expect(racksOut(run)).toEqual([]);
		expect(repairNow(at(run, rack.at), r)).toBe('kit');
	});

	it('after a repair, the rack offers a kit again', () => {
		const run = repaired(kitHeld());
		expect(run.repair).toMatchObject({ toolkit: false, rack: null });
		expect(repairNow(at(run, rack.at), r)).toBe('kit');
	});

	it('a dropped kit goes home after 90 s, and the rack offers it again', () => {
		let run = step(kitHeld(), { drop: true }).run;
		const downAt = run.hand!.dropped[0]!.downAt!;
		run = at(run, { ...rack.at, x: rack.at.x + 30 });
		// Not yet: a step short of the time.
		run = step({ ...run, clock: downAt + HAND.homeMs - 40 }).run;
		expect(run.hand!.dropped).toHaveLength(1);
		run = step({ ...run, clock: downAt + HAND.homeMs }).run;
		expect(run.hand!.dropped).toHaveLength(0);
		expect(racksOut(run)).toEqual([]);
		expect(repairNow(at(run, rack.at), r)).toBe('kit');
	});

	it('a dropped kit goes home fresh: its repair progress is lost', () => {
		const held = kitHeld();
		let run = step({ ...held, repair: { ...held.repair!, heldMs: 1200 } }, { drop: true }).run;
		run = at(run, { ...rack.at, x: rack.at.x + 30 });
		run = step({ ...run, clock: run.clock + HAND.homeMs }).run;
		run = step(at(run, rack.at), { press: true }).run;
		expect(run.repair).toMatchObject({ toolkit: true, heldMs: 0 });
	});

	it('the tape lying dropped goes back to its shelf after 90 s (#924)', () => {
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		expect(run.cassette!.phase).toBe('dropped');
		const downAt = run.hand!.dropped[0]!.downAt!;
		run = step({ ...run, clock: downAt + HAND.homeMs - 40 }).run;
		expect(run.cassette!.phase).toBe('dropped');
		run = step({ ...run, clock: downAt + HAND.homeMs }).run;
		expect(run.hand!.dropped).toEqual([]);
		expect(run.cassette!.phase).toBe('shelf');
	});

	it('with the record store fallen, a dropped tape stays where it lies, for good', () => {
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		run = buildingFell(run, r, sites.stores[0]!.building);
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }).run;
		expect(run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
		expect(run.cassette!.phase).toBe('dropped');
	});

	// #1691: the store falls while the disc is carried, then it is put down.
	it('a tape carried while its record store falls, then dropped, stays where it lies', () => {
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		expect(run.cassette!.phase).toBe('carried');
		run = buildingFell(run, r, sites.stores[0]!.building);
		run = step(at(run, { ...sites.stores[0]!.at, x: sites.stores[0]!.at.x + 30 }), {
			drop: true
		}).run;
		expect(run.cassette!.phase).toBe('dropped');
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }).run;
		expect(run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
		expect(run.cassette!.phase).toBe('dropped');
		expect(run.cassette!.stores[0]!.disc).toBe(false);
	});

	it('a tape lying out when its store falls stays put after another item is dropped', () => {
		let run = step(standing(sites.stores[0]!.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		run = buildingFell(run, r, sites.stores[0]!.building);
		run = step(at(run, rack.at), { press: true }).run;
		expect(run.repair!.toolkit).toBe(true);
		run = step(at(run, { ...rack.at, x: rack.at.x + 30 }), { drop: true }).run;
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }).run;
		expect(run.hand!.dropped.map((d) => d.item.kind)).toContain('tape');
		expect(run.cassette!.phase).toBe('dropped');
	});

	it('a beacon carried while its shelf falls, then dropped, never goes back to its shelf (#1691)', () => {
		const site: BeaconSite = { building: 4, at: { x: 80, y: 0, z: boulevard - 30 }, yaw: 0 };
		const rules: RunRules = {
			...r,
			beacon: { site, roofs: [], post: () => null, tuning: BEACON }
		};
		let run = step(standing(site.at, rules), { press: true }, rules).run;
		expect(run.beacon!.phase).toBe('carried');
		run = buildingFell(run, rules, site.building);
		run = step(at(run, { ...site.at, x: site.at.x + 30 }), { drop: true }, rules).run;
		expect(run.beacon!.phase).toBe('dropped');
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }, {}, rules).run;
		expect(run.beacon!.phase).not.toBe('shelf');
		expect(run.hand!.dropped.map((d) => d.item.kind)).toEqual(['beacon']);
	});
});
