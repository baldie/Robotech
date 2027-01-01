/**
 * A room that begins from a lobby (#4494; multiplayer spec section 6.4), written
 * first: nothing runs before Start, the room alone decides who may press it, and
 * a world that is lost goes back to its lobby with everybody in it.
 */
import { describe, expect, it } from 'vitest';
import { seatOf } from '../../players/world';
import { lostOver, type Run } from '../../run';
import { createMpClient, type MpClient } from './client';
import { createManualClock } from './clock';
import { SEAT_COLOURS } from './colour';
import { gunner, SMALL } from './coop.checks';
import { createRoomHost } from './host';
import { LOBBY_TIMES } from './lobby';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom, HIDDEN_HOLD_TICKS, HOLD_TICKS, type Room, type RoomOptions } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld } from './roomWorld';
import { createSimTransport, type SimTransport } from './sim';
import { record } from './script.checks';
import { isRoomDown, isRoomUp, toWire } from './wire';

const S = 60;
const [RED, BLUE, GREEN] = SEAT_COLOURS.map((c) => c.hex) as [string, string, string];

/** Everybody in it is missing in action from their first step. */
const lostAtOnce = (): Run => {
	const run = gunner(0);
	const mia = { atMs: run.clock, afoot: false, at: run.craft.position, from: null, wave: 0 };
	return { ...run, death: { ...run.death, mia } };
};

function lobbyRoom(options: Partial<RoomOptions> & { start?: () => Run } = {}) {
	const { start = () => gunner(0), ...over } = options;
	const made: ReturnType<typeof createRoomWorld>[] = [];
	const again = () => {
		const world = createRoomWorld({ rules: SMALL, start });
		made.push(world);
		return world;
	};
	const room = createRoom({ seed: 1, world: again(), lobby: { again }, ...over });
	return { room, made };
}
const hello = (name: string, over: object = {}): RoomUp => ({
	kind: 'hello',
	v: MP_VERSION,
	name,
	...over
});
/** `n` seats in `room`, on connections 1 to n, each with the level loaded. */
function seated(room: Room, n: number) {
	for (let conn = 1; conn <= n; conn++) {
		room.receive(conn, hello(`P${conn}`));
		room.receive(conn, { kind: 'loaded' });
	}
	room.tick();
}
const run = (room: Room, ticks: number, each?: (t: number) => void) => {
	for (let t = 0; t < ticks; t++) {
		each?.(t);
		room.tick();
	}
};
/** Every page says it is there, as an open one does once a second. */
const alive = (room: Room, conns: readonly number[]) => (t: number) => {
	if (t % 60 === 0)
		for (const c of conns) room.receive(c, { kind: 'input', records: [], pose: null });
};

describe('the lobby on the wire (#4494)', () => {
	it('is a new version of the protocol: a page from before is told to reload', () => {
		expect(MP_VERSION).toBeGreaterThan(30);
	});

	it('takes what a page in the lobby says, and nothing beside it', () => {
		for (const good of [
			{ kind: 'start' },
			{ kind: 'loaded' },
			{ kind: 'here' },
			{ kind: 'me', name: 'Rick' },
			{ kind: 'me', colour: RED },
			{ kind: 'me', name: 'Rick', colour: RED },
			hello('Rick', { create: 'city' })
		])
			expect(isRoomUp(good), JSON.stringify(good)).toBe(true);
		for (const bad of [
			{ kind: 'start', now: true },
			{ kind: 'me', name: 7 },
			{ kind: 'me', colour: 'red' },
			{ kind: 'me', name: 'x'.repeat(65) },
			hello('Rick', { create: 'earth' }),
			hello('Rick', { create: true })
		])
			expect(isRoomUp(bad), JSON.stringify(bad)).toBe(false);
	});

	it('takes what the room says of it, as deep', () => {
		const lobby = { host: 1, loaded: [1], start: [1, 2] };
		const welcome = { kind: 'welcome', v: MP_VERSION, you: 1, tick: 0, roster: [], seed: 1 };
		for (const good of [
			{ kind: 'lobby', lobby },
			{ kind: 'lobby', lobby: null },
			{ kind: 'lobby', lobby: { ...lobby, host: null, waits: [2] } },
			{ ...welcome, lobby },
			{ kind: 'refused', why: 'cap' }
		])
			expect(isRoomDown(good), JSON.stringify(good)).toBe(true);
		for (const bad of [
			{ kind: 'lobby' },
			{ kind: 'lobby', lobby: { ...lobby, host: 'Rick' } },
			{ kind: 'lobby', lobby: { ...lobby, loaded: ['x'] } },
			{ ...welcome, lobby: null }
		])
			expect(isRoomDown(bad), JSON.stringify(bad)).toBe(false);
	});
});

