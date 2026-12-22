/**
 * One world seed a room (#1753): everyone in a room builds the same city.
 * The first window to open the room (the host) gives the room its city seed in
 * its hello; every window that joins takes that seed from its welcome and
 * builds from it, whatever it would have picked alone. A room a server makes
 * (shared worlds, #1548) is handed its seed and never takes one from a client.
 */
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../city/simCity';
import { pickCitySeed } from '../../city/pick';
import { roomCitySearch } from '../mpTabs';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom, type RoomOptions } from './room';
import { createSimTransport } from './sim';
import { isRoomDown, isRoomUp } from './wire';

const hello = (name: string, seed?: number): RoomUp => ({
	kind: 'hello',
	v: MP_VERSION,
	name,
	...(seed === undefined ? {} : { seed })
});
const welcomeSeed = (out: readonly { message: RoomDown }[]) => {
	const w = out.find((o) => o.message.kind === 'welcome')?.message;
	return w && w.kind === 'welcome' ? w.seed : undefined;
};

describe('the room holds one world seed (#1753)', () => {
	it("takes the host's seed from its hello and hands it to every window that joins", () => {
		const room = createRoom();
		expect(welcomeSeed(room.receive(1, hello('Rick', 111)))).toBe(111);
		// The joiner would have built city 222 alone: it is told the host's.
		expect(welcomeSeed(room.receive(2, hello('Lisa', 222)))).toBe(111);
		expect(room.seed).toBe(111);
	});

	it('keeps the seed for its life: a host who leaves takes no city with them', () => {
		const room = createRoom();
		room.receive(1, hello('Rick', 111));
		room.leave(1);
		expect(welcomeSeed(room.receive(2, hello('Lisa', 222)))).toBe(111);
		// A page seated again (a long hidden tab) hears the same seed.
		expect(welcomeSeed(room.receive(2, hello('Lisa', 333)))).toBe(111);
	});

	it('a room made with a seed (a server, shared worlds #1548) never takes one from a client', () => {
		const options: RoomOptions = { seed: 7 };
		const room = createRoom(options);
		expect(welcomeSeed(room.receive(1, hello('Rick', 111)))).toBe(7);
	});

	it('says null until someone gives it a seed', () => {
		const room = createRoom();
		expect(welcomeSeed(room.receive(1, hello('Rick')))).toBeNull();
		expect(welcomeSeed(room.receive(2, hello('Lisa', 222)))).toBe(222);
	});

	it('carries the seed as plain wire data, checked at the door', () => {
		expect(isRoomUp(hello('Rick', 111))).toBe(true);
		expect(isRoomUp(hello('Rick', -4))).toBe(true);
		expect(isRoomUp(hello('Rick'))).toBe(true);
		expect(isRoomUp({ ...hello('Rick'), seed: 1.5 })).toBe(false);
		expect(isRoomUp({ ...hello('Rick'), seed: '111' })).toBe(false);
		expect(isRoomUp({ ...hello('Rick'), seed: Infinity })).toBe(false);
		const welcome = { kind: 'welcome', v: MP_VERSION, you: 1, tick: 0, roster: [], seed: 111 };
		expect(isRoomDown(welcome)).toBe(true);
		expect(isRoomDown(structuredClone(welcome))).toBe(true);
		expect(isRoomDown(JSON.parse(JSON.stringify({ ...welcome, seed: null })))).toBe(true);
		expect(isRoomDown({ ...welcome, seed: 2.5 })).toBe(false);
		const old: Record<string, unknown> = { ...welcome };
		delete old['seed'];
		expect(isRoomDown(old)).toBe(false);
	});
});

/** Two windows on one room: each picks its own city alone, then joins. */
function twoWindows(search: [string, string], fresh: [number, number]) {
	const clock = createManualClock();
	const host = createRoomHost(createRoom());
	const clients = [0, 1].map((i) => {
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, { seed: 9 + i });
		host.connect(pipe.server);
		const own = pickCitySeed(search[i]!, () => fresh[i]!);
		const client = createMpClient(pipe.client, { name: `P${i}`, seed: own });
		// The host's hello reaches the room before the joiner opens its window.
		clock.advance(50);
		return client;
	});
	clock.advance(200);
	return clients.map((c, i) => roomCitySearch(search[i]!, c.seed));
}

/** The seed a window's city is built from; a window in a room never rolls its own (-1). */
const seedOf = (search: string) => pickCitySeed(search, () => -1);

const shape = (search: string) => {
	const layout = cityLayout(search, seedOf(search));
	return {
		buildings: layout.buildings.map((b) => [b.lot, b.archetype, b.parts.length]),
		depots: layout.buildings.filter((b) => b.depot).map((b) => b.lot)
	};
};

describe('two windows in one room build one city (#1753)', () => {
	it('builds identical layouts, the same buildings and the same depots, from the host seed', () => {
		const [a, b] = twoWindows(['?biome=city&mptabs=on', '?biome=city&mptabs=on'], [101, 202]);
		expect(seedOf(a!)).toBe(101);
		expect(seedOf(b!)).toBe(101);
		const host = shape(a!);
		const joiner = shape(b!);
		expect(joiner.buildings).toEqual(host.buildings);
		expect(joiner.depots).toEqual(host.depots);
		expect(host.depots.length).toBeGreaterThan(0);
	});

	it("a pinned ?cityseed= on the host still wins, and a joiner's own pin gives way to it", () => {
		const [a, b] = twoWindows(
			['?biome=city&mptabs=on&cityseed=42', '?biome=city&mptabs=on&cityseed=9'],
			[101, 202]
		);
		expect(new URLSearchParams(a).get('cityseed')).toBe('42');
		expect(new URLSearchParams(b).get('cityseed')).toBe('42');
	});

	it('one window alone still gets a fresh city each visit, and so does a room it opens alone', () => {
		// Single player, no room: a new city every visit, the link untouched.
		const draws = [5, 6];
		expect(pickCitySeed('?biome=city', () => draws.shift()!)).toBe(5);
		expect(pickCitySeed('?biome=city', () => draws.shift()!)).toBe(6);
		expect(roomCitySearch('?biome=city', null)).toBe('?biome=city');
		// Two rooms, each opened by one window: each keeps the city it rolled.
		const [first] = twoWindows(['?mptabs=on', '?mptabs=on'], [301, 0]);
		const [second] = twoWindows(['?mptabs=on', '?mptabs=on'], [302, 0]);
		expect(new URLSearchParams(first).get('cityseed')).toBe('301');
		expect(new URLSearchParams(second).get('cityseed')).toBe('302');
	});
});
