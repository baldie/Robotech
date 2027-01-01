/**
 * The room's door (#1556, spec section 4.4): the hands-only wire record, its
 * clamps, and the deep check every message passes before the room reads it.
 *
 * The wire type is its own interface, not `InputIntent` with fields hidden, so
 * a field added to the intent later does not reach the wire by accident:
 * `INTENT_SORT` and `FOOT_SORT` name every field of the page's intents and say
 * where it goes, and a test fails on a field neither names.
 */
import { CAMERA_ZOOM, isDefaultCameraZoom } from '../../camera/zoom';
import type { InputIntent } from '../../input/intent';
import type { ItemKind } from '../../hand/hand';
import type { FootIntent } from '../../onfoot';
import { JOBS } from '../../onfoot/handJobs';
import { REACTS, SHOVE_MAX } from '../../onfoot/reactions';
import { axis, clamp, clampFlight, clampWalk } from '../axes';
import { PRESSES, type InputRecord } from '../messages';
import { CARS_A_SNAP, CARS_UP } from './cars';
import { CHAT_MAX, CHAT_WIRE_MAX } from './chat';
import type { Pose, RoomDown, RoomUp, SeatBody, WireRecord } from './messages';
import { isPhraseId } from './phrases';

/**
 * Where a field of the page's intent goes: on the wire (`hands`), or computed
 * by whoever steps the record (`derived`).
 */
export type Sort = 'hands' | 'derived';

export const INTENT_SORT: Readonly<Record<keyof Required<InputIntent>, Sort>> = {
	pitch: 'hands',
	yaw: 'hands',
	roll: 'hands',
	throttle: 'hands',
	boost: 'hands',
	speedBonus: 'derived',
	ground: 'hands',
	hop: 'hands',
	crouch: 'hands'
};

export const FOOT_SORT: Readonly<Record<keyof Required<FootIntent>, Sort>> = {
	forward: 'hands',
	right: 'hands',
	turn: 'hands',
	tilt: 'hands',
	sprint: 'hands',
	jump: 'hands',
	up: 'hands',
	crouch: 'hands',
	use: 'hands',
	radar: 'hands',
	gas: 'hands'
};

/**
 * The pilot's look a step, either way: half a turn. Not a stick axis (the
 * look adds up mouse and thumb travel with no ceiling), so only a guard
 * against nonsense, set where no real device reaches it.
 */
export const LOOK_STEP_LIMIT = Math.PI;
/** How long a name may be on the wire, before cleaning cuts it to 16. */
export const NAME_WIRE_MAX = 64;
/** Records in one `input` message. */
export const RECORDS_MAX = 6;

/** The aim's point, either way, at most this far (tangents: far past any screen's edge). */
export const AIM_LIMIT = 8;

/** The page's record as the room takes it: what the hands did, the aim as a point. */
export function toWire(record: InputRecord): WireRecord {
	const { stick, held } = record;
	const i = stick?.intent;
	const f = stick?.foot;
	return {
		tick: record.tick,
		presses: [...record.presses],
		stick:
			stick && i
				? {
						intent: {
							pitch: i.pitch,
							yaw: i.yaw,
							roll: i.roll,
							throttle: i.throttle,
							boost: i.boost,
							ground: i.ground ? { turn: i.ground.turn, strafe: i.ground.strafe } : null,
							hop: i.hop ?? false,
							crouch: i.crouch ?? false
						},
						foot: f
							? {
									forward: f.forward,
									right: f.right,
									turn: f.turn,
									tilt: f.tilt,
									sprint: f.sprint,
									jump: f.jump ?? false,
									crouch: f.crouch ?? false,
									use: f.use ?? false,
									radar: f.radar ?? false,
									gas: f.gas ?? false,
									...(f.up ? { up: true as const } : {})
								}
							: null
					}
				: null,
		held: {
			fire: held.fire,
			transformDown: held.transformDown,
			exitDown: held.exitDown,
			look: held.look,
			aim: held.aim ? { x: held.aim.point.x, y: held.aim.point.y } : null,
			...(held.zoom && !isDefaultCameraZoom(held.zoom)
				? { zoom: { scale: held.zoom.scale, firstPerson: held.zoom.firstPerson } }
				: {})
		}
	};
}

