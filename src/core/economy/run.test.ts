// The endless-waves economy in a run (#1616): dolls into the wallet, the
// countdown between waves, the depot's store in it, and Ready.
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { BEACON, type BeaconSite } from '../beacon/beacon';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { DEATH, hullBar, hullStruck } from '../death/death';
import { REPAIR, type Rack } from '../depot/repair';
import type { StoreConsole } from '../depot/console';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { boulevardZ, leadRoute } from '../guide/route';
import { FRESH_TICK, gunBar, METERS } from '../meters/meters';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { PRESSES } from '../net/messages';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	buildingFell,
	collectDoll,
	collectProtoculture,
	countdownLeft,
	createRun,
	deathTuningOf,
	dollNew,
	dollShown,
	roofDollsOut,
	hullMax,
	stepRun,
	storeNow,
	storeRefusal,
	waveTuning,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { WAVES } from '../waves/waves';
import type { Vec3 } from '../math';
import {
	afterDeath,
	ECONOMY,
	NO_LEVELS,
	podTicks,
	STORE_ITEMS,
	type Goods,
	type StoreItem
} from './economy';
import type { DollOrder } from './dolls';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rack: Rack = { building: 3, at: { x: 40, y: 0, z: boulevard - 20 } };
/** The store's console (#2176) in the same depot, 10 m along from the rack, its screens to the street. */
const desk: StoreConsole = {
	building: 3,
	room: 'depot',
	at: { x: 50, y: 0, z: boulevard - 20, yaw: Math.PI / 2 }
};
const site: BeaconSite = { building: 1, at: { x: -400, y: 0, z: boulevard - 30 }, yaw: 0 };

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
	waves: WAVES,
	repair: { racks: [rack], tuning: REPAIR },
	hand: null,
	beacon: { site, roofs: [], post: () => null, tuning: BEACON },
	economy: ECONOMY,
	consoles: [desk]
};

/** Parked on the boulevard, the pilot out at `at`, the first wave cleared `ms` ago, `dolls` held. */
function between(at: Vec3, dolls: number, ms = 0, over: Partial<Run> = {}): Run {
	const run = createRun(r, 'chase', 150);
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
		waves: { ...run.waves!, phase: 'quiet', phaseMs: ms, escorts: [] },
		wallet: { dolls, levels: NO_LEVELS },
		...over
	} as Run;
}

/** Buys `items` on the first step, Ready on the step `readyOn`. */
function shopper(items: StoreItem[], readyOn = -1): RunInput {
	let step = -1;
	const asked = new Set<Goods>(items);
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		foot: () => onFootCode.STAND_STILL,
		buy: (item) => step === 0 && asked.delete(item),
		ready: () => step === readyOn
	};
}

const atDesk = { x: desk.at.x + 1.2, y: 0, z: desk.at.z };
const farOff = { x: rack.at.x + 60, y: 0, z: rack.at.z };

