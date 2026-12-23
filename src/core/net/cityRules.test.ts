import { readFileSync } from 'node:fs';
import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { citySim, type CitySim } from '../city/simCity';
import { BOOST_WAKE } from '../city/boostWake';
import { defaultCarryTuning } from '../guardian/carry';
import { defaultGrappleTuning } from '../guardian/grapple';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { createWallet, ECONOMY } from '../economy/economy';
import { supplyDraws, supplySeedStart, supplySeeds, supplyVisit } from '../city/supplies';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import * as onFoot from '../onfoot';
import { simFootWorld, simProtoculture } from '../city/simFoot';
import { protocultureCounts } from '../city/protoculture';
import { createProtoculture } from '../onfoot/protoculture';
import { dollsShown, glintsNow } from '../guardian/windowCut';
import type { LearnedRules } from '../guide/roam';
import { cityLearned, type LearnedCode } from '../mind/cityLearned';
import type { Vec3 } from '../math';
import type { FootWorld } from '../onfoot/world';
import { NO_TEARS } from '../city/reliefRuin';
import type { Ruined } from '../city/ruinSim';
import { cassetteSites } from '../cassette/sites';
import {
	cityRulesData,
	createLocalServer,
	isClientMessage,
	isRulesData,
	servePort,
	type GuardianCode,
	type Port,
	NET_VERSION,
	type Press,
	viewOf
} from '.';
import { SOLO } from '../players/id';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
/** Guardian's code with on foot's (#222), as the page loads it and the worker imports it. */
const afoot: GuardianCode = { ...code, foot: onFoot };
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

