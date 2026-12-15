// Three record stores and three boomboxes (#1482): the song is a choice of
// route. Where they stand in real cities, and how the discs and boomboxes
// behave in a run, on fakes: three of each along one street.
import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { macrossCity } from '../city/levels';
import { gap } from '../city/placement';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { ALERT } from '../guide/alert';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { METERS } from '../meters/meters';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import type { Vec3 } from '../math';
import {
	buildingFell,
	createRun,
	silenceStereo,
	stepRun,
	tapeNow,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import * as cassette from './cassette';
import { CASSETTE, createCassette } from './cassette';
import { cassetteSites, type CassetteSites, type Shop } from './sites';
import * as sitesCode from './sites';
import { checkSites } from './sites.checks';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = roamWorld(layout, cityWorld(layout));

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
	sign: null,
	top: 0.758,
	yaw: 0
});
const z = () => boulevard - 30;
// Fakes: three record stores (buildings 1 to 3) and three radio shops (4 to 6), along one street.
const sites: CassetteSites = {
	stores: [20, 220, 420].map((x, i) => shop(1 + i, { x, y: 0, z: z() })),
	stereos: [60, 260, 460].map((x, i) => shop(4 + i, { x, y: 0, z: z() }))
} as CassetteSites;

const r: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	roam: roamRules(world, undefined, null, ALERT),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	meters: METERS,
	// No beat (#748) and no insert click (#881): the song holds at once.
	cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, leadMs: 0, insertMs: 0 } }
};

/** Parked on the boulevard, the pilot out at `at`, the intruder loose `away` metres up the street. */
function standing(at: Vec3, away = 300): Run {
	const run = createRun(r, 'chase', 150);
	const lead = startRoam(
		{ ...run.lead!, position: { x: away, y: 48, z: boulevard }, travelled: route.total },
		r.roam!
	);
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
		lead
	} as Run;
}

/** The pilot moved to `at`, on foot. */
const to = (run: Run, at: Vec3): Run => ({ ...run, foot: onFootCode.createPilot(at, 0) });

const press = (on: number[]): RunInput => {
	let step = -1;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		exit: () => on.includes(step),
		foot: () => onFootCode.STAND_STILL
	};
};

/** `n` steps, the Use pressed on the first. */
function use(run: Run, n = 2): Run {
	const input = press([0]);
	for (let i = 0; i < n; i++) run = stepRun(run, input, r).run;
	return run;
}

/** `n` steps, nothing pressed. */
function wait(run: Run, n: number): Run {
	const input = press([]);
	for (let i = 0; i < n; i++) run = stepRun(run, input, r).run;
	return run;
}

/** A run's cassette keeps one record per shop (#1482): checked first, so a case fails on it if not. */
function perShop(c: unknown): void {
	const st = c as { stores?: unknown[]; stereos?: unknown[] } | undefined;
	expect(st?.stores?.length, 'a record per record store').toBe(3);
	expect(st?.stereos?.length, 'a record per radio shop').toBe(3);
}

// Absent, the shield's capacity is the tuning's (#444).
const ticks = (run: Run) => run.meters!.gun.max - METERS.gun.base;

