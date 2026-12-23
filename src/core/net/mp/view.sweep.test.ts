// The slower cases of view.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { diffViews, worldView } from './view';
import { SEARCH, ACTS, poseOf, room, viewOf } from './view.checks';

describe('two clients in one room see one world (#1765)', () => {
	it('agrees in the client-clocked room too (single player today), on a pipe that duplicates and reorders', () => {
		const h = room({
			clock: 'client',
			pipes: { delay: 20, jitter: 15, duplicate: 0.2, reorder: true }
		});
		const a = viewOf(h, 0);
		expect(a.seats.length).toBe(2);
		expect(diffViews(a, viewOf(h, 1))).toEqual([]);
	});
});

describe('the comparison catches a value worked out on one tab (#1765)', () => {
	it('a phone and a desktop in one room: fewer things on its pavement to meet (#2434)', () => {
		const h = room();
		const page = (i: number, lowPower: boolean) =>
			worldView({
				search: SEARCH,
				fresh: () => 1,
				client: h.clients[i]!,
				own: poseOf(i, ACTS - 1),
				lowPower,
				atMs: 2900
			});
		expect(diffViews(page(0, false), page(1, true))).toEqual(['layoutHash']);
	});
});
