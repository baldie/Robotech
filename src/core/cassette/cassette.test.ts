import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { gap } from '../city/placement';
import { macrossCity } from '../city/levels';
import type { Lead } from '../guide/lead';
import { lookRotation } from '../mission/sequencer';
import { STEP_MS } from '../loop';
import { FILM_CLIPS } from '../audio/film';
import { rotateVector, type Vec3 } from '../math';
import {
	boomboxesMarked,
	pickBoomboxRadar,
	beatEnds,
	beatOver,
	CASSETTE,
	cassetteEnabled,
	cassetteTuning,
	cassetteOffer,
	songOn,
	createCassette,
	playDisc,
	takeDisc,
	cutsceneOn,
	hearsSong,
	freeSpot,
	holdPoint,
	shotEye,
	standAt,
	spellbound,
	stepHeld,
	stereoBlown,
	transfix,
	wake,
	wreckBuilding,
	raptureCountdown,
	raptureMs,
	caughtBefore,
	songDone,
	songEnded,
	stereoStands
} from './cassette';
import { cassetteSites, OWN_DESK_TOP, type CassetteSites, type Shop } from './sites';
import { CRAFTS } from '../craft';
import { multiply } from '../math';
import { checkHoldSpots, checkSites } from './sites.checks';

const shop = (building: number, at: Vec3, out = { x: 0, z: 1 }): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2],
		b: [at.x + 1, at.z + 2],
		out: [out.x, out.z],
		y0: at.y,
		y1: at.y + 2.4,
		shop: true,
		street: true
	},
	at,
	out,
	sign: 'RECORDS',
	top: OWN_DESK_TOP,
	yaw: Math.atan2(out.x, out.z)
});
const sites: CassetteSites = {
	stores: [shop(3, { x: -400, y: 0, z: 0 })],
	stereos: [shop(9, { x: 300, y: 0, z: 0 })]
};
const foe = (at: Vec3, facing: Vec3 = { x: 1, y: 0, z: 0 }, over: Partial<Lead> = {}): Lead => ({
	travelled: 0,
	position: at,
	before: at,
	orientation: lookRotation(facing),
	moving: true,
	health: createHealth('grunt'),
	...over
});
/** Held as long as a test's walk takes (#1969's rapture would wake it first). */
const longHeld = (lead: Lead): Lead => ({ ...lead, transfix: { ...lead.transfix!, forMs: 1e9 } });
const run = (lead: Lead, ms: number) => {
	for (let t = 0; t < ms; t += STEP_MS) lead = stepHeld(lead, sites.stereos[0]!.at, STEP_MS);
	return lead;
};

