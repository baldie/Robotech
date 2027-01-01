/** Whom a player who is missing in action watches, and from where (#3032; multiplayer spec section 8.2). */
import { describe, expect, it } from 'vitest';
import { length, sub } from '../../math';
import type { RemotePlayer } from './client';
import type { Pose } from './messages';
import { line } from './script.checks';
import { createWatch, upIn, WATCH, type WatchFrame } from './watch';

const seat = (id: number, over: Partial<Pose> = {}, held = false): RemotePlayer => ({
	id,
	name: `Pilot ${id}`,
	colour: '#ffffff',
	pose: { ...line(id, 0), ...over },
	...(held ? { held } : {})
});
const frame = (over: Partial<WatchFrame> = {}): WatchFrame => ({
	ms: WATCH.afterMs,
	others: [seat(2), seat(3), seat(4)],
	up: new Set([2, 3, 4]),
	dtMs: 16,
	...over
});

describe('whom a player who is down watches (#3032)', () => {
	it('nobody while alive or under the MIA stamp, then a teammate until they are back', () => {
		const w = createWatch();
		expect(w.frame(frame({ ms: null }))).toBeNull();
		expect(w.frame(frame({ ms: WATCH.afterMs - 1 }))).toBeNull();
		expect(w.who).toBeNull();
		expect(w.frame(frame())).not.toBeNull();
		expect(w.who?.id).toBe(2);
		expect(w.frame(frame({ ms: null }))).toBeNull();
		expect(w.who).toBeNull();
	});

	it('a tap goes to the next one, round and round', () => {
		const w = createWatch();
		const seen = Array.from({ length: 4 }, () => {
			w.frame(frame());
			const id = w.who?.id;
			w.next();
			return id;
		});
		expect(seen).toEqual([2, 3, 4, 2]);
		expect(w.many).toBe(true);
	});

	it('one who goes down, drops or leaves is watched no more: the next is', () => {
		const w = createWatch();
		w.frame(frame());
		w.frame(frame({ up: new Set([3, 4]) }));
		expect(w.who?.id).toBe(3);
		w.frame(frame({ others: [seat(3, {}, true), seat(4)] }));
		expect(w.who?.id).toBe(4);
		expect(w.many).toBe(false);
		// With nobody up there is nobody to watch: the MIA screen again.
		expect(w.frame(frame({ up: new Set() }))).toBeNull();
		expect(w.who).toBeNull();
	});

	it('the view says who is up: not one missing in action, nor one not in the world yet', () => {
		const at = { foot: null, car: null, boost: false };
		const roster = ['a', 'b', 'c'].map((player, i) => ({
			id: i + 1,
			name: player,
			colour: '#ffffff',
			player
		}));
		const players = { a: { ...at, mia: false }, b: { ...at, mia: true } };
		expect([...upIn(players, roster)]).toEqual([1]);
	});

	it('excludes a teammate down in a U.N. Spacy hangar (#4428)', () => {
		const at = { foot: null, car: null, boost: false };
		const roster = ['a', 'b', 'c'].map((player, i) => ({
			id: i + 1,
			name: player,
			colour: '#ffffff',
			player
		}));
		const players = { a: { ...at, mia: false }, b: { hangar: 0 }, c: { ...at, mia: true } };
		expect([...upIn(players, roster)]).toEqual([1]);
	});
});

describe('the eye behind them (#3032)', () => {
	const eyeFor = (pose: Partial<Pose>, over: Partial<WatchFrame> = {}) => {
		const others = [seat(2, pose)];
		const view = createWatch().frame(frame({ others, ...over }));
		expect(view).not.toBeNull();
		return { view: view!, at: others[0]!.pose };
	};

	it('stands behind and above, looking at them, nearer to a pilot than to a Veritech', () => {
		const craft = eyeFor({});
		const pilot = eyeFor({ body: 'pilot' });
		for (const { view, at } of [craft, pilot]) {
			expect(view.eye.z).toBeLessThan(at.z);
			expect(view.eye.y).toBeGreaterThan(at.y);
			expect(length(sub(view.target, at))).toBeLessThan(3);
			expect(view.up).toEqual({ x: 0, y: 1, z: 0 });
		}
		expect(length(sub(pilot.view.eye, pilot.at))).toBeLessThan(10);
		expect(length(sub(craft.view.eye, craft.at))).toBeGreaterThan(20);
	});

	it('comes in short of a wall behind them', () => {
		const { view, at } = eyeFor({}, { cast: () => 12 });
		expect(length(sub(view.eye, at))).toBeLessThan(12);
	});

	it('turns after them, never at once', () => {
		const w = createWatch();
		const ahead = w.frame(frame())!;
		expect(ahead).not.toBeNull();
		const about = { qy: 1, qw: 0 };
		const next = w.frame(frame({ others: [seat(2, about)] }))!;
		expect(length(sub(next.eye, ahead.eye))).toBeLessThan(10);
		let last = next;
		for (let i = 0; i < 300; i++) last = w.frame(frame({ others: [seat(2, about)] }))!;
		expect(last.eye.z).toBeGreaterThan(line(2, 0).z);
	});
});