describe('three record stores and three boomboxes in every city (#1482)', () => {
	const seeds = [1, 7];

	it('places three record stores, each under its own RECORDS or MUSIC sign, and three radio shops under RADIO or ELECTRONICS', () => {
		for (const seed of seeds) {
			const city = macrossCity(seed);
			const s = cassetteSites(city)!;
			expect(s.stores?.length, `seed ${seed} record stores`).toBe(CASSETTE.shops ?? 3);
			expect(s.stereos?.length, `seed ${seed} radio shops`).toBe(3);
			const buildings = new Set([...s.stores, ...s.stereos].map((x) => x.building));
			expect(buildings.size, `seed ${seed}: six different buildings`).toBe(6);
			checkSites(city, s, `seed ${seed}`);
		}
	});

	it('spreads them: no two record stores and no two radio shops within the minimum spacing, and no record store beside a radio shop', () => {
		const least = (CASSETTE.spacing ?? 0) * Math.min(...(sitesCode.SPACING_STEPS ?? [NaN]));
		expect(least, 'the minimum spacing').toBeGreaterThanOrEqual(300);
		for (const seed of seeds) {
			const city = macrossCity(seed);
			const s = cassetteSites(city)!;
			expect(s.stores?.length).toBe(3);
			const lot = (x: Shop) => city.buildings[x.building]!.lot;
			for (const kind of [s.stores, s.stereos])
				for (let i = 0; i < kind.length; i++)
					for (let j = i + 1; j < kind.length; j++)
						expect(gap(lot(kind[i]!), lot(kind[j]!)), `seed ${seed}`).toBeGreaterThanOrEqual(least);
			for (const store of s.stores)
				for (const stereo of s.stereos)
					expect(gap(lot(store), lot(stereo)), `seed ${seed}`).toBeGreaterThan(
						CASSETTE.apart * 0.6
					);
		}
	});

	it('lays them out the same for the same city seed (a death keeps the city), and differently in a new game', () => {
		const a = cassetteSites(macrossCity(1))!;
		expect(a.stores?.length).toBe(3);
		// The same seed, laid out afresh: the same shops.
		expect(cassetteSites(macrossCity(1))).toEqual(a);
		// A fresh game is a new city seed: the shops move.
		const b = cassetteSites(macrossCity(7))!;
		const where = (s: CassetteSites) => [...s.stores, ...s.stereos].map((x) => x.building);
		expect(where(b)).not.toEqual(where(a));
	});
});