describe('the economy in a run (#1616)', () => {
	it('starts every run with an empty wallet, and none with it off', () => {
		expect(createRun(r, 'chase', 150).wallet).toEqual({ dolls: 0, levels: NO_LEVELS });
		expect(createRun({ ...r, economy: null }, 'chase', 150).wallet).toBeUndefined();
	});

	it('puts a doll’s worth in the wallet and leaves the bars as they were', () => {
		const run = createRun(r, 'chase', 150);
		const after = collectDoll(run, r, '12.3');
		expect(after.wallet?.dolls).toBe(2);
		// A rooftop or window doll is worth 4 (#1822).
		expect(collectDoll(run, r, '12.r').wallet?.dolls).toBe(4);
		expect(collectDoll(run, r, '12.w').wallet?.dolls).toBe(4);
		expect(after.meters).toEqual(run.meters);
		expect(after.shield).toEqual(run.shield);
		// Off, a doll is a tick on every bar as before (#444).
		const off = createRun({ ...r, economy: null }, 'chase', 150);
		const raised = collectDoll(off, { ...r, economy: null }, 'p1');
		expect(raised.meters!.missiles.max).toBe(off.meters!.missiles.max + 1);
	});

	it('runs the countdown for its 75 s in the quiet between waves (#2177)', () => {
		expect(ECONOMY.countdownMs).toBe(75_000);
		expect(waveTuning(r)!.quietMs).toBe(ECONOMY.countdownMs);
		expect(waveTuning(r)).toBe(waveTuning(r));
		expect(waveTuning({ ...r, economy: null })).toBe(WAVES);
		expect(countdownLeft(between(farOff, 0, 0), r)).toBe(75);
		expect(countdownLeft(between(farOff, 0, 30_500), r)).toBe(45);
		expect(countdownLeft(between(farOff, 0, 0), { ...r, economy: null })).toBeNull();
	});

	it('pauses the countdown in single player while at the store, and Ready still ends it (#2177)', () => {
		let run = between(atDesk, 5, 10_000);
		const input = shopper([]);
		for (let k = 0; k < 60; k++) run = stepRun(run, input, r).run;
		expect(run.waves?.phase).toBe('quiet');
		expect(run.waves?.phaseMs).toBe(10_000);
		// Ready still ends the countdown even while standing at the store.
		const readyStep = stepRun(run, shopper([], 0), r);
		expect(readyStep.store?.ready).toBe(true);
		const next = stepRun(readyStep.run, input, r);
		expect(next.run.waves?.phase).toBe('rumble');
		expect(next.waves?.rumble).toBe(true);
		// Away from the store, the countdown runs as usual.
		let away = between(farOff, 5, 10_000);
		for (let k = 0; k < 60; k++) away = stepRun(away, input, r).run;
		expect(away.waves?.phaseMs).toBeGreaterThan(10_000);
		// Co-op keeps the countdown running even while at the store.
		let coopRun = between(atDesk, 5, 10_000);
		const coop = { ...r, players: 2 };
		for (let k = 0; k < 60; k++) coopRun = stepRun(coopRun, input, coop).run;
		expect(coopRun.waves?.phase).toBe('quiet');
		expect(coopRun.waves?.phaseMs).toBeGreaterThan(10_000);
		// The storepause kill switch keeps the countdown running in single player.
		let noPauseRun = between(atDesk, 5, 10_000);
		const noPause = { ...r, economy: { ...ECONOMY, pauseInStore: false } };
		for (let k = 0; k < 60; k++) noPauseRun = stepRun(noPauseRun, input, noPause).run;
		expect(noPauseRun.waves?.phase).toBe('quiet');
		expect(noPauseRun.waves?.phaseMs).toBeGreaterThan(10_000);
	});

	it('opens the store only at a depot in the countdown', () => {
		expect(storeNow(between(atDesk, 5), r)).toBe(desk.building);
		expect(storeNow(between(farOff, 5), r)).toBeNull();
		const fighting = between(atDesk, 5, 0);
		expect(
			storeNow({ ...fighting, waves: { ...fighting.waves!, phase: 'fighting' } }, r)
		).toBeNull();
	});

	it('stays shut in the room and at the toolkit rack until the pilot steps up to the console (#2176)', () => {
		expect(storeNow(between({ x: rack.at.x + 2, y: 0, z: rack.at.z }, 5), r)).toBeNull();
		expect(storeNow(between({ x: desk.at.x + 3, y: 0, z: desk.at.z }, 5), r)).toBeNull();
		// On another floor over it: not at it.
		expect(storeNow(between({ ...atDesk, y: 4.5 }, 5), r)).toBeNull();
		// No console, no store.
		expect(storeNow(between(atDesk, 5), { ...r, consoles: null })).toBeNull();
	});

	for (const room of ['depot', 'bunker'] as const)
		it(`opens as the pilot walks up to the ${room}'s console, shuts as they leave, and opens again (#2176)`, () => {
			// The bunker's console 27.5 m under the street, on a floor of its own.
			const y = room === 'bunker' ? -27.5 : 0;
			const at = { ...desk.at, y };
			const floor = box({ x: 50, y: y - 1, z: at.z }, { x: 20, y: 1, z: 20 });
			const rules: RunRules = {
				...r,
				consoles: [{ building: 3, room, at }],
				foot: { ...r.foot!, world: { near: () => [floor] } }
			};
			let run = between({ x: at.x + 6, y, z: at.z }, 20);
			// Facing the console (-x), walking on and back off it, no press but the stick.
			run = { ...run, foot: { ...run.foot!, yaw: -Math.PI / 2, facing: -Math.PI / 2 } };
			const go = (forward: number, buy: StoreItem | null = null): RunInput => ({
				...shopper([]),
				foot: () => ({ ...onFootCode.STAND_STILL, forward }),
				buy: (item) => item === buy
			});
			const walk = (forward: number, open: boolean) => {
				let k = 0;
				for (; k < 300 && (storeNow(run, rules) !== null) !== open; k++)
					run = stepRun(run, go(forward), rules).run;
				expect(k, `${open ? 'opened' : 'shut'} on the way`).toBeGreaterThan(0);
				expect(storeNow(run, rules)).toBe(open ? 3 : null);
			};
			walk(1, true);
			// Before the console, not past it at the toolkit's rack.
			expect(run.foot!.position.x).toBeGreaterThan(at.x);
			const bought = stepRun(run, go(0, 'rate'), rules);
			expect(bought.store?.bought).toBe('rate');
			run = bought.run;
			walk(-1, false);
			expect(stepRun(run, go(0, 'damage'), rules).store?.refused?.why).toBe('closed');
			walk(1, true);
		});

	it('sells a salvo restock into the bay wherever the Veritech is parked', () => {
		const run = between(atDesk, 5);
		const empty = {
			...run,
			meters: { ...run.meters!, missiles: { ...run.meters!.missiles, level: 0 } }
		};
		const s = stepRun(empty, shopper(['swarm']), r);
		expect(s.store?.bought).toBe('swarm');
		expect(s.run.wallet?.dolls).toBe(5 - ECONOMY.prices.swarm);
		expect(s.run.meters!.missiles.level).toBeGreaterThan(0);
	});

	it('refuses what the wallet cannot pay for, or what has nowhere to go, and charges nothing', () => {
		const short = stepRun(between(atDesk, 1), shopper(['rate']), r);
		expect(short.store?.refused).toEqual({ item: 'rate', why: 'short' });
		expect(short.run.wallet?.dolls).toBe(1);
		// A full salvo bay takes no more.
		const full = stepRun(between(atDesk, 9), shopper(['swarm']), r);
		expect(full.store?.refused).toEqual({ item: 'swarm', why: 'full' });
		expect(full.run.wallet?.dolls).toBe(9);
		// Away from a depot the store is shut.
		const shut = stepRun(between(farOff, 9), shopper(['rockets']), r);
		expect(shut.store?.refused?.why).toBe('closed');
	});

	it('sells a rocket after the disc’s tick only when none is loaded (#2711)', () => {
		const buy = (level: number) => {
			const run = between(atDesk, 20);
			const bay = { ...run.meters!, bay: 'dumbfire' as const };
			const meters = { ...bay, missiles: { ...bay.missiles, level } };
			// The disc went down with its tick spent (#2710), and is taken up again.
			const got = collectProtoculture({ ...run, meters }, r, { ...FRESH_TICK, missiles: 0 });
			return stepRun(got, shopper(['rockets']), r);
		};
		const spent = buy(0);
		expect(spent.store?.bought).toBe('rockets');
		expect(spent.run.meters!.missiles.level).toBe(spent.run.meters!.missiles.max);
		const loaded = buy(METERS.missiles.base);
		expect(loaded.store?.refused).toEqual({ item: 'rockets', why: 'full' });
		expect(loaded.run.wallet?.dolls).toBe(20);
	});

	it('sells gun capacity: three more ticks on the pod’s meter, filled, a level the wallet keeps', () => {
		const run = between(atDesk, 10);
		const s = stepRun(run, shopper(['capacity']), r);
		expect(s.store?.bought).toBe('capacity');
		// The level is the upgrade (#1981): the bar reads it, the machine's own max stays.
		expect(gunBar(s.run.meters!, podTicks(s.run.wallet, r.economy))).toEqual({
			level: run.meters!.gun.max + ECONOMY.capacityTicks,
			max: run.meters!.gun.max + ECONOMY.capacityTicks
		});
		expect(s.run.meters!.gun.max).toBe(run.meters!.gun.max);
		expect(s.run.meters!.missiles.max).toBe(run.meters!.missiles.max);
		expect(s.run.wallet).toEqual({ dolls: 4, levels: { ...NO_LEVELS, capacity: 1 } });
	});

	it('refuses a maxed line, charging nothing (#1822)', () => {
		const run = between(atDesk, 50, 0, {
			wallet: { dolls: 50, levels: { ...NO_LEVELS, armour: 3 } }
		});
		const s = stepRun(run, shopper(['armour']), r);
		expect(s.store?.refused).toEqual({ item: 'armour', why: 'maxed' });
		expect(s.run.wallet?.dolls).toBe(50);
	});

	it('gives armour plating one more hull hit a level, read as the hull’s maximum (#1823)', () => {
		const run = between(atDesk, 0);
		expect(hullMax(run, r)).toBe(DEATH.hullHits);
		for (let k = 1; k <= 3; k++) {
			const plated = { ...run, wallet: { dolls: 0, levels: { ...NO_LEVELS, armour: k } } };
			expect(hullMax(plated, r)).toBe(DEATH.hullHits + k);
			expect(deathTuningOf(plated, r)!.hullHits).toBe(DEATH.hullHits + k);
			// #1823's hull row reads the plated maximum through the death rules.
			expect(hullBar(plated.death, deathTuningOf(plated, r)!).max).toBe(DEATH.hullHits + k);
		}
		expect(hullMax(run, { ...r, economy: null })).toBe(DEATH.hullHits);
	});

	it('takes three hull hits more to lose a fully plated machine', () => {
		const plated = { dolls: 0, levels: { ...NO_LEVELS, armour: 3 } };
		const run = { ...between(farOff, 0), wallet: plated };
		let death = run.death;
		const at = run.craft.position;
		for (let k = 0; k < 5; k++)
			death = hullStruck(death, k * 1000, at, deathTuningOf({ wallet: plated }, r)!);
		expect(death.mia).toBeNull();
		death = hullStruck(death, 6000, at, deathTuningOf({ wallet: plated }, r)!);
		expect(death.mia).not.toBeNull();
	});

	it('sells the beacon into an empty hand, one in the city at a time', () => {
		const run = between(atDesk, 40, 0, {
			beacon: { ...createRun(r, 'chase', 150).beacon!, phase: 'spent' }
		});
		const s = stepRun(run, shopper(['beacon']), r);
		expect(s.store?.bought).toBe('beacon');
		expect(s.run.beacon?.phase).toBe('carried');
		expect(s.run.wallet?.dolls).toBe(40 - ECONOMY.prices.beacon);
		expect(s.run.wallet?.beacon).toBe('held');
		// Carrying one, the store sells no second.
		expect(storeRefusal(s.run, r, 'beacon')).toBe('full');
	});

	it('keeps a bought beacon that went home for its buyer, free at any depot (#1822 review 3)', () => {
		const shelf = createRun(r, 'chase', 150).beacon!;
		// Bought, dropped, and gone home to its shelf unspent.
		const home = between(atDesk, 3, 0, {
			beacon: { ...shelf, phase: 'shelf' },
			wallet: { dolls: 3, levels: NO_LEVELS, beacon: 'held' }
		});
		const owed = stepRun(home, shopper([]), r).run;
		expect(owed.wallet?.beacon).toBe('owed');
		const s = stepRun(owed, shopper(['beacon']), r);
		expect(s.store?.bought).toBe('beacon');
		expect(s.run.wallet?.dolls).toBe(3);
		expect(s.run.beacon?.phase).toBe('carried');
		expect(s.run.wallet?.beacon).toBe('held');
		// Planted (spent), the claim goes: the next one costs again.
		const planted = stepRun(
			{
				...s.run,
				beacon: {
					...s.run.beacon!,
					phase: 'spent',
					planted: { at: { x: 0, y: 20, z: 0 }, building: 5, clock: 0 }
				}
			},
			shopper([]),
			r
		).run;
		expect(planted.wallet?.beacon).toBeUndefined();
	});

	describe('its shop falls while a bought beacon waits for its buyer (#3205)', () => {
		const buy = (run: Run) => stepRun(run, shopper(['beacon']), r);
		const idle = (run: Run) => stepRun(run, shopper([]), r).run;
		/** Bought and gone home to its shelf unspent, the claim as the last step left it. */
		const home = (claim: 'held' | 'owed') =>
			between(atDesk, 24, 0, {
				beacon: { ...createRun(r, 'chase', 150).beacon!, phase: 'shelf' },
				wallet: { dolls: 24, levels: NO_LEVELS, beacon: claim }
			});
		const planted = { at: { x: 0, y: 20, z: 0 }, building: 5, clock: 0 };

		it('still owes it, free at any depot', () => {
			const fallen = idle(buildingFell(idle(home('held')), r, site.building));
			expect(fallen.beacon?.phase).toBe('spent');
			expect(fallen.wallet?.beacon).toBe('owed');
			const s = buy(idle(fallen));
			expect(s.store?.bought).toBe('beacon');
			expect(s.run.wallet).toEqual({ dolls: 24, levels: NO_LEVELS, beacon: 'held' });
			expect(s.run.beacon?.phase).toBe('carried');
		});

		it('owes it too when the shop falls before the buyer’s own step has seen it home', () => {
			// Co-op: a teammate's step this tick sent it home and brought the shop down.
			const fallen = idle(buildingFell(home('held'), r, site.building));
			expect(fallen.wallet?.beacon).toBe('owed');
		});

		it('is owed once: planted, the next one costs again', () => {
			const got = buy(buildingFell(home('owed'), r, site.building)).run;
			const strike = idle({ ...got, beacon: { ...got.beacon!, phase: 'spent', planted } });
			expect(strike.wallet?.beacon).toBeUndefined();
			expect(buy(strike).run.wallet?.dolls).toBe(24 - ECONOMY.prices.beacon);
		});

		it('drops the claim when somebody else takes it, or plants it unseen', () => {
			const run = home('owed');
			const taken = idle({ ...run, beacon: { ...run.beacon!, phase: 'carried', heldBy: 'ben' } });
			expect(taken.wallet?.beacon).toBeUndefined();
			const used = idle({ ...run, beacon: { ...run.beacon!, phase: 'spent', planted } });
			expect(used.wallet?.beacon).toBeUndefined();
		});

		it('drops the claim with its buyer’s death', () => {
			const fallen = idle(buildingFell(home('owed'), r, site.building));
			const dead = idle({ ...fallen, wallet: afterDeath(fallen.wallet!, 2) });
			expect(dead.wallet?.beacon).toBeUndefined();
			expect(buy(dead).run.wallet?.dolls).toBe(24 - ECONOMY.prices.beacon);
		});
	});

	it('ends the countdown on Ready: the rumble follows on the next step', () => {
		const run = between(farOff, 0, 1000);
		const s = stepRun(run, shopper([], 0), r);
		expect(s.store?.ready).toBe(true);
		const next = stepRun(s.run, shopper([]), r);
		expect(next.run.waves?.phase).toBe('rumble');
		expect(next.waves?.rumble).toBe(true);
	});

	it('keeps the dolls across waves', () => {
		// A second before zero the countdown still runs...
		let run = between(farOff, 7, ECONOMY.countdownMs - 1000);
		const input = shopper([]);
		for (let k = 0; k < 30; k++) run = stepRun(run, input, r).run;
		expect(run.waves?.phase).toBe('quiet');
		// ...and at zero the next wave comes, the dolls still held.
		for (let k = 0; k < 40; k++) run = stepRun(run, input, r).run;
		expect(run.waves?.phase).toBe('rumble');
		expect(run.wallet?.dolls).toBe(7);
	});

	it('sends each buy and Ready over the wire as a press', () => {
		for (const p of [
			'buySwarm',
			'buyRockets',
			'buyBeacon',
			'buyRate',
			'buyCapacity',
			'buyDamage',
			'buyArmour',
			'ready'
		] as const)
			expect(PRESSES).toContain(p);
		let buys = new Set<Goods>(['rockets']);
		const source: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
			buy: (item) => buys.delete(item),
			ready: () => true
		};
		const record = sampleInput(source, 0, { stick: false, skip: false });
		expect(record.presses).toEqual(['buyRockets', 'ready']);
		const l = createLatch();
		latch(l, record);
		const replay = replayInput(l, record);
		expect(STORE_ITEMS.filter((i) => replay.buy!(i))).toEqual(['rockets']);
		expect(replay.ready!()).toBe(true);
		expect(replay.ready!()).toBe(false);
		buys = new Set();
	});
});

