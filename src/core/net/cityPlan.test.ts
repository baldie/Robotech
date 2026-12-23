/**
 * The city laid out once (#2768): the page hands its plan (core/city/simCity
 * `CityPlan`) to the server's thread with the rules' data, and the server
 * stands its city on that instead of laying it out again.
 */
import { describe, expect, it } from 'vitest';
import { citySim, type CityPlan } from '../city/simCity';
import { createRun } from '../run';
import { buildCityRules } from './cityRules';
import { afoot, data, direct, play, SEARCH, SEED, sim } from './cityRules.checks';
import type { ClientMessage } from './messages';
import { isClientMessage } from './port';
import { spaceRulesData } from './rules';
import { createLocalServer } from './server';
import { createWorldMessages } from './worldMessage';

const world = data();
const plan = (): CityPlan => sim().plan;

describe('the city laid out once, for both threads (#2768)', () => {
	it('a plan crosses to another thread, and the city on the copy is the page’s, box for box', () => {
		const crossed = structuredClone(plan());
		expect(crossed).toEqual(plan());
		const there = citySim(SEARCH, SEED, { lowPower: false, graze: world.graze }, crossed);
		// Stood on the copy, not laid out afresh.
		expect(there.layout).toBe(crossed.layout);
		expect(there.dressing).toBe(crossed.dressing);
		expect(there.proxies).toEqual(sim().proxies);
		expect(there.solid).toEqual(sim().solid);
		expect(there.checkpointPieces).toEqual(sim().checkpointPieces);
		expect(there.spawn).toEqual(sim().spawn);
		expect(there.route).toEqual(sim().route);
		expect(there.hall).toEqual(sim().hall);
		// ...and the same fight in both.
		const here = buildCityRules(world, afoot, { sim: sim() });
		const far = buildCityRules(world, afoot, { sim: there });
		const start = createRun(here, 'chase', 150);
		expect(createRun(far, 'chase', 150)).toEqual(start);
		expect(play(start, direct(far))).toEqual(play(start, direct(here)));
	});

	it('the server stands its city on the plan it is sent, and lays one out only without', () => {
		const sent = plan();
		const server = createLocalServer({ guardian: afoot, city: buildCityRules });
		server.receive({ kind: 'world', world, plan: sent });
		expect(server.rules!.spacy!.hangars).toBe(sent.layout.spacyHangars);
		server.receive({ kind: 'world', world });
		expect(server.rules!.spacy!.hangars).not.toBe(sent.layout.spacyHangars);
		expect(server.rules!.spacy!.hangars).toEqual(sent.layout.spacyHangars);
	});

	it('takes a plan off the wire only with its own city', () => {
		const message = (over: object) => ({ kind: 'world', world, plan: plan(), ...over });
		expect(isClientMessage(message({}))).toBe(true);
		expect(isClientMessage(message({ plan: undefined }))).toBe(true);
		expect(isClientMessage(message({ world: { ...world, seed: SEED + 1 } }))).toBe(false);
		expect(isClientMessage(message({ world: { ...world, lowPower: true } }))).toBe(false);
		expect(isClientMessage(message({ world: { ...world, search: '' } }))).toBe(false);
		expect(isClientMessage(message({ world: spaceRulesData('') }))).toBe(false);
		for (const junk of [null, 3, {}, { ...plan(), layout: null }, { ...plan(), dressing: 'x' }])
			expect(isClientMessage(message({ plan: junk }))).toBe(false);
	});

	it('the page posts a city’s plan once: a replay in it sends the data alone', () => {
		const say = createWorldMessages();
		const planOf = (m: ClientMessage) => (m.kind === 'world' ? m.plan : 'not a world');
		const first = plan();
		expect(say({ world, plan: first })).toEqual({ kind: 'world', world, plan: first });
		expect(planOf(say({ world: { ...world, supplySeed: 9 }, plan: first }))).toBeUndefined();
		// Back from space the server still holds the city it built last.
		expect(planOf(say({ world: spaceRulesData('') }))).toBeUndefined();
		expect(planOf(say({ world, plan: first }))).toBeUndefined();
		// Another city's, or the same city stood on another graze, which the server builds anew.
		const other = { ...first };
		expect(planOf(say({ world, plan: other }))).toBe(other);
		const graze = { ...world.graze, radius: world.graze.radius + 1 };
		expect(planOf(say({ world: { ...world, graze }, plan: other }))).toBe(other);
		// Never one the server would refuse, with the rules it came with.
		expect(planOf(say({ world: { ...world, seed: SEED + 1 }, plan: first }))).toBeUndefined();
	});
});
