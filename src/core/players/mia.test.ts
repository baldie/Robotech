/**
 * Missing in action in a world of several (#2424; multiplayer spec section 8.2,
 * phase 5): it holds one player and not the world, and they are back through
 * the doors, or up their hangar's lift, once the wave is cleared. On a real city.
 */
import { describe, expect, it } from 'vitest';
import { onRoute } from '../arrival/arrival';
import { placeFoes } from '../body/placeFoes';
import { DEATH } from '../death/death';
import { afterDeath, createWallet, ECONOMY, type StoreItem, type Wallet } from '../economy/economy';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net/rules';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import {
	countdownLeft,
	endlessRun,
	quitRun,
	spareUp,
	stepRun,
	storeNow,
	type Run,
	type RunInput
} from '../run';
import { createLift, deckTop } from '../spacy/lift';
import type { Waves } from '../waves/waves';
import {
	createWorld,
	joinWorld,
	leaveWorld,
	machineOf,
	seatOf,
	stepWorld,
	withSeat,
	type World
} from './world';

const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	{ core: { stepGuardian }, view: { gunAim }, foot: onFoot }
);
const start = (...stages: StartStage[]): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages });
const hands: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	foot: () => onFoot.STAND_STILL
};

/** No foe about, and the waves at `phase` of wave `index`. */
const wave = (run: Run, phase: Waves['phase'], index = 0): Run => ({
	...run,
	lead: null,
	waves: { ...run.waves!, index, phase, phaseMs: 0, escorts: [] }
});
/** On foot beside a parked Veritech, `holding` what the pose gives. */
const afoot = (holding = false): Run => {
	const run = start({ kind: 'repair', pose: holding ? 'stereo' : 'craft', out: null });
	return holding ? run : { ...run, repair: { toolkit: false, heldMs: 0, rack: null } };
};
/** Off a roof, a step from the street: their next step is their last. */
const falling = (run: Run): Run => {
	const p = run.foot!.position;
	const foot = {
		...run.foot!,
		position: { ...p, y: p.y + 0.05 },
		grounded: false,
		vy: -30,
		fallFrom: p.y + 60
	};
	return { ...run, foot, footBefore: foot };
};
/** Killed `ago` ms back, aboard (the Veritech with them) or on foot. */
const lost = (run: Run, ago: number = DEATH.promptMs): Run => ({
	...run,
	death: {
		...run.death,
		mia: {
			atMs: run.clock - ago,
			afoot: !!run.foot,
			at: run.craft.position,
			from: null,
			wave: run.waves?.index ?? 0
		}
	}
});
const two = (ada: Run, ben: Run): World => joinWorld(createWorld(ada, 'ada'), 'ben', ben);
/** `world` with its waves changed. */
const waves = (world: World, to: Partial<Waves>): World => ({
	...world,
	waves: { ...world.waves!, ...to }
});
const go = (world: World, n = 1, still?: ReadonlySet<string>): World => {
	for (let t = 0; t < n; t++)
		world = stepWorld(world, { ada: hands, ben: hands, cid: hands }, rules, still).world;
	return world;
};
const mia = (world: World, id: string) => world.players[id]!.mia;
const flying = () => wave(start(), 'quiet');
/** On foot at a depot's console between waves, 40 Protoculture in hand and `salvos` in the bay. */
const atStore = (salvos = 1): Run => {
	const c = rules.consoles![0]!;
	const at = { x: c.at.x + Math.cos(c.at.yaw), y: c.at.y, z: c.at.z - Math.sin(c.at.yaw) };
	const base = wave(afoot(), 'quiet');
	const m = base.meters!;
	return {
		...base,
		foot: { ...base.foot!, position: at },
		wallet: { ...createWallet(), dolls: 40 },
		meters: { ...m, missiles: { ...m.missiles, level: salvos } }
	};
};
/** One tick with `id` buying `items`. */
const buying = (world: World, id: string, ...items: StoreItem[]): World => {
	const asked = new Set(items);
	const buyer = { ...hands, buy: (item: StoreItem) => asked.delete(item) };
	return stepWorld(world, { ada: hands, ben: hands, [id]: buyer }, rules).world;
};
/** `id` killed long enough ago to be due back. */
const kill = (world: World, id: string): World => withSeat(world, id, lost(seatOf(world, id)));

