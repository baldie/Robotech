import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { footLook } from '../../input/foot';
import type { FootIntent } from '../../onfoot';
import { createRoom } from './room';
import { record, HANDS } from './script.checks';
import { MP_VERSION, type RoomUp, type WireRecord } from './messages';
import {
	FOOT_SORT,
	INTENT_SORT,
	LOOK_STEP_LIMIT,
	clampWire,
	createHandsWatch,
	isRoomDown,
	isRoomUp,
	toWire
} from './wire';

const wire = (over: Parameters<typeof record>[1] = {}, tick = 0): WireRecord =>
	toWire(record(tick, over));
const input = (records: unknown[], pose: unknown = null) => ({ kind: 'input', records, pose });
const pose = {
	tick: 3,
	body: 'craft',
	form: 'fighter',
	progress: 0,
	stand: 0,
	park: 0,
	x: 1,
	y: 2,
	z: 3,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1
};
const good: WireRecord = {
	tick: 0,
	presses: [],
	stick: {
		intent: {
			pitch: 0,
			yaw: 0,
			roll: 0,
			throttle: 0.5,
			boost: false,
			ground: null,
			hop: false,
			crouch: false
		},
		foot: null
	},
	held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
};
const still = {
	forward: 0,
	right: 0,
	turn: 0,
	tilt: 0,
	sprint: false,
	jump: false,
	crouch: false,
	use: false,
	radar: false,
	gas: false
};
/** `good` with its intent and foot changed. */
const hands = (intent: object, foot: object | null = null, held: object = {}): WireRecord =>
	({
		...good,
		stick: { intent: { ...good.stick!.intent, ...intent }, foot: foot && { ...still, ...foot } },
		held: { ...good.held, ...held }
	}) as WireRecord;

/** Seats one connection and sends it `message`; returns what the room read for it next tick. */
function readThrough(message: RoomUp) {
	const room = createRoom();
	room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
	room.receive(1, message);
	return room.tick().reads.get(1);
}

/** The field names an interface declares in a source file. */
function fields(path: string, name: string): string[] {
	const text = readFileSync(new URL(path, import.meta.url), 'utf8');
	const start = text.indexOf(`export interface ${name} {`);
	expect(start, `${name} in ${path}`).toBeGreaterThan(-1);
	let depth = 0;
	const keys: string[] = [];
	for (const line of text.slice(start).split('\n').slice(1)) {
		if (depth === 0 && /^\}/.test(line)) break;
		const key = depth === 0 ? /^\t(?:readonly )?(\w+)\??:/.exec(line)?.[1] : undefined;
		if (key) keys.push(key);
		depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
	}
	return keys;
}

