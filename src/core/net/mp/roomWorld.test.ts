import { describe, expect, it } from 'vitest';
import { playerIdOf } from '../../players/world';
import { ACTS } from '../acts';
import { OPEN_AIR } from '../predict.checks';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom, type RoomOptions } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld } from './roomWorld';
import { record } from './script.checks';
import { deck } from './sharedRoom.checks';
import { isRoomDown, isRoomUp, toWire } from './wire';

/** The room's inside is a world it steps (#2434; multiplayer spec section 10, phase 4b item 4). */
const hello: RoomUp = { kind: 'hello', v: MP_VERSION, name: 'Rick' };
const FLY = { pitch: 0.3, yaw: 0.2, roll: 0, throttle: 1, boost: false };

function shared(options: RoomOptions = {}) {
	const inside = createRoomWorld({ rules: OPEN_AIR, start: deck });
	const room = createRoom({ seed: 1, ...options, world: inside });
	const welcome = (conn: number, over: object = {}) => {
		const out = room.receive(conn, { ...hello, ...over });
		return out[0]!.message as Extract<RoomDown, { kind: 'welcome' }>;
	};
	const enter = (conn: number, entry = 1) =>
		room.receive(conn, { kind: 'enter', entry, screen: PLAIN_SCREEN });
	/** `conn` sends its record of `tick`, as its `entry`. */
	const send = (conn: number, tick: number, over: object = {}, intent: object = FLY, entry = 1) => {
		const wire = toWire(record(tick, { intent: FLY }));
		const stick = { ...wire.stick!, intent: { ...wire.stick!.intent, ...intent } };
		return room.receive(conn, {
			kind: 'input',
			records: [{ ...wire, stick, ...over }],
			pose: null,
			world: { entry, snap: null }
		});
	};
	const worldsOf = (conn: number, ticks: number) => {
		const out: Extract<RoomDown, { kind: 'world' }>[] = [];
		for (let t = 0; t < ticks; t++)
			for (const o of room.tick().out)
				if (o.to === conn && o.message.kind === 'world') out.push(o.message);
		return out;
	};
	return { room, inside, welcome, enter, send, worldsOf };
}
const at = (s: ReturnType<typeof shared>, seat = 1) => s.inside.truth(seat)?.craft.position;

describe('into the world (#2434)', () => {
	it('the welcome says it is shared, and the roster who each seat is in it', () => {
		const s = shared();
		const w = s.welcome(1);
		expect(w.shared).toBe(true);
		expect(s.room.roster[0]!.player).toBe(playerIdOf(w.token!));
		expect(isRoomDown(w)).toBe(true);
	});

	it('nobody is in it until their page has built the city and says so', () => {
		const s = shared();
		s.welcome(1);
		expect(s.worldsOf(1, 6)).toEqual([]);
		s.enter(1);
		const [first] = s.worldsOf(1, 3);
		expect(first).toMatchObject({ entry: 1, read: null, snap: { base: null } });
		expect(isRoomDown(JSON.parse(JSON.stringify(first)))).toBe(true);
		expect(Object.keys(s.inside.world!.players)).toEqual([s.room.roster[0]!.player]);
	});

	it('a craft waits where it starts for its page’s first record, and says which it was stepped on', () => {
		const s = shared();
		s.welcome(1);
		s.enter(1);
		s.worldsOf(1, 30);
		const from = at(s);
		expect(from).toBeDefined();
		s.worldsOf(1, 30);
		expect(at(s)).toEqual(from);
		s.send(1, 7);
		const [next] = s.worldsOf(1, 3);
		expect(next!.read).toBe(7);
		expect(at(s)).not.toEqual(from);
	});

	it('gone from the room, gone from the world', () => {
		const s = shared();
		s.welcome(1);
		s.welcome(2);
		s.enter(1);
		s.enter(2);
		expect(Object.keys(s.inside.world?.players ?? {})).toHaveLength(2);
		s.room.receive(1, { kind: 'bye' });
		expect(Object.keys(s.inside.world!.players)).toEqual([s.room.roster[0]!.player]);
		expect(Object.keys(s.inside.world!.machines)).toHaveLength(1);
	});

	it('a seat’s token is the server’s own when it makes one', () => {
		const { welcome } = shared({ token: () => 'a-secret' });
		expect(welcome(1).token).toBe('a-secret');
	});
});

