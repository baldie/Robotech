/**
 * Put out for idling and seated again in another colour (#4430): the page read
 * its own livery once, as it entered the world, so the local pilot's helmet kept
 * the old colour while the Veritech and everyone else's view had the new one.
 * The real room and client, at the room's own idle limits.
 */
import { describe, expect, it } from 'vitest';
import { liveryOf, seatLivery, syncOwnLivery, type Livery } from '../../livery/livery';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { SEAT_COLOURS } from './colour';
import { createRoomHost } from './host';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom } from './room';
import { HANDS, line, record } from './script.checks';
import { createSimTransport } from './sim';

const hex = (name: string) => SEAT_COLOURS.find((c) => c.name === name)!.hex;
type Hands = NonNullable<Parameters<typeof record>[1]>;
const STEER: Hands = { intent: { ...HANDS, yaw: 1 } };
/** Past the three minutes the room gives a page with nobody at it. */
const IDLE = 3.5 * 60 * 60;

/** A page in a room, its livery kept up each frame as main.ts does it. */
function page(colour?: string) {
	const clock = createManualClock();
	const room = createRoom({ seed: 1 });
	const host = createRoomHost(room);
	const pipe = createSimTransport<RoomUp, RoomDown>(clock, { seed: 3, delay: 30 });
	host.connect(pipe.server);
	const mp = createMpClient(pipe.client, { name: 'Rick', ...(colour ? { colour } : {}) });
	clock.advance(200);
	const wore: Livery[] = [];
	const stage = { wear: (l: Livery) => void wore.push(l) };
	let worn = seatLivery(mp);
	let tick = 0;
	return {
		room,
		mp,
		wore,
		worn: () => worn,
		play(ticks: number, hands: Hands = {}) {
			for (let i = 0; i < ticks; i++, tick++) {
				mp.send(record(tick, hands), line(0, tick));
				host.tick();
				clock.advance(1000 / 60);
				worn = syncOwnLivery(mp, worn, stage);
			}
		},
		/** Somebody else joins, asking for `colour`. */
		joins: (conn: number, colour?: string) =>
			void room.receive(conn, {
				kind: 'hello',
				v: MP_VERSION,
				name: `Pilot ${conn}`,
				...(colour ? { colour } : {})
			})
	};
}

describe("the local pilot's helmet after idling out (#4430)", () => {
	it.each([
		['the colour it picked is taken', hex('blue'), hex('blue')],
		['it picked none, and its first is taken', undefined, undefined]
	])('%s: it wears the colour of its new seat', (_, mine, theirs) => {
		const p = page(mine);
		const before = p.worn();
		expect(before).toBe(mine ? 'blue' : 'red');
		p.play(IDLE);
		expect(p.mp.kicked).toBe('idle');
		expect(p.worn(), 'out of its seat, as it was').toBe(before);
		expect(p.wore).toEqual([]);
		p.joins(900, theirs);
		p.play(60, STEER);
		const now = p.room.roster.find((r) => r.name === 'Rick')!.colour;
		expect(liveryOf(now), 'seated again in another colour').not.toEqual(before);
		expect(p.worn()).toEqual(liveryOf(now));
		expect(p.wore, 'put on once').toEqual([liveryOf(now)]);
	});

	it('a generated colour, a new object each time it is read, is put on once', () => {
		const p = page();
		p.play(IDLE);
		expect(p.mp.kicked).toBe('idle');
		for (let i = 0; i < SEAT_COLOURS.length; i++) p.joins(900 + i);
		p.play(60, STEER);
		const now = liveryOf(p.room.roster.find((r) => r.name === 'Rick')!.colour);
		expect(typeof now).toBe('object');
		expect(p.worn()).toEqual(now);
		expect(p.wore).toEqual([now]);
	});
});
