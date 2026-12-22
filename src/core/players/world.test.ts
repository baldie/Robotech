/**
 * One world, its players by id and every Veritech its own record (#2427;
 * multiplayer spec phase 4a item 5), on a real city's rules. The golden
 * (core/golden) steps its scripts through the same world, with one player.
 */
import { describe, expect, it } from 'vitest';
import { TRAM, trackZ } from '../city/levels';
import { doorSide, doorSpans, tramState, TRAM_DOORS } from '../city/trams';
import { boardCar } from '../drive';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import { driveOffer, heldBy, racksOut, spareUp, tapeNow, type Run, type RunInput } from '../run';
import {
	actSeat,
	createWorld,
	joinWorld,
	mayBoard,
	playerIdOf,
	seatOf,
	SOLO,
	stepSeat,
	withSeat,
	type Machine,
	type World
} from './world';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);
const start = (...stages: StartStage[]): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages });

/** Hands off everything but the Use. */
const input = (use = false): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => use,
	foot: () => onFoot.STAND_STILL
});

/** Ada on foot beside her parked Veritech, whole and her hands empty; no foe about. */
function parked(): Run {
	const run = start({ kind: 'repair', pose: 'craft', out: null });
	return {
		...run,
		repair: { toolkit: false, heldMs: 0, rack: null },
		death: { hits: 0, hitAt: null, mia: null }
	};
}

/** `run` with its machine a street away, so only somebody else's can be in reach. */
function farMachine(run: Run): Run {
	const p = run.craft.position;
	const craft = { ...run.craft, position: { ...p, x: p.x + 60 } };
	return { ...run, craft, craftBefore: craft };
}

const onFootAt = (run: Run, position: Vec3): Run => {
	const foot = { ...run.foot!, position };
	return { ...run, foot, footBefore: foot };
};

const machines = (w: World): Machine[] => Object.values(w.machines);
const ownedBy = (w: World, id: string) => machines(w).filter((m) => m.owner === id);

describe('a world keeps each thing once, under whose it is (#2427)', () => {
	it('splits a run: the shared state on the world, the player by id, the Veritech its own record', () => {
		const run = start({ kind: 'repair', pose: 'craft', out: null });
		const world = createWorld(run);
		expect(Object.keys(world.players)).toEqual([SOLO]);
		expect(machines(world)).toHaveLength(1);
		const [machine] = machines(world);
		const player = world.players[SOLO]!;
		expect(world.clock).toBe(run.clock);
		expect(world.supplies).toBe(run.supplies);
		expect(player.foot).toBe(run.foot);
		expect(player.spares).toBe(run.hangar!.spares);
		expect(machine!.craft).toBe(run.craft);
		expect(machine!.hull).toEqual({ hits: run.death.hits, hitAt: run.death.hitAt });
		expect(machine).toMatchObject({ owner: SOLO, reservedFor: null });
		// ...and nowhere else.
		for (const key of ['craft', 'foot', 'shield', 'gun', 'death', 'hangar', 'repair'])
			expect(world).not.toHaveProperty(key);
		for (const key of ['craft', 'clock', 'supplies', 'lead', 'death'])
			expect(player).not.toHaveProperty(key);
	});

	it.each<[string, StartStage[]]>([
		['the chase', []],
		['a spare rising', [{ kind: 'spare' }]],
		['a car driven', [{ kind: 'drive', dying: false }]],
		['the cassette in hand', [{ kind: 'repair', pose: 'stereo', out: null }]],
		['the beacon in hand', [{ kind: 'beacon', pose: 'carry', fireIn: 4, shot: 'hatch' }]],
		['a tram', [{ kind: 'tram', pose: 'inside' }]],
		['a lift', [{ kind: 'lift', deck: 0.2 }]]
	])('gives a lone player the very run they stepped: %s', (_, stages) => {
		let world = createWorld(start(...stages));
		expect(world.players[SOLO]).not.toHaveProperty('clock');
		for (let k = 0; k < 30; k++) {
			const out = stepSeat(world, SOLO, input(), rules);
			world = out.world;
			expect(seatOf(world, SOLO)).toEqual(out.step.run);
		}
	});

	it('one player MIA is not another', () => {
		const ada = parked();
		const mia = { atMs: 5, afoot: true, at: ada.foot!.position, from: null };
		const world = joinWorld(
			createWorld({ ...ada, death: { ...ada.death, mia } }, 'ada'),
			'ben',
			farMachine(ada)
		);
		expect(world.players['ada']!.mia).toEqual(mia);
		expect(world.players['ben']!.mia).toBeNull();
		expect(seatOf(world, 'ben').death.mia).toBeNull();
	});

	it('what one player steps, the other finds: the clock, not their body', () => {
		const ada = parked();
		const ben = farMachine(ada);
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', ben);
		const after = stepSeat(world, 'ben', input(), rules).world;
		expect(seatOf(after, 'ada').clock).toBe(ada.clock + STEP_MS);
		expect(seatOf(after, 'ada').craft).toBe(ada.craft);
	});
});