describe('MIA holds one player and not the world (#2424)', () => {
	it('the waves go on through the very tick a player is lost on', () => {
		const world = two(wave(falling(afoot()), 'quiet'), flying());
		const after = go(world);
		expect(mia(after, 'ada')).not.toBeNull();
		expect(after.waves!.phaseMs).toBeCloseTo(STEP_MS);
		expect(go(after, 10).waves!.phaseMs).toBeCloseTo(11 * STEP_MS);
		// With the other down too the run is over, and nobody comes back.
		{
			const world = two(lost(flying(), 0), flying());
			const one = go(world, 5);
			expect(one.waves!.over).toBeUndefined();
			const both = go(withSeat(one, 'ben', lost(seatOf(one, 'ben'), 0)), 300);
			expect(both.waves!.over).toBe('mia');
			expect([mia(both, 'ada'), mia(both, 'ben')]).not.toContain(null);
		}
	});

	it('the countdown is everybody’s: a player who is down sees it run too', () => {
		const run = seatOf(two(lost(afoot()), flying()), 'ada');
		const between = wave(run, 'quiet');
		expect(countdownLeft(between, rules)).toBe(countdownLeft(flying(), rules));
		expect(countdownLeft(between, rules)).not.toBeNull();
		// No store sells to them for all that.
		{
			const c = rules.consoles![0]!;
			const at = { x: c.at.x + Math.cos(c.at.yaw), y: c.at.y, z: c.at.z - Math.sin(c.at.yaw) };
			const base = wave(afoot(), 'quiet');
			const shopper = { ...base, foot: { ...base.foot!, position: at } };
			expect(storeNow(shopper, rules)).toBe(c.building);
			expect(storeNow(seatOf(two(lost(shopper), flying()), 'ada'), rules)).toBeNull();
		}
	});

	it('one player down is not the run lost: it can go endless, and be ended', () => {
		const won = seatOf(two(lost(wave(start(), 'won', 2)), start()), 'ada');
		const on = endlessRun(won);
		expect(on.waves!.endless).toBeDefined();
		expect(quitRun(on).waves!.quit).toBe(true);
		// A player alone who is down has lost it: none of it changes.
		{
			const run = lost(wave(afoot(), 'quiet'));
			expect(countdownLeft(run, rules)).toBeNull();
			const won = lost(wave(start(), 'won', 2));
			expect(endlessRun(won)).toBe(won);
			const endless = lost({ ...run, waves: { ...run.waves!, endless: { seed: 1 } } });
			expect(quitRun(endless)).toBe(endless);
			const after = go(createWorld(run, 'ada'), 200);
			expect(mia(after, 'ada')).not.toBeNull();
			expect(after.waves).toMatchObject({ phase: 'quiet', phaseMs: 0, over: 'mia' });
		}
	});
});

describe('what they held drops where they are lost (#2424)', () => {
	it('a disc lies by them, for anybody', () => {
		const world = two(wave(falling(afoot(true)), 'fighting'), start());
		expect(world.players['ada']!.carries).toBe('tape');
		const after = go(world);
		expect(mia(after, 'ada')).not.toBeNull();
		expect(after.players['ada']!.carries).toBeNull();
		expect(after.cassette!.phase).toBe('dropped');
		const lying = after.hand!.dropped.find((d) => d.item.kind === 'tape')!;
		const at = world.players['ada']!.foot!.position;
		expect(Math.hypot(lying.at.x - at.x, lying.at.z - at.z)).toBeLessThan(2);
		// A player alone keeps hold of it, as ever.
		{
			const after = stepRun(wave(falling(afoot(true)), 'fighting'), hands, rules).run;
			expect(after.death.mia).not.toBeNull();
			expect(after.cassette!.phase).toBe('carried');
		}
	});

	it('so whoever of them is stepped second', () => {
		const world = two(start(), wave(falling(afoot(true)), 'fighting'));
		const held = withSeat(world, 'ben', {
			...falling(afoot(true)),
			others: seatOf(world, 'ben').others!
		});
		expect(held.players['ben']!.carries).toBe('tape');
		const after = go(held);
		expect(mia(after, 'ben')).not.toBeNull();
		expect(after.players['ben']!.carries).toBeNull();
		expect(after.cassette!.phase).toBe('dropped');
	});

	it('a foe in their Battloid’s grip is let go', () => {
		const run = placeFoes(afoot(), rules, 1, 10);
		const grip = { foe: 7, ms: 0, presses: 1, need: 99, fill: 0.9, reach: 9 };
		const holder: Run = {
			...falling(wave(run, 'fighting')),
			lead: { ...run.lead!, id: 7, grappled: { phase: 'held' } },
			foeSerial: 7,
			mode: { ...run.mode!, form: 'battloid', progress: 1, stand: 1, grounded: true, grip }
		};
		const after = go(two(holder, start()));
		expect(mia(after, 'ada')).not.toBeNull();
		expect(after.lead!.grappled ?? null).toBeNull();
		expect(machineOf(after, 'ada').mode!.grip).toBeUndefined();
	});
});

