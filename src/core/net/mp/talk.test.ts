/**
 * Multiplayer phase 3, slice 2 (#2240, spec sections 7.3 and 10): the typing
 * marker and quick phrases. Units: `typing` on its edges only and paced under
 * the room's cap of two a second; the marker's 10 s timeout; quick-phrase ids
 * (an unknown id refused); a phrase counts against the chat token bucket.
 * Room: a phrase reaches everyone in the world as its words; a `typing` flood
 * is dropped. Page: the dots come and go with the edges.
 */
import { describe, expect, it } from 'vitest';
import { createHarness } from './harness';
import { MP_VERSION, type RoomUp } from './messages';
import { LOBBY_PHRASES, PHRASES, phrasesOf, phraseText } from './phrases';
import { createRoom, type Outgoing } from './room';
import {
	TYPING_BURST,
	TYPING_IDLE_MS,
	TYPING_PER_SECOND,
	createTypingSender,
	isTyping,
	takeTyping,
	typingBucket
} from './typing';
import { isRoomDown, isRoomUp } from './wire';

const hello = (name: string): RoomUp => ({ kind: 'hello', v: MP_VERSION, name });
const say = (text: string): RoomUp => ({ kind: 'say', text });
const phrase = (id: number): RoomUp => ({ kind: 'phrase', id });
const typing = (on: boolean): RoomUp => ({ kind: 'typing', on });
const of = (kind: string, out: readonly Outgoing[]) =>
	out.filter((o) => o.message.kind === kind).map((o) => ({ to: o.to, message: o.message }));

/** A room with Rick on connection 1, Lisa on 2 and Max on 3. */
function threeSeats() {
	const room = createRoom();
	room.receive(1, hello('Rick'));
	room.receive(2, hello('Lisa'));
	room.receive(3, hello('Max'));
	return room;
}

describe('quick phrases (#2240, spec section 7.3)', () => {
	it("are the spec's six, in its order", () => {
		expect(PHRASES).toEqual([
			'Follow me',
			'Need help',
			'On my way',
			'Watch out',
			'Nice shot',
			'Thanks'
		]);
	});

	it('an id is its words; anything else is no phrase', () => {
		expect(phraseText(0)).toBe('Follow me');
		expect(phraseText(5)).toBe('Thanks');
		for (const bad of [-1, 12, 1.5, NaN, '1', null, undefined, Infinity])
			expect(phraseText(bad)).toBeNull();
	});
});

describe('the lobby’s own phrases (#4494)', () => {
	it('are six others, David’s three first, with ids after the game’s, which keep theirs', () => {
		expect(LOBBY_PHRASES).toEqual([
			"I'm ready",
			"Let's go!",
			'Hang on',
			'Hi everyone',
			'One more coming',
			'Be right back'
		]);
		expect(phrasesOf('game')).toEqual([0, 1, 2, 3, 4, 5]);
		expect(phrasesOf('lobby')).toEqual([6, 7, 8, 9, 10, 11]);
		expect(phrasesOf('game').map(phraseText)).toEqual([...PHRASES]);
		expect(phrasesOf('lobby').map(phraseText)).toEqual([...LOBBY_PHRASES]);
		expect(isRoomUp({ kind: 'phrase', id: 11 })).toBe(true);
		expect(isRoomUp({ kind: 'phrase', id: 12 })).toBe(false);
	});
});

