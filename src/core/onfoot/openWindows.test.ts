import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
import type { Box } from '../collision/proxy';
import { createPilot, PILOT, STAND_STILL, stepPilot } from './pilot';
import { crossesPane, cutOpenings, OPENING, openWindows, paneIndex } from './openWindows';

/** A 2 x 1.5 m window, 1 m up, in a wall along x facing -z at z = 0. */
const pane: Pane = {
	id: '0.0.0.1.1',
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
const flat = { x: 0, y: 0, z: 0, w: 1 };
const wall: Box = {
	center: { x: 10, y: 2, z: 0.175 },
	half: { x: 5, y: 2, z: 0.175 },
	orientation: flat
};
/** The same wall, its own z running along it. */
const turned: Box = {
	...wall,
	half: { x: 0.175, y: 2, z: 5 },
	orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
};
const shell: Box = {
	center: { x: 10, y: 2, z: 5 },
	half: { x: 5, y: 2, z: 5 },
	orientation: flat
};
const inside = (b: Box, x: number, y: number) => {
	const long = b.orientation === flat ? b.half.x : b.half.z;
	return Math.abs(x - b.center.x) < long - 1e-6 && Math.abs(y - b.center.y) < b.half.y - 1e-6;
};

describe('broken windows as ways in (#2896)', () => {
	it.each([
		['along x', wall],
		['along its own z', turned]
	])('cuts the wall round the glass, and nowhere else (%s)', (_, box) => {
		const cut = cutOpenings([box], [pane]);
		const solid = (x: number, y: number) => cut.some((b) => inside(b, x, y));
		expect([solid(10, 1.75), solid(9.05, 1.05), solid(10.95, 2.45)]).toEqual([false, false, false]);
		// A hand over the glass too, for the helmet.
		expect(solid(10, 2.5 + OPENING.over / 2)).toBe(false);
		for (const [x, y] of [
			[8.9, 1.75],
			[11.1, 1.75],
			[10, 0.9],
			[10, 2.8],
			[6, 2]
		] as const)
			expect(solid(x, y), `${x},${y}`).toBe(true);
	});

	it('leaves a whole building’s shell alone, and a wall the window is not in', () => {
		const across: Box = { ...wall, center: { x: 10, y: 2, z: 3 } };
		expect(cutOpenings([wall, shell, across], [pane]).slice(-2)).toEqual([shell, across]);
		expect(cutOpenings([wall], [pane])).not.toContain(wall);
	});

	it('opens a window in the world once the run has it broken', () => {
		const index = paneIndex([pane]);
		expect(index.near(10, -1, 2)).toEqual([pane]);
		expect(index.near(30, -1, 2)).toEqual([]);
		const world = { near: () => [wall] };
		const at = (ids: string[]) => openWindows(world, index, new Set(ids)).near(10, -1, 2, 0, 3);
		expect(at([])).toEqual([wall]);
		expect(at(['other'])).toEqual([wall]);
		expect(at([pane.id]).length).toBeGreaterThan(1);
	});

	it('knows where a line goes through the glass, from either side', () => {
		const from = { x: 10, y: 1.75, z: -4 };
		expect(crossesPane(pane, from, { x: 0, y: 0, z: 1 })).toBeCloseTo(4);
		expect(crossesPane(pane, { ...from, z: 3 }, { x: 0, y: 0, z: -1 })).toBeCloseTo(3);
		expect(crossesPane(pane, { ...from, x: 12 }, { x: 0, y: 0, z: 1 })).toBeNull();
		expect(crossesPane(pane, from, { x: 0, y: 0, z: -1 })).toBeNull();
	});

	it('lets somebody on a sill they climbed walk off it down any drop, and a pane to the floor keeps its edge (#4506)', () => {
		// Up on the fourth floor, walking out over the sill: its top `sill` m over the floor.
		const out = (sill: number) => {
			const up = { ...pane, y: 12 + sill + pane.height / 2 };
			const storey: Box = { ...wall, center: { ...wall.center, y: 14 } };
			const boxes = cutOpenings([storey], [up]);
			let pilot = createPilot({ x: 10, y: 12 + sill, z: 0.17 }, Math.PI);
			for (let t = 0; t < 30; t++)
				pilot = stepPilot(pilot, { ...STAND_STILL, forward: 1 }, 1000 / 60, PILOT, boxes).pilot;
			return pilot.position.z;
		};
		expect(out(1.05)).toBeLessThan(-0.5);
		expect(out(0.25)).toBeGreaterThan(-0.01);
	});
});
