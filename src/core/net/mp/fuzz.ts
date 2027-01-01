/**
 * The seeded message fuzzer (#1558, spec sections 4.4 and 11): thousands of
 * malformed messages for the door, made from good ones by changing exactly
 * one place, so each is a near miss and not noise. No dependency: the core
 * `seeded()` generator, so a failing message is the same on every run.
 *
 * Every change is one the door must refuse wherever it lands, because no
 * field of either direction accepts it: a number becomes NaN, an infinity, a
 * string, a flag, a list or undefined (never null: the ack is a nullable number); a flag becomes a number, a string or null;
 * a string becomes a number, null or 5,000 characters (past every bound and
 * every enum); an object becomes a list or a scalar (never null: some objects
 * are nullable), gains a key, loses one, or has one renamed (to a name of the
 * object prototype, among others); a list becomes an object or a scalar,
 * takes a null, or grows past every cap.
 */
import { seeded } from '../../breach/random';
import { PRESSES, type Press } from '../messages';
import { SEAT_COLOURS } from './colour';
import {
	MP_VERSION,
	type CarUp,
	type LobbyInfo,
	type Pose,
	type PoseArms,
	type RoomDown,
	type RoomUp,
	type RosterEntry,
	type WireRecord
} from './messages';
import { encodeSnap } from './snap';
import { AIM_LIMIT, RECORDS_MAX } from './wire';

type Random = () => number;

const pick = <T>(random: Random, list: readonly T[]): T =>
	list[Math.floor(random() * list.length)]!;
const int = (random: Random, below: number) => Math.floor(random() * below);
const between = (random: Random, lo: number, hi: number) => lo + random() * (hi - lo);
const chance = (random: Random, p: number) => random() < p;

// Good messages: every field in its range, every optional part sometimes there.

function pose(random: Random): Pose {
	const h = between(random, -Math.PI, Math.PI) / 2;
	const body = chance(random, 0.7) ? 'craft' : 'pilot';
	// On foot, the craft left parked (#1737), most of the time.
	const parked =
		body === 'pilot' && chance(random, 0.8)
			? {
					form: pick(random, ['fighter', 'guardian', 'battloid'] as const),
					progress: random(),
					stand: random(),
					park: random(),
					x: between(random, -3000, 3000),
					y: between(random, 0, 800),
					z: between(random, -3000, 3000),
					qx: 0,
					qy: Math.sin(h),
					qz: 0,
					qw: Math.cos(h),
					...(chance(random, 0.3) && { smokes: true as const })
				}
			: null;
	return {
		tick: int(random, 100_000),
		body,
		form: pick(random, ['fighter', 'guardian', 'battloid'] as const),
		progress: random(),
		stand: chance(random, 0.5) ? random() : 0,
		park: chance(random, 0.5) ? random() : 0,
		x: between(random, -3000, 3000),
		y: between(random, 0, 800),
		z: between(random, -3000, 3000),
		qx: 0,
		qy: Math.sin(h),
		qz: 0,
		qw: Math.cos(h),
		...(parked && { parked }),
		// Its hull damaged (#3038), now and then.
		...(body === 'craft' && chance(random, 0.3) && { smokes: true as const }),
		...(body === 'craft' && chance(random, 0.25) && { boost: true as const }),
		...(body === 'craft' && chance(random, 0.25) && { air: true as const }),
		...(body === 'craft' && chance(random, 0.25) && { crouch: between(random, 0.05, 1) }),
		// Something in the hand (#3037), now and then.
		...(body === 'pilot' &&
			chance(random, 0.4) && { held: pick(random, ['kit', 'tape', 'beacon'] as const) }),
		...(body === 'pilot' && chance(random, 0.25) && { radar: true as const }),
		// Looking off to a side (#4080), now and then.
		...(body === 'pilot' && chance(random, 0.25) && { look: between(random, 0.05, 1.15) }),
		// Sat in a car (#2489), now and then.
		...(body === 'pilot' &&
			chance(random, 0.4) && {
				car: { ...carState(random), seat: pick(random, ['driver', 'passenger'] as const) }
			}),
		...(body === 'craft' && chance(random, 0.4) && { arms: arms(random) })
	};
}

