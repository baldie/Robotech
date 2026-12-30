/**
 * A player who walks away with the menu closed (#3216; multiplayer spec section
 * 6.3): their page goes on sending records, the stick at rest and the throttle
 * where they left it. That is no input: the room warns, frees the seat, and the
 * page stays out until somebody is at the controls again. With the menu open,
 * see ./menuOpen.test.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import type { InputIntent } from '../../input/intent';
import type { FootIntent } from '../../onfoot';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import { DELAY } from './menuOpen.checks';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom } from './room';
import { HANDS, line, record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import { createSimTransport } from './sim';
import { toWire } from './wire';

const LIMITS = { idleWarnTicks: 600, idleKickTicks: 780 };
const lever = (throttle: number): InputIntent => ({ ...HANDS, throttle });
const STANDING: FootIntent = { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };
type Hands = NonNullable<Parameters<typeof record>[1]>;

/** Two pages, menus closed: the first does what `hands` says (nothing at first), the second plays on. */
function walkedAway(rest: Hands = {}) {
	let hands: (tick: number) => Hands = () => rest;
	const h = createSharedRoom({
		pipe: DELAY,
		room: LIMITS,
		script: (i, t) => record(t, i === 0 ? hands(t) : { intent: { ...HANDS, yaw: 0.2 } })
	});
	const page = h.pages[0]!;
	return {
		h,
		page,
		run: h.run,
		seats: () => h.room.roster.length,
		does: (next: (tick: number) => Hands) => void (hands = next),
		rests: () => void (hands = () => rest)
	};
}

describe('a player who walks away with the menu closed (#3216)', () => {
	it.each([
		['the throttle where it starts', { intent: lever(0.5) }],
		['the throttle shut', { intent: lever(0) }],
		['the throttle wide open', { intent: lever(1) }],
		['standing on foot', { intent: lever(0.5), foot: STANDING }]
	])('%s: warned, then their seat is freed, and stays free', (_, rest) => {
		const s = walkedAway(rest);
		s.run(560);
		expect(s.page.mp.idleWarning).toBeNull();
		s.run(80);
		expect(s.page.mp.idleWarning, 'up while the page plays on').toBe(3);
		expect(s.seats()).toBe(2);
		s.run(200);
		expect(s.page.mp.kicked).toBe('idle');
		for (let i = 0; i < 16; i++) {
			s.run(100);
			expect(s.h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		}
		expect(s.page.client.entries).toBe(1);
	});

	it('freed, the page stands still, and keeps no log for a room that will not answer', () => {
		const s = walkedAway();
		s.run(900);
		expect(s.page.mp.kicked).toBe('idle');
		const { run } = s.page;
		s.run(120);
		expect(s.page.run === run, 'the very run it had').toBe(true);
	});

	it.each<[string, Hands]>([
		['the stick', { intent: { ...HANDS, pitch: 0.5 } }],
		['the throttle', { intent: lever(0.6) }],
		['a press', { presses: ['transform'] }]
	])('freed, %s brings them back in, once', (_, touch) => {
		const s = walkedAway();
		s.run(900);
		expect(s.seats()).toBe(1);
		s.does(() => touch);
		s.run(3);
		s.rests();
		s.run(120);
		expect(s.seats()).toBe(2);
		expect(s.page.mp.kicked).toBeNull();
		expect(s.page.client.entries).toBe(2);
	});

	it('freed, opening the menu and closing it brings them back in with nothing touched', () => {
		const s = walkedAway();
		s.run(900);
		s.h.letGo(0);
		s.page.client.away(true);
		s.run(120);
		expect(s.seats(), 'not while it is open').toBe(1);
		s.page.client.away(false);
		s.run(120);
		expect(s.seats()).toBe(2);
		expect(s.page.client.entries).toBe(2);
	});

	it('a throttle being moved is input, however slowly: it ends the warning', () => {
		const s = walkedAway();
		s.run(640);
		expect(s.page.mp.idleWarning).toBe(3);
		// As a held arrow key moves it: 0.5 in a second, less than 0.01 a tick.
		let at = 0.5;
		s.does(() => ({ intent: lever((at = Math.min(1, at + 1 / 120))) }));
		s.run(30);
		expect(s.page.mp.idleWarning).toBeNull();
		s.does(() => ({ intent: lever(at) }));
		s.run(500);
		expect(s.seats()).toBe(2);
		expect(s.page.client.entries).toBe(1);
	});
});

describe('the same in the world each page steps for itself (#3216, `?mpworld=off`)', () => {
	it('is warned, freed and stays out until the stick is taken', () => {
		const clock = createManualClock();
		const room = createRoom({ seed: 1, ...LIMITS });
		const host = createRoomHost(room);
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, { seed: 3, delay: 30 });
		host.connect(pipe.server);
		const mp = createMpClient(pipe.client, { name: 'Rick' });
		let tick = 0;
		const play = (ticks: number, hands: Hands = {}) => {
			for (let i = 0; i < ticks; i++, tick++) {
				mp.send(record(tick, hands), line(0, tick));
				host.tick();
				clock.advance(1000 / 60);
			}
		};
		play(660);
		expect(mp.idleWarning).toBe(3);
		play(200);
		expect(mp.kicked).toBe('idle');
		play(300);
		expect(room.roster).toEqual([]);
		play(30, { intent: { ...HANDS, yaw: 1 } });
		expect(room.roster).toHaveLength(1);
		expect(mp.kicked).toBeNull();
	});
});

