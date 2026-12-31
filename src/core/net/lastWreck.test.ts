// Your last wreck (#4018): what a run lost on Earth leaves the next, over the wire and played.
import { describe, expect, it } from 'vitest';
import {
	again,
	atWreck,
	checkWrecks,
	lostAt,
	WORD,
	wreckIn,
	wreckPlace
} from '../earth/lastWreck.checks';
import { lastWreck, pickLastWreck } from '../earth/lastWreck';
import * as waves from '../earth/invidWaves.checks';
import { layScrap, shining } from '../earth/scrap';
import { begin, held, last, play, rulesFor, STAND, TAKE_MS } from '../earth/scrap.checks';
import { begin as open, isOpening, rulesAt } from '../earth/opening.checks';
import { EXPERIMENTS } from '../experiments';
import { cleanSpeedrunLink } from '../score/speedrun';
import { useOffer, type Run } from '../run';
import { worldCitySearch } from './mp/hostedWorld';
import { isRunStart, startRun } from './start';

const rules = rulesFor(WORD);
const off = rulesFor('&scout=off');
const PLACE = wreckPlace(rules);
const spot = (run: Run) => run.scrap!.spots.find((s) => s.place === PLACE);
const taken = (run: Run) => last(play(atWreck(run, rules), TAKE_MS + 800, held(Infinity), rules));