/** A Battloid's arms (#3006): idle, a car on its way up or pitched, one just thrown, or reaching/grappling (#3646); its gun pointed (#4077) or not. */
function arms(random: Random): PoseArms {
	const aim = {
		x: between(random, -3000, 3000),
		y: between(random, 0, 300),
		z: between(random, -3000, 3000)
	};
	const said = {
		idle: chance(random, 0.5),
		fired: int(random, 500),
		...(chance(random, 0.5) && { aim })
	};
	const roll = random();
	if (roll < 0.25) return said;
	if (roll < 0.45) return { ...said, threw: between(random, 0, 600) };
	if (roll < 0.65)
		return {
			...said,
			reach: {
				amount: between(random, 0, 1),
				target: {
					x: between(random, -3000, 3000),
					y: between(random, 0, 30),
					z: between(random, -3000, 3000)
				},
				lean: between(random, 0, 5.5)
			}
		};
	const from = {
		x: between(random, -3000, 3000),
		y: between(random, 0, 20),
		z: between(random, -3000, 3000),
		heading: between(random, -Math.PI, Math.PI)
	};
	return {
		...said,
		carry: {
			key: int(random, 1e12),
			ms: between(random, 0, 500),
			...(chance(random, 0.5) ? { from } : { throwMs: between(random, 0, 600) })
		}
	};
}

/** A car's state (#2489), as a pose, an input and a snapshot carry it. */
function carState(random: Random) {
	return {
		key: int(random, 1e12),
		pitch: between(random, -0.3, 0.3),
		roll: between(random, -0.3, 0.3),
		lift: between(random, 0, 0.4),
		health: between(random, 0, 7),
		dead: chance(random, 0.2),
		blown: chance(random, 0.1)
	};
}

/** A car nobody drives (#2489), up. */
function sharedCar(random: Random): CarUp {
	return {
		...carState(random),
		x: between(random, -3000, 3000),
		y: between(random, 0, 20),
		z: between(random, -3000, 3000),
		heading: between(random, -Math.PI, Math.PI),
		// Thrown (#2992), now and then.
		...(chance(random, 0.3) && { mid: between(random, 0.5, 2) }),
		rev: int(random, 1000)
	};
}

function wireRecord(random: Random, tick: number): WireRecord {
	const presses = PRESSES.filter(() => chance(random, 0.1)) as Press[];
	const axis = () => between(random, -1, 1);
	return {
		tick,
		presses,
		stick: chance(random, 0.1)
			? null
			: {
					intent: {
						pitch: axis(),
						yaw: axis(),
						roll: axis(),
						throttle: random(),
						boost: chance(random, 0.2),
						ground: chance(random, 0.3) ? { turn: axis(), strafe: axis() } : null,
						hop: chance(random, 0.1),
						crouch: chance(random, 0.1)
					},
					foot: chance(random, 0.4)
						? {
								forward: axis(),
								right: axis(),
								turn: between(random, -0.5, 0.5),
								tilt: between(random, -0.5, 0.5),
								sprint: chance(random, 0.3),
								jump: chance(random, 0.1),
								crouch: chance(random, 0.1),
								use: chance(random, 0.1),
								radar: chance(random, 0.1),
								gas: chance(random, 0.3),
								...(chance(random, 0.1) ? { up: true as const } : {})
							}
						: null
				},
		held: {
			fire: chance(random, 0.3),
			transformDown: chance(random, 0.05),
			exitDown: chance(random, 0.05),
			look: axis(),
			aim: chance(random, 0.5)
				? { x: between(random, -AIM_LIMIT, AIM_LIMIT), y: between(random, -AIM_LIMIT, AIM_LIMIT) }
				: null,
			...(chance(random, 0.3)
				? { zoom: { scale: between(random, 0, 3), firstPerson: chance(random, 0.3) } }
				: {})
		}
	};
}

