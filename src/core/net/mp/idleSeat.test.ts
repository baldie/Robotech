/**
 * A player who walks away with the menu closed (#3216; multiplayer spec section
 * 6.3): their page goes on sending records, the stick at rest and the throttle
 * where they left it. That is no input: the room warns, frees the seat, and the
 * page stays out until somebody is at the controls again. With the menu open,
 * see ./menuOpen.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { InputIntent } from '../../input/intent';
import type { FootIntent } from '../../onfoot';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import { DELAY } from './menuOpen.checks';
import type { RoomDown, RoomUp } from './messages';
import { createRoom } from './room';
import { HANDS, line, record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import { createSimTransport } from './sim';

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