describe('the deep wire check refuses every bad shape (#1556, spec section 4.4)', () => {
	const intent = (over: object) => ({
		...good,
		stick: { intent: { ...good.stick!.intent, ...over }, foot: null }
	});
	const foot = (over: object) => ({
		...good,
		stick: {
			intent: good.stick!.intent,
			foot: {
				...still,
				...over
			}
		}
	});
	const bad: [string, unknown][] = [
		['nothing', null],
		['a string', 'hello'],
		['an array', []],
		['no kind', {}],
		['an unknown kind', { kind: 'launch' }],
		['a hello with a string version', { kind: 'hello', v: '2', name: 'Rick' }],
		['a hello with no name', { kind: 'hello', v: MP_VERSION }],
		['a hello with a number for a name', { kind: 'hello', v: MP_VERSION, name: 7 }],
		['a hello with a 65-character name', { kind: 'hello', v: MP_VERSION, name: 'x'.repeat(65) }],
		['an input whose records are not a list', input({} as unknown[])],
		[
			'an input with seven records',
			input(Array.from({ length: 7 }, (_, i) => ({ ...good, tick: i })))
		],
		['a record that is null', input([null])],
		['a record with a NaN tick', input([{ ...good, tick: NaN }])],
		['a record with a negative tick', input([{ ...good, tick: -1 }])],
		['a record with a fractional tick', input([{ ...good, tick: 1.5 }])],
		['a record with an unknown press', input([{ ...good, presses: ['launch', 'warp'] }])],
		['a record whose presses are not a list', input([{ ...good, presses: 'launch' }])],
		['a stick pitch of Infinity', input([intent({ pitch: Infinity })])],
		['a stick with no throttle', input([intent({ throttle: undefined })])],
		['a stick whose boost is a number', input([intent({ boost: 1 })])],
		['a ground steer of NaN', input([intent({ ground: { turn: NaN, strafe: 0 } })])],
		['a foot turn of NaN', input([foot({ turn: NaN })])],
		['a foot with a string sprint', input([foot({ sprint: 'yes' })])],
		[
			'held with no fire',
			input([{ ...good, held: { transformDown: false, exitDown: false, look: 0, aim: null } }])
		],
		[
			'an aim whose x is a string',
			input([{ ...good, held: { ...good.held, aim: { x: '0', y: 0 } } }])
		],
		['a look of -Infinity', input([{ ...good, held: { ...good.held, look: -Infinity } }])],
		['a pose with a NaN orientation', input([good], { ...pose, qx: NaN })],
		['a pose with no tick', input([good], { ...pose, tick: undefined })],
		['a pose that is a list', input([good], [1, 2, 3])],
		['a bye with a payload', { kind: 'bye', why: 'x'.repeat(10_000) }]
	];

	it.each(bad)('refuses %s', (_, message) => {
		expect(isRoomUp(message)).toBe(false);
	});

	it('takes the good ones (a hello, a full input, a keep-alive, a bye), and not each one broken', () => {
		const full = input(
			[
				good,
				{ ...hands({}, { turn: 0.4 }, { aim: { x: 0.1, y: 0 } }), tick: 1, presses: ['transform'] }
			],
			pose
		);
		const pairs: [unknown, unknown][] = [
			[
				{ kind: 'hello', v: MP_VERSION, name: 'Rick' },
				{ kind: 'hello', v: MP_VERSION, name: null }
			],
			[full, { ...full, pose: { ...pose, x: Infinity } }],
			[input([]), input([], 'here')],
			[{ kind: 'bye' }, { kind: 'bye!' }]
		];
		for (const [ok, broken] of pairs) {
			expect(isRoomUp(broken), JSON.stringify(broken)).toBe(false);
			expect(isRoomUp(ok), JSON.stringify(ok)).toBe(true);
		}
	});

	it('takes a pose that says which body it is of, and refuses one that names none or another (#1607)', () => {
		expect(isRoomUp(input([good], { ...pose, body: 'pilot' }))).toBe(true);
		expect(isRoomUp(input([good], { ...pose, body: 'craft' }))).toBe(true);
		const bodiless: Record<string, unknown> = { ...pose };
		delete bodiless['body'];
		expect(isRoomUp(input([good], bodiless))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, body: 'tank' }))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, body: 1 }))).toBe(false);
	});

	it('takes a pose with its form and transform, and refuses one with none or a bad one (#1644)', () => {
		expect(isRoomUp(input([good], { ...pose, form: 'guardian', progress: 0.5 }))).toBe(true);
		expect(isRoomUp(input([good], { ...pose, form: 'battloid', progress: 1, stand: 1 }))).toBe(
			true
		);
		// A version 3 pose, with no form: refused, never drawn as a guess.
		const formless: Record<string, unknown> = { ...pose };
		delete formless['form'];
		delete formless['progress'];
		delete formless['stand'];
		expect(isRoomUp(input([good], formless))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, form: 'tank' }))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, progress: 1.5 }))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, stand: -0.25 }))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, stand: '1' }))).toBe(false);
		// The legs' planted stance (#2244): 0..1, and a version 7 pose without it refused.
		expect(isRoomUp(input([good], { ...pose, form: 'guardian', progress: 1, park: 1 }))).toBe(true);
		expect(isRoomUp(input([good], { ...pose, park: 1.2 }))).toBe(false);
		const standless: Record<string, unknown> = { ...pose };
		delete standless['park'];
		expect(isRoomUp(input([good], standless))).toBe(false);
	});

	it('takes a pose with the craft it left parked, and refuses a bad one (#1737)', () => {
		const parked = {
			form: 'battloid',
			progress: 1,
			stand: 1,
			park: 0,
			x: 1,
			y: 2,
			z: 3,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		expect(isRoomUp(input([good], { ...pose, body: 'pilot', parked }))).toBe(true);
		expect(
			isRoomUp(input([good], { ...pose, body: 'pilot', parked: { ...parked, form: 'tank' } }))
		).toBe(false);
		expect(
			isRoomUp(input([good], { ...pose, body: 'pilot', parked: { ...parked, stand: 2 } }))
		).toBe(false);
		expect(isRoomUp(input([good], { ...pose, body: 'pilot', parked: { ...parked, x: NaN } }))).toBe(
			false
		);
		expect(isRoomUp(input([good], { ...pose, body: 'pilot', parked: null }))).toBe(false);
		const short: Record<string, unknown> = { ...parked };
		delete short['qw'];
		expect(isRoomUp(input([good], { ...pose, body: 'pilot', parked: short }))).toBe(false);
	});

	it('takes a pilot pose crouched or in the air, and refuses any other stance (#2348)', () => {
		const foot = { ...pose, body: 'pilot' };
		expect(isRoomUp(input([good], foot))).toBe(true);
		expect(isRoomUp(input([good], { ...foot, stance: 'crouch' }))).toBe(true);
		expect(isRoomUp(input([good], { ...foot, stance: 'air' }))).toBe(true);
		expect(isRoomUp(input([good], { ...foot, stance: 'prone' }))).toBe(false);
		expect(isRoomUp(input([good], { ...foot, stance: null }))).toBe(false);
		expect(isRoomUp(input([good], { ...foot, stance: 1 }))).toBe(false);
	});

	it('takes a sliding pilot, from a page that knows of it, and never a sliding craft (#4042)', () => {
		expect(isRoomUp(input([good], { ...pose, body: 'pilot', stance: 'slide' }))).toBe(true);
		expect(isRoomUp(input([good], { ...pose, stance: 'slide' }))).toBe(false);
		expect(MP_VERSION).toBeGreaterThan(23);
	});

	it('takes a pilot thrown on their back or front, and never a craft so (#4073)', () => {
		for (const stance of ['back', 'front']) {
			expect(isRoomUp(input([good], { ...pose, body: 'pilot', stance }))).toBe(true);
			expect(isRoomUp(input([good], { ...pose, stance }))).toBe(false);
		}
		expect(MP_VERSION).toBeGreaterThan(24);
	});

	it('takes a pilot braking and looking round, and never a craft doing either (#4080)', () => {
		const foot = { ...pose, body: 'pilot' };
		expect(isRoomUp(input([good], { ...foot, stance: 'brake', look: -0.7 }))).toBe(true);
		for (const look of [0, 4, NaN, '1', null])
			expect(isRoomUp(input([good], { ...foot, look })), String(look)).toBe(false);
		expect(isRoomUp(input([good], { ...pose, stance: 'brake' }))).toBe(false);
		expect(isRoomUp(input([good], { ...pose, look: 0.7 }))).toBe(false);
		expect(MP_VERSION).toBeGreaterThan(26);
	});

	it('takes a pilot reacting, and never a craft so nor a reaction there is not (#4082)', () => {
		const foot = { ...pose, body: 'pilot' };
		for (const reacts of ['claw', 'glass', 'land', 'flinch']) {
			expect(isRoomUp(input([good], { ...foot, reacts, shove: 3.14 }))).toBe(true);
			expect(isRoomUp(input([good], { ...pose, reacts }))).toBe(false);
		}
		for (const bad of [{ reacts: 'sneeze' }, { shove: 4 }, { shove: NaN }, { shove: '1' }])
			expect(isRoomUp(input([good], { ...foot, ...bad })), JSON.stringify(bad)).toBe(false);
		expect(MP_VERSION).toBeGreaterThan(28);
	});

	it('takes a pilot with their hands at a job, and never a craft so nor a job there is not (#4083)', () => {
		const foot = { ...pose, body: 'pilot' };
		for (const job of ['wind', 'throw', 'pour', 'scrap', 'mine', 'beacon']) {
			expect(isRoomUp(input([good], { ...foot, job }))).toBe(true);
			expect(isRoomUp(input([good], { ...pose, job }))).toBe(false);
		}
		for (const job of ['juggle', 1, null])
			expect(isRoomUp(input([good], { ...foot, job })), String(job)).toBe(false);
		expect(MP_VERSION).toBeGreaterThan(29);
	});

	it('takes a pilot thrown off a Cyclone and rolling, and never a craft so (#4093)', () => {
		for (const stance of ['thrown', 'roll']) {
			expect(isRoomUp(input([good], { ...pose, body: 'pilot', stance }))).toBe(true);
			expect(isRoomUp(input([good], { ...pose, stance }))).toBe(false);
		}
		expect(MP_VERSION).toBeGreaterThan(27);
	});

	it('refuses a room message of the wrong shape, and takes the right ones', () => {
		expect(isRoomDown({ kind: 'snap', data: [1, 'x'] })).toBe(false);
		expect(isRoomDown({ kind: 'welcome', v: MP_VERSION, you: 'one', tick: 0, roster: [] })).toBe(
			false
		);
		expect(isRoomDown({ kind: 'roster', roster: [{ id: 1, name: 5, colour: '#d8322c' }] })).toBe(
			false
		);
		expect(isRoomDown({ kind: 'refused', why: 'because' })).toBe(false);
		expect(isRoomDown({ kind: 'snap', data: [1, 0], ack: null })).toBe(true);
		expect(isRoomDown({ kind: 'snap', data: [1, 0], ack: 12 })).toBe(true);
		expect(isRoomDown({ kind: 'snap', data: [1, 0], ack: -1 })).toBe(false);
		expect(
			isRoomDown({
				kind: 'welcome',
				v: MP_VERSION,
				you: 1,
				tick: 0,
				roster: [{ id: 1, name: 'Rick', colour: '#d8322c' }],
				seed: null
			})
		).toBe(true);
		expect(isRoomDown({ kind: 'refused', why: 'full' })).toBe(true);
	});

	it('takes a roster that says who has stalled (#3049), and nothing else in its place', () => {
		const roster = (stalled: unknown) => ({
			kind: 'roster',
			roster: [{ id: 1, name: 'Rick', colour: '#d8322c', stalled }]
		});
		expect(isRoomDown(roster(true))).toBe(true);
		expect(isRoomDown(roster('yes'))).toBe(false);
	});

	it('drops a bad message at the door and the room keeps ticking', () => {
		const room = createRoom();
		room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
		expect(room.receive(1, input([{ ...good, tick: NaN }]))).toEqual([]);
		expect(room.queued(1)).toBe(0);
		expect(() => room.tick()).not.toThrow();
		expect(room.ticks).toBe(1);
	});
});

