import { readFileSync } from 'node:fs';
import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { citySim, type CitySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { supplyDraws, supplySeedStart, supplySeeds, supplyVisit } from '../city/supplies';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import {
	cityRulesData,
	createLocalServer,
	isClientMessage,
	isRulesData,
	servePort,
	type GuardianCode,
	type Port,
	type Press
} from '.';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
const SEED = 4242;
const SEARCH = `?cityseed=${SEED}`;
const city = { seed: SEED, lowPower: false, arrival: true };

/** A device the shape of today's: press latches a read clears, a stick that wanders. */
function device() {
	const pending = new Set<Press>();
	let fire = false;
	let reads = 0;
	const take = (key: Press) => () => pending.delete(key);
	const input: RunInput = {
		launch: take('launch'),
		intent(): InputIntent {
			reads++;
			return {
				pitch: Math.sin(reads / 37) * 0.3,
				yaw: Math.cos(reads / 23) * 0.4,
				roll: 0,
				throttle: Math.min(1, 0.5 + reads * 0.001),
				boost: reads % 90 < 20
			};
		},
		transform: take('transform'),
		hold: take('hold'),
		battloid: take('battloid'),
		fire: () => fire,
		missile: take('missile'),
		exit: take('exit'),
		drop: take('drop'),
		skip: take('skip')
	};
	return {
		input,
		/** Before step `t`: a transform now and then (Guardian on the city's boxes), a missile, the trigger in bursts. */
		beat(t: number) {
			if (t % 97 === 40) pending.add('transform');
			if (t % 61 === 30) pending.add('missile');
			fire = t % 50 < 12;
		}
	};
}

const TICKS = 240;

function play(start: Run, step: (run: Run, input: RunInput) => Run): Run {
	const d = device();
	let run = start;
	for (let t = 0; t < TICKS; t++) {
		d.beat(t);
		run = step(run, d.input);
	}
	return run;
}

const direct = (rules: RunRules) => (run: Run, input: RunInput) => stepRun(run, input, rules).run;

describe('city rules from data (#835 slice 4)', () => {
	it('is plain data: the same through structuredClone and JSON, and checked at the wire', () => {
		for (const search of [SEARCH, `${SEARCH}&guardian=off`, `${SEARCH}&enemy=off`]) {
			const data = cityRulesData(search, city);
			expect(structuredClone(data)).toEqual(data);
			expect(JSON.parse(JSON.stringify(data))).toEqual(data);
			expect(isRulesData(data)).toBe(true);
			expect(isClientMessage({ kind: 'world', world: data })).toBe(true);
		}
		const data = cityRulesData(SEARCH, city);
		expect(isRulesData({ ...data, seed: 'x' })).toBe(false);
		expect(isRulesData({ ...data, seed: Number.NaN })).toBe(false);
		expect(isRulesData({ ...data, arrival: undefined })).toBe(false);
		expect(isRulesData({ ...data, guardian: 3 })).toBe(false);
		expect(cityRulesData(`${SEARCH}&guardian=off`, city).guardian).toBeNull();
	});

	it('lays out the same city, box for box, every time it is built from the same seed', () => {
		const a = sim();
		const b = citySim(SEARCH, SEED, { lowPower: false, graze: data().graze });
		expect(b.proxies).toEqual(a.proxies);
		expect(b.solid.length).toBe(a.solid.length);
		expect(b.spawn).toEqual(a.spawn);
		expect(b.breach).toEqual(a.breach);
		expect(b.route).toEqual(a.route);
		expect(b.hall).toEqual(a.hall);
	});

	it('builds the city on its own boxes: the arrival, the lead, Guardian standing on the city', () => {
		const built = { sim: sim() };
		const rules = buildCityRules(data(), code, built);
		expect(rules.arrival).not.toBeNull();
		expect(rules.lead).not.toBeNull();
		expect(rules.intro).toBeNull();
		expect(rules.spaceGun).toBeNull();
		expect(rules.guardian?.ground).toBe(built.sim.solid);
		expect(rules.occluders).toBe(built.sim.roam.occluders);
		// A city visit with no arrival (`?biome=city`) has neither.
		const visit = buildCityRules(cityRulesData(SEARCH, { ...city, arrival: false }), code, built);
		expect(visit.arrival).toBeNull();
		expect(visit.lead).toBeNull();
		// Guardian's code not loaded yet: the fighter only.
		expect(buildCityRules(data(), null, built).guardian).toBeNull();
	});

	it('the server builds the city from `world` off a real message channel, and steps a run in it as the page does', async () => {
		const page = buildCityRules(data(), code, { sim: sim() });
		const start = createRun(page, 'chase', 150);
		const channel = new MessageChannel();
		const server = createLocalServer({ guardian: code, city: buildCityRules });
		const stop = servePort(channel.port2 as unknown as Port, server);
		channel.port1.postMessage({ kind: 'world', world: data() });
		for (let i = 0; i < 200 && !server.rules; i++)
			await new Promise((done) => setTimeout(done, 10));
		stop();
		channel.port1.close();
		channel.port2.close();
		expect(server.rules).not.toBeNull();
		expect(server.rules).not.toBe(page);
		expect(server.rules?.arrival).toEqual(page.arrival);
		server.receive({ kind: 'amend', run: start });
		let tick = 0;
		const viaServer = play(start, (_, input) => {
			const reply = server.receive({
				kind: 'input',
				input: {
					v: 1,
					tick: tick++,
					presses: (['transform', 'missile'] as const).filter((p) => input[p]?.()),
					stick: { intent: input.intent(), foot: null },
					held: { fire: !!input.fire?.(), exitHeld: false, look: 0, aim: null }
				}
			});
			return reply!.step.run;
		});
		const here = play(start, direct(page));
		expect(viaServer).toEqual(here);
		// The run went somewhere in the city.
		expect(here.clock).toBeGreaterThan(start.clock);
		expect(here.craft.position).not.toEqual(start.craft.position);
	});

	it("carries the run's supply seed and the roam brain's table as data (#835 slice 5)", () => {
		const d = data();
		expect(d.supplySeed).toBe(supplySeedStart(SEARCH));
		expect(d.cityBehaviour).toEqual(CITY_BEHAVIOUR);
		expect(JSON.parse(JSON.stringify(d))).toEqual(d);
		expect(isRulesData({ ...d, supplySeed: 'x' })).toBe(false);
		expect(isRulesData({ ...d, supplySeed: Number.POSITIVE_INFINITY })).toBe(false);
		expect(isRulesData({ ...d, cityBehaviour: null })).toBe(false);
		// Unpinned, a fresh start each page; given, that start.
		expect(cityRulesData('', { ...city, supplySeed: 77 }).supplySeed).toBe(77);
	});

	it('draws the pinned supply seeds the page always has: the same sequence, first visit', () => {
		const old = supplySeeds(SEARCH);
		const draws = supplyDraws(supplySeedStart(SEARCH));
		for (let i = 0; i < 8; i++) expect(draws()).toBe(old());
		// Later visits start somewhere new, the same way every time.
		const start = supplySeedStart(SEARCH);
		expect(supplyVisit(start, 0)).toBe(start);
		expect(supplyVisit(start, 1)).not.toBe(start);
		expect(supplyVisit(start, 1)).toBe(supplyVisit(start, 1));
	});

	it('builds the roam brain, the raids, the supplies and the spare from data alone (#835 slice 5)', () => {
		const built = { sim: sim() };
		const a = buildCityRules(data(), code, built);
		const b = buildCityRules(data(), code, built);
		expect(a.roam?.world).toBe(built.sim.roam);
		expect(a.roam?.behaviour).toEqual(CITY_BEHAVIOUR);
		expect(a.raid?.hall).toBe(built.sim.hall);
		expect(a.raid?.landing).toBe(true);
		expect(a.supplies).not.toBeNull();
		expect(a.spare?.bays.length).toBeGreaterThan(0);
		// The same data, the same draws: the spare's seed, each run's supplies, each raid's seed.
		expect(b.spare?.seed).toBe(a.spare?.seed);
		const first = a.supplies!.place();
		expect(first.length).toBeGreaterThan(0);
		expect(b.supplies!.place()).toEqual(first);
		expect(b.raid!.seed()).toBe(a.raid!.seed());
		// ...and a new run's supplies lie somewhere new.
		expect(a.supplies!.place()).not.toEqual(first);
		// A visit with no arrival: no roam brain, no raids.
		const visit = buildCityRules(cityRulesData(SEARCH, { ...city, arrival: false }), code, built);
		expect(visit.roam).toBeNull();
		expect(visit.raid).toBeNull();
		// The kill switches.
		const off = (q: string) => buildCityRules(cityRulesData(`${SEARCH}&${q}`, city), code, built);
		expect(off('roam=off').roam).toBeNull();
		expect(off('raids=off').raid).toBeNull();
		expect(off('meters=off').supplies).toBeNull();
		expect(off('spare=off').spare).toBeNull();
		expect(off('death=off').spare).toBeNull();
		expect(off('landing=off').raid?.landing).toBe(false);
	});

	it('a server not handed the city builder refuses city data, never building half a city', () => {
		const server = createLocalServer({ guardian: code });
		expect(() => server.receive({ kind: 'world', world: data() })).toThrow(/city/);
		expect(server.rules).toBeNull();
	});

	it('stays out of the boot: the page reaches it through the city chunk, the server is handed it', () => {
		const valueImports = (file: string) =>
			[
				...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(
					/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms
				)
			].map((m) => m[1]);
		for (const file of ['./index.ts', './server.ts', './rules.ts', '../../main.ts'])
			expect(
				valueImports(file).filter((s) => /cityRules|simCity/.test(s!)),
				file
			).toEqual([]);
	});
});

/** The city's data for the test seed. */
function data() {
	return cityRulesData(SEARCH, city);
}

let shared: CitySim | null = null;
/** The test seed's city, built once (each build is most of a second). */
function sim(): CitySim {
	return (shared ??= citySim(SEARCH, SEED, { lowPower: false, graze: data().graze }));
}