/** Every axis into its range: sticks to [-1, 1], the throttle to [0, 1], the look to half a turn. */
export function clampWire(record: WireRecord): WireRecord {
	const { stick, held } = record;
	const look = (v: number) => clamp(v, -LOOK_STEP_LIMIT, LOOK_STEP_LIMIT);
	return {
		tick: record.tick,
		presses: record.presses,
		stick: stick && {
			intent: clampFlight(stick.intent),
			foot: stick.foot && {
				...clampWalk(stick.foot),
				turn: look(stick.foot.turn),
				tilt: look(stick.foot.tilt)
			}
		},
		held: {
			...held,
			look: axis(held.look),
			aim: held.aim && {
				x: clamp(held.aim.x, -AIM_LIMIT, AIM_LIMIT),
				y: clamp(held.aim.y, -AIM_LIMIT, AIM_LIMIT)
			},
			...(held.zoom
				? {
						zoom: { ...held.zoom, scale: clamp(held.zoom.scale, CAMERA_ZOOM.min, CAMERA_ZOOM.max) }
					}
				: {})
		}
	};
}

// The deep check: plain objects with exactly the fields named, each of its type.
type Shape = Record<string, (x: unknown) => boolean>;
const isObject = (x: unknown): x is Record<string, unknown> =>
	typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
/** A city seed (#1753): any whole number, as `?cityseed=` takes. */
const int = (x: unknown) => num(x) && Number.isInteger(x);
/** A transform's progress (#1644): 0..1. */
const unit = (x: unknown) => num(x) && x >= 0 && x <= 1;
const tick = (x: unknown) => num(x) && Number.isInteger(x) && x >= 0;
const nullOr = (check: (x: unknown) => boolean) => (x: unknown) => x === null || check(x);
/** `optional` fields may be absent, but never undefined or null when present (#1737). */
const shaped =
	(shape: Shape, optional: Shape = {}) =>
	(x: unknown) => {
		if (!isObject(x)) return false;
		const keys = Object.keys(x);
		const absent = Object.keys(optional).filter((k) => !Object.hasOwn(x, k)).length;
		// Own fields only: a key named for the prototype (`constructor`, `__proto__`) is no field (#1558).
		return (
			keys.length + absent === Object.keys(shape).length + Object.keys(optional).length &&
			keys.every(
				(k) =>
					(Object.hasOwn(shape, k) && shape[k]!(x[k])) ||
					(Object.hasOwn(optional, k) && optional[k]!(x[k]))
			)
		);
	};
const press = (x: unknown) => (PRESSES as readonly unknown[]).includes(x);