describe('the typing marker (#2240, spec section 7.3)', () => {
	it('shows from the first keystroke until 10 s of nothing, and only while the field is open', () => {
		expect(TYPING_IDLE_MS).toBe(10_000);
		expect(isTyping(true, null, 5_000)).toBe(false);
		expect(isTyping(true, 1_000, 1_000)).toBe(true);
		expect(isTyping(true, 1_000, 10_999)).toBe(true);
		expect(isTyping(true, 1_000, 11_000)).toBe(false);
		expect(isTyping(false, 1_000, 1_500)).toBe(false);
	});

	it('goes up on its edges only, never the same state twice', () => {
		const sender = createTypingSender();
		const sent: boolean[] = [];
		for (let ms = 0; ms < 5_000; ms += 16) {
			const edge = sender.update(ms < 2_000, ms);
			if (edge !== null) sent.push(edge);
		}
		expect(sent).toEqual([true, false]);
		// Nothing to say while it stays the same.
		expect(sender.update(false, 6_000)).toBeNull();
	});

	it('is paced under the cap of two a second, however fast the field flickers, and ends on the last state', () => {
		const sender = createTypingSender();
		const sent: { on: boolean; ms: number }[] = [];
		let on = false;
		for (let ms = 0; ms <= 3_000; ms += 16) {
			on = ms < 3_000 ? !on : false;
			const edge = sender.update(on, ms);
			if (edge !== null) sent.push({ on: edge, ms });
		}
		for (let i = 0; i < sent.length; i++) {
			const inASecond = sent.filter((s) => s.ms > sent[i]!.ms - 1000 && s.ms <= sent[i]!.ms);
			expect(inASecond.length).toBeLessThanOrEqual(TYPING_PER_SECOND);
		}
		// Settled off, it gets there once the pace allows, and stays.
		for (let ms = 3_016; ms <= 4_000; ms += 16) {
			const edge = sender.update(false, ms);
			if (edge !== null) sent.push({ on: edge, ms });
		}
		expect(sent.at(-1)?.on).toBe(false);
	});

	it('starts over after a reset (seated again: the room forgot)', () => {
		const sender = createTypingSender();
		expect(sender.update(true, 0)).toBe(true);
		sender.reset();
		expect(sender.update(false, 5_000)).toBeNull();
		expect(sender.update(true, 6_000)).toBe(true);
	});

	it("the room's own cap: two edges at once, then two a second", () => {
		expect(TYPING_PER_SECOND).toBe(2);
		expect(TYPING_BURST).toBe(2);
		let bucket = typingBucket(0);
		const take = (tick: number) => {
			const r = takeTyping(bucket, tick);
			bucket = r.bucket;
			return r.ok;
		};
		expect(take(0)).toBe(true);
		expect(take(0)).toBe(true);
		expect(take(0)).toBe(false);
		expect(take(29)).toBe(false);
		expect(take(30)).toBe(true);
	});
});

describe('the door for phrases and typing (#2240, spec section 4.4)', () => {
	it('takes a phrase by a known id only, and nothing else in it', () => {
		expect(isRoomUp(phrase(0))).toBe(true);
		expect(isRoomUp(phrase(5))).toBe(true);
		for (let id = 0; id < PHRASES.length; id++) expect(isRoomUp(phrase(id))).toBe(true);
		expect(isRoomUp(phrase(PHRASES.length + LOBBY_PHRASES.length))).toBe(false);
		expect(isRoomUp(phrase(-1))).toBe(false);
		expect(isRoomUp(phrase(0.5))).toBe(false);
		expect(isRoomUp({ kind: 'phrase', id: '0' })).toBe(false);
		expect(isRoomUp({ kind: 'phrase', id: 0, text: 'Follow me' })).toBe(false);
	});

	it('takes typing as a flag, up and down', () => {
		expect(isRoomUp(typing(true))).toBe(true);
		expect(isRoomUp({ kind: 'typing', on: 1 })).toBe(false);
		expect(isRoomUp({ kind: 'typing' })).toBe(false);
		expect(isRoomDown({ kind: 'typing', from: 2, on: false })).toBe(true);
		expect(isRoomDown({ kind: 'typing', from: -1, on: true })).toBe(false);
		expect(isRoomDown({ kind: 'typing', from: 2 })).toBe(false);
	});
});