describe("Minmei's cassette (#450)", () => {
	it('is on by default (#623); ?cassette=off is the kill switch', () => {
		expect(cassetteEnabled('')).toBe(true);
		expect(cassetteEnabled('?cassette=on')).toBe(true);
		expect(cassetteEnabled('?cassette=off')).toBe(false);
		expect(cassetteEnabled('?cassette= OFF ')).toBe(false);
		expect(cassetteEnabled('?cassette=0')).toBe(false);
		expect(cassetteEnabled('?cassette=false')).toBe(false);
	});

	it('puts the record store and the stereo in two shops far apart, the same every time (#439)', () => {
		for (const seed of [1, 7, 23]) {
			const layout = macrossCity(seed);
			const s = cassetteSites(layout)!;
			expect(s).not.toBeNull();
			expect(s.stores[0]!.building).not.toBe(s.stereos[0]!.building);
			expect(s.stores[0]!.door.shop && s.stereos[0]!.door.shop).toBe(true);
			const lots = [s.stores[0]!, s.stereos[0]!].map((x) => layout.buildings[x.building]!.lot);
			expect(gap(lots[0]!, lots[1]!)).toBeGreaterThanOrEqual(CASSETTE.apart);
			// Each spot is inside its own building's lot, on its ground floor.
			[s.stores[0]!, s.stereos[0]!].forEach((x, i) => {
				const lot = lots[i]!;
				expect(x.at.x).toBeGreaterThan(lot.x0);
				expect(x.at.x).toBeLessThan(lot.x1);
				expect(x.at.z).toBeGreaterThan(lot.z0);
				expect(x.at.z).toBeLessThan(lot.z1);
				expect(x.at.y).toBe(x.door.y0);
			});
			expect(cassetteSites(macrossCity(seed))).toEqual(s);
		}
	});

	it('puts the disc in a RECORDS or MUSIC shop and the stereo in a RADIO or ELECTRONICS one, each on a desktop (#655)', () => {
		for (const seed of [1, 7, 23]) {
			const layout = macrossCity(seed);
			checkSites(layout, cassetteSites(layout)!, `seed ${seed}`);
		}
	});

	it('falls back to any two shops far apart only in a city with no such signs', () => {
		const layout = macrossCity(7);
		const unsigned = {
			...layout,
			// No drawn names either (#1094): the sites pick by those.
			signs: layout.signs.map((g) => (g.roof ? g : { ...g, label: 'CAFE', drawn: 'CAFE' }))
		};
		const s = cassetteSites(unsigned)!;
		expect(s).not.toBeNull();
		expect(s.stores[0]!.sign).toBeNull();
		expect(s.stereos[0]!.sign).toBeNull();
	});

	it('offers the take beside the tape, and the play beside the stereo once carried', () => {
		const shelf = createCassette(sites);
		const at = sites.stores[0]!.at;
		expect(cassetteOffer(shelf, sites, at)).toBe('take');
		expect(cassetteOffer(shelf, sites, { ...at, x: at.x + 1.5 })).toBe('take');
		expect(cassetteOffer(shelf, sites, { ...at, x: at.x + 3 })).toBeNull();
		// Not from the floor above, nor from the machine.
		expect(cassetteOffer(shelf, sites, { ...at, y: at.y + 3.2 })).toBeNull();
		expect(cassetteOffer(shelf, sites, null)).toBeNull();
		// Nothing at the stereo until it is carried; then nothing more at the store.
		expect(cassetteOffer(shelf, sites, sites.stereos[0]!.at)).toBeNull();
		const carried = takeDisc(shelf, 0);
		expect(cassetteOffer(carried, sites, sites.stereos[0]!.at)).toBe('play');
		expect(cassetteOffer(carried, sites, at)).toBeNull();
		expect(cassetteOffer({ ...shelf, phase: 'playing' }, sites, sites.stereos[0]!.at)).toBeNull();
	});

	it('is heard to its earshot, the loudest thing in the city', () => {
		expect(CASSETTE.earshot).toBeGreaterThan(850);
		expect(hearsSong({ x: 300 + 880, y: 50, z: 0 }, sites.stereos[0]!)).toBe(true);
		expect(hearsSong({ x: 300 + 950, y: 0, z: 0 }, sites.stereos[0]!)).toBe(false);
	});

	it('turns a Zentraedi to the sound, looks up, then takes it slowly to its spot before the shop', () => {
		const start = foe({ x: 600, y: 52, z: 40 }, { x: 1, y: 0, z: 0 });
		const hold = standAt(start, holdPoint(sites.stereos[0]!, 0));
		let held = longHeld(transfix(start, hold, () => 0));
		expect(held.transfix!.state).toBe('held');
		expect(spellbound(held)).toBe(true);
		// Turning: it stays where it is and comes round to face the stereo.
		held = run(held, CASSETTE.turnMs - STEP_MS);
		expect(held.position).toEqual(start.position);
		const facing = rotateVector(held.orientation, { x: 0, y: 0, z: 1 });
		expect(facing.x).toBeLessThan(-0.9);
		// Looking up, still in place.
		const look = run(held, CASSETTE.lookMs / 2);
		expect(rotateVector(look.orientation, { x: 0, y: 0, z: 1 }).y).toBeGreaterThan(0.2);
		expect(look.position).toEqual(start.position);
		// Then slowly to the music: no faster than its walk.
		const before = run(held, CASSETTE.lookMs + 100);
		const after = run(before, 1000);
		const moved = Math.hypot(
			after.position.x - before.position.x,
			after.position.z - before.position.z
		);
		expect(moved).toBeGreaterThan(CASSETTE.walk * 0.8);
		expect(moved).toBeLessThanOrEqual(CASSETTE.walk * 1.05);
		// And it stands there, mesmerised.
		const there = run(after, 120_000);
		expect(there.position.x).toBeCloseTo(hold.x, 3);
		expect(there.position.z).toBeCloseTo(hold.z, 3);
		expect(there.position.y).toBeCloseTo(hold.y, 3);
		expect(there.moving).toBe(false);
		expect(there.transfix!.state).toBe('held');
	});

	it('crosses the roofs between over their tops, never through them', () => {
		const start = foe({ x: 600, y: 52, z: 40 });
		const hold = holdPoint(sites.stereos[0]!, 0);
		const tops = (x: number) => (x > 400 && x < 500 ? 90 : 0);
		let held = longHeld(transfix(start, hold, tops));
		expect(held.transfix!.cruise).toBeGreaterThanOrEqual(90 + CASSETTE.overRoofs);
		for (let t = 0; t < 120_000; t += STEP_MS) {
			held = stepHeld(held, sites.stereos[0]!.at, STEP_MS);
			if (held.position.x > 400 && held.position.x < 500)
				expect(held.position.y).toBeGreaterThan(90);
		}
		expect(held.position.x).toBeCloseTo(hold.x, 3);
	});

	it('spreads the held along the street, not on top of each other', () => {
		const spots = [0, 1, 2].map((k) => holdPoint(sites.stereos[0]!, k));
		expect(Math.hypot(spots[0]!.x - spots[1]!.x, spots[0]!.z - spots[1]!.z)).toBeCloseTo(
			CASSETTE.holdSpread
		);
		expect(Math.hypot(spots[1]!.x - spots[2]!.x, spots[1]!.z - spots[2]!.z)).toBeCloseTo(
			2 * CASSETTE.holdSpread
		);
	});

	// #786 (David): "mezmerized intruders should be standing on the ground in front of the radio".
	const pod = (at: Vec3) =>
		foe(at, { x: 1, y: 0, z: 0 }, { walker: { stand: 13, grounded: false, stride: 0, hopMs: 0 } });

	it('brings a battle pod down from high in the air onto its feet on the street before the stereo (#786)', () => {
		const start = pod({ x: 650, y: 140, z: 60 });
		const feet = holdPoint(sites.stereos[0]!, 0);
		let held = longHeld(transfix(start, standAt(start, feet), () => 0));
		held = run(held, 120_000);
		// Its soles on the street, its body its stand over them.
		expect(held.position.y - held.walker!.stand).toBeCloseTo(0, 3);
		expect(held.walker!.grounded).toBe(true);
		expect(held.moving).toBe(false);
		// In front of the shop: out of its door, within a street's width.
		const { out } = sites.stereos[0]!;
		const dx = held.position.x - sites.stereos[0]!.at.x;
		const dz = held.position.z - sites.stereos[0]!.at.z;
		expect(dx * out.x + dz * out.z).toBeGreaterThan(5);
		expect(Math.hypot(dx, dz)).toBeLessThan(30);
		// Facing the shop, upright.
		const f = rotateVector(held.orientation, { x: 0, y: 0, z: 1 });
		expect(f.x * -out.x + f.z * -out.z).toBeGreaterThan(0.9);
		expect(rotateVector(held.orientation, { x: 0, y: 1, z: 0 }).y).toBeGreaterThan(0.99);
		// Still standing there long after.
		expect(run(held, 30_000).position).toEqual(held.position);
	});

	it('walks a pod already on the street to its spot on its feet, not up into the air (#786)', () => {
		const start = pod({ x: 380, y: 13, z: 14 });
		const feet = holdPoint(sites.stereos[0]!, 0);
		let held = longHeld(transfix(start, standAt(start, feet), () => 0));
		for (let t = 0; t < 60_000; t += STEP_MS) {
			held = stepHeld(held, sites.stereos[0]!.at, STEP_MS);
			expect(held.position.y).toBeCloseTo(13, 3);
		}
		expect(held.walker!.grounded).toBe(true);
		expect(held.walker!.stride).toBeGreaterThan(50);
	});

	// #892 (David): "instead of the intruders floating over to the store when they hear the music, have them run down the streets".
	it('runs a pod down its route on its feet, turning at the corners, to its spot (#892)', () => {
		const start = pod({ x: 0, y: 13, z: 200 });
		const feet = holdPoint(sites.stereos[0]!, 0);
		const hold = standAt(start, feet);
		const corner = { x: 0, y: hold.y, z: hold.z };
		let held = transfix(start, hold, () => 0, CASSETTE, [corner, hold]);
		expect(held.transfix!.route).toHaveLength(3);
		let top = 0;
		let steps = 0;
		for (let t = 0; t < 60_000; t += STEP_MS) {
			const was = held;
			held = stepHeld(held, sites.stereos[0]!.at, STEP_MS);
			// On the street the whole way: never up into the air.
			expect(held.position.y).toBeCloseTo(13, 3);
			// On its route: down x = 0 first, then along z = hold.z, never across the corner.
			const onFirst = Math.abs(held.position.x) < 1e-6;
			const onSecond = Math.abs(held.position.z - hold.z) < 1e-6;
			expect(onFirst || onSecond).toBe(true);
			top = Math.max(
				top,
				Math.hypot(held.position.x - was.position.x, held.position.z - was.position.z) /
					(STEP_MS / 1000)
			);
			if (held.moving) steps++;
		}
		// Running, no faster than its run.
		expect(top).toBeLessThanOrEqual(CASSETTE.run + 1e-6);
		expect(top).toBeGreaterThan(CASSETTE.run - 1e-6);
		expect(steps).toBeGreaterThan(0);
		// There, on its feet, facing the shop.
		expect(held.position.x).toBeCloseTo(hold.x, 6);
		expect(held.position.z).toBeCloseTo(hold.z, 6);
		expect(held.walker!.grounded).toBe(true);
		expect(held.moving).toBe(false);
		const { out } = sites.stereos[0]!;
		const f = rotateVector(held.orientation, { x: 0, y: 0, z: 1 });
		expect(f.x * -out.x + f.z * -out.z).toBeGreaterThan(0.9);
		// Its stride covered the run: its legs ran it.
		expect(held.walker!.stride).toBeCloseTo(Math.abs(200 - hold.z) + Math.abs(hold.x), 0);
	});

	it('keeps the beat: a running pod turns and looks up first, where it heard the song (#892)', () => {
		const start = pod({ x: 0, y: 13, z: 200 });
		const hold = standAt(start, holdPoint(sites.stereos[0]!, 0));
		const held = run(
			transfix(start, hold, () => 0, CASSETTE, [hold]),
			CASSETTE.turnMs + CASSETTE.lookMs - STEP_MS
		);
		expect(held.position).toEqual(start.position);
	});

	it('drops a pod caught mid-jump onto the street before it runs (#892)', () => {
		const start = pod({ x: 0, y: 40, z: 200 });
		const hold = standAt(start, holdPoint(sites.stereos[0]!, 0));
		let held = transfix(start, hold, () => 0, CASSETTE, [hold]);
		held = run(held, CASSETTE.turnMs + CASSETTE.lookMs + 200);
		expect(held.position.x).toBe(0);
		expect(held.position.z).toBe(200);
		expect(held.walker!.grounded).toBe(false);
		held = run(held, 60_000);
		expect(held.position.y).toBeCloseTo(13, 3);
		expect(held.position.x).toBeCloseTo(hold.x, 6);
	});

	it('runs only a pod on its legs: the power armour and the boss take no route (#892)', () => {
		const hold = holdPoint(sites.stereos[0]!, 0);
		expect(
			transfix(foe({ x: 0, y: 40, z: 0 }), hold, () => 0, CASSETTE, [hold]).transfix!.route
		).toBeUndefined();
		const boss = { ...pod({ x: 0, y: 13, z: 0 }), role: 'boss' as const };
		expect(transfix(boss, hold, () => 0, CASSETTE, [hold]).transfix!.route).toBeUndefined();
	});

	it('stands the power armour (pods off) upright on its feet too, never chest-down in the air (#786)', () => {
		const start = foe({ x: 650, y: 120, z: 60 });
		let held = longHeld(transfix(start, standAt(start, holdPoint(sites.stereos[0]!, 0)), () => 0));
		held = run(held, 120_000);
		expect(held.position.y).toBeCloseTo(CASSETTE.armourStand, 3);
		// The model as drawn (its alignment inside the pivot) stands up straight.
		const drawn = multiply(held.orientation, CRAFTS.queadluun.alignment);
		expect(rotateVector(drawn, { x: 0, y: 1, z: 0 }).y).toBeGreaterThan(0.99);
	});

	it('gives each the song takes its own spot, and none twice (#786)', () => {
		const spots = [holdPoint(sites.stereos[0]!, 0), holdPoint(sites.stereos[0]!, 1)];
		const first = freeSpot(spots, [], sites.stereos[0]!);
		expect(first).toBe(spots[0]);
		const second = freeSpot(spots, [standAt(pod(first), first)], sites.stereos[0]!);
		expect(second).toBe(spots[1]);
		// Past the list, along the street, still free.
		const third = freeSpot(spots, [first, second], sites.stereos[0]!);
		expect(Math.hypot(third.x - first.x, third.z - first.z)).toBeGreaterThan(1);
		expect(Math.hypot(third.x - second.x, third.z - second.z)).toBeGreaterThan(1);
	});

	it('finds standing spots on the street before the real stereo, clear of the city and each other (#786)', () => {
		const layout = macrossCity(7);
		checkHoldSpots(layout, cassetteSites(layout)!, 'seed 7');
	});

	it('only staggers the boss: it reels where it is a few seconds, then shakes it off', () => {
		const boss = transfix(
			foe({ x: 500, y: 60, z: 0 }, undefined, { role: 'boss' }),
			holdPoint(sites.stereos[0]!, 0),
			() => 0
		);
		expect(boss.transfix!.state).toBe('reeling');
		const reeling = run(boss, CASSETTE.staggerMs - 2 * STEP_MS);
		expect(reeling.position).toEqual(boss.position);
		expect(spellbound(reeling)).toBe(true);
		const back = run(reeling, 3 * STEP_MS);
		expect(back.transfix!.state).toBe('woken');
		expect(spellbound(back)).toBe(false);
		// Never held again.
		expect(transfix(back, holdPoint(sites.stereos[0]!, 0), () => 0)).toBe(back);
	});

	it('wakes the one attacked, for good', () => {
		const held = transfix(foe({ x: 500, y: 60, z: 0 }), holdPoint(sites.stereos[0]!, 0), () => 0);
		const woken = wake(held);
		expect(spellbound(woken)).toBe(false);
		expect(transfix(woken, holdPoint(sites.stereos[0]!, 0), () => 0)).toBe(woken);
		// A woken one steps as itself: stepHeld leaves it be.
		expect(stepHeld(woken, sites.stereos[0]!.at, STEP_MS)).toBe(woken);
	});

	it('loses the stereo to a Zentraedi blowing up beside it, or a dumbfire, and not to one far off', () => {
		const at = sites.stereos[0]!.at;
		expect(stereoBlown(at, [], [])).toBe(false);
		expect(stereoBlown(at, [holdPoint(sites.stereos[0]!, 0)], [])).toBe(true);
		expect(stereoBlown(at, [{ x: at.x + 200, y: 44, z: at.z }], [])).toBe(false);
		expect(stereoBlown(at, [], [{ x: at.x + 30, y: 20, z: at.z }])).toBe(true);
		expect(stereoBlown(at, [], [{ x: at.x + 120, y: 20, z: at.z }])).toBe(false);
	});

	it('cuts the song out with the stereo’s building, and only that building', () => {
		const playing = playDisc(takeDisc(createCassette(sites), 0), 0, 0);
		expect(wreckBuilding(playing, sites, sites.stereos[0]!.building).phase).toBe('silent');
		expect(wreckBuilding(playing, sites, sites.stores[0]!.building)).toBe(playing);
	});

	it('loses the song for the run when either shop falls first (#531)', () => {
		const shelf = createCassette(sites);
		const carried = takeDisc(shelf, 0);
		// The record store down before the tape is found: buried with it.
		expect(wreckBuilding(shelf, sites, sites.stores[0]!.building).phase).toBe('silent');
		// Once it is in hand, the store can fall.
		expect(wreckBuilding(carried, sites, sites.stores[0]!.building)).toBe(carried);
		// The stereo down before it is played: nothing to play it on.
		expect(wreckBuilding(shelf, sites, sites.stereos[0]!.building).phase).toBe('silent');
		expect(wreckBuilding(carried, sites, sites.stereos[0]!.building).phase).toBe('silent');
		// Any other building: nothing.
		const other = [0, 1, 2].find(
			(b) => b !== sites.stores[0]!.building && b !== sites.stereos[0]!.building
		)!;
		expect(wreckBuilding(shelf, sites, other)).toBe(shelf);
		const silent = { ...shelf, phase: 'silent' as const };
		expect(wreckBuilding(silent, sites, sites.stereos[0]!.building)).toBe(silent);
	});

	it('runs the cutscene from behind the Zentraedi, for its few seconds only', () => {
		const lead = foe({ x: 500, y: 52, z: 0 }, { x: 0, y: 0, z: 1 });
		const eye = shotEye(lead);
		expect(eye.z).toBeCloseTo(-CASSETTE.cutBack);
		expect(eye.y).toBeGreaterThan(lead.position.y);
		const c = {
			...createCassette(sites),
			on: 0,
			phase: 'playing' as const,
			playedAt: 1000,
			shot: { foe: 0, eye }
		};
		// After the song's beat alone (#748), for its few seconds.
		const from = 1000 + CASSETTE.leadMs;
		expect(cutsceneOn(c, from - 1)).toBe(false);
		expect(cutsceneOn(c, from)).toBe(true);
		expect(cutsceneOn(c, from + CASSETTE.cutsceneMs - 1)).toBe(true);
		expect(cutsceneOn(c, from + CASSETTE.cutsceneMs)).toBe(false);
		expect(cutsceneOn({ ...c, shot: null }, from)).toBe(false);
		// With no beat, from the moment it is put on.
		const none = { ...CASSETTE, leadMs: 0 };
		expect(cutsceneOn(c, 1000, none)).toBe(true);
		expect(cutsceneOn(c, 1000 + CASSETTE.cutsceneMs, none)).toBe(false);
	});

	it('lets the song play alone a beat of 1.5 to 2.5 s before anyone notices (#748)', () => {
		expect(CASSETTE.leadMs).toBeGreaterThanOrEqual(1500);
		expect(CASSETTE.leadMs).toBeLessThanOrEqual(2500);
		const c = {
			...createCassette(sites),
			on: 0,
			phase: 'playing' as const,
			playedAt: 1000,
			shot: null
		};
		expect(beatOver(createCassette(sites), 5000)).toBe(false);
		expect(beatOver(c, 1000 + CASSETTE.leadMs - 1)).toBe(false);
		expect(beatOver(c, 1000 + CASSETTE.leadMs)).toBe(true);
		// It ends in exactly one step, on the run's float clock.
		let clock = 1000;
		let ends = 0;
		for (let k = 1; k < 300; k++) {
			clock += STEP_MS;
			if (beatEnds(c, clock, STEP_MS)) ends++;
		}
		expect(ends).toBe(1);
		expect(beatEnds(c, 1000, STEP_MS, { ...CASSETTE, leadMs: 0 })).toBe(true);
	});

	it('drops the beat with ?cassettebeat=off, and keeps it otherwise', () => {
		expect(cassetteTuning('').leadMs).toBe(CASSETTE.leadMs);
		expect(cassetteTuning('?cassettebeat=on').leadMs).toBe(CASSETTE.leadMs);
		for (const off of ['?cassettebeat=off', '?cassettebeat=0', '?cassettebeat=false'])
			expect(cassetteTuning(off).leadMs).toBe(0);
		expect(cassetteTuning('?cassettebeat=off').cutsceneMs).toBe(CASSETTE.cutsceneMs);
	});

	it('waits out the disc’s insert click before the song (#881): its whole clip, none with ?newsfx=off', () => {
		expect(CASSETTE.insertMs).toBe(Math.round(FILM_CLIPS.boombox_disc_insert.seconds * 1000));
		expect(cassetteTuning('').insertMs).toBe(CASSETTE.insertMs);
		expect(cassetteTuning('?cassettebeat=off').insertMs).toBe(CASSETTE.insertMs);
		const old = cassetteTuning('?newsfx=off');
		expect(old.insertMs).toBe(0);
		expect(old.leadMs).toBe(CASSETTE.leadMs);
		expect(cassetteTuning('?newsfx=off&cassettebeat=off')).toMatchObject({
			insertMs: 0,
			leadMs: 0
		});
	});

	it('is heard only once the click is over, and never with the stereo gone (#881)', () => {
		const c = {
			...createCassette(sites),
			on: 0,
			phase: 'playing' as const,
			playedAt: 1000,
			shot: null
		};
		expect(songOn(c, 999)).toBe(false);
		expect(songOn(c, 1000)).toBe(true);
		expect(songOn(c, 5000)).toBe(true);
		expect(songOn({ ...c, phase: 'silent' }, 5000)).toBe(false);
		expect(songOn(createCassette(sites), 5000)).toBe(false);
		expect(songOn(null, 5000)).toBe(false);
	});
});