function goodUp(random: Random): RoomUp {
	const roll = random();
	if (roll < 0.15)
		return {
			kind: 'hello',
			v: MP_VERSION,
			name: pick(random, ['Rick', 'Lisa', 'Max', '', ' Roy ']),
			// The page's own city seed (#1753), offered or not.
			...(random() < 0.5 ? { seed: int(random, 1_000_000) - 1000 } : {})
		};
	if (roll < 0.2) return { kind: 'bye' };
	// What a page in the lobby says (#4494).
	if (roll < 0.25)
		return {
			kind: 'me',
			name: pick(random, ['Rick', 'Lisa']),
			colour: pick(random, SEAT_COLOURS).hex
		};
	if (roll < 0.28) return { kind: pick(random, ['loaded', 'here', 'start'] as const) };
	const start = int(random, 10_000);
	const records = Array.from({ length: int(random, RECORDS_MAX + 1) }, (_, i) =>
		wireRecord(random, start + i)
	);
	return {
		kind: 'input',
		records,
		pose: chance(random, 0.8) ? pose(random) : null,
		...(chance(random, 0.2) && { cars: [sharedCar(random)] })
	};
}

function roster(random: Random): RosterEntry[] {
	return Array.from({ length: 1 + int(random, 8) }, (_, i) => ({
		id: i + 1,
		name: pick(random, ['Rick', 'Lisa', 'Max', 'Pilot']),
		colour: pick(random, SEAT_COLOURS).hex
	}));
}

/** A world's lobby (#4494), before Start or after. */
function lobby(random: Random): LobbyInfo {
	const seats = () => Array.from({ length: int(random, 8) }, (_, i) => i + 1);
	const waits = chance(random, 0.3) ? { waits: seats() } : {};
	return { host: 1 + int(random, 8), loaded: seats(), start: seats(), ...waits };
}

function goodDown(random: Random): RoomDown {
	const roll = random();
	if (roll < 0.15)
		return {
			kind: 'welcome',
			v: MP_VERSION,
			you: 1,
			tick: int(random, 10_000),
			roster: roster(random),
			seed: random() < 0.2 ? null : int(random, 1_000_000),
			...(chance(random, 0.3) && { lobby: lobby(random) })
		};
	if (roll < 0.25)
		return { kind: 'refused', why: pick(random, ['full', 'version', 'gone', 'cap'] as const) };
	if (roll < 0.4) return { kind: 'roster', roster: roster(random) };
	if (roll < 0.5) return { kind: 'lobby', lobby: lobby(random) };
	const players = Array.from({ length: int(random, 9) }, (_, i) => ({
		id: i + 1,
		pose: pose(random)
	}));
	return {
		kind: 'snap',
		data: encodeSnap({ tick: int(random, 10_000), players }),
		ack: chance(random, 0.2) ? null : int(random, 10_000),
		...(chance(random, 0.2) && { cars: [{ ...sharedCar(random), by: 1 }] })
	};
}

// One change, somewhere.

type Node = { readonly value: unknown; readonly set: (v: unknown) => void };

/** Every place in `root`, the root first, each with how to replace it. */
function places(root: { value: unknown }): Node[] {
	const out: Node[] = [{ value: root.value, set: (v) => (root.value = v) }];
	const walk = (x: unknown) => {
		if (typeof x !== 'object' || x === null) return;
		const o = x as Record<string, unknown>;
		for (const k of Object.keys(o)) {
			out.push({ value: o[k], set: (v) => (o[k] = v) });
			walk(o[k]);
		}
	};
	walk(root.value);
	return out;
}

/** Names no message has, among them the object prototype's own. */
const FOREIGN_KEYS = ['zz', 'constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty'];