describe('the discs and boomboxes in a run (#1482)', () => {
	it('starts every run, and every retry after a death, with each disc on its shelf and each boombox standing', () => {
		const first = createRun(r, 'chase', 150);
		perShop(first.cassette);
		expect(first.cassette!.stores.every((s) => s.disc)).toBe(true);
		expect(first.cassette!.stereos.every((s) => s.standing)).toBe(true);
		// A disc taken, then a death: the retry has every disc back, in the same shops.
		const taken = use(standing(sites.stores[1]!.at));
		expect(taken.cassette!.stores[1]!.disc).toBe(false);
		const retry = createRun(r, 'chase', 150);
		expect(retry.cassette).toEqual(first.cassette);
		expect(r.cassette!.sites.stores[1]).toBe(sites.stores[1]);
	});

	it('plays any disc in any boombox', () => {
		perShop(createRun(r, 'chase', 150).cassette);
		for (let i = 0; i < 3; i++)
			for (let j = 0; j < 3; j++) {
				const carried = use(standing(sites.stores[i]!.at));
				expect(carried.cassette!.phase, `disc ${i}`).toBe('carried');
				expect(carried.cassette!.stores.map((s) => s.disc)).toEqual([0, 1, 2].map((k) => k !== i));
				const playing = use(to(carried, sites.stereos[j]!.at), 1);
				expect(playing.cassette, `disc ${i} in boombox ${j}`).toMatchObject({
					phase: 'playing',
					on: j
				});
				// The song is heard from that boombox: the held come to stand before it.
				const hold = playing.lead!.transfix?.hold;
				expect(hold, `disc ${i} in boombox ${j}`).toBeDefined();
				expect(Math.abs(hold!.x - sites.stereos[j]!.at.x)).toBeLessThan(60);
			}
	});

	it('carries one disc at a time, with one tick on every bar, as before', () => {
		const run = standing(sites.stores[0]!.at);
		perShop(run.cassette);
		const carried = use(run);
		expect(carried.cassette!.phase).toBe('carried');
		expect(ticks(carried)).toBe(1);
		// Beside another record store with its disc: nothing to take while one is carried.
		const there = to(carried, sites.stores[2]!.at);
		expect(tapeNow(there, r)).toBeNull();
		const pressed = use(there);
		expect(pressed.cassette!.stores[2]!.disc).toBe(true);
		expect(ticks(pressed)).toBe(1);
		// Played, the tick is spent.
		expect(ticks(use(to(carried, sites.stereos[2]!.at), 1))).toBe(0);
	});

	it('keeps the disc and its tick when one boombox of three falls, and gives the tick back when the last does (#1565)', () => {
		perShop(createRun(r, 'chase', 150).cassette);
		const carried = use(standing(sites.stores[0]!.at));
		const one = wait(buildingFell(carried, r, sites.stereos[0]!.building), 1);
		expect(one.cassette!.phase).toBe('carried');
		expect(one.cassette!.stereos.map((s) => s.standing)).toEqual([false, true, true]);
		expect(ticks(one)).toBe(1);
		const two = wait(buildingFell(one, r, sites.stereos[1]!.building), 1);
		expect(two.cassette!.phase).toBe('carried');
		expect(ticks(two)).toBe(1);
		// The last one down: nothing left to play it on, and its tick goes back.
		const none = wait(buildingFell(two, r, sites.stereos[2]!.building), 1);
		expect(none.cassette!.phase).toBe('silent');
		expect(ticks(none)).toBe(0);
	});

	it('plays one song at a time: other boomboxes and shelves wait; its boombox destroyed, the held wake and another disc plays it again, holding them anew', () => {
		perShop(createRun(r, 'chase', 150).cassette);
		const carried = use(standing(sites.stores[0]!.at));
		const playing = use(to(carried, sites.stereos[0]!.at), 1);
		expect(playing.cassette!.on).toBe(0);
		expect(playing.lead!.transfix!.state).toBe('held');
		// While it plays, the other boomboxes and the other shelves offer nothing.
		expect(tapeNow(to(playing, sites.stereos[1]!.at), r)).toBeNull();
		expect(tapeNow(to(playing, sites.stores[1]!.at), r)).toBeNull();
		// Its boombox destroyed: the song cuts out, the held wake, and the run goes on with two discs and two boomboxes.
		const cut = silenceStereo(playing);
		expect(cut.cassette).toMatchObject({ phase: 'shelf', on: null });
		expect(cut.cassette!.stereos.map((s) => s.standing)).toEqual([false, true, true]);
		expect(cut.lead!.transfix!.state).toBe('woken');
		// Another disc, another boombox: the song again, and the woken held anew.
		expect(tapeNow(to(cut, sites.stores[1]!.at), r)).toBe('take');
		const again = use(to(use(to(cut, sites.stores[1]!.at)), sites.stereos[2]!.at), 1);
		expect(again.cassette).toMatchObject({ phase: 'playing', on: 2 });
		expect(again.lead!.transfix!.state).toBe('held');
		// The destroyed one is no boombox: carrying a disc there does nothing.
		const third = use(to(cut, sites.stores[2]!.at));
		expect(tapeNow(to(third, sites.stereos[0]!.at), r)).toBeNull();
	});

	it('loses the song for the run only when every source is gone', () => {
		const run = standing(sites.stores[0]!.at);
		perShop(run.cassette);
		// Two record stores down before their discs are taken: the third still has one.
		let stores = buildingFell(run, r, sites.stores[0]!.building);
		stores = buildingFell(stores, r, sites.stores[1]!.building);
		expect(stores.cassette!.phase).toBe('shelf');
		expect(stores.cassette!.stores.map((s) => s.disc)).toEqual([false, false, true]);
		expect(buildingFell(stores, r, sites.stores[2]!.building).cassette!.phase).toBe('silent');
		// Every boombox down, every disc still on its shelf: no song.
		let stereos = buildingFell(run, r, sites.stereos[0]!.building);
		stereos = buildingFell(stereos, r, sites.stereos[1]!.building);
		expect(stereos.cassette!.phase).toBe('shelf');
		expect(buildingFell(stereos, r, sites.stereos[2]!.building).cassette!.phase).toBe('silent');
	});

	it('sends a disc put down home to the shelf it came from (#924)', () => {
		const c = createCassette(sites);
		perShop(c);
		const taken = cassette.takeDisc(c, 1);
		const home = cassette.shelveDisc({ ...taken, phase: 'dropped' });
		expect(home.phase).toBe('shelf');
		expect(home.stores.map((s) => s.disc)).toEqual([true, true, true]);
	});

	it('shows each disc and each boombox as the run has it, for the radar and the shops', () => {
		const c = createCassette(sites);
		perShop(c);
		const playing = cassette.playDisc(cassette.takeDisc(c, 2), 1, 0);
		const lost = cassette.stereoLost(playing);
		expect(cassette.cassetteShown(playing)).toEqual({
			discs: [true, true, false],
			stereos: ['shelf', 'playing', 'shelf'],
			loose: false
		});
		expect(cassette.cassetteShown(lost)).toEqual({
			discs: [true, true, false],
			stereos: ['shelf', 'silent', 'shelf'],
			loose: false
		});
		expect(cassette.cassetteShown(cassette.takeDisc(lost, 0)).loose).toBe(true);
	});
});