const isIntent = shaped({
	pitch: num,
	yaw: num,
	roll: num,
	throttle: num,
	boost: bool,
	ground: nullOr(shaped({ turn: num, strafe: num })),
	hop: bool,
	crouch: bool
});
const isFoot = shaped(
	{
		forward: num,
		right: num,
		turn: num,
		tilt: num,
		sprint: bool,
		jump: bool,
		crouch: bool,
		use: bool,
		radar: bool,
		gas: bool
	},
	{ up: (x) => x === true }
);
export const isWireRecord = shaped({
	tick,
	presses: (x) => Array.isArray(x) && x.length <= PRESSES.length && x.every(press),
	stick: nullOr(shaped({ intent: isIntent, foot: nullOr(isFoot) })),
	held: shaped(
		{
			fire: bool,
			transformDown: bool,
			exitDown: bool,
			look: num,
			aim: nullOr(shaped({ x: num, y: num }))
		},
		{ zoom: shaped({ scale: num, firstPerson: bool }) }
	)
}) as (x: unknown) => x is WireRecord;
const form = (x: unknown) => x === 'fighter' || x === 'guardian' || x === 'battloid';
/** A damaged hull's smoke (#3038): said, or not there. */
const smokes = (x: unknown) => x === true;
/** The craft a pilot on foot left parked (#1737). */
const isParked = shaped(
	{
		form,
		progress: unit,
		stand: unit,
		park: unit,
		x: num,
		y: num,
		z: num,
		qx: num,
		qy: num,
		qz: num,
		qw: num
	},
	{ smokes }
);
/** A car's name (#2489, core/net/mp/cars `carKey`). */
const carName = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;
const carState: Shape = {
	key: carName,
	pitch: num,
	roll: num,
	lift: num,
	health: num,
	dead: bool,
	blown: bool
};
/** The car a pilot sits in (#2489), and the cars nobody drives, up and down. */
const isRide = shaped({ ...carState, seat: (x) => x === 'driver' || x === 'passenger' });
const carUp: Shape = { ...carState, x: num, y: num, z: num, heading: num, rev: tick };
const listOf = (check: (x: unknown) => boolean, most: number) => (x: unknown) =>
	Array.isArray(x) && x.length <= most && x.every(check);
/** A thrown one says the height it rolls about too (#2992). */
const carMid: Shape = { mid: num };
const isCarsUp = listOf(shaped(carUp, carMid), CARS_UP);
const isCarsDown = listOf(shaped({ ...carUp, by: tick }, carMid), CARS_A_SNAP);
/** A Battloid's arms (#3006), plus building reach and foe grapple (#3646), and where the gun points (#4077). */
const ms = (x: unknown) => num(x) && (x as number) >= 0;
const isReach = shaped({
	amount: unit,
	target: shaped({ x: num, y: num, z: num }),
	lean: ms
});
const isArms = shaped(
	{ idle: bool, fired: tick },
	{
		carry: shaped(
			{ key: carName, ms },
			{ from: shaped({ x: num, y: num, z: num, heading: num }), throwMs: ms }
		),
		threw: ms,
		reach: isReach,
		aim: shaped({ x: num, y: num, z: num })
	}
);
/** What a pilot can hold (#3037): every kind of item there is. */
const HELD: Readonly<Record<ItemKind, true>> = { kit: true, tape: true, beacon: true };
const isHeld = (x: unknown) => typeof x === 'string' && Object.hasOwn(HELD, x);
const flagOn = (x: unknown) => x === true;
const poseOf = (body: SeatBody, own: Shape) =>
	shaped(
		{
			tick,
			body: (x) => x === body,
			form,
			progress: unit,
			stand: unit,
			park: unit,
			x: num,
			y: num,
			z: num,
			qx: num,
			qy: num,
			qz: num,
			qw: num
		},
		own
	);
/** A look off the body (#4080): never 0, which is no field, nor past half a turn. */
const isLook = (x: unknown) => num(x) && x !== 0 && Math.abs(x as number) <= Math.PI;
const isCraftPose = poseOf('craft', {
	smokes,
	boost: flagOn,
	air: flagOn,
	crouch: unit,
	arms: isArms
});
const isPilotPose = poseOf('pilot', {
	parked: isParked,
	stance: (x) =>
		['crouch', 'air', 'slide', 'back', 'front', 'brake', 'thrown', 'roll'].includes(x as string),
	held: isHeld,
	radar: flagOn,
	look: isLook,
	reacts: (x) => (REACTS as readonly unknown[]).includes(x),
	job: (x) => (JOBS as readonly unknown[]).includes(x),
	shove: (x) => num(x) && Math.abs(x as number) <= SHOVE_MAX,
	car: isRide
});
/**
 * A pose with only its own body's fields (#3646): a snapshot carries every seat,
 * so one pose `decodeSnap` refuses would lose the whole room that snapshot.
 */
export const isPose = (x: unknown): x is Pose => isCraftPose(x) || isPilotPose(x);
const name = (x: unknown) => typeof x === 'string' && x.length <= NAME_WIRE_MAX;