describe('your last wreck (#4018)', () => {
	it('is an Experimental switch, off until it is turned on, that changes the rules', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'lastwreck')).toMatchObject({
			label: 'Your last wreck',
			tag: 'sim',
			kind: 'switch'
		});
		expect(pickLastWreck('?biome=earth&lastwreck=on')).toBe(true);
		expect(pickLastWreck('?biome=earth')).toBe(false);
		expect(off.scrap!.wreck).toBeUndefined();
		expect(wreckPlace(off)).toBe(-1);
		// A time with it on is off the Fastest runs board.
		expect(cleanSpeedrunLink('?lastwreck=on')).toBe(false);
	});

	it('puts half of the scrap where you fell, and salvaging it gives you that', () => {
		const lost = lostAt(rules, -60, 0, 15);
		expect(lost.death.mia).toBeTruthy();
		const left = lastWreck(lost, rules);
		expect(left).toMatchObject({ scrap: 7 });
		expect(left!.x).toBeCloseTo(-60, 0);
		const next = again(rules, left);
		const wreck = wreckIn(next, rules)!;
		expect(wreck).toMatchObject({ blown: true, dead: true, health: 0 });
		expect(Math.hypot(wreck.x - left!.x, wreck.z - left!.z)).toBeLessThan(8);
		expect(next.scrap!.have).toBe(0);
		expect(useOffer(atWreck(next, rules), rules)).toBe('salvage');
		const end = taken(next);
		expect(end.scrap!.have).toBe(7);
		expect(shining(spot(end)!)).toBe(false);
		expect(useOffer(end, rules)).not.toBe('salvage');
	});

	it('never has more than twelve, and counts what was still flying to you', () => {
		expect(lastWreck(lostAt(rules, -60, 0, 100), rules)?.scrap).toBe(12);
		const run = lostAt(rules, -60, 0, 3);
		const piece = { from: { x: 0, y: 0, z: 0 }, yaw: 0, worth: 1, since: 0 };
		const flying = { ...run, scrap: { ...run.scrap!, loose: [piece] } };
		expect(lastWreck(flying, rules)?.scrap).toBe(2);
	});

	it('lies there empty when you had none: nothing shines and there is nothing to take', () => {
		const next = again(rules, lastWreck(lostAt(rules, -60, 0, 0), rules));
		expect(wreckIn(next, rules)).toMatchObject({ blown: true });
		expect(spot(next)).toBeUndefined();
		expect(useOffer(atWreck(next, rules), rules)).not.toBe('salvage');
	});

	it('is only ever one: lost again before it is reached, the new one replaces it', () => {
		const second = again(rules, lastWreck(lostAt(rules, -60, 0, 20), rules));
		const third = again(rules, lastWreck(lostAt(rules, 60, 0, 4, second), rules));
		expect(third.cars!.filter((c) => c.blown)).toHaveLength(1);
		expect(wreckIn(third, rules)!.x).toBeGreaterThan(40);
		expect(third.scrap!.wreck).toBe(2);
	});

	it('is still there after a restart, with what is left in it and never that twice', () => {
		const next = again(rules, lastWreck(lostAt(rules, -60, 0, 20), rules));
		expect(wreckIn(next, rules)).not.toBeNull();
		const { x, z } = wreckIn(next, rules)!;
		const same = again(rules, lastWreck(next, rules));
		expect(wreckIn(same, rules)).toMatchObject({ x, z, blown: true });
		expect(same.scrap!.wreck).toBe(10);
		const after = again(rules, lastWreck(taken(next), rules));
		expect(wreckIn(after, rules)).toMatchObject({ x, z });
		expect(after.scrap!.wreck).toBeUndefined();
	});

	it('leaves everything else of the run as it was, and shines beside it', () => {
		const next = again(rules, { x: -60, z: 0, heading: 1, scrap: 5 });
		const plain = begin(off);
		expect(next.scrap!.spots.filter((s) => s.place !== PLACE)).toEqual(plain.scrap!.spots);
		expect(next.cars!.slice(0, -1)).toEqual(plain.cars);
		expect({ ...next, scrap: 0, cars: 0 }).toEqual({ ...plain, scrap: 0, cars: 0 });
		expect(rules.scrap!.code.salvageOnRadar(next, rules)).toContainEqual(
			expect.objectContaining({ x: wreckIn(next, rules)!.x })
		);
		// Nothing burns, and it is no spare.
		const later = last(play(next, 2000, STAND, rules));
		expect(wreckIn(later, rules)).toEqual(wreckIn(next, rules));
		expect(later.garages).toEqual(plain.garages);
	});

	it('is never where a wave’s new scrap goes', () => {
		expect(PLACE).toBeGreaterThan(0);
		const next = again(rules, { x: -60, z: 0, heading: 1, scrap: 5 });
		const { places } = rules.scrap!;
		const town = { places, pilot: { x: 0, y: 0, z: 0 }, fallen: () => false };
		const emptied = places.map((_, place) => ({ place, emptiedAt: place === PLACE ? 1 : 1000 }));
		const refilled = layScrap({ ...next.scrap!, spots: emptied }, town, 60);
		expect(shining(refilled.spots.find((s) => s.place === PLACE)!)).toBe(false);
		let scrap = next.scrap!;
		for (let n = 0; n < 12; n++) scrap = layScrap(scrap, town, 12);
		expect(scrap.spots.filter((s) => s.place === PLACE)).toEqual([{ place: PLACE }]);
		// It takes no spot of the sixteen from them.
		expect(scrap.spots.filter((s) => shining(s) && s.place !== PLACE)).toHaveLength(16);
	});

	it('goes on through a wave beaten', () => {
		const r = waves.rulesFor('&at=chase&lastwreck=on');
		const run = startRun(r, {
			...{ from: 'deck', speed: 0, stages: [] },
			wreck: { x: -60, z: 0, heading: 1, scrap: 5 }
		});
		const steps = play(waves.killAll(run), 200, STAND, r);
		expect(steps.some((s) => s.waves?.cleared === 0)).toBe(true);
		expect(last(steps).scrap!.spots).toContainEqual({ place: wreckPlace(r) });
	});

	it('goes over the wire as plain data, and nothing else does', () => {
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		const start = (w: unknown) => ({ from: 'deck', speed: 0, stages: [], wreck: w });
		expect(isRunStart(JSON.parse(JSON.stringify(start(wreck))))).toBe(true);
		for (const bent of [
			null,
			3,
			{ ...wreck, scrap: 13 },
			{ ...wreck, scrap: -1 },
			{ ...wreck, scrap: 1.5 },
			{ ...wreck, x: Infinity },
			{ x: 0, z: 0, scrap: 1 }
		])
			expect(isRunStart(start(bent)), JSON.stringify(bent)).toBe(false);
	});

	it('is nobody’s in a shared world, or with the switch off', () => {
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		// The page's own word turns it on; a world made of the same link has none.
		expect(pickLastWreck('?biome=earth&lastwreck=on')).toBe(true);
		expect(pickLastWreck(worldCitySearch('?biome=earth&lastwreck=on', 5, true))).toBe(false);
		expect(again(off, wreck)).toEqual(begin(off));
		expect(lastWreck(lostAt(off, -60, 0, 20), off)).toBeNull();
	});

	it('waits for the town: a run lost on Earth starts past the opening, with it there', () => {
		const r = rulesAt('opening', '&lastwreck=on');
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		// Still in the yard, there is no town to leave one in.
		const yard = open(r, { wreck });
		expect(isOpening(yard)).toBe(true);
		expect(wreckIn(yard, r)).toBeNull();
		const next = open(r, { opened: true, wreck });
		expect(isOpening(next)).toBe(false);
		expect(wreckIn(next, r)).toMatchObject({ blown: true });
		// Lost right where the next run begins, it is off to one side of that.
		const begun = next.drive ?? next.foot!.position;
		const under = open(r, { opened: true, wreck: { ...wreck, x: begun.x, z: begun.z } });
		const by = wreckIn(under, r)!;
		expect(Math.hypot(by.x - begun.x, by.z - begun.z)).toBeGreaterThanOrEqual(5);
	});

	it('finds clear ground near where you fell, in a house or a ruin or out on the sand', () => {
		const { buildings } = waves.sim.layout;
		const homes = [0, 4, 9, 15].map((n): [number, number] => {
			const { x0, x1, z0, z1 } = buildings[n]!.lot;
			return [(x0 + x1) / 2, (z0 + z1) / 2];
		});
		expect(checkWrecks(5, [...homes, [0, 0], [-60, 0], [700, 40], [0, -600]])).toEqual([]);
	});
});
