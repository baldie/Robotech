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
import { METERS } from '../meters/meters';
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
	store: shop(1, { x: 20, y: 0, z: boulevard - 30 }),
	stereo: shop(2, { x: 60, y: 0, z: boulevard - 30 })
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

	it('holds one item at most: with the kit in hand, the tape stays on its shelf', () => {
		let run = kitHeld();
		expect(heldBy(run, r)).toEqual({ kind: 'kit', heldMs: 0, rack: 3 });
		run = at(run, sites.store.at);
		expect(tapeNow(run, r)).toBeNull();
		expect(handNow(run, r)).toBe('full');
		run = step(run, { press: true }).run;
		expect(run.cassette!.phase).toBe('shelf');
		expect(run.repair!.toolkit).toBe(true);
	});

	it('…and with the tape in hand, no kit from the rack', () => {
		let run = step(standing(sites.store.at), { press: true }).run;
		expect(run.cassette!.phase).toBe('carried');
		run = at(run, racks[0]!.at);
		expect(repairNow(run, r)).toBeNull();
		expect(handNow(run, r)).toBe('full');
		run = step(run, { press: true }).run;
		expect(run.repair!.toolkit).toBe(false);
		expect(heldBy(run, r)).toEqual({ kind: 'tape' });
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

	it('picks a dropped item up again into an empty hand; with the hand full, refuses', () => {
		// The tape put down at the store, then the kit taken from the rack.
		let run = step(standing(sites.store.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		expect(run.cassette!.phase).toBe('dropped');
		const tapeAt = run.hand!.dropped[0]!.at;
		run = step(at(run, racks[0]!.at), { press: true }).run;
		expect(run.repair!.toolkit).toBe(true);
		// Back at the tape with the kit: refused, the prompt says drop first.
		run = at(run, tapeAt);
		expect(handNow(run, r)).toBe('full');
		run = step(run, { press: true }).run;
		expect(run.cassette!.phase).toBe('dropped');
		expect(run.hand!.dropped).toHaveLength(1);
		// Drop the kit, then the press picks the nearer item up: the tape lies at the feet.
		run = step(run, { drop: true }).run;
		expect(run.hand!.dropped).toHaveLength(2);
		run = at(run, tapeAt);
		expect(handNow(run, r)).toBe('pick');
		const s = step(run, { press: true });
		expect(s.hand).toEqual({ picked: 'tape' });
		expect(s.cassette?.taken).toBe(true);
		expect(s.run.cassette!.phase).toBe('carried');
		expect(s.run.hand!.dropped.map((d) => d.item.kind)).toEqual(['kit']);
	});

	it('puts the tape’s tick of protoculture down with it, and picks it up again (#444)', () => {
		const base = standing(sites.store.at);
		const taken = step(base, { press: true }).run;
		const dropped = step(taken, { drop: true }).run;
		const again = step(dropped, { press: true }).run;
		expect(taken.meters!.fuel.max).toBeGreaterThan(base.meters!.fuel.max);
		expect(dropped.meters!.fuel.max).toBe(base.meters!.fuel.max);
		expect(again.meters!.fuel.max).toBe(taken.meters!.fuel.max);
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

	it('Get in still wins over a full hand beside the Veritech', () => {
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
		expect(handNow(run, r)).toBe('full');
		const s = step(run, { press: true });
		expect(s.foot?.boarded).toBe(true);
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
		let run = step(standing(sites.store.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		run = buildingFell(run, r, sites.stereo.building);
		expect(run.cassette!.phase).toBe('silent');
		expect(run.hand!.dropped).toEqual([]);
	});

	it('`?hand=off`: no drop, and the kit and the tape held at once as before', () => {
		let run = step(standing(sites.store.at, off), { press: true }, off).run;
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
		const stereo = r.cassette!.sites.stereo.at;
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

	it('a kit whose depot has fallen stays where it was dropped, for good', () => {
		let run = step(kitHeld(), { drop: true }).run;
		run = buildingFell(run, r, rack.building);
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }).run;
		expect(run.hand!.dropped.map((d) => d.item.kind)).toEqual(['kit']);
	});

	it('the tape lying dropped goes back to its shelf after 90 s (#924)', () => {
		let run = step(standing(sites.store.at), { press: true }).run;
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
		let run = step(standing(sites.store.at), { press: true }).run;
		run = step(run, { drop: true }).run;
		run = buildingFell(run, r, sites.store.building);
		run = step({ ...run, clock: run.clock + HAND.homeMs * 3 }).run;
		expect(run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
		expect(run.cassette!.phase).toBe('dropped');
	});
});