describe('machines (#2427): own, park, board', () => {
	it('gets out and back into their own', () => {
		let world = createWorld(parked(), 'ada');
		const id = ownedBy(world, 'ada')[0]?.id;
		world = stepSeat(world, 'ada', input(true), rules).world;
		expect(world.players['ada']!.foot).toBeNull();
		expect(ownedBy(world, 'ada').map((m) => m.id)).toEqual([id]);
	});

	it("refuses another player's machine", () => {
		const ada = parked();
		// Ben stands where Ada does, beside hers; his own is a street away.
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', farMachine(ada));
		const { step, world: after } = stepSeat(world, 'ben', input(true), rules);
		expect(step.foot?.boarded ?? false).toBe(false);
		expect(after.players['ben']!.foot).not.toBeNull();
		expect(ownedBy(after, 'ada').map((m) => m.craft)).toEqual([ada.craft]);
	});

	it('a lost machine is gone, and the spare that comes is a new one, kept for its player until boarded', () => {
		const run = parked();
		const world = createWorld(run, 'ada');
		const old = machines(world)[0]?.id;
		const lost = { ...run.craft.position };
		const risen = withSeat(world, 'ada', spareUp(run, lost, rules)!);
		const [spare] = machines(risen);
		expect(machines(risen)).toHaveLength(1);
		expect(spare!.id).not.toBe(old);
		expect(spare).toMatchObject({ owner: null, reservedFor: 'ada', hull: { hits: 0 } });
		expect(risen.wreck!.at).toEqual(lost);
		expect(mayBoard(spare!, 'ben')).toBe(false);
		expect(mayBoard(spare!, 'ada')).toBe(true);
		// Climbed in, as core/run marks it.
		const view = seatOf(risen, 'ada');
		const inside = withSeat(risen, 'ada', {
			...view,
			foot: null,
			hangar: { ...view.hangar!, untouched: false }
		});
		expect(machines(inside)[0]).toMatchObject({ id: spare!.id, owner: 'ada', reservedFor: null });
		expect(seatOf(inside, 'ada').hangar!.untouched).toBe(false);
	});

	it('a machine is boarded by its owner, or whoever a spare is kept for, and nobody else', () => {
		expect(mayBoard({ owner: 'ada', reservedFor: null }, 'ada')).toBe(true);
		expect(mayBoard({ owner: 'ada', reservedFor: null }, 'ben')).toBe(false);
		expect(mayBoard({ owner: null, reservedFor: null }, 'ben')).toBe(false);
	});
});

describe('one driver a car (#2427)', () => {
	/** Ada gets into the car beside her, moved a little already this run; Ben stands at its other door. */
	function driven() {
		const run = start({ kind: 'drive', dying: false });
		const d = run.drive!;
		const kit = rules.drive!;
		const moved = kit.code.parkCar({ ...d, health: d.health - 1 });
		const out = kit.code.leaveCar(d, kit.cars[d.id]!, rules.foot!.world, rules.foot!.tuning)!;
		const beside = { ...onFootAt({ ...run, drive: null }, out.position), cars: [moved] };
		const world = joinWorld(createWorld(beside, 'ada'), 'ben', beside);
		return { id: d.id, world, moved };
	}

	it("the world's record of the car names its driver, and the old parked one is gone", () => {
		const { id, world } = driven();
		const after = stepSeat(world, 'ada', input(true), rules).world;
		expect(after.players['ada']!.drive).toMatchObject({ id, seat: 'driver' });
		expect(after.cars!.filter((c) => c.id === id)).toHaveLength(1);
		expect(after.cars!.find((c) => c.id === id)!.drivenBy).toBe('ada');
		// Her own view has the car once: the one she drives.
		expect((seatOf(after, 'ada').cars ?? []).some((c) => c.id === id)).toBe(false);
	});

	it('nobody else is offered the wheel, and the car follows its driver', () => {
		const { id, world } = driven();
		let after = stepSeat(world, 'ada', input(true), rules).world;
		const view = seatOf(after, 'ben');
		expect(view.cars!.find((c) => c.id === id)!.drivenBy).toBe('ada');
		// The passenger's seat is free (#2490), the wheel is not.
		expect(view.cars!.find((c) => c.id === id)!.seatFree).toBe('passenger');
		const d = after.players['ada']!.drive!;
		after = withSeat(after, 'ada', {
			...seatOf(after, 'ada'),
			drive: { ...d, x: d.x + 9, vx: 12 }
		});
		expect(seatOf(after, 'ben').cars!.find((c) => c.id === id)).toMatchObject({
			x: d.x + 9,
			speed: 12
		});
		expect(driveOffer(seatOf(after, 'ben'), rules)).toBeNull();
	});

	it('let go, it is anybody’s again', () => {
		const { id, world } = driven();
		let after = stepSeat(world, 'ada', input(true), rules).world;
		expect(after.cars!.find((c) => c.id === id)!.drivenBy).toBe('ada');
		after = stepSeat(after, 'ada', input(), rules).world;
		after = stepSeat(after, 'ada', input(true), rules).world;
		expect(after.players['ada']!.drive ?? null).toBeNull();
		expect(after.cars!.find((c) => c.id === id)!.drivenBy).toBeUndefined();
		const car = rules.drive!.cars[id]!;
		expect(boardCar({ car, runs: true, seat: 'driver' }, after.cars).id).toBe(id);
	});
});

