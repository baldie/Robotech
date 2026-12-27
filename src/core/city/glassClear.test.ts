import { describe, expect, it } from 'vitest';
import type { Pane } from './glass';
import { panesPassed } from './glassClear';

/** A 2 x 1.5 m window, 1 m up, in a wall along x facing -z at z = 0. */
const pane: Pane = {
	id: '0.0.0.0.0',
	x: 10,
	y: 1.75,
	z: 0,
	along: [1, 0],
	out: [0, -1],
	width: 2,
	height: 1.5,
	shop: false,
	ground: 0,
	variant: 0,
	seed: 0
};
const TALL = 1.75;
const passed = (from: [number, number, number], to: [number, number, number]) =>
	panesPassed(
		[pane],
		{ x: from[0], y: from[1], z: from[2] },
		{ x: to[0], y: to[1], z: to[2] },
		TALL
	).map((p) => p.id);

describe('going through a broken window (#3389)', () => {
	it('is crossing its glass, from the street or from the room', () => {
		expect(passed([10, 1, -0.1], [10, 1, 0.1])).toEqual([pane.id]);
		expect(passed([10.4, 1, 0.1], [10.3, 1.1, -0.1])).toEqual([pane.id]);
		// Stopped with the middle just on the glass, and on through it the step after: once.
		expect([...passed([10, 1, -0.1], [10, 1, 0]), ...passed([10, 1, 0], [10, 1, 0.1])]).toEqual([
			pane.id
		]);
	});

	it('is never coming up to it, going by it, or a jump beside, over or under it', () => {
		// Read beside a crossing, so nothing at all passing is no pass.
		const tries = {
			through: passed([10, 1, -0.1], [10, 1, 0.1]),
			'up to it': passed([10, 1, -0.5], [10, 1, -0.31]),
			'along the wall': passed([9, 1, -0.3], [11, 1, -0.3]),
			beside: passed([11.2, 1, -0.1], [11.2, 1, 0.1]),
			over: passed([10, 3, -0.1], [10, 3, 0.1]),
			under: passed([10, -1.2, -0.1], [10, -1.2, 0.1]),
			// Put down elsewhere (a new run, a lift): nobody went through anything.
			moved: passed([10, 1, -40], [10, 1, 40])
		};
		expect(Object.entries(tries).flatMap(([name, got]) => (got.length ? [name] : []))).toEqual([
			'through'
		]);
	});
});