/** Every doll still to take (#2425: the run's word). */
const all = () => true;
/** The run's record with building `id` come down and settled (#2425). */
const fellAt = (id: number): Ruined => ({
	buildings: {
		hurt: {
			[id]: { hp: 0, level: 4, wound: true, rumbleAt: 0, fallAt: 4, settled: true, hits: [] }
		},
		pending: []
	},
	tears: NO_TEARS,
	thrown: []
});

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
		server.receive({ kind: 'start', start: { from: 'chase', speed: 150, stages: [] } });
		let tick = 0;
		const viaServer = play(start, (_, input) => {
			const reply = server.receive({
				kind: 'input',
				input: {
					v: NET_VERSION,
					tick: tick++,
					presses: (['transform', 'missile'] as const).filter((p) => input[p]?.()),
					stick: { intent: input.intent(), foot: null },
					held: {
						fire: !!input.fire?.(),
						transformDown: false,
						exitDown: false,
						look: 0,
						aim: null
					}
				}
			});
			expect(reply.step.run).toEqual(viewOf(server.world!, SOLO, server.rules!));
			return server.run!;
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

	it('gives the economy only with the waves: no countdown, no store (#1819)', () => {
		const built = { sim: sim() };
		const rules = (q: string) => buildCityRules(cityRulesData(`${SEARCH}&${q}`, city), code, built);
		expect(rules('economy=on').economy).not.toBeNull();
		expect(rules('economy=on&waves=off').economy).toBeNull();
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
		// Each by the run's place in the sequence (#1980), however many were drawn before.
		const first = a.supplies!.place(1);
		expect(first.length).toBeGreaterThan(0);
		expect(b.supplies!.place(1)).toEqual(first);
		expect(a.supplies!.place(1)).toEqual(first);
		expect(b.raid!.seed(0)).toBe(a.raid!.seed(0));
		// ...and the next run's supplies lie somewhere new.
		expect(a.supplies!.place(3)).not.toEqual(first);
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

	it('sells Protoculture at the depots in every city run: the economy has no off switch (#1777 A)', () => {
		const built = { sim: sim() };
		const on = (q: string) => buildCityRules(cityRulesData(`${SEARCH}${q}`, city), code, built);
		expect(on('').economy).toBe(ECONOMY);
		// The old toggle's words, from a stored pick or an old link, change nothing.
		expect(on('&economy=off').economy).toBe(ECONOMY);
		expect(on('&economy=on').economy).toBe(ECONOMY);
		// A visit with no arrival has the waves' countdown and the store too.
		expect(
			buildCityRules(cityRulesData(SEARCH, { ...city, arrival: false }), code, built).economy
		).toBe(ECONOMY);
		expect(createRun(on(''), 'chase', 150).wallet).toEqual(createWallet());
	});

	it('ships the boost wake, the grapple and the car carried, each with its kill switch (#2476)', () => {
		const built = { sim: sim() };
		const on = (q: string) => buildCityRules(cityRulesData(`${SEARCH}${q}`, city), code, built);
		expect(on('').boostWake?.tuning).toBe(BOOST_WAKE);
		expect(on('').guardian?.tuning.grapple).toBe(defaultGrappleTuning);
		expect(on('').guardian?.tuning.carry).toBe(defaultCarryTuning);
		// The old toggles' words, from an old link, change nothing.
		expect(on('&boostwake=on').boostWake?.tuning).toBe(BOOST_WAKE);
		expect(on('&grapple=on').guardian?.tuning.grapple).toBe(defaultGrappleTuning);
		const noWake = on('&boostwake=off');
		expect(noWake.boostWake).toBeNull();
		expect(noWake.guardian?.tuning.grapple).toBe(defaultGrappleTuning);
		const noGrapple = on('&grapple=off');
		expect(noGrapple.guardian?.tuning.grapple).toBeNull();
		expect(noGrapple.guardian?.tuning.carry).toBeNull();
		expect(noGrapple.boostWake?.tuning).toBe(BOOST_WAKE);
	});

	it('builds on foot, the cassette, repair, the hand and the beacon from data alone (#835 slice 6)', () => {
		const built = { sim: sim() };
		const rules = buildCityRules(data(), afoot, built);
		expect(rules.foot?.code).toBe(onFoot);
		expect(rules.foot?.tuning.faceLook).toBe(true);
		expect(rules.foot?.tramRide).toBe('walk');
		expect(rules.cassette?.sites).toBe(cassetteSites(built.sim.layout));
		expect(rules.cassette?.streets).toBe(built.sim.roam);
		expect(rules.cassette?.spots?.length).toBeGreaterThan(0);
		expect(rules.repair?.racks.length).toBeGreaterThan(0);
		expect(rules.hand).not.toBeNull();
		expect(rules.beacon?.site).not.toBeNull();
		expect(rules.beacon?.cut).not.toBeNull();
		// Reach (#835 slice 7), from the city's own protoculture.
		expect(rules.reach).not.toBeNull();
		// Another sim from the same seed: the same shops, racks, shelf and roofs.
		const other = buildCityRules(data(), afoot, {
			sim: citySim(SEARCH, SEED, { lowPower: false, graze: data().graze })
		});
		expect(other.cassette?.sites).toEqual(rules.cassette?.sites);
		expect(other.cassette?.spots).toEqual(rules.cassette?.spots);
		expect(other.repair?.racks).toEqual(rules.repair?.racks);
		expect(other.beacon?.site).toEqual(rules.beacon?.site);
		expect(other.beacon?.roofs).toEqual(rules.beacon?.roofs);
		// Without on foot's code, Guardian, or with `?foot=off`: none of it.
		const none = (r: RunRules) =>
			[r.foot, r.cassette, r.repair, r.hand, r.beacon].every((x) => x === null);
		expect(none(buildCityRules(data(), code, built))).toBe(true);
		expect(none(buildCityRules(data(), null, built))).toBe(true);
		const off = (q: string) => buildCityRules(cityRulesData(`${SEARCH}&${q}`, city), afoot, built);
		expect(none(off('foot=off'))).toBe(true);
		expect(none(off('guardian=off'))).toBe(true);
		// Each one's kill switch.
		expect(off('cassette=off').cassette).toBeNull();
		expect(off('songrun=off').cassette?.streets).toBeNull();
		expect(off('repair=off').repair).toBeNull();
		expect(off('hand=off').hand).toBeNull();
		expect(off('hand=off').beacon).toBeNull();
		expect(off('beacon=off').beacon).toBeNull();
		expect(off('destroidcut=off').beacon?.cut).toBeNull();
		expect(off('tramride=classic').foot?.tramRide).toBe('classic');
		expect(off('strafe=off').foot?.tuning.faceLook).toBe(false);
	});

	it("stands on the page's own foot world when handed it", () => {
		const s = sim();
		const world = simFootWorld(s, SEARCH, false);
		const rules = buildCityRules(data(), afoot, {
			sim: s,
			foot: world
		});
		expect(rules.foot?.world).toBe(world);
		// Built with no foot world, the rules build their own from the sim.
		expect(buildCityRules(data(), afoot, { sim: s }).foot?.world).not.toBe(world);
	});

	it("walks the pilot the same on the page's foot world and on one a server built from the seed", () => {
		const page = buildCityRules(data(), afoot, {
			sim: sim(),
			foot: simFootWorld(sim(), SEARCH, false)
		});
		const server = buildCityRules(data(), afoot, {
			sim: citySim(SEARCH, SEED, { lowPower: false, graze: data().graze })
		});
		// The pilot out on the street before the record store, walking about it.
		const store = page.cassette!.sites.stores[0]!.at;
		const run = createRun(page, 'chase', 150);
		// Guardian parked on the street beside it, the pilot just out.
		const craft = {
			position: { x: store.x, y: page.guardian!.tuning.parkFootHeight, z: store.z + 6 },
			orientation: run.craft.orientation,
			speed: 0
		};
		const start = {
			...run,
			arrival: run.arrival && { ...run.arrival, phase: 'flight' },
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
			foot: onFoot.createPilot({ x: store.x, y: 0, z: store.z + 2 }, 0),
			footBefore: null,
			lead: null
		} as Run;
		const walk = (rules: RunRules) => {
			let run = start;
			for (let t = 0; t < TICKS; t++) {
				const input: RunInput = {
					launch: () => false,
					intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
					exit: () => t % 70 === 35,
					exitDown: () => false,
					exitUp: () => false,
					drop: () => false,
					foot: () => ({
						forward: Math.sin(t / 19),
						right: Math.cos(t / 31) * 0.5,
						turn: 0.02,
						tilt: 0,
						sprint: t % 80 < 30,
						jump: t % 55 === 10
					})
				};
				run = stepRun(run, input, rules).run;
			}
			return run;
		};
		const here = walk(page);
		expect(walk(server)).toEqual(here);
		expect(here.foot?.position).not.toEqual(start.foot?.position);
	});

	it("builds reach from data alone, reads the page's protoculture when handed it, and the run's fallen buildings (#835 slice 7, #2425)", () => {
		const s = sim();
		const server = buildCityRules(data(), afoot, { sim: s });
		// Beside a building that holds protoculture, at a Battloid's reach.
		const id = [...protocultureCounts(s.layout).keys()][0]!;
		const lot = s.layout.buildings[id]!.lot;
		const at = { x: lot.x0 - 4, y: 0, z: (lot.z0 + lot.z1) / 2 };
		const found = server.reach!.targets(at, 12, all);
		expect(found.some((t) => t.building === id)).toBe(true);
		// The server's own protoculture, made once a city: the finder kept with it.
		expect(buildCityRules(data(), afoot, { sim: s }).reach!.targets).toBe(server.reach!.targets);
		expect(simProtoculture(s, SEARCH, false)).toBe(simProtoculture(s, SEARCH, false));
		// The page's protoculture, the one its pilot collects, from the same city: the same targets.
		const world = simFootWorld(s, SEARCH, false);
		const mine = createProtoculture(world, { offices: true });
		const page = buildCityRules(data(), afoot, { sim: s, foot: world, protoculture: mine });
		expect(page.reach!.targets).not.toBe(server.reach!.targets);
		expect(page.reach!.targets(at, 12, all)).toEqual(found);
		// Its fallen buildings hold nothing to reach in for.
		server.ruins!.stand(fellAt(id), 60_000);
		expect(server.reach!.targets(at, 12, all).some((t) => t.building === id)).toBe(false);
		server.ruins!.stand(undefined, 0);
		expect(server.reach!.targets(at, 12, all)).toEqual(found);
		// No protoculture handed in (the page's foot off), or the switches: no reach.
		expect(buildCityRules(data(), afoot, { sim: s, protoculture: null }).reach).toBeNull();
		const off = (q: string) =>
			buildCityRules(cityRulesData(`${SEARCH}&${q}`, city), afoot, { sim: s });
		expect(off('protoculture=off').reach).toBeNull();
		expect(off('foot=off').reach).toBeNull();
		expect(off('reach=off').reach).toBeNull();
		expect(off('guardian=off').reach).toBeNull();
	});

	it('leaves a building the run felled out of the window dolls: no glint over its rubble (#1619, #2425)', () => {
		const s = sim();
		const on = cityRulesData(SEARCH, city);
		const world = simFootWorld(s, SEARCH, false);
		const standing = createProtoculture(world, { offices: true, windows: true });
		const dolls = standing.windows();
		expect(dolls.length).toBeGreaterThan(0);
		const id = dolls[0]!.building;
		const up = buildCityRules(on, afoot, { sim: s, protoculture: standing });
		expect(up.reach!.windows!(all).map((d) => d.id)).toEqual(dolls.map((d) => d.id));
		const ruined = up;
		ruined.ruins!.stand(fellAt(id), 60_000);
		expect(ruined.reach!.windows!(all).some((d) => d.building === id)).toBe(false);
		const run = { foot: null, mode: null };
		expect(glintsNow(run, ruined, all)).toHaveLength(dolls.length - 1);
		expect(dollsShown(run, ruined, all).some((d) => d.building === id)).toBe(false);
		ruined.ruins!.stand(undefined, 0);
	});

	it('steps the buildings that come down (#454, #2425), on the page and a server alike; `?buildings=off`, none do', () => {
		const s = sim();
		const rules = buildCityRules(data(), afoot, { sim: s });
		const id = s.layout.buildings.findIndex((b) => !b.depot);
		// The server's own foot world: closed over the rubble, and open again for a run it stands in.
		const { x0, x1, z0, z1 } = s.layout.buildings[id]!.lot;
		const at = () =>
			(rules.foot!.world as FootWorld).at((x0 + x1) / 2, (z0 + z1) / 2, 0).includes(id);
		expect(at()).toBe(true);
		rules.ruins!.stand(fellAt(id), 60_000);
		expect(at()).toBe(false);
		expect(rules.ruins!.fallen(id)).toBe(true);
		rules.ruins!.stand(undefined, 0);
		expect(at()).toBe(true);
		const off = buildCityRules(cityRulesData(`${SEARCH}&buildings=off`, city), afoot, { sim: s });
		expect(off.ruins).toBeNull();
	});

	it('breaks the glass (#363, #2425), on the page and a server alike; `?glass=off`, only rounds do', () => {
		const s = sim();
		const pane = s.roam.panes!.ofBuilding(s.layout.buildings.findIndex((b) => !b.depot))[0]!;
		const at = { x: pane.x + pane.out[0], y: pane.y, z: pane.z + pane.out[1] };
		const broken = (search: string) => {
			const rules = buildCityRules(cityRulesData(search, city), afoot, { sim: s });
			const run = createRun(rules, 'chase');
			const blast = { intruderFire: { shots: [], blasts: [at] } };
			const step = { run, contact: null, hit: null, ...blast };
			return (rules.glass?.step(run, step, rules) ?? step).run.broken ?? [];
		};
		expect(broken(SEARCH)).toContain(pane.id);
		expect(broken(`${SEARCH}&glass=off`)).toEqual([]);
	});

	it('gives the roam brain the learned minds when their code is handed in, hearing the alarm list (#835 slice 7)', () => {
		// The minds are made once a city, and kept: no other test hands the shared city any.
		const s = sim();
		const made: { layout: unknown; alarms: () => readonly { at: Vec3 }[]; windows: boolean }[] = [];
		const minds: LearnedRules = { step: () => null };
		const learned = {
			net: {},
			create: (
				_net: unknown,
				layout: unknown,
				alarms: () => readonly { at: Vec3 }[],
				windows = true
			) => {
				made.push({ layout, alarms, windows });
				return minds;
			}
		} as unknown as LearnedCode;
		const q = `${SEARCH}&regultai=off`;
		const d = cityRulesData(q, city);
		const rules = buildCityRules(d, code, { sim: s, learned });
		expect(rules.roam?.learned).toBe(minds);
		expect(made).toHaveLength(1);
		expect(made[0]!.layout).toBe(s.layout);
		expect(made[0]!.alarms()).toEqual([]);
		expect(made[0]!.windows).toBe(true);
		// Built again: the same minds, made once.
		expect(buildCityRules(d, code, { sim: s, learned }).roam?.learned).toBe(minds);
		expect(made).toHaveLength(1);
		// No code (the server, or the page before the chunk is in): the rules roam alone.
		expect(buildCityRules(d, code, { sim: s }).roam?.learned).toBeUndefined();
		// The Regult on the Glaug's mind (standard), or learned enemies off: no minds either.
		expect(buildCityRules(data(), code, { sim: s, learned }).roam?.learned).toBeUndefined();
		const off = cityRulesData(`${q}&learned=off`, city);
		expect(buildCityRules(off, code, { sim: s, learned }).roam?.learned).toBeUndefined();
		// Window sight's kill switch reaches the minds' eyes; another city, its own set, no alarm handed in.
		const blind = { layout: s.layout } as CitySim;
		expect(cityLearned(blind, learned, `${q}&windowsight=off`)).toBe(minds);
		expect(made[1]!.windows).toBe(false);
		expect(made[1]!.alarms()).toEqual([]);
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
