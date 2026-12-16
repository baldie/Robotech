/**
 * Joining the room before the city is built (#1753, #1770), on the
 * BroadcastChannel / Web Locks pipe (Chrome for Android: no SharedWorker).
 * The room's channel is answered only once a page holds the lock, which comes
 * later than the page's first hello: that hello is lost, and the page must
 * still be seated, and build the room's city, well inside the 4 s wait.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoomHost } from '../../core/net/mp/host';
import { MP_VERSION, type RoomUp } from '../../core/net/mp/messages';
import { createRoom } from '../../core/net/mp/room';
import { serveBroadcast, type Channel } from '../../core/net/mp/tabPipe';
import { joinMpRoom } from './tabs';

const CHANNEL = 'robotech-mptabs';

/** A BroadcastChannel: every other instance of the same name hears a copy, later, never the sender. */
const buses = new Map<string, Set<FakeChannel>>();
class FakeChannel implements Channel {
	private readonly listeners = new Set<(event: { readonly data: unknown }) => void>();
	constructor(private readonly name: string) {
		let bus = buses.get(name);
		if (!bus) buses.set(name, (bus = new Set()));
		bus.add(this);
	}
	postMessage(message: unknown) {
		const data = structuredClone(message);
		for (const other of buses.get(this.name) ?? [])
			if (other !== this) setTimeout(() => other.hear(data), 0);
	}
	addEventListener(_: 'message', listener: (event: { readonly data: unknown }) => void) {
		this.listeners.add(listener);
	}
	removeEventListener(_: 'message', listener: (event: { readonly data: unknown }) => void) {
		this.listeners.delete(listener);
	}
	close() {
		buses.get(this.name)?.delete(this);
	}
	private hear(data: unknown) {
		if (buses.get(this.name)?.has(this)) for (const l of [...this.listeners]) l({ data });
	}
}

/** Web Locks whose grant the test holds back: the room opens when the test says. */
function fakeLocks() {
	const waiting: (() => unknown)[] = [];
	return {
		request(_: string, callback: () => unknown) {
			waiting.push(callback);
			return new Promise(() => {});
		},
		grant() {
			waiting.shift()?.();
		}
	};
}

/** Every hello a page sent on the channel, with the page's id. */
function hellos(): { id: string; m: Extract<RoomUp, { kind: 'hello' }> }[] {
	const seen: { id: string; m: Extract<RoomUp, { kind: 'hello' }> }[] = [];
	new FakeChannel(CHANNEL).addEventListener('message', ({ data }) => {
		const e = data as { up?: string; m?: RoomUp };
		if (typeof e.up === 'string' && e.m?.kind === 'hello') seen.push({ id: e.up, m: e.m });
	});
	return seen;
}

/** What the seed promise has said by now: undefined while it waits. */
function watch(seed: Promise<number | null>) {
	const out: { seed?: number | null } = {};
	void seed.then((s) => (out.seed = s));
	return out;
}

let locks: ReturnType<typeof fakeLocks>;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
	buses.clear();
	locks = fakeLocks();
	vi.stubGlobal('SharedWorker', undefined);
	vi.stubGlobal('BroadcastChannel', FakeChannel);
	vi.stubGlobal('navigator', { locks });
});
afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('joining the room over the BroadcastChannel pipe (#1770)', () => {
	it('a first hello lost before the room opens is said again: the page is seated with its own seed within a second, not after the 4 s wait', async () => {
		const join = joinMpRoom(111);
		const got = watch(join.seed);
		// Nobody holds the lock yet: the hello went to an empty channel.
		await vi.advanceTimersByTimeAsync(50);
		expect(join.client?.you).toBeNull();
		locks.grant();
		await vi.advanceTimersByTimeAsync(1100);
		expect(got.seed).toBe(111);
		expect(join.client?.you).not.toBeNull();
	});

	it('a page that waited out the 4 s and built its own city offers that city when a late welcome seats it, never the room seed it did not build', async () => {
		const sent = hellos();
		const join = joinMpRoom(222);
		const got = watch(join.seed);
		await vi.advanceTimersByTimeAsync(4100);
		// No room answered in time: the page builds city 222.
		expect(got.seed).toBeNull();
		// A room with another city opens late and seats it.
		serveBroadcast(new FakeChannel(CHANNEL), createRoomHost(createRoom({ seed: 111 })));
		await vi.advanceTimersByTimeAsync(1100);
		expect(join.client?.you).not.toBeNull();
		// Let go and seated again (a long hidden tab), it offers the city it built.
		const id = sent[0]!.id;
		new FakeChannel(CHANNEL).postMessage({ down: id, m: { kind: 'refused', why: 'gone' } });
		await vi.advanceTimersByTimeAsync(10);
		expect(sent.at(-1)!.m.seed).toBe(222);
	});

	it('a page the room refuses (full) builds its own city at once, not after the 4 s wait', async () => {
		// A room that answers every hello with full.
		const room = new FakeChannel(CHANNEL);
		room.addEventListener('message', ({ data }) => {
			const e = data as { up?: string; m?: RoomUp };
			if (typeof e.up === 'string' && e.m?.kind === 'hello')
				room.postMessage({ down: e.up, m: { kind: 'refused', why: 'full' } });
		});
		const join = joinMpRoom(333);
		const got = watch(join.seed);
		await vi.advanceTimersByTimeAsync(1100);
		expect(join.client?.refused).toBe('full');
		expect(got.seed).toBeNull();
	});

	it('the hello carries the version the room checks', async () => {
		const sent = hellos();
		joinMpRoom(444);
		await vi.advanceTimersByTimeAsync(10);
		expect(sent[0]!.m).toMatchObject({ kind: 'hello', v: MP_VERSION, seed: 444 });
	});
});
