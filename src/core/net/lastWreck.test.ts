// Your last wreck (#4018): what a run lost on Earth leaves the next, over the wire and played.
import { describe, expect, it } from 'vitest';
import {
	again,
	atWreck,
	checkWrecks,
	lostAt,
	wreckIn,
	wreckPlace
} from '../earth/lastWreck.checks';
import { hasWreck, keepWreck, lastWreck, waitingWreck } from '../earth/lastWreck';
import * as waves from '../earth/invidWaves.checks';
import { layScrap, shining } from '../earth/scrap';
import { begin, held, last, play, rulesFor, STAND, TAKE_MS } from '../earth/scrap.checks';
import { begin as open, isOpening, rulesAt } from '../earth/opening.checks';
import { EXPERIMENTS, EXPERIMENTS_KEY, experimentSearch, loadExperiments } from '../experiments';
import { code } from '../players/hands.checks';
import { useOffer, type Run } from '../run';
import { hostedRules, worldCitySearch } from './mp/hostedWorld';
import { isRunStart, startRun } from './start';

const rules = rulesFor('&scout=off');
const PLACE = wreckPlace(rules);
const spot = (run: Run) => run.scrap!.spots.find((s) => s.place === PLACE);
const taken = (run: Run) => last(play(atWreck(run, rules), TAKE_MS + 800, held(Infinity), rules));

const memory = (kept: Record<string, string> = {}) => ({
	getItem: (k: string) => kept[k] ?? null,
	setItem: (k: string, v: string) => void (kept[k] = v),
	removeItem: (k: string) => void delete kept[k]
});

describe('your last wreck (#4018)', () => {
	it('is on for everyone on Earth with no Experimental switch, and a stale stored pick does no harm (#4343)', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'lastwreck')).toBeUndefined();
		const stored = loadExperiments(memory({ [EXPERIMENTS_KEY]: '{"lastwreck":"on"}' }));
		expect(stored).toEqual({});
		expect(experimentSearch('?biome=earth', stored)).toBe('?biome=earth');
		expect(rules.scrap?.wreck).toBeDefined();
		expect(PLACE).toBeGreaterThanOrEqual(0);
		// First run on a clean link has neither wreck nor extra scrap.
		const first = begin(rules);
		expect(wreckIn(first, rules)).toBeNull();
		expect(first.scrap?.wreck).toBeUndefined();
		expect(hasWreck(first, rules)).toBe(false);
		// Going down leaves the wreck and its scrap for the next run on a clean link.
		const store = memory();
		keepWreck(store, lostAt(rules, -60, 0, 15), rules, 5);
		const waited = waitingWreck(store, '?biome=earth');
		expect(waited).toMatchObject({ seed: 5, wreck: { scrap: 7 } });
		const second = again(rules, waited!.wreck);
		expect(wreckIn(second, rules)).toMatchObject({ blown: true, dead: true, health: 0 });
		expect(second.scrap?.wreck).toBe(7);
		expect(hasWreck(second, rules)).toBe(true);
		const empty = again(rules, { x: -60, z: 0, heading: 1, scrap: 0 });
		expect(hasWreck(empty, rules)).toBe(true);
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
		const plain = begin(rules);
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
		const r = waves.rulesFor('&at=chase');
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

	it('is nobody’s in Macross City or a shared world (#4343)', () => {
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		const store = memory({ 'robotech.lastWreck': JSON.stringify({ seed: 5, wreck }) });
		expect(waitingWreck(store, '?biome=earth')).toEqual({ seed: 5, wreck });
		expect(waitingWreck(store, worldCitySearch('?biome=earth', 5, true))).toBeNull();
		expect(waitingWreck(store, '?biome=city')).toBeNull();
		expect(hostedRules(5, code, true).scrap).toBeUndefined();
	});

	it('lies in town from the opening on, out of the way of the ride in', () => {
		const r = rulesAt('opening');
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		const yard = open(r, { wreck });
		expect(isOpening(yard)).toBe(true);
		expect(wreckIn(yard, r)).toMatchObject({ blown: true });
		// Not lost yet: what waits in town is still what there is to leave.
		expect(lastWreck(yard, r)).toMatchObject({ scrap: 5 });
		const next = open(r, { opened: true, wreck });
		expect(isOpening(next)).toBe(false);
		expect(wreckIn(next, r)).toEqual(wreckIn(yard, r));
		expect(next.scrap!.wreck).toBe(5);
		// Lost right where the chase begins, or on the way there, it is off to one side of that.
		const begun = next.drive ?? next.foot!.position;
		for (const back of [0, 30, 80]) {
			const from = open(r, { wreck: { ...wreck, x: begun.x - back, z: begun.z } });
			expect(Math.abs(wreckIn(from, r)!.z - begun.z), `${back} m back`).toBeGreaterThan(3.5);
		}
	});

	it('is kept with its town for the visit, as Try again goes by way of the title', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		};
		const EARTH = '?biome=earth';
		keepWreck(store, lostAt(rules, -60, 0, 15), rules, 5);
		expect(waitingWreck(store, EARTH)).toMatchObject({ seed: 5, wreck: { scrap: 7 } });
		// The pages between have no town to change it: the title, space, Macross City.
		const city = hostedRules(5, code, false);
		keepWreck(store, startRun(city, { from: 'deck', speed: 0, stages: [] }), city, 9);
		expect(waitingWreck(store, '')).toBeNull();
		expect(waitingWreck(store, '?biome=city')).toBeNull();
		const next = again(rules, waitingWreck(store, EARTH)!.wreck);
		expect(wreckIn(next, rules)).toMatchObject({ blown: true });
		// Left there, it waits on; salvaged, there is none, and any town will do.
		keepWreck(store, next, rules, 5);
		expect(waitingWreck(store, EARTH)).toMatchObject({ seed: 5, wreck: { scrap: 7 } });
		keepWreck(store, taken(next), rules, 5);
		expect(waitingWreck(store, EARTH)).toBeNull();
	});

	it('takes nothing bent out of the store, and none where storage is blocked', () => {
		const wreck = { x: -60, z: 0, heading: 1, scrap: 5 };
		const holding = (held: string) => ({
			getItem: () => held,
			setItem: () => undefined,
			removeItem: () => undefined
		});
		const read = (held: string) => waitingWreck(holding(held), '?biome=earth');
		expect(read(JSON.stringify({ seed: 5, wreck }))).toEqual({ seed: 5, wreck });
		for (const bent of ['', '{', 'null', '{"seed":5}', JSON.stringify({ seed: -1, wreck })])
			expect(read(bent), bent).toBeNull();
		const blocked = (): never => {
			throw new Error('blocked');
		};
		const shut = { getItem: blocked, setItem: blocked, removeItem: blocked };
		expect(() => keepWreck(shut, lostAt(rules, -60, 0, 15), rules, 5)).not.toThrow();
		expect(waitingWreck(shut, '?biome=earth')).toBeNull();
		expect(waitingWreck(null, '?biome=earth')).toBeNull();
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
