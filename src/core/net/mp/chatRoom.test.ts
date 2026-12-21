/**
 * Chat through the room and the pipes (#2239, spec sections 7.3 and 10,
 * phase 3): a line reaches everyone in the world and nobody in another, a
 * flood is dropped and only the sender told, markup arrives as text, and the
 * lines keep their order through jitter and arrive once after a stall.
 */
import { describe, expect, it } from 'vitest';
import { CHAT_MAX, CHAT_WIRE_MAX, LOG_LINES } from './chat';
import { createHarness } from './harness';
import { MP_VERSION, type RoomUp } from './messages';
import { createRoom, type Outgoing } from './room';
import type { SimOptions } from './sim';
import { isRoomDown, isRoomUp } from './wire';

const hello = (name: string): RoomUp => ({ kind: 'hello', v: MP_VERSION, name });
const say = (text: string): RoomUp => ({ kind: 'say', text });
const chats = (out: readonly Outgoing[]) =>
	out.filter((o) => o.message.kind === 'chat').map((o) => ({ to: o.to, message: o.message }));

/** A room with Rick on connection 1 and Lisa on 2. */
function twoSeats() {
	const room = createRoom();
	room.receive(1, hello('Rick'));
	room.receive(2, hello('Lisa'));
	return room;
}

describe('the door for chat (#2239, spec section 4.4)', () => {
	it('takes a say with a bounded string, and nothing else', () => {
		expect(isRoomUp(say('hi'))).toBe(true);
		expect(isRoomUp(say('x'.repeat(CHAT_WIRE_MAX)))).toBe(true);
		expect(isRoomUp(say('x'.repeat(CHAT_WIRE_MAX + 1)))).toBe(false);
		expect(isRoomUp({ kind: 'say', text: 7 })).toBe(false);
		expect(isRoomUp({ kind: 'say' })).toBe(false);
		expect(isRoomUp({ kind: 'say', text: 'hi', from: 2 })).toBe(false);
	});

	it('takes a chat line and the slow word down, checked as deep', () => {
		expect(isRoomDown({ kind: 'chat', from: 2, text: 'hi' })).toBe(true);
		expect(isRoomDown({ kind: 'slow' })).toBe(true);
		expect(isRoomDown({ kind: 'chat', from: -1, text: 'hi' })).toBe(false);
		expect(isRoomDown({ kind: 'chat', from: 2, text: 'x'.repeat(CHAT_MAX * 2 + 1) })).toBe(false);
		expect(isRoomDown({ kind: 'slow', why: 'x' })).toBe(false);
	});
});

describe('chat in the room (#2239, spec section 7.3)', () => {
	it('a line reaches every seat in the world, the sender too, cleaned and from its seat', () => {
		const room = twoSeats();
		room.receive(3, hello('Max'));
		const quiet = twoSeats();
		quiet.receive(3, hello('Max'));
		expect(chats(room.receive(2, say('  on my\u200b way  ')))).toEqual([
			{ to: 1, message: { kind: 'chat', from: 2, text: 'on my way' } },
			{ to: 2, message: { kind: 'chat', from: 2, text: 'on my way' } },
			{ to: 3, message: { kind: 'chat', from: 2, text: 'on my way' } }
		]);
		// Chat never reaches the step: the tick reads and sends as a quiet room's does.
		const a = quiet.tick();
		const b = room.tick();
		expect([...b.reads]).toEqual([...a.reads]);
		expect(b.out.map((o) => o.message.kind)).toEqual(a.out.map((o) => o.message.kind));
	});

	it('a line reaches nobody in another world, and a connection with no seat says nothing', () => {
		const here = twoSeats();
		const there = twoSeats();
		const out = here.receive(1, say('hello'));
		expect(chats(out).map((o) => o.to)).toEqual([1, 2]);
		expect(here.receive(9, say('who am i'))).toEqual([]);
		// The other world's room heard nothing and has nothing to send.
		expect(there.tick().out.filter((o) => o.message.kind === 'chat')).toEqual([]);
	});

	it('a flood is dropped, and only the sender is told to slow down', () => {
		const room = twoSeats();
		const first = room.receive(1, say('one'));
		const second = room.receive(1, say('two'));
		const third = room.receive(1, say('three'));
		expect(chats(first)).toHaveLength(2);
		expect(chats(second)).toHaveLength(2);
		expect(third).toEqual([{ to: 1, message: { kind: 'slow' } }]);
		// A second on, the bucket has a line again.
		for (let t = 0; t < 60; t++) room.tick();
		expect(chats(room.receive(1, say('four')))).toHaveLength(2);
	});

	it("one seat's flood does not spend another's lines", () => {
		const room = twoSeats();
		room.receive(1, say('a'));
		room.receive(1, say('b'));
		room.receive(1, say('c'));
		expect(chats(room.receive(2, say('mine')))).toHaveLength(2);
	});

	it('a line with markup arrives as the same characters, never anything else', () => {
		const room = twoSeats();
		const out = chats(room.receive(1, say('<b onclick="x()">hi</b>')));
		expect(out[0]?.message).toEqual({ kind: 'chat', from: 1, text: '<b onclick="x()">hi</b>' });
	});

	it('a line with nothing left after cleaning is sent to nobody, and costs nothing', () => {
		const room = twoSeats();
		expect(room.receive(1, say(' \u200b '))).toEqual([]);
		expect(chats(room.receive(1, say('a')))).toHaveLength(2);
		expect(chats(room.receive(1, say('b')))).toHaveLength(2);
	});
});