const colour = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/.test(x);
const worldId = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 64;
const token = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 64;

const isScreen = shaped({ fov: num, aspect: num, left: num, right: num, top: num, bottom: num });
const isSnapshot = (x: unknown) =>
	isObject(x) &&
	tick(x['tick']) &&
	Array.isArray(x['events']) &&
	x['events'].every((e) => isObject(e) && tick(e['tick']) && Array.isArray(e['events'])) &&
	(x['base'] === null ? isObject(x['view']) : tick(x['base']) && isObject(x['delta']));

const UP: Record<RoomUp['kind'], (x: unknown) => boolean> = {
	// The page's own city seed (#1753), colour pick (#2213), target world (#2214) and reconnect token (#2216) are optional.
	// A new world is asked for by where it is to be (#4494).
	hello: shaped(
		{ kind: () => true, v: num, name },
		{ seed: int, colour, world: worldId, token, create: (x) => x === 'city' }
	),
	// The lobby's (#4494): who this is, and what this page or its player has done.
	me: shaped({ kind: () => true }, { name, colour }),
	loaded: shaped({ kind: () => true }),
	here: shaped({ kind: () => true }),
	start: shaped({ kind: () => true }),
	ping: shaped({ kind: () => true, t: num }),
	input: shaped(
		{
			kind: () => true,
			records: (x) => Array.isArray(x) && x.length <= RECORDS_MAX && x.every(isWireRecord),
			pose: nullOr(isPose)
		},
		{
			cars: isCarsUp,
			world: shaped({ entry: tick, snap: nullOr(tick) }, { screen: isScreen })
		}
	),
	// Into the shared world (#2434): the screen is held to a real one's by the room (./roomSight).
	enter: shaped({ kind: () => true, entry: tick, screen: isScreen }),
	suspend: shaped({ kind: () => true }),
	// A chat line (#2239): bounded here, cleaned and cut to `CHAT_MAX` by the room.
	say: shaped({
		kind: () => true,
		text: (x) => typeof x === 'string' && x.length <= CHAT_WIRE_MAX
	}),
	// A quick phrase (#2240): a known id only, so an unknown one never reaches the room.
	phrase: shaped({ kind: () => true, id: isPhraseId }),
	// The typing marker's edge (#2240).
	typing: shaped({ kind: () => true, on: bool }),
	bye: shaped({ kind: () => true })
};

const isRoster = (x: unknown) =>
	Array.isArray(x) &&
	x.length <= 64 &&
	x.every(
		shaped(
			{ id: tick, name, colour: (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c) },
			{ held: bool, stalled: bool, player: (p) => typeof p === 'string' && p.length <= 64 }
		)
	);
const isAlarm = shaped({
	seat: tick,
	at: shaped({ x: num, y: num, z: num })
});
const isAlarms = (x: unknown) => Array.isArray(x) && x.length <= 64 && x.every(isAlarm);
/** A world's lobby (#4494). */
const isSeats = (x: unknown) => Array.isArray(x) && x.length <= 64 && x.every(tick);
const isLobby = shaped({ host: nullOr(tick), loaded: isSeats, start: isSeats }, { waits: isSeats });
const DOWN: Record<RoomDown['kind'], (x: unknown) => boolean> = {
	welcome: shaped(
		{
			kind: () => true,
			v: num,
			you: tick,
			tick,
			roster: isRoster,
			seed: nullOr(int)
		},
		{
			arriveDelayMs: (x) => num(x) && x >= 0,
			token,
			shared: (x) => x === true,
			waves: (x) => x === true,
			lobby: isLobby,
			world: worldId
		}
	),
	lobby: shaped({ kind: () => true, lobby: nullOr(isLobby) }),
	refused: shaped({
		kind: () => true,
		why: (x) => ['full', 'version', 'gone', 'busy', 'cap'].includes(x as string)
	}),
	pong: shaped({ kind: () => true, t: num }),
	idleWarning: shaped({ kind: () => true, secondsLeft: (x) => num(x) && x >= 0 }),
	bye: shaped({ kind: () => true, why: (x) => x === 'idle' || x === 'closed' }),
	roster: shaped({ kind: () => true, roster: isRoster }),
	// A chat line (#2239), as the room cleaned it: `CHAT_MAX` characters, two code units at most each.
	chat: shaped({
		kind: () => true,
		from: tick,
		text: (x) => typeof x === 'string' && x.length <= CHAT_MAX * 2
	}),
	slow: shaped({ kind: () => true }),
	// Another seat's typing marker (#2240).
	typing: shaped({ kind: () => true, from: tick, on: bool }),
	// A shared world's snapshot (#2434): its shape alone, for the view in it is the room's own.
	world: shaped(
		{ kind: () => true, entry: tick, ack: nullOr(tick), read: nullOr(tick), snap: isSnapshot },
		{ hash: (x) => typeof x === 'string' && x.length <= 64 }
	),
	snap: shaped(
		{
			kind: () => true,
			data: (x) => Array.isArray(x) && x.length <= 4096 && x.every(num),
			ack: nullOr(tick)
		},
		{ doors: unit, alarms: isAlarms, cars: isCarsDown }
	)
};

