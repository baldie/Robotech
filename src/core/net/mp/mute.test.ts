/**
 * Mute (#2241, spec sections 7.3 and 10, phase 3): local only. A muted
 * player's lines, quick phrases and typing marker are not shown to the page
 * that muted them, and still reach everyone else; the room is never told.
 * Kept for the life of the seat, so a reconnect inside the hold (#2216) stays
 * muted, and forgotten once the seat is gone: names aren't accounts.
 */
import { describe, expect, it } from 'vitest';
import { createMpClient } from './client';
import { createHarness } from './harness';
import { MP_VERSION, type RoomDown, type RoomUp, type RosterEntry } from './messages';
import type { Link } from './sim';

const said = (lines: readonly { name: string; text: string }[]) =>
	lines.map((l) => `${l.name}: ${l.text}`);

function threePlayers() {
	const h = createHarness({ players: 3, clock: 'host', names: ['Rick', 'Lisa', 'Max'] });
	h.run(100);
	const [rick, lisa, max] = h.clients;
	return { h, rick: rick!, lisa: lisa!, max: max! };
}

describe('a muted sender in the room (#2241, spec section 7.3)', () => {
	it('is not shown to the page that muted them, and still reaches everyone else', () => {
		const { h, rick, lisa, max } = threePlayers();
		rick.mute(lisa.you!, true);
		lisa.say('on my way');
		max.say('copy');
		h.run(200);
		expect(said(rick.chat)).toEqual(['Max: copy']);
		expect(said(max.chat)).toEqual(['Lisa: on my way', 'Max: copy']);
		expect(said(lisa.chat)).toEqual(['Lisa: on my way', 'Max: copy']);
	});

	it('their quick phrases and typing marker too', () => {
		const { h, rick, lisa, max } = threePlayers();
		rick.mute(lisa.you!, true);
		lisa.typing(true, 0);
		h.run(100);
		expect([...rick.typers]).toEqual([]);
		expect([...max.typers]).toEqual([lisa.you]);
		lisa.phrase(3);
		h.run(200);
		expect(said(rick.chat)).toEqual([]);
		expect(said(max.chat)).toEqual(['Lisa: Watch out']);
	});

	it('is local: nobody else learns of it, and the muted player sees nothing change', () => {
		const { h, rick, lisa, max } = threePlayers();
		const up: RoomUp['kind'][] = [];
		const sent = h.links[0]!;
		const send = sent.send.bind(sent);
		(sent as { send: (m: RoomUp) => void }).send = (m) => {
			up.push(m.kind);
			send(m);
		};
		rick.mute(lisa.you!, true);
		rick.mute(max.you!, true);
		rick.mute(max.you!, false);
		expect(up).toEqual([]);
		expect([...rick.muted]).toEqual([lisa.you]);
		expect([...lisa.muted]).toEqual([]);
		expect([...max.muted]).toEqual([]);
	});

	it('muting hides what they already said; unmuting shows their next lines, not the hidden ones', () => {
		const { h, rick, lisa } = threePlayers();
		lisa.say('first');
		h.run(200);
		expect(said(rick.chat)).toEqual(['Lisa: first']);
		lisa.typing(true, 0);
		h.run(100);
		expect([...rick.typers]).toEqual([lisa.you]);
		rick.mute(lisa.you!, true);
		expect(said(rick.chat)).toEqual([]);
		expect([...rick.typers]).toEqual([]);
		lisa.say('hidden');
		h.run(1_200);
		rick.mute(lisa.you!, false);
		expect(rick.muted.size).toBe(0);
		lisa.say('back');
		h.run(200);
		expect(said(rick.chat)).toEqual(['Lisa: back']);
	});

	it('you cannot mute yourself, nor a seat that is not in the world', () => {
		const { rick, lisa } = threePlayers();
		rick.mute(rick.you!, true);
		rick.mute(99, true);
		rick.mute(lisa.you!, true);
		expect([...rick.muted]).toEqual([lisa.you]);
	});
});

/** A page's end of a pipe the test drives by hand. */
function handLink() {
	let hear: ((m: RoomDown) => void) | null = null;
	const link: Link<RoomUp, RoomDown> = {
		send() {},
		onMessage(listener) {
			hear = listener;
			return () => (hear = null);
		},
		onClose() {},
		close() {},
		open: true
	};
	return { link, down: (m: RoomDown) => hear?.(m) };
}

const entry = (id: number, name: string, held?: boolean): RosterEntry => ({
	id,
	name,
	colour: '#3d7bff',
	...(held && { held })
});

describe('mute lasts the life of the seat (#2241, #2216)', () => {
	function page() {
		const { link, down } = handLink();
		const client = createMpClient(link, { name: 'Rick' });
		const roster = [entry(0, 'Rick'), entry(1, 'Lisa')];
		down({ kind: 'welcome', v: MP_VERSION, you: 0, tick: 0, roster, seed: null });
		return { client, down };
	}

	it('a reconnect inside the hold stays muted', () => {
		const { client, down } = page();
		client.mute(1, true);
		// Lisa's link drops: her seat is held.
		down({ kind: 'roster', roster: [entry(0, 'Rick'), entry(1, 'Lisa', true)] });
		expect([...client.muted]).toEqual([1]);
		// She reclaims it with her token: the same seat.
		down({ kind: 'roster', roster: [entry(0, 'Rick'), entry(1, 'Lisa')] });
		down({ kind: 'chat', from: 1, text: 'miss me?' });
		expect(client.chat).toEqual([]);
		expect([...client.muted]).toEqual([1]);
	});

	it('is forgotten once the seat is gone: a newcomer in it is heard', () => {
		const { client, down } = page();
		client.mute(1, true);
		expect([...client.muted]).toEqual([1]);
		down({ kind: 'roster', roster: [entry(0, 'Rick')] });
		expect(client.muted.size).toBe(0);
		down({ kind: 'roster', roster: [entry(0, 'Rick'), entry(1, 'Max')] });
		down({ kind: 'chat', from: 1, text: 'hello' });
		expect(said(client.chat)).toEqual(['Max: hello']);
	});
});
