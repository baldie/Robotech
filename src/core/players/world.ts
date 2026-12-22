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
import { heldOf } from '../hand/hand';
import { applyAct, type RunAct } from '../net/acts';
import type { DeathState } from '../death/death';
import type { Hangar } from '../spare/spare';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';

/** A player for good: from the reconnect token (`playerIdOf`), never the room's seat, a connection. */
export type PlayerId = string;
export type MachineId = number;

/** The one player of a single-player world. */
export const SOLO: PlayerId = 'solo';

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
	others: 'view'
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

/** The player id a reconnect token stands for. Stub. */
export function playerIdOf(token: string): PlayerId {
	return token;
}

/** Whether `id` may climb into `m`. Stub. */
export function mayBoard(_m: Pick<Machine, 'owner' | 'reservedFor'>, _id: PlayerId): boolean {
	return true;
}

/** `run` as a world with one player in it. Stub. */
export function createWorld(run: Run, id: PlayerId = SOLO): World {
	return joinWorld({ ...(run as unknown as World), players: {}, machines: {} }, id, run);
}

/** `world` with `id` in it, their own part as `run` has it. Stub: all of it. */
export function joinWorld(world: World, id: PlayerId, run: Run): World {
	return { ...world, players: { ...world.players, [id]: run as unknown as Player } };
}

/** The world as `id` finds it. Stub: whatever that player last saw. */
export function seatOf(world: World, id: PlayerId): Run {
	return world.players[id] as unknown as Run;
}

/** `world` after `id`'s run. Stub. */
export function withSeat(world: World, id: PlayerId, run: Run): World {
	return { ...world, players: { ...world.players, [id]: run as unknown as Player } };
}

/** One step for `id`, and the world after it. */
export function stepSeat(
	world: World,
	id: PlayerId,
	input: RunInput,
	rules: RunRules
): { readonly world: World; readonly step: RunStep } {
	const step = stepRun(seatOf(world, id), input, rules);
	return { world: withSeat(world, id, step.run), step };
}

/** What `id` told the server between steps (core/net/acts). */
export function actSeat(world: World, id: PlayerId, act: RunAct, rules: RunRules): World {
	return withSeat(world, id, applyAct(seatOf(world, id), rules, act));
}

export { heldOf };