/** Fields a message or a pose may go without: a hello's city seed (#1753), the cars (#2489), a pose's parked craft, smoke (#3038), car, arms (#3006), crouch/air/boost/radar/reach (#3646), a car's roll height (#2992). */
const OPTIONAL = [
	// A record's camera zoom (#3396), and foot jump held (#3596).
	'zoom',
	'up',
	'cars',
	'parked',
	'smokes',
	'held',
	'radar',
	'look',
	'reacts',
	'shove',
	'job',
	'car',
	'mid',
	'boost',
	'air',
	'crouch',
	'arms',
	'carry',
	'from',
	'throwMs',
	'threw',
	'reach',
	'aim',
	// Whom a lobby's Start waits for, and a welcome's lobby (#4494).
	'waits',
	'lobby'
];
const optional = (o: Record<string, unknown>): readonly string[] =>
	o['kind'] === 'hello'
		? ['seed']
		: o['kind'] === 'me'
			? ['name', 'colour']
			: o['kind'] === 'lobby'
				? []
				: OPTIONAL;

/** Gives `o` an own property `key`, `__proto__` included (plain assignment would set the prototype). */
const define = (o: object, key: string, value: unknown) =>
	Object.defineProperty(o, key, { value, enumerable: true, writable: true, configurable: true });

const LONG = 'x'.repeat(5000);
/** Longer than any list either direction takes (the snapshot's 4,096 numbers the longest). */
const GROW = 5000;

function breakNumber(random: Random): unknown {
	return pick(random, [NaN, Infinity, -Infinity, '0', true, [], {}, undefined]);
}

function breakValue(random: Random, value: unknown): unknown {
	if (typeof value === 'number') return breakNumber(random);
	if (typeof value === 'boolean') return pick(random, [0, 1, 'true', null, [], {}]);
	if (typeof value === 'string') return pick(random, [7, null, LONG]);
	if (Array.isArray(value)) {
		switch (int(random, 3)) {
			case 0:
				return pick(random, [{}, 'list', 3, null]);
			case 1:
				return [...value, null];
			default:
				return Array.from({ length: GROW }, (_, i) => value[i % Math.max(1, value.length)] ?? 0);
		}
	}
	if (typeof value === 'object' && value !== null) {
		const copy: Record<string, unknown> = { ...value };
		const keys = Object.keys(copy);
		switch (int(random, 4)) {
			case 0:
				return pick(random, [[], 'object', 5, false]);
			case 1:
				return define(copy, pick(random, FOREIGN_KEYS), pick(random, [1, 'x', null, {}]));
			case 2: {
				// Leaving out a field it may go without breaks nothing.
				const needed = keys.filter((k) => !optional(copy).includes(k));
				if (needed.length === 0) return [];
				delete copy[pick(random, needed)];
				return copy;
			}
			default: {
				if (keys.length === 0) return 'object';
				const from = pick(random, keys);
				const moved = copy[from];
				delete copy[from];
				return define(copy, pick(random, FOREIGN_KEYS), moved);
			}
		}
	}
	// null (a nullable part, or an ack): a number no field takes.
	return NaN;
}

function malformed<T>(random: Random, good: (random: Random) => T): unknown {
	const root = { value: structuredClone(good(random)) as unknown };
	const node = pick(random, places(root));
	node.set(breakValue(random, node.value));
	return root.value;
}

/** `count` good client messages on `seed`: each passes the door. */
export function wellFormedUp(seed: number, count: number): RoomUp[] {
	const random = seeded(seed);
	return Array.from({ length: count }, () => goodUp(random));
}

/** `count` good room messages on `seed`. */
export function wellFormedDown(seed: number, count: number): RoomDown[] {
	const random = seeded(seed);
	return Array.from({ length: count }, () => goodDown(random));
}

/** `count` client messages on `seed`, each a good one changed in one place so the door must refuse it. */
export function malformedUp(seed: number, count: number): unknown[] {
	const random = seeded(seed);
	return Array.from({ length: count }, () => malformed(random, goodUp));
}

/** `count` room messages on `seed`, each malformed. */
export function malformedDown(seed: number, count: number): unknown[] {
	const random = seeded(seed);
	return Array.from({ length: count }, () => malformed(random, goodDown));
}
