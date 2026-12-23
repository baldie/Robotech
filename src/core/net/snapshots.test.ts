import { describe, expect, it } from 'vitest';
import type { WorldEvent } from '../players/events';
import { createWorld, joinWorld, stepWorld } from '../players/world';
import { handsOnly, createLatches, latch, replayInput } from './input';
import { throughJson } from './json.checks';
import { flyer, OPEN_AIR, wander } from './predict.checks';
import {
	createSnapReceiver,
	createSnapSender,
	HISTORY_TICKS,
	OWN_FIELDS,
	type SnapSenderOptions,
	type Snapshot
} from './snapshots';
import { viewOf, type View } from './view';

/**
 * Snapshots against the one the client says it has (#2433; multiplayer spec
 * section 4.5). `mp/worldHarness` runs them over the whole pipe table
 * (`worldSnaps.test.ts`).
 */

/** What the server sends player 0 of a world of two, every third tick: `views[n]` at tick `3n`. */
const views: readonly View[] = (() => {
	const latches = createLatches();
	let world = joinWorld(createWorld(flyer(0), 'p0'), 'p1', flyer(1));
	const seen: View[] = [viewOf(world, 'p0', OPEN_AIR)];
	for (let t = 1; t <= 180; t++) {
		const hands = (i: number) => {
			const pending = latches.of(`p${i}`);
			const record = wander(i, t);
			latch(pending, record);
			return replayInput(pending, handsOnly(record));
		};
		world = stepWorld(world, { p0: hands(0), p1: hands(1) }, OPEN_AIR).world;
		if (t % 3 === 0) seen.push(viewOf(world, 'p0', OPEN_AIR));
	}
	return seen;
})();
const wire = (n: number) => throughJson(views[n]!);

/** A sender and a receiver; `pass` sends view `n` and hands it over, `lost` sends it to nobody. */
function pair(options: SnapSenderOptions = {}) {
	const sender = createSnapSender(options);
	const receiver = createSnapReceiver();
	const lost = (n: number): Snapshot => throughJson(sender.send(3 * n, views[n]!));
	return {
		sender,
		receiver,
		lost,
		pass(n: number, ack = true) {
			const snap = lost(n);
			const got = receiver.take(snap);
			if (ack) sender.acked(receiver.tick);
			return { snap, got };
		}
	};
}
const event = (kind: string) => ({ kind, who: null, at: null }) as unknown as WorldEvent;

describe('a snapshot (#2433)', () => {
	it('is whole until one is acknowledged, then what changed since that one', () => {
		const p = pair();
		expect(p.pass(0, false).snap).toEqual({ tick: 0, events: [], base: null, view: wire(0) });
		expect(p.pass(1, false).snap.base).toBeNull();
		p.sender.acked(p.receiver.tick);
		const { snap, got } = p.pass(2);
		expect(snap.base).toBe(3);
		expect(got?.view).toEqual(wire(2));
		expect(JSON.stringify(snap).length).toBeLessThan(JSON.stringify(views[2]).length * 0.8);
	});

	it('that is whole, after any chain of deltas, is the state the chain came to', () => {
		const p = pair();
		for (let n = 0; n < views.length; n++) {
			const { got } = p.pass(n);
			if (n % 10) continue;
			const joiner = createSnapReceiver().take(
				throughJson(createSnapSender().send(3 * n, views[n]!))
			);
			expect(joiner?.view, `view ${n}`).toEqual(wire(n));
			expect(got?.view, `view ${n}`).toEqual(joiner?.view);
		}
	});

	it.each([1, 2, 7])('%i lost in a row: the next one to arrive is the server’s view', (gone) => {
		const p = pair();
		for (let n = 0; n < 5; n++) p.pass(n);
		for (let n = 5; n < 5 + gone; n++) p.lost(n);
		const { snap, got } = p.pass(5 + gone);
		expect(snap.base).toBe(12);
		expect(got?.view).toEqual(wire(5 + gone));
	});

	it('is against the one last acknowledged, however late the word for it', () => {
		const p = pair();
		for (let n = 0; n < 40; n++) {
			const { snap, got } = p.pass(n, false);
			expect(got?.view, `view ${n}`).toEqual(wire(n));
			expect(snap.base).toBe(n < 5 ? null : 3 * (n - 5));
			if (n >= 4) p.sender.acked(3 * (n - 4));
		}
	});

	it('is whole again once the one acknowledged is too old', () => {
		const p = pair();
		p.pass(0);
		const last = HISTORY_TICKS / 3;
		for (let n = 1; n < last; n++) p.lost(n);
		expect(p.lost(last).base).toBe(0);
		const { snap, got } = p.pass(last + 1);
		expect(snap.base).toBeNull();
		expect(got?.view).toEqual(wire(last + 1));
		expect(p.pass(last + 2).snap.base).toBe(3 * (last + 1));
	});

	it('is not moved by a word for one never sent, nor by an older word after a newer', () => {
		const p = pair();
		for (let n = 0; n < 4; n++) p.pass(n);
		for (const said of [3, 7, 9000, -3, null]) p.sender.acked(said);
		expect(p.lost(4).base).toBe(9);
	});

	it('that comes twice, or after a newer one, says nothing', () => {
		const p = pair();
		p.pass(0);
		const [old, next] = [p.lost(1), p.lost(2)];
		expect(p.receiver.take(next)?.view).toEqual(wire(2));
		expect(p.receiver.take(next)).toBeNull();
		expect(p.receiver.take(old)).toBeNull();
		expect(p.receiver.tick).toBe(6);
	});

	it('against one the client does not have is not taken, and not acknowledged', () => {
		const p = pair();
		for (let n = 0; n < 3; n++) p.pass(n);
		const other = createSnapReceiver();
		expect(other.take(p.lost(3))).toBeNull();
		expect(other.tick).toBeNull();
		expect(p.pass(4).got?.view).toEqual(wire(4));
	});

	it('says the player’s own record whole and to the last digit, every time', () => {
		const p = pair();
		p.pass(0);
		const { snap } = p.pass(1);
		const said = snap.base === null ? {} : snap.delta;
		const view = wire(1) as unknown as Record<string, unknown>;
		const own = Object.keys(view).filter((k) => OWN_FIELDS.has(k));
		expect(own).toEqual(expect.arrayContaining(['craft', 'shield', 'gun', 'death']));
		for (const k of own) {
			const v = view[k];
			expect(said[k], k).toEqual(typeof v === 'object' && v !== null ? [v] : v);
		}
	});

	it('carries what happened until it is acknowledged, and it is heard once, in order', () => {
		const p = pair({ lossy: true });
		const heard: string[] = [];
		const told: string[] = [];
		for (let n = 0; n < 30; n++) {
			for (const t of [3 * n - 1, 3 * n]) {
				p.sender.happened(t, t % 2 ? [event(`e${t}`)] : []);
				if (t % 2) told.push(`e${t}`);
			}
			const snap = p.lost(n);
			if (n % 4 === 2) continue;
			for (const { events } of p.receiver.take(snap)?.events ?? [])
				heard.push(...events.map((e) => e.kind));
			if (n % 3 === 0) p.sender.acked(p.receiver.tick);
		}
		expect(heard).toEqual(told);
		p.sender.acked(p.receiver.tick);
		expect(p.lost(30).events).toEqual([]);
	});

	it('says what happened once on a pipe that loses nothing', () => {
		const p = pair();
		p.sender.happened(2, [event('gun')]);
		expect(p.pass(1, false).got?.events).toEqual([{ tick: 2, events: [event('gun')] }]);
		expect(p.pass(2, false).snap.events).toEqual([]);
	});
});