describe('they are back once the wave is cleared (#2424)', () => {
	it('the last foe down: in through the doors, in a whole Veritech, the stick theirs in the end', () => {
		const wreck = { hits: 3, hitAt: 0, mia: null };
		const world = two(lost({ ...wave(start(), 'fighting'), death: wreck }), start());
		const after = go(world);
		expect(after.waves!.phase).toBe('quiet');
		const ada = seatOf(after, 'ada');
		expect(ada.death).toEqual({ hits: 0, hitAt: null, mia: null });
		expect(onRoute(ada.arrival)).toBe(true);
		expect(ada.foot).toBeNull();
		expect(ada.mode!.form).toBe('fighter');
		// The wreck is not theirs any more: one Veritech each.
		expect(Object.keys(after.machines)).toHaveLength(2);
		expect(machineOf(after, 'ada').id).not.toBe(machineOf(world, 'ada').id);
		const down = go(after, 300);
		expect(onRoute(seatOf(down, 'ada').arrival)).toBe(false);
		expect(mia(down, 'ada')).toBeNull();
		// The spares they had left are what they have.
		{
			const run = flying();
			const world = two(lost({ ...run, hangar: { ...run.hangar!, spares: 0 } }), run);
			expect(go(world).players['ada']!.spares).toBe(0);
		}
	});

	it('the world is as it was: its clock, its waves and what lies about', () => {
		const world = two(lost(flying()), flying());
		const { players, machines, machineSerial, ...rest } = go(world);
		const alone = go(leaveWorld(world, 'ada', rules));
		expect(rest).toEqual({
			...alone,
			players: undefined,
			machines: undefined,
			machineSerial: undefined
		});
		expect([players['ada']!.mia, Object.keys(machines).length, machineSerial]).toEqual([
			null,
			2,
			3
		]);
		expect(players['ben']).toEqual(alone.players['ben']);
	});

	it('the MIA screen is seen first, though the wave is cleared under it', () => {
		const world = two(lost(flying(), 0), flying());
		const ticks = Math.ceil(DEATH.promptMs / STEP_MS);
		expect(mia(go(world, ticks - 2), 'ada')).not.toBeNull();
		expect(mia(go(world, ticks + 1), 'ada')).toBeNull();
		// A held seat’s player waits for their page besides.
		{
			const world = two(lost(flying()), flying());
			expect(mia(go(world, 5, new Set(['ada'])), 'ada')).not.toBeNull();
		}
	});

	it('several come in one behind the other, and none is left out if the next wave is quick', () => {
		const world = joinWorld(two(lost(flying()), lost(flying())), 'cid', flying());
		const first = go(world);
		expect([mia(first, 'ada'), mia(first, 'ben')].filter((m) => m === null)).toHaveLength(1);
		// The next wave breaks in at once: they were lost in the one before it.
		const foe = placeFoes(start(), rules, 1, 400).lead;
		const next = { ...waves(first, { index: 1, phase: 'fighting' }), lead: foe };
		const soon = go(next, 60);
		expect([mia(soon, 'ada'), mia(soon, 'ben')].filter((m) => m === null)).toHaveLength(1);
		const both = go(soon, 70);
		expect(both.waves!.phase).toBe('fighting');
		expect([mia(both, 'ada'), mia(both, 'ben')]).toEqual([null, null]);
	});

	it('lost in this wave, they wait for its end, whatever came before', () => {
		const dying = wave(falling(afoot()), 'fighting', 1);
		const foe = placeFoes(start(), rules, 1, 400).lead;
		const world = go({ ...two(dying, start()), lead: foe }, 200);
		expect(mia(world, 'ada')).not.toBeNull();
		const cleared = go({ ...waves(world, { escorts: [] }), lead: null });
		expect(mia(cleared, 'ada')).toBeNull();
		// Nor in the first.
		{
			// A foe up, far from both, so the wave goes on.
			const ben = placeFoes(start(), rules, 1, 400);
			const world = go(two(lost({ ...ben }), ben), 30);
			expect(world.waves!.phase).toBe('fighting');
			expect(mia(world, 'ada')).not.toBeNull();
		}
	});

	it('the car they were lost in stands where it was', () => {
		const run = start({ kind: 'drive', dying: false });
		const world = two(lost(wave(run, 'quiet')), flying());
		const d = world.players['ada']!.drive!;
		const after = go(world);
		expect(after.players['ada']!.drive ?? null).toBeNull();
		const car = after.cars!.find((c) => c.id === d.id)!;
		expect(car).toMatchObject({ x: d.x, z: d.z });
		expect(car.drivenBy).toBeUndefined();
	});
});