const kindOf = (x: unknown) => (isObject(x) && typeof x['kind'] === 'string' ? x['kind'] : null);

/** True when `x` is a well-formed client message: every number finite, every string and list bounded. */
export function isRoomUp(x: unknown): x is RoomUp {
	const kind = kindOf(x);
	return kind !== null && Object.hasOwn(UP, kind) && UP[kind as RoomUp['kind']](x);
}

/** True when `x` is a well-formed room message. */
export function isRoomDown(x: unknown): x is RoomDown {
	const kind = kindOf(x);
	return kind !== null && Object.hasOwn(DOWN, kind) && DOWN[kind as RoomDown['kind']](x);
}

const ACTIVE_EPS = 0.01;

/**
 * Whether anybody's hands are on a seat's records, told one after another
 * (#2216): what the idle clock goes by. The throttle is a lever that stays
 * where it was left, so it is input only as it moves (#3216), measured from
 * where it last counted: a slow push adds up.
 */
export function createHandsWatch(): (r: WireRecord) => boolean {
	let lever: number | null = null;
	return (r) => {
		const at = r.stick?.intent.throttle ?? lever;
		const moved = at !== null && lever !== null && Math.abs(at - lever) > ACTIVE_EPS;
		if (moved || lever === null) lever = at;
		return moved || handsOn(r);
	};
}

/** Whether `r` alone shows anybody's hands: everything but the throttle springs back when let go. */
function handsOn(r: WireRecord): boolean {
	if (r.presses.length > 0) return true;
	const { fire, transformDown, exitDown, look } = r.held;
	if (fire || transformDown || exitDown || Math.abs(look) > ACTIVE_EPS) return true;
	const i = r.stick?.intent;
	if (i) {
		if (
			Math.abs(i.pitch) > ACTIVE_EPS ||
			Math.abs(i.yaw) > ACTIVE_EPS ||
			Math.abs(i.roll) > ACTIVE_EPS ||
			i.boost ||
			i.hop ||
			i.crouch
		)
			return true;
		if (
			i.ground &&
			(Math.abs(i.ground.turn) > ACTIVE_EPS || Math.abs(i.ground.strafe) > ACTIVE_EPS)
		)
			return true;
	}
	const f = r.stick?.foot;
	if (f) {
		if (
			Math.abs(f.forward) > ACTIVE_EPS ||
			Math.abs(f.right) > ACTIVE_EPS ||
			Math.abs(f.turn) > ACTIVE_EPS ||
			Math.abs(f.tilt) > ACTIVE_EPS ||
			f.sprint ||
			f.jump ||
			f.up ||
			f.crouch ||
			f.use ||
			f.radar ||
			f.gas
		)
			return true;
	}
	return false;
}