describe('chat on the page (#2239)', () => {
	it("keeps the last eight lines, each with the sender's name and colour as the roster had them", () => {
		const h = createHarness({ players: 2, clock: 'host', names: ['Rick', 'Lisa'] });
		h.run(100);
		for (let i = 0; i < 10; i++) {
			h.clients[i % 2]!.say(`line ${i}`);
			h.run(1100);
		}
		const lisa = h.clients[1]!;
		expect(lisa.chat).toHaveLength(LOG_LINES);
		expect(lisa.chat.map((l) => l.text)).toEqual(
			Array.from({ length: LOG_LINES }, (_, i) => `line ${i + 2}`)
		);
		const fromRick = lisa.chat.find((l) => l.text === 'line 2')!;
		const rick = h.room.roster.find((r) => r.name === 'Rick')!;
		expect(fromRick).toMatchObject({ from: rick.id, name: 'Rick', colour: rick.colour });
		const seqs = lisa.chat.map((l) => l.seq);
		expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
		expect(new Set(seqs).size).toBe(seqs.length);
	});

	it('the sender alone counts a dropped line', () => {
		const h = createHarness({ players: 2, clock: 'host' });
		h.run(100);
		const [a, b] = h.clients;
		a!.say('1');
		a!.say('2');
		a!.say('3');
		h.run(200);
		expect(a!.slowed).toBe(1);
		expect(b!.slowed).toBe(0);
		expect(b!.chat.map((l) => l.text)).toEqual(['1', '2']);
	});
});

describe('chat through the simulated pipes (#2239, spec section 11)', () => {
	/** Rick says `n` lines 1.1 s apart (under the rate) over his pipe; Lisa listens over hers. */
	function talk(pipe: SimOptions, n: number, lisa: SimOptions = pipe) {
		const h = createHarness({
			players: 2,
			clock: 'host',
			pipes: [pipe, lisa],
			seed: 5,
			names: ['Rick', 'Lisa']
		});
		h.run(500);
		// A page keeps alive while it sits still, as the game's does: a silent seat is let go.
		const still = () => h.clients.forEach((c) => c.keepAlive());
		for (let i = 0; i < n; i++) {
			h.clients[0]!.say(`line ${i}`);
			still();
			h.run(1100);
		}
		still();
		h.run(3000);
		return h;
	}

	it('lines keep their order through jitter', () => {
		const h = talk({ delay: 150, jitter: 45 }, 6);
		expect(h.clients[1]!.chat.map((l) => l.text)).toEqual(
			Array.from({ length: 6 }, (_, i) => `line ${i}`)
		);
	});

	it('a stall delivers them late and once', () => {
		// Lisa's pipe stalls for 4 s. (A stall on Rick's own pipe bunches his lines into one
		// burst, and the room's rate, two at once, drops the rest: the rule, not a loss.)
		const h = talk({ delay: 50 }, 6, { delay: 50, stalls: [{ at: 1000, ms: 4000 }] });
		const texts = h.clients[1]!.chat.map((l) => l.text);
		expect(texts).toEqual(Array.from({ length: 6 }, (_, i) => `line ${i}`));
		// The sender sees its own lines once too.
		expect(h.clients[0]!.chat.map((l) => l.text)).toEqual(texts);
	});
});
