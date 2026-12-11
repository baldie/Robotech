import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { gap } from '../city/placement';
import { macrossCity } from '../city/levels';
import type { Lead } from '../guide/lead';
import { lookRotation } from '../mission/sequencer';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import {
	beatEnds,
	beatOver,
	CASSETTE,
	cassetteEnabled,
	cassetteTuning,
	cassetteOffer,
	createCassette,
	cutsceneOn,
	hearsSong,
	holdPoint,
	shotEye,
	spellbound,
	stepHeld,
	stereoBlown,
	transfix,
	wake,
	wreckBuilding
} from './cassette';
import { cassetteSites, OWN_DESK_TOP, type CassetteSites, type Shop } from './sites';
import { checkSites } from './sites.checks';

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
	store: shop(3, { x: -400, y: 0, z: 0 }),
	stereo: shop(9, { x: 300, y: 0, z: 0 })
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
const run = (lead: Lead, ms: number) => {
	for (let t = 0; t < ms; t += STEP_MS) lead = stepHeld(lead, sites.stereo.at, STEP_MS);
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
			expect(s.store.building).not.toBe(s.stereo.building);
			expect(s.store.door.shop && s.stereo.door.shop).toBe(true);
			const lots = [s.store, s.stereo].map((x) => layout.buildings[x.building]!.lot);
			expect(gap(lots[0]!, lots[1]!)).toBeGreaterThanOrEqual(CASSETTE.apart);
			// Each spot is inside its own building's lot, on its ground floor.
			[s.store, s.stereo].forEach((x, i) => {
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
			signs: layout.signs.map((g) => (g.roof ? g : { ...g, label: 'CAFE' }))
		};
		const s = cassetteSites(unsigned)!;
		expect(s).not.toBeNull();
		expect(s.store.sign).toBeNull();
		expect(s.stereo.sign).toBeNull();
	});

	it('offers the take beside the tape, and the play beside the stereo once carried', () => {
		const shelf = createCassette();
		const at = sites.store.at;
		expect(cassetteOffer(shelf, sites, at)).toBe('take');
		expect(cassetteOffer(shelf, sites, { ...at, x: at.x + 1.5 })).toBe('take');
		expect(cassetteOffer(shelf, sites, { ...at, x: at.x + 3 })).toBeNull();
		// Not from the floor above, nor from the machine.
		expect(cassetteOffer(shelf, sites, { ...at, y: at.y + 3.2 })).toBeNull();
		expect(cassetteOffer(shelf, sites, null)).toBeNull();
		// Nothing at the stereo until it is carried; then nothing more at the store.
		expect(cassetteOffer(shelf, sites, sites.stereo.at)).toBeNull();
		const carried = { ...shelf, phase: 'carried' as const };
		expect(cassetteOffer(carried, sites, sites.stereo.at)).toBe('play');
		expect(cassetteOffer(carried, sites, at)).toBeNull();
		expect(cassetteOffer({ ...shelf, phase: 'playing' }, sites, sites.stereo.at)).toBeNull();
	});

	it('is heard to its earshot, the loudest thing in the city', () => {
		expect(CASSETTE.earshot).toBeGreaterThan(850);
		expect(hearsSong({ x: 300 + 880, y: 50, z: 0 }, sites)).toBe(true);
		expect(hearsSong({ x: 300 + 950, y: 0, z: 0 }, sites)).toBe(false);
	});

	it('turns a Zentraedi to the sound, looks up, then takes it slowly to its spot before the shop', () => {
		const start = foe({ x: 600, y: 52, z: 40 }, { x: 1, y: 0, z: 0 });
		const hold = holdPoint(sites, 0);
		let held = transfix(start, hold, () => 0);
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
		const hold = holdPoint(sites, 0);
		const tops = (x: number) => (x > 400 && x < 500 ? 90 : 0);
		let held = transfix(start, hold, tops);
		expect(held.transfix!.cruise).toBeGreaterThanOrEqual(90 + CASSETTE.overRoofs);
		for (let t = 0; t < 120_000; t += STEP_MS) {
			held = stepHeld(held, sites.stereo.at, STEP_MS);
			if (held.position.x > 400 && held.position.x < 500)
				expect(held.position.y).toBeGreaterThan(90);
		}
		expect(held.position.x).toBeCloseTo(hold.x, 3);
	});

	it('spreads the held along the street, not on top of each other', () => {
		const spots = [0, 1, 2].map((k) => holdPoint(sites, k));
		expect(Math.hypot(spots[0]!.x - spots[1]!.x, spots[0]!.z - spots[1]!.z)).toBeCloseTo(
			CASSETTE.holdSpread
		);
		expect(Math.hypot(spots[1]!.x - spots[2]!.x, spots[1]!.z - spots[2]!.z)).toBeCloseTo(
			2 * CASSETTE.holdSpread
		);
	});

	it('only staggers the boss: it reels where it is a few seconds, then shakes it off', () => {
		const boss = transfix(
			foe({ x: 500, y: 60, z: 0 }, undefined, { role: 'boss' }),
			holdPoint(sites, 0),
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
		expect(transfix(back, holdPoint(sites, 0), () => 0)).toBe(back);
	});

	it('wakes the one attacked, for good', () => {
		const held = transfix(foe({ x: 500, y: 60, z: 0 }), holdPoint(sites, 0), () => 0);
		const woken = wake(held);
		expect(spellbound(woken)).toBe(false);
		expect(transfix(woken, holdPoint(sites, 0), () => 0)).toBe(woken);
		// A woken one steps as itself: stepHeld leaves it be.
		expect(stepHeld(woken, sites.stereo.at, STEP_MS)).toBe(woken);
	});

	it('loses the stereo to a Zentraedi blowing up beside it, or a dumbfire, and not to one far off', () => {
		const at = sites.stereo.at;
		expect(stereoBlown(at, [], [])).toBe(false);
		expect(stereoBlown(at, [holdPoint(sites, 0)], [])).toBe(true);
		expect(stereoBlown(at, [{ x: at.x + 200, y: 44, z: at.z }], [])).toBe(false);
		expect(stereoBlown(at, [], [{ x: at.x + 30, y: 20, z: at.z }])).toBe(true);
		expect(stereoBlown(at, [], [{ x: at.x + 120, y: 20, z: at.z }])).toBe(false);
	});

	it('cuts the song out with the stereo’s building, and only that building', () => {
		const playing = { ...createCassette(), phase: 'playing' as const, playedAt: 0 };
		expect(wreckBuilding(playing, sites, sites.stereo.building).phase).toBe('silent');
		expect(wreckBuilding(playing, sites, sites.store.building)).toBe(playing);
	});

	it('loses the song for the run when either shop falls first (#531)', () => {
		const shelf = createCassette();
		const carried = { ...shelf, phase: 'carried' as const };
		// The record store down before the tape is found: buried with it.
		expect(wreckBuilding(shelf, sites, sites.store.building).phase).toBe('silent');
		// Once it is in hand, the store can fall.
		expect(wreckBuilding(carried, sites, sites.store.building)).toBe(carried);
		// The stereo down before it is played: nothing to play it on.
		expect(wreckBuilding(shelf, sites, sites.stereo.building).phase).toBe('silent');
		expect(wreckBuilding(carried, sites, sites.stereo.building).phase).toBe('silent');
		// Any other building: nothing.
		const other = [0, 1, 2].find((b) => b !== sites.store.building && b !== sites.stereo.building)!;
		expect(wreckBuilding(shelf, sites, other)).toBe(shelf);
		const silent = { ...shelf, phase: 'silent' as const };
		expect(wreckBuilding(silent, sites, sites.stereo.building)).toBe(silent);
	});

	it('runs the cutscene from behind the Zentraedi, for its few seconds only', () => {
		const lead = foe({ x: 500, y: 52, z: 0 }, { x: 0, y: 0, z: 1 });
		const eye = shotEye(lead);
		expect(eye.z).toBeCloseTo(-CASSETTE.cutBack);
		expect(eye.y).toBeGreaterThan(lead.position.y);
		const c = { phase: 'playing' as const, playedAt: 1000, shot: { foe: 0, eye } };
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
		const c = { phase: 'playing' as const, playedAt: 1000, shot: null };
		expect(beatOver(createCassette(), 5000)).toBe(false);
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
});