describe('the clamps at the door (#1556)', () => {
	it('a stick of 1e9 is clamped at the door', () => {
		const huge = hands({
			pitch: 1e9,
			yaw: -1e9,
			roll: 1e9,
			throttle: 1e9,
			ground: { turn: 1e9, strafe: -1e9 }
		});
		expect(isRoomUp(input([huge]))).toBe(true);
		const read = readThrough(input([huge]) as RoomUp);
		expect(read?.record.stick?.intent).toMatchObject({
			pitch: 1,
			yaw: -1,
			roll: 1,
			throttle: 1,
			ground: { turn: 1, strafe: -1 }
		});
		expect(clampWire(hands({ throttle: -5 })).stick?.intent.throttle).toBe(0);
	});

	it('a recorded fast mouse flick on foot passes the door unchanged', () => {
		// A flick across a locked mouse: the travel per 60 Hz step, in pixels, rising and settling.
		const travel = [40, 160, 420, 700, 900, 640, 300, 90, 10];
		const records = travel.map((px, tick) => {
			const look = footLook(
				{
					thumb: { x: 0, y: 0 },
					stick: { x: 0, y: 0 },
					keys: { x: 0, y: 0 },
					mouse: { x: px, y: -px / 4 }
				},
				1000 / 60
			);
			return { ...hands({}, { forward: 1, sprint: true, ...look }), tick };
		});
		expect(Math.max(...records.map((r) => r.stick!.foot!.turn))).toBeGreaterThan(1.5);
		for (const r of records) {
			expect(Math.abs(r.stick!.foot!.turn)).toBeLessThan(LOOK_STEP_LIMIT);
			expect(clampWire(r)).toEqual(r);
		}
		const room = createRoom();
		room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
		room.receive(1, input(records.slice(0, 6)));
		for (let i = 0; i < 6; i++) expect(room.tick().reads.get(1)?.record).toEqual(records[i]);
	});

	it('clamps a look past half a turn, the sticks and the levels', () => {
		const r = clampWire({
			...hands({}, { forward: 9, right: -9, turn: 40, tilt: -40 }),
			held: { fire: true, transformDown: false, exitDown: false, look: 7, aim: { x: 1e9, y: -1e9 } }
		});
		expect(r.stick?.foot).toMatchObject({
			forward: 1,
			right: -1,
			turn: LOOK_STEP_LIMIT,
			tilt: -LOOK_STEP_LIMIT
		});
		expect(r.held.look).toBe(1);
		expect(Math.abs(r.held.aim!.x)).toBeLessThanOrEqual(8);
		expect(Math.abs(r.held.aim!.y)).toBeLessThanOrEqual(8);
	});
});