describe('the room’s world is the room’s (#2434)', () => {
	it('refuses a client’s rules, start, clear and every act, each at the door', () => {
		const s = shared();
		s.welcome(1);
		s.enter(1);
		s.send(1, 0);
		s.worldsOf(1, 3);
		expect(s.inside.world).not.toBeNull();
		const before = s.inside.world;
		const start = { from: 'deck', speed: 900, stages: [{ kind: 'holes', count: 1e9 }] };
		const forged = [
			{ kind: 'world', world: { world: 'city', cityBehaviour: {} } },
			{ kind: 'rules', rules: {} },
			{ kind: 'start', start },
			{ kind: 'clear' },
			...ACTS.map((kind) => ({ kind: 'act', act: { kind } })),
			...ACTS.filter((kind) => kind !== 'suspend').map((kind) => ({ kind }))
		];
		for (const m of forged) {
			expect(isRoomUp(m), m.kind).toBe(false);
			expect(s.room.receive(1, m)).toEqual([]);
		}
		expect(s.inside.world).toBe(before);
	});

	it('what a page says of its own craft and cars counts for nothing', () => {
		const s = shared();
		s.welcome(1);
		s.enter(1);
		s.send(1, 0);
		s.worldsOf(1, 1);
		expect(at(s)).toBeDefined();
		const real = at(s)!;
		const pose = { tick: 1, body: 'craft', form: 'fighter', progress: 0, stand: 0, park: 0 };
		const there = { ...pose, x: 9e3, y: 9e3, z: 9e3, qx: 0, qy: 0, qz: 0, qw: 1 };
		s.room.receive(1, {
			kind: 'input',
			records: [],
			pose: there,
			world: { entry: 1, snap: null }
		});
		s.worldsOf(1, 1);
		expect(Math.abs(at(s)!.x - real.x)).toBeLessThan(20);
	});

	it('a record with speedBonus set flies no faster', () => {
		const speeds = [{}, { speedBonus: 5 }].map((over) => {
			const s = shared();
			s.welcome(1);
			s.enter(1);
			s.send(1, 0);
			for (let t = 1; t < 60; t++) {
				s.send(1, t, {}, { ...FLY, ...over });
				s.room.tick();
			}
			return s.inside.truth(1)?.craft.speed ?? NaN;
		});
		expect(speeds[0]).toBeGreaterThan(100);
		expect(speeds[1]).toBeLessThanOrEqual(speeds[0]!);
	});

	it('a record from before this `enter` is not taken after it', () => {
		const s = shared();
		s.welcome(1);
		s.enter(1);
		s.enter(1, 2);
		s.send(1, 50, {}, FLY, 1);
		expect(s.worldsOf(1, 3)[0]).toMatchObject({ entry: 2, read: null });
		s.send(1, 3, {}, FLY, 2);
		expect(s.worldsOf(1, 3)[0]).toMatchObject({ entry: 2, read: 3 });
	});
});

describe('a client that says nothing (#2434)', () => {
	/** Banked hard over, then silent. */
	const banked = (options: RoomOptions = {}) => {
		const s = shared(options);
		const { token } = s.welcome(1);
		s.enter(1);
		for (let t = 0; t < 30; t++) {
			s.send(1, t, {}, { yaw: 1 });
			s.room.tick();
		}
		return { ...s, token: token! };
	};
	const turning = (s: ReturnType<typeof shared>) => {
		const q = () => s.inside.truth(1)!.craft.orientation;
		const a = q();
		s.room.tick();
		const b = q();
		return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w);
	};

	it('is held where its last record left it, and neither flies nor turns (#3011)', () => {
		const s = banked();
		s.worldsOf(1, 10);
		const where = at(s);
		const clock = s.inside.world!.clock;
		s.worldsOf(1, 200);
		expect(at(s)).toEqual(where);
		expect(turning(s)).toBe(0);
		expect(s.inside.world!.clock).toBeGreaterThan(clock);
		// The next record goes on from there.
		s.send(1, 30, {}, { yaw: 1 });
		s.worldsOf(1, 1);
		expect(at(s)).not.toEqual(where);
	});

	it('dropped, its craft is held where it is at once, the world going on (#3011)', () => {
		const s = banked();
		s.welcome(2);
		s.enter(2);
		s.send(2, 0);
		s.room.leave(1);
		s.worldsOf(2, 10);
		const a = at(s);
		expect(a).toBeDefined();
		s.worldsOf(2, 115);
		expect(at(s)).toEqual(a);
		const clock = s.inside.world!.clock;
		s.worldsOf(2, 60);
		expect(at(s)).toEqual(a);
		expect(s.inside.world!.clock).toBeGreaterThan(clock);
	});

	it('back with its token it has the same craft, and the world whole; its records may begin at nought', () => {
		const s = banked();
		s.room.leave(1);
		s.worldsOf(1, 200);
		const where = at(s);
		expect(where).toBeDefined();
		s.welcome(9, { token: s.token });
		s.enter(9);
		expect(at(s)).toEqual(where);
		expect(s.worldsOf(9, 3)[0]).toMatchObject({ entry: 1, read: null, snap: { base: null } });
		s.send(9, 0);
		expect(s.worldsOf(9, 6).at(-1)!.read).toBe(0);
		expect(at(s)).not.toEqual(where);
	});
});
