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
import { airborne } from '../earth/airborne';
import { ARRIVAL_GAP_MS } from '../arrival/arrival';
import type { DeathState, Mia } from '../death/death';
import type { Drive, MovedCar } from '../drive/drive';
import { parkCar, withMoved } from '../drive/left';
import { cardHolds } from '../biomeCard/card';
import { WINDOW_CUT, windowCutOn } from '../guardian/windowCut';
import { carriedHere } from '../hand/hand';
import type { Vec3 } from '../math';
import { applyAct, type RunAct } from '../net/acts';
import {
	arriving,
	countdownLeft,
	countedDown,
	gripLoosed,
	handsEmptied,
	letGo,
	noPresses,
	quarryOf,
	flinchedAt,
	spendProtoculture,
	stepPlayer,
	stepRun,
	type Around,
	type FoeFire,
	type HurtMachine,
	type RamState,
	type Others,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { machineBelow, spacyInstance } from '../spacy/lift';
import { untouched, type Hangar } from '../spare/spare';
import { fingerprint } from '../world/fingerprint';
import { comeBack, dueBack, waitsBelow } from './comeBack';
import { stepEvents, type WorldEvent } from './events';
import { atRest, heldAt, heldRules } from './held';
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
	ram: 'split',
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
	tank: 'world',
	fullTank: 'world',
	cells: 'player',
	scrap: 'player',
	hand: 'world',
	broken: 'world',
	clearedPanes: 'world',
	dolls: 'world',
	collected: 'world',
	street: 'world',
	ruins: 'world',
	scouts: 'world',
	colony: 'world',
	regis: 'world',
	discs: 'world',
	swarm: 'world',
	garages: 'world',
	trucks: 'world',
	flowers: 'world',
	brushing: 'player',
	hallucination: 'player',
	birds: 'world',
	swingDoors: 'world',
	mesa: 'world',
	opening: 'world',
	mines: 'player',
	pumps: 'world',
	hive: 'world',
	alphaHangar: 'world',
	hangarHold: 'player',
	haul: 'player',
	alphaFlight: 'player',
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
	nudge: 'player',
	flyby: 'player',
	boostWake: 'player',
	gun: 'player',
	missiles: 'player',
	foot: 'player',
	noMachine: 'player',
	footBefore: 'player',
	blaster: 'player',
	tramRide: 'player',
	lift: 'player',
	presses: 'player',
	drive: 'player',
	aloft: 'player',
	noise: 'player',
	worldNoise: 'world',
	alarmAt: 'player',
	pilotHurt: 'player',
	tapOwed: 'player',
	exitQuietUntil: 'player',
	windowCut: 'player',
	card: 'player',
	look: 'player',
	repair: 'player',
	spacy: 'player',
	wallet: 'player',
	ready: 'player',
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
	/** Their craft's side of a bounce off the space intruder (#903); absent until it first steps. */
	readonly bounce?: Pick<RamState, 'lastAt' | 'craftDrift'>;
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
	/** The space intruder's side of its bounces (#903), off whoever hit it. */
	readonly knock?: Pick<RamState, 'foeDrift' | 'foeOffset'>;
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

/**
 * The car `d` as everybody else meets it (#2427): where `id` has it, that it
 * is theirs, and the seat nobody is in. So a car with only a passenger in it
 * (#2429) is spared as a driven one is, its fuse left to their own step, and
 * its wheel is there to be taken.
 */
function heldCar(d: Drive, id: PlayerId, seatFree: Drive['seat'] | null): MovedCar {
	const car: { -readonly [K in keyof MovedCar]: MovedCar[K] } = {
		...parkCar(d),
		drivenBy: id,
		...(seatFree ? { seatFree } : {}),
		speed: Math.hypot(d.vx, d.vz)
	};
	delete car.vy;
	return car;
}

/** Whether somebody but `id` is in car `car`, in `seat`. */
const taken = (world: Pick<World, 'players'>, id: PlayerId, car: number, seat: Drive['seat']) =>
	Object.entries(world.players).some(
		([other, p]) => other !== id && p.drive?.id === car && p.drive.seat === seat
	);

/** The car in `d` that is this pilot's to place: the one they drive, or sit in with nobody at the wheel. */
function theirCar(
	world: Pick<World, 'players'>,
	id: PlayerId,
	d: Drive | null | undefined
): Drive | null {
	if (!d || d.drivenBy !== undefined) return null;
	return d.seat === 'passenger' && taken(world, id, d.id, 'driver') ? null : d;
}

/** The world's cars after `id`'s run: theirs as they have it, in place of any older record. */
function carsAfter(world: World, id: PlayerId, run: Run): Run['cars'] {
	const mine = theirCar(world, id, run.drive);
	if (!mine) return run.cars;
	const other = mine.seat === 'driver' ? 'passenger' : 'driver';
	return withMoved(run.cars, heldCar(mine, id, taken(world, id, mine.id, other) ? null : other));
}

/** The world's cars as `id` meets them: the one that is theirs to place is their `drive`, and only that. */
function carsFor(world: World, id: PlayerId): Run['cars'] {
	const mine = theirCar(world, id, world.players[id]?.drive);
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
		carries: carriesOf(run),
		...(run.ram ? { bounce: { lastAt: run.ram.lastAt, craftDrift: run.ram.craftDrift } } : {})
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
		...(run.ram ? { knock: { foeDrift: run.ram.foeDrift, foeOffset: run.ram.foeOffset } } : {}),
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
	const held = Object.values(world.players).some((p) => p.carries === player.carries);
	return {
		...world,
		players: { ...world.players, [id]: held ? { ...player, carries: null } : player },
		machines: { ...world.machines, [serial]: machineFrom(run, serial, id) },
		machineSerial: serial
	};
}

/**
 * `world` without `id` (#2434): their Veritech goes with them. What is not
 * theirs stays: a car they had stands where it was, and what they carried
 * lies where they were (multiplayer spec sections 6.3 and 7.4).
 */
export function leaveWorld(world: World, id: PlayerId, rules: RunRules): World {
	if (!world.players[id]) return world;
	const run = handsEmptied(seatOf(world, id), rules);
	const mine = theirCar(world, id, run.drive);
	const shared = sharedAfter(world, id, run);
	const players: Record<PlayerId, Player> = { ...world.players };
	const machines: Record<MachineId, Machine> = { ...world.machines };
	delete players[id];
	delete machines[machineOf(world, id).id];
	const left: World = {
		...shared,
		...(mine ? { cars: withMoved(shared.cars, parkCar(mine)) } : {}),
		players,
		machines,
		machineSerial: world.machineSerial
	};
	return world.players[id].mia ? left : deserted(left);
}

/**
 * `world`, whoever is MIA in it waiting for no wave if nobody is up (#3648). Only
 * for a world whose last player up has left: where they died, it is lost (#1549).
 */
export function deserted(world: World): World {
	return allUp(world).length ? world : markDeserted(world, Object.keys(world.players));
}

/**
 * `world` as those `gone`, their seats held for them, leave it (#3648). Everybody
 * up is `gone`: whoever is MIA and here waits for no wave. Somebody up is here:
 * one MIA and `gone` waits for it again, whatever emptied the arena before.
 */
function desertedBy(world: World, gone: ReadonlySet<PlayerId>): World {
	if (!gone.size) return world;
	const up = allUp(world);
	if (!up.length) return world;
	if (up.some((id) => !gone.has(id))) return undeserted(world, gone);
	return markDeserted(
		world,
		Object.keys(world.players).filter((id) => !gone.has(id))
	);
}

/** `world` with those of `ids` who are MIA out for their wave as ever. */
function undeserted(world: World, ids: ReadonlySet<PlayerId>): World {
	let { players } = world;
	for (const id of ids) {
		const p = players[id];
		if (p?.mia?.deserted) players = { ...players, [id]: { ...p, mia: waitsAgain(p.mia) } };
	}
	return players === world.players ? world : { ...world, players };
}

/** `mia`, not `deserted`: they wait for their wave's end. */
export function waitsAgain(mia: Mia): Mia {
	const out: { -readonly [K in keyof Mia]: Mia[K] } = { ...mia };
	delete out.deserted;
	return out;
}

/** Everybody in `world` who is not MIA. */
const allUp = (world: World): PlayerId[] =>
	Object.keys(world.players).filter((id) => !world.players[id]!.mia);

function markDeserted(world: World, ids: readonly PlayerId[]): World {
	const down = ids.filter((id) => {
		const { mia } = world.players[id]!;
		return !!mia && !mia.deserted;
	});
	if (!down.length || world.waves?.over) return world;
	const players: Record<PlayerId, Player> = { ...world.players };
	for (const id of down) {
		const p = players[id]!;
		players[id] = { ...p, mia: { ...p.mia!, deserted: true } };
	}
	return { ...world, players };
}

const NOBODY: ReadonlySet<PlayerId> = new Set();

/** What a step for `id` needs of everybody else, `still` those nobody steps; undefined alone. */
function othersOf(
	world: World,
	id: PlayerId,
	still: ReadonlySet<PlayerId> = NOBODY
): Others | undefined {
	const onFoot: Vec3[] = [];
	const spared: number[] = [];
	const racks: number[] = [];
	const bays: Vec3[] = [];
	const hurt: HurtMachine[] = [];
	const me = world.players[id]!;
	// Asked of the others' only by one with a kit in hand, on foot and up on the street.
	const mends = !!me.repair?.toolkit && !!me.foot && spacyInstance(me.spacy) === null;
	let any = false;
	let playing = 0;
	let up = false;
	for (const [other, p] of Object.entries(world.players)) {
		if (other === id) continue;
		any = true;
		if (!still.has(other)) playing++;
		// One on their way back (#3648) is as good as up: nothing is lost while they come.
		if (!p.mia || p.mia.deserted) up = true;
		if (p.foot && !p.drive && !p.tramRide) {
			if (p.mia || still.has(other)) spared.push(onFoot.length);
			onFoot.push(p.foot.position);
		}
		if (p.repair?.toolkit && p.repair.rack != null) racks.push(p.repair.rack);
		const m = machineOf(world, other);
		if (m.bay && m.reservedFor !== null) bays.push(m.bay.at);
		if (mends && (!p.mia || p.foot) && !machineBelow(p.spacy) && m.mode && m.hull.hits > 0) {
			const { form, progress, stand, park } = m.mode;
			hurt.push({
				id: other,
				craft: m.craft,
				mode: { form, progress, stand, park }
			});
		}
	}
	if (!any) return undefined;
	return {
		onFoot,
		racks,
		playing,
		...(hurt.length ? { hurt } : {}),
		...(spared.length ? { spared } : {}),
		...(up ? { up } : {}),
		...(bays.length ? { bays } : {})
	};
}

/** Everybody who is not MIA, as the foes read them (#3031), `still` those nobody steps. */
export function aroundOf(
	world: World,
	rules: Pick<RunRules, 'spare' | 'drive'>,
	still: ReadonlySet<PlayerId> = NOBODY
): readonly Around[] {
	return Object.keys(world.players).flatMap((id) => {
		const p = world.players[id]!;
		if (p.mia) return [];
		const safe = still.has(id) || arriving(p) || (!!p.card && cardHolds(p.card));
		const seat = seatOf(world, id);
		const quarry = quarryOf(seat, rules.spare?.tuning);
		const armoured = !!rules.drive?.code.inArmour(seat.drive);
		const flies = airborne(p.alphaFlight);
		return [
			{
				...{ id, quarry },
				...(safe ? { safe: true as const } : {}),
				...(flies ? { flies } : {}),
				...(armoured ? { armoured } : {})
			}
		];
	});
}

/** `run`, its step told where the others are (#3031); a player alone's as it is. */
function amongThem(run: Run, id: PlayerId, around: () => readonly Around[]): Run {
	if (!run.others) return run;
	return { ...run, others: { ...run.others, around: around().filter((a) => a.id !== id) } };
}

const STILL: Vec3 = { x: 0, y: 0, z: 0 };

/** The bounces off the space intruder as `id` has them: their own drift, and how far it is knocked. */
function ramFor(world: World, { bounce }: Player): RamState | undefined {
	if (!world.knock) return undefined;
	return { ...(bounce ?? { lastAt: null, craftDrift: STILL }), ...world.knock };
}

/** The world as `id` finds it: what their step runs on, and their page draws. */
export function seatOf(world: World, id: PlayerId, still?: ReadonlySet<PlayerId>): Run {
	const player = world.players[id];
	if (!player) throw new Error(`world: no player ${id}`);
	const m = machineOf(world, id);
	const cars = carsFor(world, id);
	const others = othersOf(world, id, still);
	const ram = ramFor(world, player);
	const spare = m.bay !== null || m.deck !== undefined;
	return {
		...part<Owned<'world'>>(world, WORLD_FIELDS),
		...part<Owned<'player'>>(player, PLAYER_FIELDS),
		...part<Owned<'machine'>>(m, MACHINE_FIELDS),
		...(cars ? { cars } : {}),
		...(ram ? { ram } : {}),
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

/**
 * One step for `id`, the world with it, and what happened (`stepEvents`). A
 * whole tick for a world of one; with more in it, the others stand still:
 * `stepWorld` steps everybody.
 */
export function stepSeat(
	world: World,
	id: PlayerId,
	input: RunInput,
	rules: RunRules,
	still?: ReadonlySet<PlayerId>
): { readonly world: World; readonly step: RunStep; readonly events: readonly WorldEvent[] } {
	const was = amongThem(seatOf(world, id, still), id, () => aroundOf(world, rules, still));
	const step = stepRun(was, input, rules);
	return {
		world: othersAfter(world, withSeat(world, id, step.run), id, step, rules),
		step,
		events: stepEvents(id, was, step, rules)
	};
}

/**
 * The disc in somebody else's hand when `id`'s step left no boombox to play it
 * in (#2429; core/run `buildingFell`): it is out of that hand, and the tick
 * carrying it gave goes with it, as when they bring the last one down.
 */
function handsAfter(before: World, after: World, id: PlayerId, rules: RunRules): World {
	if (before.cassette?.phase !== 'carried' || after.cassette?.phase !== 'silent') return after;
	const holder = Object.keys(after.players).find(
		(other) => other !== id && after.players[other]!.carries === 'tape'
	);
	if (holder === undefined) return after;
	return withSeat(after, holder, spendProtoculture(seatOf(after, holder), rules));
}

/** `world` with the teammate's Veritech `step` spent a kit on whole again (#3033). */
function mended(world: World, { repair }: RunStep): World {
	const whose = repair?.whose;
	if (whose === undefined || !world.players[whose]) return world;
	const m = machineOf(world, whose);
	const whole = { ...m, hull: { hits: 0, hitAt: null } };
	return { ...world, machines: { ...world.machines, [m.id]: whole } };
}

/** What `id`'s `step` did to the others, on top of `after`, the world with that step in it. */
const othersAfter = (
	before: World,
	after: World,
	id: PlayerId,
	step: RunStep,
	rules: RunRules
): World => mended(handsAfter(before, after, id, rules), step);

/** One tick of a world: the world after it, each player's own step, and everything that happened, as one list. */
export interface WorldStep {
	readonly world: World;
	readonly steps: Readonly<Record<PlayerId, RunStep>>;
	readonly events: readonly WorldEvent[];
}

/** A player nothing came from this tick: hands off, no presses. */
const HANDS_OFF: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

/**
 * Who goes when in a tick. The first moves the world, so it is somebody whose
 * own step is running: never one under the biome card, missing in action or in
 * the punch-in cut while another plays. A passenger goes after their driver.
 * Else in the order they joined.
 */
function turnsOf(world: World): PlayerId[] {
	const rank = (id: PlayerId): number => {
		const p = world.players[id]!;
		if (p.card && cardHolds(p.card)) return 3;
		if (p.mia || windowCutOn(p.windowCut, world.clock)) return 2;
		return p.drive?.seat === 'passenger' ? 1 : 0;
	};
	const ranked = Object.keys(world.players).map((id) => ({ id, rank: rank(id) }));
	return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.id);
}

/**
 * Until when no step but `id`'s own would move the world (`Others.stillTill`,
 * #2939), as `turnsOf` has it: a clock while another's punch-in cut is all that
 * stops them, null while only the room can say (`still`, missing in action,
 * under the biome card). Undefined: another moves it now, or there is nobody.
 */
export function stillTill(
	world: World,
	id: PlayerId,
	still: ReadonlySet<PlayerId>
): number | null | undefined {
	let till: number | null | undefined;
	for (const [other, p] of Object.entries(world.players)) {
		if (other === id) continue;
		till ??= null;
		if (still.has(other) || p.mia || (p.card && cardHolds(p.card))) continue;
		if (!windowCutOn(p.windowCut, world.clock)) return undefined;
		const ends = p.windowCut.at + WINDOW_CUT.ms;
		till = till === null ? ends : Math.min(till, ends);
	}
	return till;
}

/**
 * One tick for everybody in `world` (#2429; multiplayer spec section 4.2): the
 * world once, and each player's own part once, on their own input. The first
 * in `turnsOf` steps whole, the world with them; then each of the rest steps
 * their own part (core/run `stepPlayer`) on the world as the ones before left
 * it. The foes hunt every one of them (#3031, core/foes/targets), and what they
 * fire in the first one's step hurts whoever it reaches. A player
 * alone steps as they always did.
 *
 * `events` is the tick's one list; a page hears its own in it (`heardBy`).
 *
 * `still` are in the world and do not step (#2434): a held seat's player, and
 * one whose page has yet to send a record. They stop nobody else, and a foe in
 * a held player's grip is let go: nothing would ever end it (#2466).
 *
 * `waiting` do step, hands off, and their body stays where it is (#3011,
 * ./held): players who can be held (`holdable`) and sent nothing for this tick.
 *
 * `gone` are those of `still` whose connection is lost (#3648): with nobody else
 * up, whoever is MIA waits for no wave. One whose page has yet to begin is not.
 */
export function stepWorld(
	world: World,
	inputs: Readonly<Record<PlayerId, RunInput>>,
	rules: RunRules,
	still: ReadonlySet<PlayerId> = NOBODY,
	waiting: ReadonlySet<PlayerId> = NOBODY,
	gone: ReadonlySet<PlayerId> = NOBODY
): WorldStep {
	world = desertedBy(world, gone);
	for (const id of still)
		if (world.players[id] && machineOf(world, id).mode?.grip)
			world = withSeat(world, id, gripLoosed(seatOf(world, id)));
	const { clock, tramHolds, mission } = world;
	const steps: Record<PlayerId, RunStep> = {};
	const events: WorldEvent[] = [];
	const [first, ...rest] = turnsOf(world).filter((id) => !still.has(id));
	if (first === undefined) return { world, steps, events };
	const led = waiting.has(first)
		? stepWaiting(world, first, rules, still)
		: stepSeat(world, first, inputs[first] ?? HANDS_OFF, rules, still);
	steps[first] = led.step;
	events.push(...led.events);
	let next = led.world;
	// What the foes fired as the first one moved them, and the barrage's rounds, for everybody they reach (#3031, #3033).
	const fire = reaching(led.step);
	const around = rest.length ? aroundOf(next, rules, still) : [];
	for (const id of rest) {
		// The tick has gone by for the world, not yet for them: their clock and trains start it.
		const was = amongThem(at(seatOf(next, id), clock, tramHolds), id, () => around);
		const step = waiting.has(id)
			? waited(was, stepPlayer(atRest(was), HANDS_OFF, heldRules(rules), next.tramHolds, fire))
			: stepPlayer(was, inputs[id] ?? HANDS_OFF, rules, next.tramHolds, fire);
		steps[id] = step;
		const after = withSeat(next, id, at(step.run, next.clock, next.tramHolds));
		// What the mission did this tick is told each of them too (the doors shutting behind them).
		const others = { ...was.others!, worldMoved: { holds: next.tramHolds } };
		events.push(...stepEvents(id, { ...was, mission, others }, step, rules));
		next = othersAfter(next, after, id, step, rules);
	}
	next = startledBy(next, steps, rules);
	return { world: broughtBack(allReady(next, rules, still), rules, still), steps, events };
}

/** `world` with everybody on foot flinching at what went off close by in another's step of the tick (#4082). */
function startledBy(
	world: World,
	steps: Readonly<Record<PlayerId, RunStep>>,
	rules: RunRules
): World {
	const ids = Object.keys(steps);
	if (ids.length < 2) return world;
	let { players } = world;
	for (const id of ids) {
		const p = players[id];
		if (!p?.foot || p.drive || p.mia) continue;
		const others = ids.filter((other) => other !== id).map((other) => steps[other]!);
		const foot = flinchedAt(p.foot, p.blaster, others, rules);
		if (foot !== p.foot) players = { ...players, [id]: { ...p, foot } };
	}
	return players === world.players ? world : { ...world, players };
}

/**
 * What the step that moved the world lands on whoever it reaches: the foes'
 * fire (#3031), and the Destroid's rounds (#3033), which burst as a foe's
 * shells do on a pilot and on a Veritech (core/run `reckon`, the one place
 * either is hurt); the gas pumps that went up (#4345, earth/gasPumpStep); and the
 * killed Enforcers that came down (#4461, earth/enforcerCrush); and what the Invid did to
 * the others with a jet up (#4364, earth/airHunt).
 */
function reaching({
	intruderFire,
	beacon,
	mines,
	pumps,
	scouts,
	invidBlows: blows
}: RunStep): FoeFire | undefined {
	const landed = beacon?.landed ?? [];
	// A pump's blasts are the last of the step's mines'.
	const gas = pumps?.blew ? (mines?.blew ?? []).slice(-pumps.blew.length) : [];
	const fell = scouts?.heavy?.fell;
	if (!landed.length && !gas.length && !fell && !blows) return intruderFire;
	const { shots, blasts, ...rest } = intruderFire ?? { shots: [], blasts: [] };
	return {
		...rest,
		shots,
		blasts: [...blasts, ...landed],
		...(gas.length ? { pumps: gas } : {}),
		...(fell ? { fell } : {}),
		...(blows ? { blows } : {})
	};
}

/** `step` of a player who waits, their body as it `was`. */
const waited = (was: Run, step: RunStep): RunStep => ({ ...step, run: heldAt(was, step.run) });

/** `stepSeat` for a player who waits (#3011): the world moves on, their body does not. */
function stepWaiting(
	world: World,
	id: PlayerId,
	rules: RunRules,
	still: ReadonlySet<PlayerId>
): ReturnType<typeof stepSeat> {
	const was = amongThem(seatOf(world, id, still), id, () => aroundOf(world, rules, still));
	const step = waited(was, stepRun(atRest(was), HANDS_OFF, heldRules(rules)));
	return {
		world: othersAfter(world, withSeat(world, id, step.run), id, step, rules),
		step,
		events: stepEvents(id, was, step, rules)
	};
}

/**
 * `id`'s own part of one more step, between two ticks of the world (#3011): a
 * record that came late, for a tick they waited through. The world and its
 * clock stay where they are.
 */
export function stepLate(
	world: World,
	id: PlayerId,
	input: RunInput,
	rules: RunRules
): { readonly world: World; readonly events: readonly WorldEvent[] } {
	const { clock, tramHolds } = world;
	const was = seatOf(world, id);
	const step = stepPlayer(was, input, rules, tramHolds);
	const others = { ...(was.others ?? { onFoot: [], racks: [] }), worldMoved: { holds: tramHolds } };
	const after = withSeat(world, id, at(step.run, clock, tramHolds));
	return {
		world: othersAfter(world, after, id, step, rules),
		events: stepEvents(id, { ...was, others }, step, rules)
	};
}

/**
 * `world` with its countdown ended if every player has said Ready in it
 * (#1688), as one press ends it for a player alone. A `still` one, whose page
 * is gone, holds nobody up. One who is MIA does: between waves they are back
 * within seconds, and the store is theirs to use too. So does one who waits
 * (#3042): from here a stall of a tick and a frozen page look alike, the room
 * frees a silent seat in 30 s, and the countdown runs out by itself meanwhile.
 */
function allReady(world: World, rules: RunRules, still: ReadonlySet<PlayerId>): World {
	const { waves } = world;
	const here = Object.keys(world.players).filter((id) => !still.has(id));
	if (!rules.economy || waves?.phase !== 'quiet' || !here.length) return world;
	if (!here.every((id) => world.players[id]!.ready === waves.index)) return world;
	if (countdownLeft(seatOf(world, here[0]!), rules) === null) return world;
	return { ...world, waves: countedDown(waves, rules.economy) };
}

/**
 * `world` with a player who is MIA and due back in it again (#2424,
 * ./comeBack). One a tick, and through the doors only `ARRIVAL_GAP_MS` behind
 * whoever came in last; the rest are due still. Nobody, once all are down:
 * the run is lost, but for those `deserted` (#3648).
 */
function broughtBack(world: World, rules: RunRules, still: ReadonlySet<PlayerId>): World {
	const all = Object.entries(world.players);
	if (!all.some(([, p]) => p.mia) || all.every(([, p]) => p.mia && !p.mia.deserted)) return world;
	const doorsTaken = all.some(
		([id, { arrival }]) =>
			!still.has(id) && arrival?.phase === 'descent' && arrival.ms < ARRIVAL_GAP_MS
	);
	for (const [id, p] of all) {
		if (!p.mia || still.has(id)) continue;
		const run = seatOf(world, id);
		if (!dueBack(run, rules) || (doorsTaken && waitsBelow(run) === null)) continue;
		return returned(world, id, run, rules);
	}
	return world;
}

/** `world` with `id`, MIA in it as `was`, back: what they had about them stays where it is. */
function returned(world: World, id: PlayerId, was: Run, rules: RunRules): World {
	const { run, kept } = comeBack(was, Object.keys(world.players).length, rules);
	// A new run stands the city up whole: as it is again, for whoever reads it before the next step.
	rules.street?.stand(world.street, world.clock);
	rules.ruins?.stand(world.ruins, world.clock);
	const left = leaveWorld(world, id, rules);
	const serial = kept ? machineOf(world, id).id : left.machineSerial + 1;
	return {
		...left,
		players: { ...left.players, [id]: playerOf(run) },
		machines: { ...left.machines, [serial]: machineFrom(run, serial, id) },
		machineSerial: Math.max(left.machineSerial, serial)
	};
}

/** `run` with the world's clock and its trains' holds as given. */
function at(run: Run, clock: number, holds: Run['tramHolds']): Run {
	const out: { -readonly [K in keyof Run]: Run[K] } = { ...run, clock };
	delete out.tramHolds;
	return holds ? { ...out, tramHolds: holds } : out;
}

/** `id`'s device was cleared: their buttons are let go (#2430). */
export function clearSeat(world: World, id: PlayerId): World {
	return withSeat(world, id, noPresses(seatOf(world, id)));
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
