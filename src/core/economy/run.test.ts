// The endless-waves economy in a run (#1616): dolls into the wallet, the
// countdown between waves, the depot's store in it, and Ready.
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { BEACON, type BeaconSite } from '../beacon/beacon';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { DEATH } from '../death/death';
import { REPAIR, type Rack } from '../depot/repair';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { boulevardZ, leadRoute } from '../guide/route';
import { METERS } from '../meters/meters';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import { applyAct } from '../net/acts';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { PRESSES } from '../net/messages';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	countdownLeft,
	createRun,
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
import { ECONOMY, STORE_ITEMS, type StoreItem } from './economy';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rack: Rack = { building: 3, at: { x: 40, y: 0, z: boulevard - 20 } };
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
	economy: ECONOMY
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
		wallet: { dolls, upgrades: 0 },
		...over
	} as Run;
}

/** Buys `items` on the first step, Ready on the step `readyOn`. */
function shopper(items: StoreItem[], readyOn = -1): RunInput {
	let step = -1;
	const asked = new Set(items);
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

const atRack = { x: rack.at.x + 2, y: 0, z: rack.at.z };
const farOff = { x: rack.at.x + 60, y: 0, z: rack.at.z };

describe('the economy in a run (#1616)', () => {
	it('starts every run with an empty wallet, and none with it off', () => {
		expect(createRun(r, 'chase', 150).wallet).toEqual({ dolls: 0, upgrades: 0 });
		expect(createRun({ ...r, economy: null }, 'chase', 150).wallet).toBeUndefined();
	});

	it('puts a doll in the wallet and leaves the bars as they were', () => {
		const run = createRun(r, 'chase', 150);
		const after = applyAct(run, r, { kind: 'collect', id: 'p1' });
		expect(after.wallet?.dolls).toBe(1);
		expect(after.meters).toEqual(run.meters);
		expect(after.shield).toEqual(run.shield);
		// Off, a doll is a tick on every bar as before (#444).
		const off = createRun({ ...r, economy: null }, 'chase', 150);
		const raised = applyAct(off, { ...r, economy: null }, { kind: 'collect', id: 'p1' });
		expect(raised.meters!.missiles.max).toBe(off.meters!.missiles.max + 1);
	});

	it('runs the countdown for its 45 s in the quiet between waves', () => {
		expect(waveTuning(r)!.quietMs).toBe(ECONOMY.countdownMs);
		expect(waveTuning(r)).toBe(waveTuning(r));
		expect(waveTuning({ ...r, economy: null })).toBe(WAVES);
		expect(countdownLeft(between(farOff, 0, 0), r)).toBe(45);
		expect(countdownLeft(between(farOff, 0, 30_500), r)).toBe(15);
		expect(countdownLeft(between(farOff, 0, 0), { ...r, economy: null })).toBeNull();
	});

	it('opens the store only at a standing depot in the countdown', () => {
		expect(storeNow(between(atRack, 5), r)).toBe(rack.building);
		expect(storeNow(between(farOff, 5), r)).toBeNull();
		const fighting = between(atRack, 5, 0);
		expect(
			storeNow({ ...fighting, waves: { ...fighting.waves!, phase: 'fighting' } }, r)
		).toBeNull();
		const fallen = between(atRack, 5, 0, {
			repair: { ...fighting.repair!, gone: [rack.building] }
		});
		expect(storeNow(fallen, r)).toBeNull();
	});

	it('sells a salvo restock into the bay wherever the Veritech is parked', () => {
		const run = between(atRack, 5);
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
		const short = stepRun(between(atRack, 1), shopper(['max']), r);
		expect(short.store?.refused).toEqual({ item: 'max', why: 'short' });
		expect(short.run.wallet?.dolls).toBe(1);
		// A full salvo bay takes no more.
		const full = stepRun(between(atRack, 9), shopper(['swarm']), r);
		expect(full.store?.refused).toEqual({ item: 'swarm', why: 'full' });
		expect(full.run.wallet?.dolls).toBe(9);
		// Away from a depot the store is shut.
		const shut = stepRun(between(farOff, 9), shopper(['rockets']), r);
		expect(shut.store?.refused?.why).toBe('closed');
	});

	it('sells the max upgrade: a tick on every bar, counted as bought gear', () => {
		const run = between(atRack, 10);
		const s = stepRun(run, shopper(['max']), r);
		expect(s.store?.bought).toBe('max');
		expect(s.run.meters!.missiles.max).toBe(run.meters!.missiles.max + ECONOMY.maxTicks);
		expect(s.run.meters!.gun.max).toBe(run.meters!.gun.max + ECONOMY.maxTicks);
		expect(s.run.wallet).toEqual({ dolls: 10 - ECONOMY.prices.max, upgrades: 1 });
	});

	it('sells the beacon into an empty hand, one in the city at a time', () => {
		const run = between(atRack, 20, 0, {
			beacon: { ...createRun(r, 'chase', 150).beacon!, phase: 'spent' }
		});
		const s = stepRun(run, shopper(['beacon']), r);
		expect(s.store?.bought).toBe('beacon');
		expect(s.run.beacon?.phase).toBe('carried');
		expect(s.run.wallet?.dolls).toBe(20 - ECONOMY.prices.beacon);
		// Carrying one, the store sells no second.
		expect(storeRefusal(s.run, r, 'beacon')).toBe('full');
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
		for (const p of ['buyBeacon', 'buySwarm', 'buyRockets', 'buyMax', 'ready'] as const)
			expect(PRESSES).toContain(p);
		let buys = new Set<StoreItem>(['rockets']);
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