describe('returning to a full or closed world after idling out (#3802)', () => {
	const SHORT = { seats: 2, idleWarnTicks: 60, idleKickTicks: 120 };
	const STEER: Hands = { intent: { ...HANDS, yaw: 0.2 } };
	const JOIN_NEW: RoomUp = { kind: 'hello', v: MP_VERSION, name: 'New' };

	/** Two-seat shared room: page 0 rests at throttle 0.5 until kicked, then `New` fills the seat. */
	function filledWorld(room = SHORT) {
		let hands: (tick: number) => Hands | null = () => ({ intent: lever(0.5) });
		const h = createSharedRoom({
			pipe: DELAY,
			room,
			script: (i, t) => {
				if (i !== 0) return record(t, STEER);
				const next = hands(t);
				return next ? record(t, next) : null;
			}
		});
		const page = h.pages[0]!;
		h.run(room.idleKickTicks + 60);
		expect(page.mp.kicked).toBe('idle');
		expect(h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		h.room.receive(999, JOIN_NEW);
		expect(h.room.roster).toHaveLength(2);
		return {
			h,
			page,
			run: h.run,
			does: (next: (tick: number) => Hands | null) => void (hands = next),
			rests: () => void (hands = () => ({ intent: lever(0.5) }))
		};
	}

	/** Counts `hello` and `input` messages the room receives from connection 1 (page 0). */
	function countFromPage0(room: ReturnType<typeof createRoom>) {
		const counts = { hellos: 0, inputs: 0 };
		const orig = room.receive.bind(room);
		vi.spyOn(room, 'receive').mockImplementation((conn, message) => {
			if (conn === 1 && message && typeof message === 'object' && 'kind' in message) {
				if (message.kind === 'hello') counts.hellos++;
				if (message.kind === 'input') counts.inputs++;
			}
			return orig(conn, message);
		});
		return counts;
	}

	it('moving into a full world stands still, asks once, and does not fly about alone', () => {
		const s = filledWorld({ seats: 2, ...LIMITS });
		const counts = countFromPage0(s.h.room);
		const tickBefore = s.page.client.tick;
		const posBefore = { ...s.page.run!.craft.position };
		s.does(() => STEER);
		s.run(180);
		expect(s.page.mp.refused).toBe('full');
		expect(s.page.mp.kicked).toBe('idle');
		expect(s.page.client.tick, 'must not predict while refused').toBe(tickBefore);
		expect(s.page.run!.craft.position, 'craft must stand still').toEqual(posBefore);
		expect(counts.hellos, 'asks once, not 20 times a second').toBe(1);
		expect(counts.inputs, 'sends no input -> gone loop').toBe(0);
	});

	it('letting go stays out even when a seat opens; moving again brings them back in', () => {
		const s = filledWorld();
		s.does(() => STEER);
		s.run(30);
		expect(s.page.mp.refused).toBe('full');
		s.rests();
		s.run(90);
		// A place opens while the player is away: they must not be seated without touching controls.
		s.h.room.receive(999, { kind: 'bye' });
		s.run(90);
		expect(s.h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		expect(s.page.mp.kicked).toBe('idle');
		expect(s.page.client.entries).toBe(1);
		// Coming back and moving now seats them cleanly.
		s.does(() => STEER);
		s.run(5);
		s.rests();
		s.run(60);
		expect(s.h.room.roster).toHaveLength(2);
		expect(s.page.mp.kicked).toBeNull();
		expect(s.page.mp.refused).toBeNull();
		expect(s.page.client.entries).toBe(2);
	});

	it('kicked with the menu open: closing it into a full world stands still and asks once', () => {
		const h = createSharedRoom({
			pipe: DELAY,
			room: SHORT,
			script: (i, t) => record(t, i === 0 ? { intent: lever(0.5) } : STEER)
		});
		const page = h.pages[0]!;
		h.run(20);
		h.letGo(0);
		page.client.away(true);
		h.run(SHORT.idleKickTicks + 60);
		expect(page.mp.kicked).toBe('idle');
		h.room.receive(999, JOIN_NEW);
		const counts = countFromPage0(h.room);
		const tickBefore = page.client.tick;
		const posBefore = { ...page.run!.craft.position };
		page.client.away(false);
		h.run(120);
		expect(page.mp.refused).toBe('full');
		expect(page.mp.kicked).toBe('idle');
		expect(page.client.tick).toBe(tickBefore);
		expect(page.run!.craft.position).toEqual(posBefore);
		expect(counts.hellos).toBe(1);
		expect(counts.inputs).toBe(0);
		// Seat opens while still resting: must stay out.
		h.room.receive(999, { kind: 'bye' });
		h.run(90);
		expect(h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		expect(page.client.entries).toBe(1);
	});

	it('in the relay world (`?mpworld=off`): full world asks once and stays out when hands let go', () => {
		const clock = createManualClock();
		const room = createRoom({ seed: 1, ...SHORT });
		const host = createRoomHost(room);
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, { seed: 3, delay: 30 });
		let hellos = 0;
		const serverLink = {
			...pipe.server,
			onMessage(fn: (m: RoomUp) => void) {
				return pipe.server.onMessage((m) => {
					if (m.kind === 'hello') hellos++;
					fn(m);
				});
			}
		};
		host.connect(serverLink);
		const mp = createMpClient(pipe.client, { name: 'Rick' });
		room.receive(998, { kind: 'hello', v: MP_VERSION, name: 'Pilot 2' });
		let tick = 0;
		const play = (ticks: number, hands: Hands = {}) => {
			for (let i = 0; i < ticks; i++, tick++) {
				mp.send(record(tick, hands), line(0, tick));
				room.receive(998, { kind: 'input', records: [toWire(record(tick, STEER))], pose: null });
				host.tick();
				clock.advance(1000 / 60);
			}
		};
		play(SHORT.idleKickTicks + 60);
		expect(mp.kicked).toBe('idle');
		room.receive(999, JOIN_NEW);
		expect(room.roster).toHaveLength(2);
		hellos = 0;
		play(120, { intent: { ...HANDS, yaw: 1 } });
		expect(mp.refused).toBe('full');
		expect(mp.kicked).toBe('idle');
		expect(hellos).toBe(1);
		// Let go, then a seat opens: stays out until the stick moves again.
		play(90);
		room.receive(999, { kind: 'bye' });
		play(120);
		expect(room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		play(30, { intent: { ...HANDS, yaw: 1 } });
		expect(room.roster).toHaveLength(2);
		expect(mp.kicked).toBeNull();
		expect(mp.refused).toBeNull();
	});

	it('freed by silence (`silentTicks`) into a full world: stands still and stops looping', () => {
		let silent = false;
		let hands: Hands = STEER;
		const h = createSharedRoom({
			pipe: DELAY,
			alive: false,
			room: { seats: 2, silentTicks: 60 },
			script: (i, t) => (i === 0 ? (silent ? null : record(t, hands)) : record(t, STEER))
		});
		const page = h.pages[0]!;
		h.run(20);
		silent = true;
		h.run(100);
		expect(page.mp.kicked).toBeNull();
		expect(h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		h.room.receive(999, JOIN_NEW);
		// Page wakes up, gets `gone` -> `hello` -> `refused: full`.
		silent = false;
		h.run(30);
		expect(page.mp.refused).toBe('full');
		const counts = countFromPage0(h.room);
		const tickAtRefusal = page.client.tick;
		const posAtRefusal = { ...page.run!.craft.position };
		h.run(120);
		expect(page.client.tick).toBe(tickAtRefusal);
		expect(page.run!.craft.position).toEqual(posAtRefusal);
		expect(counts.hellos).toBe(0);
		expect(counts.inputs).toBe(0);
		// Rest, seat opens, stays out until a fresh touch brings it back in.
		hands = { intent: lever(0.5) };
		h.run(90);
		h.room.receive(999, { kind: 'bye' });
		h.run(120);
		expect(h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		hands = STEER;
		h.run(10);
		hands = { intent: lever(0.5) };
		h.run(120);
		expect(h.room.roster).toHaveLength(2);
		expect(page.mp.refused).toBeNull();
		expect(page.client.entries).toBe(2);
	});

	it('refused as busy (lost world) after idling out: asks once and does not retry or step', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, { delay: 10 });
		let welcomed = false;
		let hellos = 0;
		pipe.server.onMessage((m) => {
			if (m.kind === 'hello') {
				hellos++;
				if (!welcomed) {
					welcomed = true;
					pipe.server.send({
						kind: 'welcome',
						v: MP_VERSION,
						you: 1,
						tick: 0,
						roster: [{ id: 1, name: 'Rick', colour: '#d8322c' }],
						seed: 1,
						shared: true
					});
				} else {
					pipe.server.send({ kind: 'refused', why: 'busy' });
				}
			}
		});
		const mp = createMpClient(pipe.client, { name: 'Rick' });
		clock.advance(50);
		pipe.server.send({ kind: 'bye', why: 'idle' });
		clock.advance(50);
		hellos = 0;
		expect(mp.hands(toWire(record(1, STEER)))).toBe(false);
		clock.advance(50);
		expect(mp.refused).toBe('busy');
		expect(hellos).toBe(1);
		// Letting go, waiting past any cooldown, moving again and closing the menu never retry `busy`.
		for (let t = 2; t < 90; t++) expect(mp.hands(toWire(record(t)))).toBe(false);
		expect(mp.hands(toWire(record(90, STEER)))).toBe(false);
		mp.comeBack();
		clock.advance(50);
		expect(hellos).toBe(1);
		expect(mp.refused).toBe('busy');
	});
});

describe('a `hello` lost on a pipe that can lose one (#3802)', () => {
	const ALONE = { seats: 1, silentTicks: 60, idleWarnTicks: 60, idleKickTicks: 120 };
	const FLY: Hands = { intent: { ...HANDS, yaw: 0.2 } };

	/** One page playing alone; the next `lose(n)` hellos it sends never arrive. */
	function onePage(lossy: boolean) {
		const clock = createManualClock();
		const room = createRoom({ seed: 1, ...ALONE });
		const host = createRoomHost(room);
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, { seed: 3, delay: 30, lossy });
		host.connect(pipe.server);
		let losing = 0;
		let hellos = 0;
		const link = {
			...pipe.client,
			get open() {
				return pipe.client.open;
			},
			send(m: RoomUp) {
				if (m.kind === 'hello') {
					hellos++;
					if (losing > 0) return void losing--;
				}
				pipe.client.send(m);
			}
		};
		let tick = 0;
		const pass = (ticks: number, each: () => void = () => {}) => {
			for (let i = 0; i < ticks; i++, tick++) {
				each();
				host.tick();
				clock.advance(1000 / 60);
			}
		};
		return {
			names: () => room.roster.map((r) => r.name),
			lose: (n: number) => void (losing = n),
			join: () => createMpClient(link, { name: 'Rick' }),
			pass,
			play: (mp: ReturnType<typeof createMpClient>, ticks: number, hands: Hands = FLY) =>
				pass(ticks, () => mp.send(record(tick, hands), line(0, tick))),
			hellos: () => hellos
		};
	}

	it('the first, and the next: the page playing on is seated all the same', () => {
		const s = onePage(true);
		s.lose(2);
		const mp = s.join();
		s.play(mp, 60);
		expect(s.names()).toEqual(['Rick']);
		expect(mp.you).not.toBeNull();
	});

	it('the one after a long silence: the page playing on is seated again', () => {
		const s = onePage(true);
		const mp = s.join();
		s.play(mp, 30);
		s.pass(90);
		expect(s.names()).toEqual([]);
		s.lose(1);
		s.play(mp, 60);
		expect(s.names()).toEqual(['Rick']);
	});

	it('the one that asks to come back after idling out: a keep-alive says it again', () => {
		const s = onePage(true);
		const mp = s.join();
		s.play(mp, ALONE.idleKickTicks + 60, { intent: lever(0.5) });
		expect(mp.kicked).toBe('idle');
		s.lose(1);
		s.play(mp, 30);
		expect(s.names()).toEqual([]);
		mp.keepAlive();
		s.play(mp, 30);
		expect(s.names()).toEqual(['Rick']);
		expect(mp.kicked).toBeNull();
	});

	it('on a reliable pipe one is enough, however many answers of `gone` were on their way', () => {
		const s = onePage(false);
		const mp = s.join();
		s.play(mp, 30);
		s.pass(90);
		const before = s.hellos();
		s.play(mp, 60);
		expect(s.names()).toEqual(['Rick']);
		expect(s.hellos() - before).toBe(1);
	});
});