describe('nobody is left up to end the wave (#3648)', () => {
	/** The waves fighting on, a foe up far from everybody. */
	const fighting = () => placeFoes(start(), rules, 1, 400);
	const gone = (world: World, who: readonly string[], n: number): World => {
		const away = new Set(who);
		for (let t = 0; t < n; t++)
			world = stepWorld(world, { ada: hands, cid: hands }, rules, away, new Set(), away).world;
		return world;
	};

	it('the last one up leaves: whoever is down is back at once, the wave still on', () => {
		const world = go(two(lost(fighting()), fighting()), 30);
		expect(mia(world, 'ada'), 'one is still up').not.toBeNull();
		const after = go(leaveWorld(world, 'ben', rules));
		expect(mia(after, 'ada')).toBeNull();
		expect(onRoute(seatOf(after, 'ada').arrival)).toBe(true);
		expect(after.waves).toMatchObject({ phase: 'fighting', index: 0 });
		expect(after.waves!.over).toBeUndefined();
	});

	it('several who are down keep nobody out: each is back, one behind the other', () => {
		const world = go(joinWorld(two(lost(fighting()), fighting()), 'cid', lost(fighting())), 30);
		expect([mia(world, 'ada'), mia(world, 'cid')]).not.toContain(null);
		const after = go(leaveWorld(world, 'ben', rules), 130);
		expect([mia(after, 'ada'), mia(after, 'cid')]).toEqual([null, null]);
		expect(after.waves).toMatchObject({ phase: 'fighting', index: 0 });
	});

	it('the last one up is only held: not counted, though still in the world', () => {
		const world = two(lost(fighting()), fighting());
		// One whose page has yet to begin stands still too, and is no less here for it.
		expect(mia(go(world, 30, new Set(['ben'])), 'ada')).not.toBeNull();
		const after = gone(world, ['ben'], 1);
		expect(mia(after, 'ada')).toBeNull();
		expect(mia(after, 'ben')).toBeNull();
	});

	it('down with only a held one left up: back once the stamp is seen, the world not lost', () => {
		const world = two(lost(fighting(), 0), fighting());
		const ticks = Math.ceil(DEATH.promptMs / STEP_MS);
		expect(mia(gone(world, ['ben'], ticks - 2), 'ada')).not.toBeNull();
		const after = gone(world, ['ben'], ticks + 1);
		expect(mia(after, 'ada')).toBeNull();
		expect(after.waves!.over).toBeUndefined();
	});
});