// #1981: the wallet is the only source of the gun capacity upgrade.
describe('gun capacity on the wallet alone (#1981)', () => {
	const bar = (run: Run) => gunBar(run.meters!, podTicks(run.wallet, r.economy));
	const base = METERS.gun.base;

	it('buys capacity 1 then 2: the same bars as before, the machine’s own max left alone', () => {
		const one = stepRun(between(atDesk, 30), shopper(['capacity']), r).run;
		expect(one.wallet!.levels.capacity).toBe(1);
		expect(bar(one)).toEqual({ level: base + 3, max: base + 3 });
		const two = stepRun(one, shopper(['capacity']), r).run;
		expect(two.wallet).toEqual({ dolls: 14, levels: { ...NO_LEVELS, capacity: 2 } });
		expect(bar(two)).toEqual({ level: base + 6, max: base + 6 });
		expect(two.meters!.gun.max).toBe(base);
	});

	it('shrinks the bar on the parked machine when the wallet loses a level', () => {
		const two = between(atDesk, 0, 0, {
			wallet: { dolls: 0, levels: { ...NO_LEVELS, capacity: 2 } }
		});
		const full = { ...two, meters: { ...two.meters!, gun: { level: base + 6, max: base } } };
		expect(bar(full)).toEqual({ level: base + 6, max: base + 6 });
		const lost = { ...full, wallet: afterDeath(full.wallet!, 2) };
		expect(bar(lost)).toEqual({ level: base + 3, max: base + 3 });
		// Stepped, the machine itself holds no more than the bar.
		const stepped = stepRun(lost, shopper([]), r).run;
		expect(stepped.meters!.gun.level).toBe(base + 3);
		expect(bar(stepped)).toEqual({ level: base + 3, max: base + 3 });
		// Every level gone (single player's death): the base bar.
		const none = stepRun({ ...full, wallet: afterDeath(full.wallet!, 1) }, shopper([]), r).run;
		expect(bar(none)).toEqual({ level: base, max: base });
	});

	it('shrinks the bar on the machine in hand, flying, when the wallet loses a level', () => {
		const run = createRun(r, 'chase', 150);
		const flying = {
			...run,
			wallet: { dolls: 0, levels: { ...NO_LEVELS, capacity: 1 } },
			meters: { ...run.meters!, gun: { level: base + 3, max: base } }
		};
		const s = stepRun({ ...flying, wallet: afterDeath(flying.wallet, 2) }, shopper([]), r).run;
		expect(s.meters!.gun.level).toBe(base);
		expect(bar(s)).toEqual({ level: base, max: base });
	});
});