describe('waiting in the lobby (#4494)', () => {
	it('the welcome says so, and who the host is; everybody hears each change once', () => {
		const { room } = lobbyRoom();
		const [first] = room.receive(1, hello('Rick'));
		expect(first!.message).toMatchObject({
			kind: 'welcome',
			shared: true,
			waves: true,
			lobby: { host: 1, loaded: [], start: [] }
		});
		room.receive(2, hello('Lisa'));
		room.tick();
		room.receive(1, { kind: 'loaded' });
		const told = room.tick().out.filter((o) => o.message.kind === 'lobby');
		expect(told).toEqual(
			[1, 2].map((to) => ({
				to,
				message: { kind: 'lobby', lobby: { host: 1, loaded: [1], start: [1] } }
			}))
		);
		expect(room.tick().out.filter((o) => o.message.kind === 'lobby')).toEqual([]);
	});

	it('no clock, waves or enemies run in it, whatever a page sends', () => {
		const { room, made } = lobbyRoom();
		seated(room, 2);
		expect(room.lobby).toMatchObject({ host: 1 });
		room.receive(1, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		run(room, 60);
		expect(made[0]!.world).toBeNull();
		expect(room.wave).toBe(1);
	});

	it('a name and a colour changed there are everybody’s at once, cleaned as at the door', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		const out = room.receive(2, { kind: 'me', name: '  Lisa ', colour: GREEN });
		expect(out.map((o) => o.to)).toEqual([1, 2]);
		expect(out[0]?.message).toMatchObject({
			kind: 'roster',
			roster: [{ name: 'P1' }, { name: 'Lisa', colour: GREEN }]
		});
		room.receive(1, { kind: 'me', name: 'Lisa' });
		expect(room.roster.map((r) => r.name)).toEqual(['Lisa 2', 'Lisa']);
	});

	it('a taken colour cannot be picked, nor one that is not of the five', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		expect(room.roster.map((r) => r.colour)).toEqual([RED, BLUE]);
		room.receive(2, { kind: 'me', colour: GREEN });
		room.receive(1, { kind: 'me', colour: GREEN });
		room.receive(1, { kind: 'me', colour: '#123456' });
		expect(room.roster.map((r) => r.colour)).toEqual([RED, GREEN]);
		room.receive(1, { kind: 'me', colour: BLUE });
		expect(room.roster.map((r) => r.colour)).toEqual([BLUE, GREEN]);
	});

	it('a flood of names is dropped, and a name typed at a person’s pace never is', () => {
		const { room } = lobbyRoom();
		seated(room, 1);
		for (let i = 0; i < 100; i++) room.receive(1, { kind: 'me', name: `N${i}` });
		const after = room.roster[0]!.name;
		expect(after).toMatch(/^N\d$/);
		for (let i = 0; i < 10; i++) {
			run(room, 30);
			room.receive(1, { kind: 'me', name: `Slow${i}` });
			expect(room.roster[0]!.name).toBe(`Slow${i}`);
		}
	});

	it('once the game is on, a name and a colour are settled', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		room.receive(1, { kind: 'me', name: 'Rick' });
		room.receive(1, { kind: 'start' });
		room.tick();
		room.receive(1, { kind: 'me', name: 'Max', colour: GREEN });
		expect(room.roster[0]).toMatchObject({ name: 'Rick', colour: RED });
	});

	it('a dropped player keeps their place, name, colour and Start, and has the level to load again', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		room.receive(1, { kind: 'me', name: 'Rick', colour: GREEN });
		const token = (
			room.receive(1, hello('Rick'))[0]!.message as Extract<RoomDown, { kind: 'welcome' }>
		).token!;
		room.leave(1);
		run(room, 10 * S, alive(room, [2]));
		expect(room.lobby?.host).toBe(1);
		const [back] = room.receive(9, hello('Somebody', { token }));
		expect(back!.message).toMatchObject({
			you: 1,
			roster: [
				{ id: 1, name: 'Rick', colour: GREEN },
				{ id: 2, name: 'P2' }
			],
			lobby: { host: 1, loaded: [2], start: [1] }
		});
	});

	it('the host away for good, Start passes to whoever has waited longest', () => {
		const { room } = lobbyRoom();
		seated(room, 3);
		room.leave(1);
		run(room, HOLD_TICKS + 3 * S, alive(room, [2, 3]));
		expect(room.lobby).toMatchObject({ host: 2, start: [2] });
		room.receive(2, { kind: 'bye' });
		room.tick();
		expect(room.lobby?.host).toBe(3);
	});

	it('a hidden page is waited for as long as a hidden player in a game', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		room.receive(2, { kind: 'suspend' });
		run(room, HOLD_TICKS + 2 * S, alive(room, [1]));
		expect(room.roster).toHaveLength(2);
		expect(room.lobby).not.toBeNull();
		run(room, HIDDEN_HOLD_TICKS, alive(room, [1]));
		expect(room.roster).toHaveLength(1);
	});

	it('nobody is freed for idling after three minutes; after ten they are, warned first', () => {
		const { room } = lobbyRoom();
		seated(room, 1);
		const kinds: string[] = [];
		const go = (ticks: number) =>
			run(room, ticks, (t) => {
				alive(room, [1])(t);
				for (const o of room.tick().out) kinds.push(o.message.kind);
			});
		go((4 * 60 * S) / 2);
		expect(room.roster).toHaveLength(1);
		expect(room.lobby).not.toBeNull();
		expect(kinds).not.toContain('idleWarning');
		go((6 * 60 * S) / 2);
		expect(kinds).toContain('idleWarning');
		expect(room.roster).toHaveLength(0);
		expect(LOBBY_TIMES.idleKick).toBe(600 * S);
	});
});