describe('one who is down and gone is let in by nobody’s leaving once somebody is up (#3648)', () => {
	const away = new Set(['cid']);
	const held = (world: World, n: number): World => {
		for (let t = 0; t < n; t++)
			world = stepWorld(world, { dave: hands }, rules, away, new Set(), away).world;
		return world;
	};
	/** Cid down, their seat held; Ben, the last one up, leaves; then Dave joins. */
	const joined = (): World => {
		const foe = () => placeFoes(start(), rules, 1, 400);
		const cid = joinWorld(createWorld(foe(), 'ben'), 'cid', lost(foe()));
		return held(joinWorld(leaveWorld(held(cid, 5), 'ben', rules), 'dave', foe()), 5);
	};

	it('a newcomer who is killed has lost the world, and waits on no one who is gone', () => {
		const world = joined();
		const after = held(withSeat(world, 'dave', lost(seatOf(world, 'dave'), 0)), 5);
		expect(after.waves!.over).toBe('mia');
	});
});

describe('at most one Veritech each (#1774, #2424)', () => {
	it('one parked in the street comes back in with them as it was: not a second, nor mended', () => {
		const run = wave(afoot(), 'quiet');
		const hurt = { ...run, death: { hits: 1, hitAt: 0, mia: null } };
		const world = two(lost(hurt), flying());
		const old = machineOf(world, 'ada');
		const after = go(world);
		const now = machineOf(after, 'ada');
		expect(now.id).toBe(old.id);
		expect(now.owner).toBe('ada');
		expect(Object.keys(after.machines)).toHaveLength(2);
		expect(now.hull.hits).toBe(1);
		expect(now.meters).toEqual(old.meters);
		expect(onRoute(seatOf(after, 'ada').arrival)).toBe(true);
	});

	it('a spare waiting in a hangar: up its lift in it, into the street', () => {
		const run = wave(afoot(), 'quiet');
		const world = two(lost(spareUp(run, run.craft.position, rules)!), flying());
		const old = machineOf(world, 'ada');
		expect(old.reservedFor).toBe('ada');
		const h = rules.spacy!.hangars[old.deck!]!;
		const after = go(world);
		const now = machineOf(after, 'ada');
		expect(now).toMatchObject({ id: old.id, owner: 'ada', reservedFor: null });
		expect(Object.keys(after.machines)).toHaveLength(2);
		expect(after.players['ada']!.spares).toBe(0);
		expect(after.players['ada']!.foot).toBeNull();
		expect(after.players['ada']!.spacy).toMatchObject({
			hangar: old.deck,
			ride: 'up',
			inside: true
		});
		const up = go(after, 480);
		expect(up.players['ada']!.spacy).toMatchObject({ ride: null, inside: false, deck: 0 });
		const { position } = machineOf(up, 'ada').craft;
		expect(position.y).toBeGreaterThan(h.ground);
		expect(Math.hypot(position.x - h.at.x, position.z - h.at.z)).toBeLessThan(30);
	});

	it('their own, parked down there and touched: the same', () => {
		const run = wave(afoot(), 'quiet');
		const h = rules.spacy!.hangars[1]!;
		const stand = rules.guardian!.tuning.footHeight;
		const craft = {
			...run.craft,
			position: { x: h.at.x, y: deckTop(h, 1) + stand, z: h.at.z },
			speed: 0
		};
		const spacy = { ...createLift(1), deck: 1, inside: false };
		const world = two(lost({ ...run, craft, craftBefore: craft, spacy }), flying());
		const after = go(world);
		expect(machineOf(after, 'ada').id).toBe(machineOf(world, 'ada').id);
		expect(after.players['ada']!.spacy).toMatchObject({ hangar: 1, ride: 'up' });
		expect(go(after, 480).players['ada']!.spacy).toMatchObject({ ride: null, deck: 0 });
	});
});