describe('toWire: what the hands did, nothing derived (#1556)', () => {
	it('drops speedBonus and sends the aim as a point', () => {
		const page = record(4, { intent: { ...HANDS, speedBonus: 0.3, boost: true } });
		const sight = {
			point: { x: 0.2, y: -0.1 },
			limits: { x: 0.9, y: 0.6 },
			reach: { left: 1, right: 1, up: 1, down: 1 },
			cone: { inner: 0.1, outer: 0.2 }
		};
		const out = toWire({ ...page, held: { ...page.held, aim: sight as never } });
		expect(out.tick).toBe(4);
		expect(out.stick?.intent).not.toHaveProperty('speedBonus');
		expect(out.stick?.intent.boost).toBe(true);
		expect(out.held.aim).toEqual({ x: 0.2, y: -0.1 });
	});

	it('leaves a forged warp, ride and taken off the wire (#2430)', () => {
		const foot = {
			forward: 0,
			right: 0,
			turn: 0,
			tilt: 0,
			sprint: false,
			warp: { x: 1, y: 2, z: 3, facing: 0 },
			ride: 4,
			taken: true,
			use: true
		};
		const out = toWire(record(0, { foot: foot as FootIntent }));
		expect(out.stick?.foot?.use).toBe(true);
		expect(out.stick?.foot).not.toHaveProperty('warp');
		expect(out.stick?.foot).not.toHaveProperty('ride');
		expect(out.stick?.foot).not.toHaveProperty('taken');
	});

	it('keeps a step that read no stick as no stick', () => {
		expect(toWire({ ...record(2), stick: null })).toEqual({ ...good, tick: 2, stick: null });
	});
});