describe('Start, by the room’s word alone (#4494)', () => {
	it('is refused alone and by a non-host, and taken from the host', () => {
		const { room } = lobbyRoom();
		seated(room, 1);
		room.receive(1, { kind: 'start' });
		room.tick();
		expect(room.lobby).not.toBeNull();
		seated(room, 2);
		room.receive(2, { kind: 'start' });
		room.tick();
		expect(room.lobby).not.toBeNull();
		room.receive(1, { kind: 'start' });
		const { out } = room.tick();
		expect(room.lobby).toBeNull();
		expect(out.filter((o) => o.message.kind === 'lobby')).toEqual(
			[1, 2].map((to) => ({ to, message: { kind: 'lobby', lobby: null } }))
		);
	});

	it('alone, it is taken after a minute', () => {
		const { room } = lobbyRoom();
		seated(room, 1);
		run(room, 59 * S, alive(room, [1]));
		room.receive(1, { kind: 'start' });
		room.tick();
		expect(room.lobby).toMatchObject({ start: [] });
		run(room, 2 * S, alive(room, [1]));
		expect(room.lobby).toMatchObject({ start: [1] });
		room.receive(1, { kind: 'start' });
		room.tick();
		expect(room.lobby).toBeNull();
	});

	it('is everybody’s once the host has done nothing for two minutes: chat, a look or a press is something', () => {
		for (const stir of [
			{ kind: 'here' },
			{ kind: 'say', text: 'hi' },
			{ kind: 'phrase', id: 0 },
			{ kind: 'typing', on: true },
			{ kind: 'me', name: 'Rick' }
		] as const) {
			const { room } = lobbyRoom();
			seated(room, 2);
			run(room, 100 * S, alive(room, [1, 2]));
			room.receive(1, stir);
			run(room, 30 * S, alive(room, [1, 2]));
			expect(room.lobby?.start, stir.kind).toEqual([1]);
			run(room, 100 * S, alive(room, [1, 2]));
			expect(room.lobby?.start, stir.kind).toEqual([1, 2]);
			room.receive(2, { kind: 'start' });
			room.tick();
			expect(room.lobby).toBeNull();
		}
	});

	it('the first wave waits for somebody still loading, up to twenty seconds, then goes without them', () => {
		const { room, made } = lobbyRoom();
		seated(room, 1);
		room.receive(2, hello('Slow'));
		room.receive(1, { kind: 'start' });
		room.tick();
		expect(room.lobby).toMatchObject({ waits: [2], start: [] });
		run(room, 19 * S, alive(room, [1, 2]));
		expect(room.lobby).not.toBeNull();
		run(room, 2 * S, alive(room, [1, 2]));
		expect(room.lobby).toBeNull();
		for (const conn of [1, 2])
			room.receive(conn, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		expect(Object.keys(made[0]!.world!.players)).toHaveLength(2);
	});

	it('the game begun, one who waited long is not freed for having pressed nothing', () => {
		const { room } = lobbyRoom();
		seated(room, 2);
		run(room, 200 * S, (t) => {
			alive(room, [1, 2])(t);
			if (t % 600 === 0) room.receive(1, { kind: 'here' });
		});
		room.receive(1, { kind: 'start' });
		run(room, 3 * S);
		expect(room.lobby).toBeNull();
		expect(room.roster).toHaveLength(2);
	});

	it('somebody who joins a game that has started is told of no lobby', () => {
		const { room } = lobbyRoom();
		const [first] = room.receive(1, hello('Rick'));
		expect(first!.message).toHaveProperty('lobby');
		seated(room, 2);
		room.receive(1, { kind: 'start' });
		room.tick();
		const [late] = room.receive(3, hello('Late'));
		expect(late!.message).toMatchObject({ kind: 'welcome', shared: true });
		expect(late!.message).not.toHaveProperty('lobby');
	});
});

describe('everybody is down (#4494)', () => {
	/** Both in, both lost, and the last screen read. */
	function lostRoom() {
		const h = lobbyRoom({ start: lostAtOnce, lostTicks: 120 });
		const { room } = h;
		seated(room, 2);
		room.receive(2, { kind: 'me', name: 'Lisa', colour: GREEN });
		room.receive(1, { kind: 'bye' });
		room.receive(3, hello('Max'));
		room.receive(3, { kind: 'loaded' });
		room.tick();
		room.receive(2, { kind: 'start' });
		room.tick();
		for (const conn of [2, 3])
			room.receive(conn, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		for (let t = 0; t < 60 && !room.lost; t++) {
			for (const conn of [2, 3])
				room.receive(conn, {
					kind: 'input',
					records: [toWire(record(t))],
					pose: null,
					world: { entry: 1, snap: null }
				});
			room.tick();
		}
		return h;
	}

	it('the scores are up first, then the same group is in the lobby, its host still the host', () => {
		const { room } = lostRoom();
		expect(room.lost).toBe(true);
		expect(room.lobby).toBeNull();
		run(room, 60);
		expect(room.lobby).toBeNull();
		run(room, 70);
		expect(room.lobby).toEqual({ host: 2, loaded: [], start: [2] });
		expect([room.lost, room.ended]).toEqual([false, false]);
		expect(room.roster.map((r) => [r.name, r.colour])).toEqual([
			['Lisa', GREEN],
			['Max', RED]
		]);
	});

	it('whoever comes in as it is lost, its end not heard, has the score from the world itself', () => {
		const { made } = lostRoom();
		const world = made[0]!.world!;
		const end = seatOf(world, Object.keys(world.players)[0]!);
		const scored = { ...end, waves: { ...end.waves!, kills: 2, worth: 12 } };
		expect(lostOver(scored)).toMatchObject({ why: 'mia', kills: 2, worth: 12, wave: 1 });
		expect(lostOver(scored)!.score).toBeGreaterThan(2000);
		expect(lostOver(gunner(0))).toBeNull();
	});

	it('started again it is a new world at wave 1, with nobody missing from the last', () => {
		const { room, made } = lostRoom();
		run(room, 130);
		expect(made).toHaveLength(2);
		for (const conn of [2, 3]) room.receive(conn, { kind: 'loaded' });
		room.receive(2, { kind: 'start' });
		room.tick();
		expect(room.lobby).toBeNull();
		expect(room.wave).toBe(1);
		room.receive(2, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		expect(made[1]!.world).not.toBeNull();
		expect(made[1]!.world).not.toBe(made[0]!.world);
	});
});

/** A page's client and the room it is in, on one clock. */
function page(room: Room, clock = createManualClock(), create = false) {
	const host = createRoomHost(room);
	const pipe: SimTransport<RoomUp, RoomDown> = createSimTransport(clock, {});
	const sent: RoomUp[] = [];
	pipe.server.onMessage((m) => sent.push(m));
	host.connect(pipe.server);
	const client: MpClient = createMpClient(pipe.client, {
		name: 'Rick',
		...(create ? { create: 'city' as const } : { world: 'coop-1' })
	});
	const tick = (n = 1) => {
		for (let i = 0; i < n; i++) {
			clock.advance(1000 / 60);
			host.tick();
		}
		clock.advance(1);
	};
	tick();
	return { client, sent, tick };
}

describe('the page’s client in the lobby (#4494)', () => {
	it('asks for a new world in place of naming one', () => {
		const { sent } = page(lobbyRoom().room, undefined, true);
		expect(sent[0]).toMatchObject({ kind: 'hello', create: 'city' });
		expect(sent[0]).not.toHaveProperty('world');
	});

	it('has the lobby from its welcome, hears each change, and null as the game begins', () => {
		const again = () => createRoomWorld({ rules: SMALL, start: () => gunner(0) });
		const p = page(lobbyRoom({ lobby: { again, times: { alone: 2 } } }).room);
		const heard: (string | null)[] = [];
		p.client.onLobby((l) => heard.push(l && l.start.join()));
		expect(p.client.lobby).toMatchObject({ host: 1 });
		p.client.loaded();
		p.tick(5);
		expect(p.client.lobby).toEqual({ host: 1, loaded: [1], start: [1] });
		p.client.start();
		p.tick(3);
		expect(p.client.lobby).toBeNull();
		expect(heard.at(-1)).toBeNull();
	});

	it('a name and a colour go up, and are said again if the room has to seat it anew', () => {
		const { room } = lobbyRoom({ silentTicks: 60 });
		const p = page(room);
		p.client.loaded();
		p.client.me({ name: 'Lisa', colour: GREEN });
		p.tick(2);
		expect(p.client.roster).toMatchObject([{ name: 'Lisa', colour: GREEN }]);
		// Silent for too long: the seat is freed, and the next word gets it a new one.
		p.tick(90);
		p.client.keepAlive();
		p.tick(4);
		expect(p.client.roster).toMatchObject([{ id: 2, name: 'Lisa', colour: GREEN }]);
		expect(p.client.lobby?.loaded).toEqual([2]);
	});

	it('a page that is coming back says no goodbye, and one that is not does', () => {
		const stay = page(lobbyRoom().room);
		stay.client.keepSeat();
		stay.client.close();
		stay.tick();
		const go = page(lobbyRoom().room);
		go.client.close();
		go.tick();
		const byes = (sent: readonly RoomUp[]) => sent.filter((m) => m.kind === 'bye').length;
		expect([byes(stay.sent), byes(go.sent)]).toEqual([0, 1]);
	});
});