describe('phrases in the room (#2240)', () => {
	it('a phrase reaches everyone in the world as its words, as a typed line does', () => {
		const room = threeSeats();
		expect(of('chat', room.receive(2, phrase(3)))).toEqual([
			{ to: 1, message: { kind: 'chat', from: 2, text: 'Watch out' } },
			{ to: 2, message: { kind: 'chat', from: 2, text: 'Watch out' } },
			{ to: 3, message: { kind: 'chat', from: 2, text: 'Watch out' } }
		]);
	});

	it('an unknown id is refused, and costs nothing', () => {
		const room = threeSeats();
		expect(room.receive(1, { kind: 'phrase', id: 12 } as RoomUp)).toEqual([]);
		expect(room.receive(1, { kind: 'phrase', id: -1 } as RoomUp)).toEqual([]);
		expect(of('chat', room.receive(1, phrase(0)))).toHaveLength(3);
		expect(of('chat', room.receive(1, phrase(1)))).toHaveLength(3);
	});

	it('a phrase counts against the token bucket, as a line does', () => {
		const room = threeSeats();
		expect(of('chat', room.receive(1, say('one')))).toHaveLength(3);
		expect(of('chat', room.receive(1, phrase(4)))).toHaveLength(3);
		expect(room.receive(1, phrase(5))).toEqual([{ to: 1, message: { kind: 'slow' } }]);
		expect(room.receive(1, say('three'))).toEqual([{ to: 1, message: { kind: 'slow' } }]);
		for (let t = 0; t < 60; t++) room.tick();
		expect(of('chat', room.receive(1, phrase(5)))).toHaveLength(3);
	});

	it('a connection with no seat sends no phrase, and a seat does', () => {
		const room = threeSeats();
		expect(room.receive(9, phrase(0))).toEqual([]);
		expect(of('chat', room.receive(1, phrase(0)))).toHaveLength(3);
	});
});

describe('typing in the room (#2240)', () => {
	it('an edge goes to everyone else in the world, never back to the typist', () => {
		const room = threeSeats();
		expect(of('typing', room.receive(1, typing(true)))).toEqual([
			{ to: 2, message: { kind: 'typing', from: 1, on: true } },
			{ to: 3, message: { kind: 'typing', from: 1, on: true } }
		]);
	});

	it('the same state twice is no edge, and goes nowhere', () => {
		const room = threeSeats();
		expect(of('typing', room.receive(1, typing(true)))).toHaveLength(2);
		expect(room.receive(1, typing(true))).toEqual([]);
		expect(room.receive(2, typing(false))).toEqual([]);
	});

	it('a typing flood is dropped past two a second, and nobody is told', () => {
		const room = threeSeats();
		const out: Outgoing[] = [];
		for (let i = 0; i < 20; i++) out.push(...room.receive(1, typing(i % 2 === 0)));
		expect(of('typing', out).filter((o) => o.to === 2)).toHaveLength(TYPING_BURST);
		expect(out.every((o) => o.message.kind === 'typing')).toBe(true);
		// A second on, there is room again.
		for (let t = 0; t < 60; t++) room.tick();
		expect(of('typing', room.receive(1, typing(true))).length).toBeGreaterThan(0);
	});

	it("one seat's typing flood leaves another's chat alone", () => {
		const room = threeSeats();
		for (let i = 0; i < 20; i++) room.receive(1, typing(i % 2 === 0));
		expect(of('chat', room.receive(1, say('still here')))).toHaveLength(3);
		expect(of('typing', room.receive(2, typing(true)))).toHaveLength(2);
	});
});

describe('the dots on the page (#2240)', () => {
	it('show while another player types, and go when they stop', () => {
		const h = createHarness({ players: 2, clock: 'host', names: ['Rick', 'Lisa'] });
		h.run(100);
		const [rick, lisa] = h.clients;
		rick!.typing(true, 0);
		h.run(100);
		expect([...lisa!.typers]).toEqual([rick!.you]);
		// The typist never sees its own dots.
		expect([...rick!.typers]).toEqual([]);
		rick!.typing(false, 1_000);
		h.run(100);
		expect([...lisa!.typers]).toEqual([]);
	});

	it('go when the line lands, said or a phrase', () => {
		const h = createHarness({ players: 2, clock: 'host', names: ['Rick', 'Lisa'] });
		h.run(100);
		const [rick, lisa] = h.clients;
		rick!.typing(true, 0);
		h.run(100);
		rick!.phrase(0);
		h.run(100);
		expect([...lisa!.typers]).toEqual([]);
		expect(lisa!.chat.at(-1)).toMatchObject({ from: rick!.you, name: 'Rick', text: 'Follow me' });
	});

	it('go when the typist leaves', () => {
		const h = createHarness({ players: 2, clock: 'host', names: ['Rick', 'Lisa'] });
		h.run(100);
		const [rick, lisa] = h.clients;
		rick!.typing(true, 0);
		h.run(100);
		expect([...lisa!.typers]).toEqual([rick!.you]);
		rick!.close();
		h.run(200);
		expect([...lisa!.typers]).toEqual([]);
	});
});