describe("the hand is each player's own (#2427)", () => {
	it('a disc in one hand is in no other, and only its holder plays it', () => {
		const ada = start({ kind: 'repair', pose: 'stereo', out: null });
		expect(heldBy(ada, rules)?.kind).toBe('tape');
		const bare = { ...ada, repair: { toolkit: false, heldMs: 0, rack: null } };
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', bare);
		expect(world.players['ada']!.carries).toBe('tape');
		const ben = seatOf(world, 'ben');
		expect(heldBy(ben, rules)).toBeNull();
		expect(tapeNow(ben, rules)).toBeNull();
		expect(ben.cassette!.phase).toBe('carried');
		expect(tapeNow(seatOf(world, 'ada'), rules)).toBe('play');
	});

	it('a beacon in one hand is in no other', () => {
		const ada = start({ kind: 'beacon', pose: 'carry', fireIn: 4, shot: 'hatch' });
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', ada);
		expect(world.players['ada']!.carries).toBe('beacon');
		expect(heldBy(seatOf(world, 'ada'), rules)?.kind).toBe('beacon');
		expect(heldBy(seatOf(world, 'ben'), rules)).toBeNull();
	});

	it('a kit in one hand leaves its rack empty for everybody', () => {
		const rack = rules.repair!.racks[0]!.building;
		const ada = { ...parked(), repair: { toolkit: true, heldMs: 0, rack } };
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', parked());
		const ben = seatOf(world, 'ben');
		expect(heldBy(ben, rules)).toBeNull();
		expect(racksOut(ben)).toEqual([rack]);
		expect(racksOut(seatOf(world, 'ada'))).toEqual([rack]);
	});
});

describe('the trams wait for every pilot in a doorway (#2427, #1016)', () => {
	it("holds the doors for one while another's step runs", () => {
		const run = start({ kind: 'tram', pose: 'inside' });
		const tram = rules.foot!.tram!;
		const held = run.tramHolds!;
		// Track 0's train a moment into closing its doors, at the first station.
		const now = tramState(tram, 0, run.clock / 1000, held[0]);
		expect(now.stop).toBe(0);
		const closing = held[0] - (TRAM_DOORS.closeAt + 0.2 - now.dwell) * 1000;
		const at: Run = { ...run, tramHolds: [closing, held[1]] };
		const s = tramState(tram, 0, (at.clock + STEP_MS) / 1000, closing);
		const span = doorSpans()[2]!;
		const door = {
			x: s.x + (span.a + span.b) / 2,
			y: run.foot!.position.y,
			z: trackZ(tram, 0) + doorSide(0) * (TRAM.car.width / 2)
		};
		const ada = onFootAt(at, { ...door, x: s.x - 200 });
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', onFootAt(at, door));
		const after = stepSeat(world, 'ada', input(), rules).world;
		expect(after.tramHolds![0]).toBeGreaterThan(closing);
		// ...and for one flying past, on no feet at all.
		const air = joinWorld(createWorld({ ...ada, foot: null }, 'ada'), 'ben', onFootAt(at, door));
		expect(stepSeat(air, 'ada', input(), rules).world.tramHolds![0]).toBeGreaterThan(closing);
	});
});

describe("letting go of the stick is the player's alone (#2427)", () => {
	it('stills the foes only when nobody else is in the world', () => {
		const run = start();
		const lead = { ...run.lead!, before: { ...run.lead!.position, x: run.lead!.position.x - 1 } };
		const ada: Run = { ...run, lead, roll: 0.5 };
		const alone = actSeat(createWorld(ada, 'ada'), 'ada', { kind: 'suspend' }, rules);
		expect(alone.players['ada']!.roll).toBe(0);
		expect(alone.lead!.before).toEqual(lead.position);
		const world = joinWorld(createWorld(ada, 'ada'), 'ben', ada);
		const shared = actSeat(world, 'ada', { kind: 'suspend' }, rules);
		expect(shared.players['ada']!.roll).toBe(0);
		expect(shared.players['ben']!.roll).toBe(0.5);
		expect(shared.lead!.before).toEqual(lead.before);
	});
});

describe('a player id comes from the reconnect token (#2427, NET-3)', () => {
	it('is the same on a reconnect, differs between players, and never gives the token away', () => {
		const a = playerIdOf('f3b1c2d4-token-a');
		expect(playerIdOf('f3b1c2d4-token-a')).toBe(a);
		expect(playerIdOf('f3b1c2d4-token-b')).not.toBe(a);
		expect(a).not.toContain('token');
	});
});