describe('what a death costs is taken at the return (#1688’s hook, #2424)', () => {
	it('`afterDeath`, for as many as are in the world', () => {
		const wallet: Wallet = {
			...createWallet(),
			dolls: 9,
			levels: { rate: 2, capacity: 1, damage: 0, armour: 3 }
		};
		const world = two(lost({ ...flying(), wallet }), { ...flying(), wallet });
		expect(world.players['ada']!.wallet).toEqual(wallet);
		const after = go(world);
		expect(after.players['ada']!.wallet).toEqual(afterDeath(wallet, 2));
		expect(after.players['ada']!.wallet).not.toEqual(afterDeath(wallet, 1));
		expect(after.players['ben']!.wallet).toEqual(wallet);
	});
});

describe('bought gear goes with a death, and dying loads nothing (#1688)', () => {
	const bay = (world: World, id = 'ada') => {
		const m = machineOf(world, id).meters!;
		return [m.bay, m.missiles.level];
	};
	const dolls = (world: World) => world.players['ada']!.wallet!.dolls;

	it('bought missiles leave the parked machine they come back in; found ones and the Protoculture stay', () => {
		const stocked = buying(two(atStore(1), flying()), 'ada', 'swarm');
		expect(bay(stocked)).toEqual(['salvo', 3]);
		const after = go(kill(stocked, 'ada'));
		expect(mia(after, 'ada')).toBeNull();
		expect(machineOf(after, 'ada').id).toBe(machineOf(stocked, 'ada').id);
		expect(bay(after)).toEqual(['salvo', 1]);
		expect(dolls(after)).toBe(40 - ECONOMY.prices.swarm);
		// The price is paid once: the next death takes no more.
		expect(bay(go(kill(after, 'ada')))).toEqual(['salvo', 1]);
	});

	it('bought rockets too: the salvos they replaced do not come back', () => {
		const stocked = buying(two(atStore(2), flying()), 'ada', 'rockets');
		expect(bay(stocked)).toEqual(['dumbfire', 3]);
		expect(bay(go(kill(stocked, 'ada')))).toEqual(['dumbfire', 0]);
	});

	it('a machine parked below keeps none of it either', () => {
		const h = rules.spacy!.hangars[1]!;
		const world = buying(two(atStore(1), flying()), 'ada', 'swarm');
		const run = seatOf(world, 'ada');
		const y = deckTop(h, 1) + rules.guardian!.tuning.footHeight;
		const craft = { ...run.craft, position: { x: h.at.x, y, z: h.at.z }, speed: 0 };
		const spacy = { ...createLift(1), deck: 1, inside: false };
		const parked = withSeat(world, 'ada', { ...run, craft, craftBefore: craft, spacy });
		const after = go(kill(parked, 'ada'));
		expect(after.players['ada']!.spacy).toMatchObject({ hangar: 1, ride: 'up' });
		expect(bay(after)).toEqual(['salvo', 1]);
	});

	it('bought missiles fired are gone: a crate found since is theirs to keep', () => {
		const stocked = buying(two(atStore(0), flying()), 'ada', 'swarm');
		const load = (world: World, level: number): World => {
			const run = seatOf(world, 'ada');
			const m = run.meters!;
			return withSeat(world, 'ada', {
				...run,
				meters: { ...m, missiles: { ...m.missiles, level } }
			});
		};
		const fired = go(load(stocked, 0));
		expect(bay(go(kill(load(fired, 3), 'ada')))).toEqual(['salvo', 3]);
	});

	it('a fresh machine holds what they died with, never more', () => {
		const down = (level: number, kind: 'salvo' | 'dumbfire' = 'salvo'): Run => {
			const run = flying();
			const m = run.meters!;
			return lost({ ...run, meters: { ...m, bay: kind, missiles: { ...m.missiles, level } } });
		};
		expect(bay(go(two(down(0), flying())))).toEqual(['salvo', 0]);
		expect(bay(go(two(down(2), flying())))).toEqual(['salvo', 2]);
		expect(bay(go(two(down(3, 'dumbfire'), flying())))).toEqual(['dumbfire', 3]);
		// Without the economy there is no store to undercut: a fresh machine is full.
		expect(bay(go(two({ ...down(0), wallet: null }, flying())))).toEqual(['salvo', 3]);
	});

	it('a bought beacon goes home as they are lost, from the hand or the street; a found one drops', () => {
		const holding = (phase: 'carried' | 'dropped', bought: boolean) => {
			const run = wave(falling(afoot()), 'quiet');
			const wallet: Wallet = { ...createWallet(), ...(bought ? { beacon: 'held' as const } : {}) };
			const lying = {
				id: 0,
				item: { kind: 'beacon' as const },
				at: run.foot!.position,
				yaw: 0,
				downAt: run.clock
			};
			const hand = phase === 'dropped' ? { dropped: [lying], next: 1 } : run.hand!;
			return two({ ...run, wallet, hand, beacon: { ...run.beacon!, phase } }, flying());
		};
		for (const phase of ['carried', 'dropped'] as const) {
			const after = go(holding(phase, true));
			expect(mia(after, 'ada')).not.toBeNull();
			expect(after.beacon!.phase).toBe('shelf');
			expect(after.hand!.dropped).toEqual([]);
			expect(after.players['ada']!.wallet!.beacon).toBeUndefined();
			expect(go(holding(phase, false)).beacon!.phase).toBe('dropped');
			// Its shop has fallen: there is no shelf to go to, and the store may sell another (#2727).
			const world = holding(phase, true);
			const hand = { ...world.hand!, homesDown: [rules.beacon!.site.building] };
			const gone = go({ ...world, hand });
			expect(gone.beacon!.phase).toBe('spent');
			expect(gone.hand!.dropped).toEqual([]);
			expect(gone.players['ada']!.wallet!.beacon).toBeUndefined();
		}
	});

	it('a beacon a teammate has picked up since stays in their hand', () => {
		const run = wave(falling(afoot()), 'quiet');
		const ada = { ...run, wallet: { ...createWallet(), beacon: 'held' as const } };
		const world = two(ada, wave(afoot(), 'quiet'));
		const ben = seatOf(world, 'ben');
		const held = withSeat(world, 'ben', { ...ben, beacon: { ...ben.beacon!, phase: 'carried' } });
		expect(held.players['ben']!.carries).toBe('beacon');
		const after = go(held);
		expect(mia(after, 'ada')).not.toBeNull();
		expect(after.beacon!.phase).toBe('carried');
		expect(after.players['ben']!.carries).toBe('beacon');
	});
});