describe('the rapture on each foe (#1969)', () => {
	const hold = holdPoint(sites.stereos[0]!, 0);
	it('counts down whole seconds from its rapture, blinking for the last 3, then wakes it', () => {
		let held = transfix(foe({ x: 0, y: 40, z: 0 }), hold, () => 0, CASSETTE, null, 2);
		expect(held.caughtBy).toEqual([2]);
		expect(raptureCountdown(held)).toEqual({ seconds: 40, blink: false });
		held = run(held, 30_000);
		expect(raptureCountdown(held)).toEqual({ seconds: 10, blink: false });
		held = run(held, 7_500);
		expect(raptureCountdown(held)).toMatchObject({ seconds: 3, blink: true });
		held = run(held, 2_600);
		expect(held.transfix!.state).toBe('woken');
		expect(raptureCountdown(held)).toBeNull();
		expect(caughtBefore(held, 2)).toBe(true);
		expect(caughtBefore(held, 0)).toBe(false);
	});

	it('takes less time to shake off the stronger the foe; the boss reels its stagger', () => {
		expect(raptureMs({})).toBe(CASSETTE.raptureGruntMs);
		expect(raptureMs({ role: 'tactical' })).toBe(CASSETTE.raptureGruntMs);
		expect(raptureMs({ role: 'officer' })).toBe(CASSETTE.raptureHeavyMs);
		expect(raptureMs({ role: 'armour' })).toBe(CASSETTE.raptureHeavyMs);
		expect(raptureMs({ role: 'siege' })).toBe(CASSETTE.raptureSiegeMs);
		expect(raptureMs({ role: 'boss' })).toBe(CASSETTE.staggerMs);
		expect(CASSETTE.raptureGruntMs).toBeGreaterThan(CASSETTE.raptureHeavyMs);
		expect(CASSETTE.raptureHeavyMs).toBeGreaterThan(CASSETTE.raptureSiegeMs);
		const boss = transfix(foe({ x: 0, y: 40, z: 0 }, undefined, { role: 'boss' }), hold, () => 0);
		expect(raptureCountdown(boss)).toEqual({ seconds: 4, blink: false });
	});

	it('ends the song once it has played its length, leaving the boombox standing', () => {
		const c = playDisc(takeDisc(createCassette(), 0), 0, 1000);
		expect(songDone(c, 1000 + CASSETTE.songMs - 1)).toBe(false);
		expect(songDone(c, 1000 + CASSETTE.songMs)).toBe(true);
		const done = songEnded(c);
		expect(done.phase).toBe('shelf');
		expect(done.on).toBeNull();
		expect(stereoStands(done, 0)).toBe(true);
		expect(songEnded(done)).toBe(done);
	});
});

describe('the boomboxes on the radar only with a disc in hand (#2312)', () => {
	it('marks them while the disc is carried, by anyone, and never before or after', () => {
		expect(boomboxesMarked('shelf')).toBe(false);
		expect(boomboxesMarked('carried')).toBe(true);
		expect(boomboxesMarked('dropped')).toBe(false);
		expect(boomboxesMarked('playing')).toBe(false);
		expect(boomboxesMarked('silent')).toBe(false);
		expect(boomboxesMarked(null)).toBe(false);
	});

	it("keeps #690's rule, from the start, behind `?boomboxradar=always`", () => {
		expect(pickBoomboxRadar('')).toBe('disc');
		expect(pickBoomboxRadar('?boomboxradar=always')).toBe('always');
		expect(pickBoomboxRadar('?boomboxradar=nonsense')).toBe('disc');
		for (const phase of ['shelf', 'carried', 'dropped'] as const)
			expect(boomboxesMarked(phase, 'always'), phase).toBe(true);
		expect(boomboxesMarked('playing', 'always')).toBe(false);
		expect(boomboxesMarked('silent', 'always')).toBe(false);
	});
});