describe("the wire type's key lists against the page's intents (#1556)", () => {
	it('sorts every field of InputIntent: a new one fails until it is sorted', () => {
		expect(Object.keys(INTENT_SORT).sort()).toEqual(
			fields('../../input/intent.ts', 'InputIntent').sort()
		);
	});

	it('sorts every field of FootIntent: a new one fails until it is sorted', () => {
		expect(Object.keys(FOOT_SORT).sort()).toEqual(
			fields('../../onfoot/pilot.ts', 'FootIntent').sort()
		);
	});

	it('carries the Accelerate button, held or not, and refuses any other word for it (#3294)', () => {
		const foot = { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };
		expect(wire({ foot: { ...foot, gas: true } }).stick!.foot!.gas).toBe(true);
		expect(wire({ foot }).stick!.foot!.gas).toBe(false);
		expect(isRoomUp(input([hands({}, { gas: true })]))).toBe(true);
		expect(isRoomUp(input([hands({}, { gas: 'yes' })]))).toBe(false);
		// Held with nothing else, somebody is at the wheel: no idle seat.
		const watch = createHandsWatch();
		expect(watch(hands({}, { gas: true }))).toBe(true);
		expect(watch(hands({}, {}))).toBe(false);
	});

	it('carries up (held jump) on the wire, refuses any other word for it, and counts it as hands on (#3596)', () => {
		const foot = { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };
		const withHold = wire({ foot: { ...foot, up: true } }).stick!.foot! as unknown as Record<
			string,
			unknown
		>;
		const withoutHold = wire({ foot }).stick!.foot! as unknown as Record<string, unknown>;
		expect(withHold['up']).toBe(true);
		expect(withoutHold['up']).toBeUndefined();
		expect(isRoomUp(input([hands({}, { up: true })]))).toBe(true);
		expect(isRoomUp(input([hands({}, { up: false })]))).toBe(false);
		expect(isRoomUp(input([hands({}, { up: 'yes' })]))).toBe(false);
		const watch = createHandsWatch();
		expect(watch(hands({}, { up: true }))).toBe(true);
		expect(watch(hands({}, {}))).toBe(false);
	});

	it('puts exactly the hands on the wire', () => {
		const hands = (sort: Record<string, string>) =>
			Object.keys(sort)
				.filter((k) => sort[k] === 'hands')
				.sort();
		const out = wire({
			foot: { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false, up: true }
		});
		expect(out.stick?.foot).toBeTruthy();
		expect(Object.keys(out.stick!.intent).sort()).toEqual(hands(INTENT_SORT));
		expect(Object.keys(out.stick!.foot!).sort()).toEqual(hands(FOOT_SORT));
	});
});