describe('Ready ends the countdown once everybody has said it (#1688)', () => {
	const say = (world: World, ids: string[], still?: ReadonlySet<string>) => {
		const input = (id: string): RunInput => ({ ...hands, ready: () => ids.includes(id) });
		const inputs = { ada: input('ada'), ben: input('ben') };
		return stepWorld(world, inputs, rules, still);
	};
	const phase = (world: World) => go(world, 2).waves!.phase;

	it('one alone does not; the last one does', () => {
		const first = say(two(flying(), flying()), ['ada']);
		expect(first.steps['ada']!.store?.ready).toBe(true);
		expect(phase(first.world)).toBe('quiet');
		// Said again, it is no second voice, nor told again.
		const again = say(first.world, ['ada']);
		expect(again.steps['ada']!.store).toBeUndefined();
		expect(phase(again.world)).toBe('quiet');
		expect(phase(say(first.world, ['ben']).world)).toBe('rumble');
		expect(phase(say(two(flying(), flying()), ['ada', 'ben']).world)).toBe('rumble');
	});

	it('it is said for this countdown only', () => {
		const said = say(two(flying(), flying()), ['ada']).world;
		const later = waves(said, { index: 1, phaseMs: 0 });
		expect(phase(say(later, ['ben']).world)).toBe('quiet');
	});

	it('one who leaves, or whose page is gone, holds nobody up; one still MIA does', () => {
		const said = say(two(flying(), flying()), ['ada']).world;
		expect(phase(leaveWorld(said, 'ben', rules))).toBe('rumble');
		expect(phase(say(two(flying(), flying()), ['ada'], new Set(['ben'])).world)).toBe('rumble');
		// They are back within seconds, with a store to go to.
		expect(phase(say(two(flying(), lost(flying(), 0)), ['ada']).world)).toBe('quiet');
	});

	it('a player alone ends it at once, as ever', () => {
		expect(phase(say(createWorld(flying(), 'ada'), ['ada']).world)).toBe('rumble');
	});
});
