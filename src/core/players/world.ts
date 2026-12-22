/**
 * One world and its players (#2427; multiplayer spec §4.2, phase 4a item 5).
 *
 * The server holds a `World`: what is everyone's once (the clock, the foes,
 * the waves, the city's damage, the pickups), its players by id, and every
 * Veritech as a record of its own with an owner. Single player is a world with
 * one player.
 *
 * A step, and the page, read a world as one of its players finds it: a `Run`
 * (`seatOf`). A run is a view, made from the world for one tick and taken back
 * into it (`withSeat`), never kept beside it. `OWNER` says whose each of its
 * fields is; a field added to `Run` does not compile until it is there.
 */
import type { DeathState } from '../death/death';
import type { Drive, MovedCar } from '../drive/drive';
import { parkCar, withMoved } from '../drive/left';
import { carriedHere } from '../hand/hand';
import type { Vec3 } from '../math';
import { applyAct, type RunAct } from '../net/acts';
import {
	letGo,
	stepRun,
	type Others,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { untouched, type Hangar } from '../spare/spare';
import { fingerprint } from '../world/fingerprint';
import { stepEvents, type WorldEvent } from './events';
import { SOLO, type PlayerId } from './id';

export { SOLO, type PlayerId };
export type MachineId = number;

type Owner =
	/** One for everybody. */
	| 'world'
	/** One per player. */
	| 'player'
	/** One per Veritech: a spare coming up brings its own. */
	| 'machine'
	/** Several owners' parts in one field: `seatOf` and `withSeat` take it apart. */
	| 'split'
	/** What the others are doing, worked out for the view and kept nowhere. */
	| 'view';

/** Whose each field of a run is. */
export const OWNER = {
	clock: 'world',
	mission: 'world',
	missionBefore: 'world',
	intruderHealth: 'world',
	ram: 'world',
	lead: 'world',
	foeSerial: 'world',
	waves: 'world',
	raid: 'world',
	hurled: 'world',
	smashed: 'world',
	carStrikes: 'world',
	tramHolds: 'world',
	supplies: 'world',
	draw: 'world',
	cassette: 'split',
	beacon: 'split',
	hand: 'world',
	broken: 'world',
	dolls: 'world',
	collected: 'world',
	street: 'world',
	ruins: 'world',
	cars: 'split',
	intro: 'player',
	roll: 'player',
	yaw: 'player',
	boost: 'player',
	autopilot: 'player',
	doors: 'player',
	arrives: 'player',
	arrival: 'player',
	wake: 'player',
	flyby: 'player',
	boostWake: 'player',
	gun: 'player',
	missiles: 'player',
	foot: 'player',
	footBefore: 'player',
	tramRide: 'player',
	drive: 'player',
	noise: 'player',
	alarmAt: 'player',
	tapOwed: 'player',
	exitQuietUntil: 'player',
	windowCut: 'player',
	card: 'player',
	look: 'player',
	repair: 'player',
	spacy: 'player',
	wallet: 'player',
	places: 'player',
	craft: 'machine',
	craftBefore: 'machine',
	mode: 'machine',
	gear: 'machine',
	fall: 'machine',
	wheels: 'machine',
	climbOut: 'machine',
	shield: 'machine',
	meters: 'machine',
	death: 'split',
	hangar: 'split',
	others: 'view',
	you: 'view'
} as const satisfies { readonly [K in keyof Required<Run>]: Owner };

type Owned<O extends Owner> = {
	[K in keyof Run as (typeof OWNER)[K] extends O ? K : never]: Run[K];
};

/** One player of the world, wherever they are and whatever they fly. */
export interface Player extends Owned<'player'> {
	/** Missing in action (#441): this player's end, not their machine's hull. */
	readonly mia: DeathState['mia'];
	/** Spares still theirs to call up (#451); null without the spare's rules. */
	readonly spares: number | null;
	/** The hand slot (#918), for what the world has one of: null, or which. The kit is `repair`'s. */
	readonly carries: 'tape' | 'beacon' | null;
}

/** One Veritech, flown, parked or waiting. */
export interface Machine extends Owned<'machine'> {
	readonly id: MachineId;
	/** Whose it is: only they board it. Null while it waits for `reservedFor`. */
	readonly owner: PlayerId | null;
	/** A spare nobody has climbed into yet (#674): whose it will be. */
	readonly reservedFor: PlayerId | null;
	/** The hits its hull has taken, and when the last one landed. */
	readonly hull: Pick<DeathState, 'hits' | 'hitAt'>;
	/** When a foe last fired on it parked, ms; null never. */
	readonly firedAt: Hangar['firedAt'];
	/** A spare: the bay it rose from, or the hangar (`deck`) it waited in. */
	readonly bay: Hangar['bay'];
	readonly deck?: number;
}

export interface World extends Owned<'world'> {
	/** Every car moved this run; one being driven has its driver's id (`MovedCar.drivenBy`). */
	readonly cars?: Run['cars'];
	readonly cassette?: Run['cassette'];
	readonly beacon?: Run['beacon'];
	/** Where the last machine was lost. */
	readonly wreck: Hangar['wreck'];
	readonly players: Readonly<Record<PlayerId, Player>>;
	readonly machines: Readonly<Record<MachineId, Machine>>;
	/** The last machine id given. */
	readonly machineSerial: number;
}

/**
 * The player a reconnect token (#2216) stands for: the same through every
 * connection it opens. Everybody is told it, so it is a hash the token cannot
 * be read back from in full (`fingerprint`, 32 bits of it), never the token.
 */
export function playerIdOf(token: string): PlayerId {
	return `p${fingerprint(token).split(':')[0]}`;
}

/** Whether `id` may climb into `m` (spec §7.4): their own, or the spare kept for them. */
export function mayBoard(m: Pick<Machine, 'owner' | 'reservedFor'>, id: PlayerId): boolean {
	return m.owner === id || m.reservedFor === id;
}

/** The one Veritech `id` flies, has parked or has waiting (#1774: one live machine each). */
export function machineOf(world: World, id: PlayerId): Machine {
	const m = Object.values(world.machines).find((each) => mayBoard(each, id));
	if (!m) throw new Error(`world: ${id} has no machine`);
	return m;
}

const FIELDS = Object.keys(OWNER) as (keyof typeof OWNER)[];
const WORLD_FIELDS = FIELDS.filter((k) => OWNER[k] === 'world');
const PLAYER_FIELDS = FIELDS.filter((k) => OWNER[k] === 'player');
const MACHINE_FIELDS = FIELDS.filter((k) => OWNER[k] === 'machine');

/** The fields of `from` in `keys`, those it has: one absent stays absent. */
function part<T>(from: object, keys: readonly string[]): T {
	const out: Record<string, unknown> = {};
	const source = from as Record<string, unknown>;
	for (const k of keys) if (k in source) out[k] = source[k];
	return out as T;
}

/** The car `d` as everybody else meets it (#2427): where its driver has it, and who that is. */
function drivenCar(d: Drive, id: PlayerId, passenger: boolean): MovedCar {
	return {
		...parkCar(d),
		drivenBy: id,
		...(passenger ? {} : { seatFree: 'passenger' as const }),
		speed: Math.hypot(d.vx, d.vz)
	};
}

/** The car in `d` that is this pilot's to place: the one they drive, or sit in with nobody at the wheel. */
const theirCar = (d: Drive | null | undefined): Drive | null =>
	d && d.drivenBy === undefined ? d : null;

/** The world's cars after `id`'s run: theirs as they have it, in place of any older record. */
function carsAfter(world: World, id: PlayerId, run: Run): Run['cars'] {
	const mine = theirCar(run.drive);
	if (!mine) return run.cars;
	const passenger = Object.entries(world.players).some(
		([other, p]) => other !== id && p.drive?.id === mine.id && p.drive.seat === 'passenger'
	);
	return withMoved(
		run.cars,
		mine.seat === 'driver' ? drivenCar(mine, id, passenger) : parkCar(mine)
	);
}

/** The world's cars as `id` meets them: the one that is theirs to place is their `drive`, and only that. */
function carsFor(world: World, player: Player): Run['cars'] {
	const mine = theirCar(player.drive);
	if (!mine || !world.cars) return world.cars;
	const rest = world.cars.filter((c) => c.id !== mine.id);
	return rest.length ? rest : undefined;
}

/** The world's one `thing` as `id` finds it: carried in another's hand, it says whose. */
function carriedFor<T extends { readonly phase: string }>(
	world: World,
	id: PlayerId,
	what: Player['carries'],
	thing: T | null
): T | null {
	if (thing?.phase !== 'carried' || world.players[id]?.carries === what) return thing;
	const holder = Object.keys(world.players).find((p) => world.players[p]!.carries === what);
	return { ...thing, heldBy: holder ?? '' };
}

/** `thing` as the world keeps it: who holds it is on their own record (`Player.carries`). */
function kept<T extends { readonly heldBy?: string }>(thing: T | null): T | null {
	if (!thing || thing.heldBy === undefined) return thing;
	const out = { ...thing };
	delete (out as { heldBy?: string }).heldBy;
	return out;
}

/** What the hand has of the world's one-of-a-kind things, by the view. */
function carriesOf(run: Run): Player['carries'] {
	if (carriedHere(run.cassette)) return 'tape';
	return carriedHere(run.beacon) ? 'beacon' : null;
}

function playerOf(run: Run): Player {
	return {
		...part<Owned<'player'>>(run, PLAYER_FIELDS),
		mia: run.death.mia,
		spares: run.hangar ? run.hangar.spares : null,
		carries: carriesOf(run)
	};
}

function machineFrom(run: Run, id: MachineId, player: PlayerId): Machine {
	const h = run.hangar;
	const waits = untouched(h);
	return {
		...part<Owned<'machine'>>(run, MACHINE_FIELDS),
		id,
		owner: waits ? null : player,
		reservedFor: waits ? player : null,
		hull: { hits: run.death.hits, hitAt: run.death.hitAt },
		firedAt: h?.firedAt ?? null,
		bay: h?.bay ?? null,
		...(h?.deck === undefined ? {} : { deck: h.deck })
	};
}

/** The world's own state after `id`'s run, its players and machines as they were. */
function sharedAfter(world: Pick<World, 'players'>, id: PlayerId, run: Run) {
	const cars = carsAfter(world as World, id, run);
	return {
		...part<Owned<'world'>>(run, WORLD_FIELDS),
		...(cars ? { cars } : {}),
		...(run.cassette === undefined ? {} : { cassette: kept(run.cassette) }),
		...(run.beacon === undefined ? {} : { beacon: kept(run.beacon) }),
		wreck: run.hangar?.wreck ?? null
	};
}

/** `run` as a world with one player in it. */
export function createWorld(run: Run, id: PlayerId = SOLO): World {
	const empty = { players: {}, machines: {}, machineSerial: 0 };
	return joinWorld({ ...sharedAfter(empty, id, run), ...empty }, id, run);
}

/**
 * `world` with `id` in it, bringing a Veritech: their own part of `run`, the
 * world as it was. What is in somebody's hand already is not in theirs.
 */
export function joinWorld(world: World, id: PlayerId, run: Run): World {
	const serial = world.machineSerial + 1;
	const player = playerOf(run);
	const taken = Object.values(world.players).some((p) => p.carries === player.carries);
	return {
		...world,
		players: { ...world.players, [id]: taken ? { ...player, carries: null } : player },
		machines: { ...world.machines, [serial]: machineFrom(run, serial, id) },
		machineSerial: serial
	};
}

/** What a step for `id` needs of everybody else; undefined alone. */
function othersOf(world: World, id: PlayerId): Others | undefined {
	const onFoot: Vec3[] = [];
	const racks: number[] = [];
	let any = false;
	for (const [other, p] of Object.entries(world.players)) {
		if (other === id) continue;
		any = true;
		if (p.foot && !p.drive && !p.tramRide) onFoot.push(p.foot.position);
		if (p.repair?.toolkit && p.repair.rack != null) racks.push(p.repair.rack);
	}
	return any ? { onFoot, racks } : undefined;
}

/** The world as `id` finds it: what their step runs on, and their page draws. */
export function seatOf(world: World, id: PlayerId): Run {
	const player = world.players[id];
	if (!player) throw new Error(`world: no player ${id}`);
	const m = machineOf(world, id);
	const cars = carsFor(world, player);
	const others = othersOf(world, id);
	const spare = m.bay !== null || m.deck !== undefined;
	return {
		...part<Owned<'world'>>(world, WORLD_FIELDS),
		...part<Owned<'player'>>(player, PLAYER_FIELDS),
		...part<Owned<'machine'>>(m, MACHINE_FIELDS),
		...(cars ? { cars } : {}),
		...(world.cassette === undefined
			? {}
			: { cassette: carriedFor(world, id, 'tape', world.cassette) }),
		...(world.beacon === undefined
			? {}
			: { beacon: carriedFor(world, id, 'beacon', world.beacon) }),
		death: { ...m.hull, mia: player.mia },
		hangar:
			player.spares === null
				? null
				: {
						spares: player.spares,
						bay: m.bay,
						wreck: world.wreck,
						firedAt: m.firedAt,
						...(spare ? { untouched: m.reservedFor !== null } : {}),
						...(m.deck === undefined ? {} : { deck: m.deck })
					},
		...(others ? { others } : {}),
		// A player alone is nobody by name: their run is as it always was.
		...(id === SOLO ? {} : { you: id })
	};
}

/**
 * `world` after `id`'s run. A spare called up (one fewer left) is a new
 * machine, and the one it replaces is gone: its wreck is the world's.
 */
export function withSeat(world: World, id: PlayerId, run: Run): World {
	const was = world.players[id];
	const old = machineOf(world, id).id;
	const risen = (run.hangar?.spares ?? 0) < (was?.spares ?? 0);
	const now = risen ? world.machineSerial + 1 : old;
	const machines: Record<MachineId, Machine> = { ...world.machines };
	delete machines[old];
	machines[now] = machineFrom(run, now, id);
	return {
		...sharedAfter(world, id, run),
		players: { ...world.players, [id]: playerOf(run) },
		machines,
		machineSerial: Math.max(world.machineSerial, now)
	};
}

/** One step for `id`, the world after it, and what happened (`stepEvents`). `stepWorld`, all of them on one tick, is item 7. */
export function stepSeat(
	world: World,
	id: PlayerId,
	input: RunInput,
	rules: RunRules
): { readonly world: World; readonly step: RunStep; readonly events: readonly WorldEvent[] } {
	const was = seatOf(world, id);
	const step = stepRun(was, input, rules);
	return { world: withSeat(world, id, step.run), step, events: stepEvents(id, was, step, rules) };
}

/** One tick of a world: the world after it, each player's own step, and everything that happened, as one list. */
export interface WorldStep {
	readonly world: World;
	readonly steps: Readonly<Record<PlayerId, RunStep>>;
	readonly events: readonly WorldEvent[];
}

/** One tick for everybody in `world` (#2429). A stub: nobody moves. */
export function stepWorld(
	world: World,
	_inputs: Readonly<Record<PlayerId, RunInput>>,
	_rules: RunRules
): WorldStep {
	return { world, steps: {}, events: [] };
}

/**
 * What `id` told the server between steps (core/net/acts). What an act changes
 * lands where it belongs: `strand` on the player, `endless` and `quit` on the
 * waves. `suspend` lets go of this player's stick, and stills the foes only
 * when nobody else is there to be fighting them.
 */
export function actSeat(world: World, id: PlayerId, act: RunAct, rules: RunRules): World {
	const run = seatOf(world, id);
	const alone = Object.keys(world.players).length <= 1;
	return withSeat(
		world,
		id,
		act.kind === 'suspend' && !alone ? letGo(run) : applyAct(run, rules, act)
	);
}