describe('the economy’s dolls in a run (#1822)', () => {
	const order: DollOrder = {
		indoor: Array.from({ length: 60 }, (_, i) => ({ building: 200 + i, count: 1 })),
		roofs: [300, 301, 302, 303, 304, 305, 306, 307],
		spots: [300, 301, 302, 303, 304, 305, 306, 307].map((b, i) => ({
			id: `${b}.r`,
			building: b,
			x: 1000 + 100 * i,
			y: 40,
			z: 0
		}))
	};
	// A roof the Guardian can set down on, under the second spot.
	const roof = box({ x: 1100, y: 20, z: 0 }, { x: 15, y: 20, z: 15 });
	const rd: RunRules = {
		...r,
		dolls: order,
		guardian: { ...r.guardian!, ground: [street, roof] }
	};

	it('starts a run with a third out, and none of it without the economy', () => {
		const run = createRun(rd, 'chase', 150);
		expect(run.dolls?.roofs).toEqual(order.roofs.slice(0, 6));
		expect(run.dolls?.taken).toEqual([]);
		expect(createRun({ ...rd, economy: null }, 'chase', 150).dolls).toBeUndefined();
		expect(dollShown(run, { id: '200.0', building: 200 })).toBe(true);
		expect(dollShown(run, { id: '259.0', building: 259 })).toBe(false);
	});

	it('brings new dolls the step a wave is cleared, never on a stalled one', () => {
		const run = createRun(rd, 'chase', 150);
		const fighting = {
			...between(farOff, 0, 0),
			dolls: run.dolls!,
			waves: { ...run.waves!, phase: 'fighting' as const, escorts: [] },
			lead: null
		};
		const s = stepRun(fighting, shopper([]), rd);
		expect(s.waves?.cleared).toBe(0);
		expect(s.run.dolls!.roofs.length).toBe(7);
		expect(s.run.dolls!.freshAt).toBeGreaterThanOrEqual(fighting.clock);
		expect(dollNew(s.run, rd, { id: '306.r', building: 306 })).toBe(true);
		// The countdown after it brings nothing more.
		let quiet = s.run;
		for (let k = 0; k < 60; k++) quiet = stepRun(quiet, shopper([]), rd).run;
		expect(quiet.dolls!.roofs.length).toBe(7);
	});

	it('pays each doll once, and no doll comes to a building that fell', () => {
		let run = createRun(rd, 'chase', 150);
		run = collectDoll(run, rd, '300.r');
		run = collectDoll(run, rd, '300.r');
		expect(run.wallet?.dolls).toBe(4);
		expect(run.dolls?.taken).toEqual(['300.r']);
		const fell = buildingFell(run, rd, 306);
		expect(fell.dolls?.down).toEqual([306]);
	});

	it('takes a rooftop doll when a Guardian sets down beside it on its roof', () => {
		const base = createRun(rd, 'chase', 150);
		const spot = order.spots[1]!;
		const run = between(farOff, 0, 0, { dolls: base.dolls! });
		const craft = {
			...run.craft,
			position: { x: spot.x + 3, y: spot.y + defaultGuardianTuning.footHeight, z: spot.z }
		};
		const landed = { ...run, foot: null, craft, craftBefore: craft };
		expect(roofDollsOut(landed, rd).map((d) => d.id)).toContain(spot.id);
		// Taken on the step (#2425): paid, said, and no longer offered.
		const s = stepRun(landed, shopper([]), rd);
		expect(s.collected?.map((c) => c.id)).toEqual([spot.id]);
		expect(s.run.dolls?.taken).toContain(spot.id);
		expect(s.run.wallet?.dolls).toBe(landed.wallet!.dolls + 4);
		expect(roofDollsOut(s.run, rd).map((d) => d.id)).not.toContain(spot.id);
		// On foot beside it, the machine's reach takes nothing (the pilot's own pickup is the step's too).
		expect(stepRun(run, shopper([]), rd).run.dolls?.taken ?? []).not.toContain(spot.id);
	});
});
