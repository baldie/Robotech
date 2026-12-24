import type { Vec3 } from '../math';
import type { Box } from './proxy';
import { floorBelow, type FloorIndex } from './floor';
import { reachOf } from './reach';

/** Grid cell (m): a few steps' flight, and about the size of the SDF-1's middling plates. */
const CELL = 40;
/** A sweep may be pushed off its path by the boxes it meets; it still finds the next ones this far out. */
const SLACK = 30;

/** The boxes a body of `reach` metres could touch on its way `from` → `to`, in the order they were given. */
export type NearBoxes = (from: Vec3, to: Vec3, reach: number, slack?: number) => readonly Box[];

/**
 * A grid over many boxes that never move (#2878, the SDF-1's hull), so a
 * collision step looks at the few round the craft and not at thousands. The
 * order is kept, so a sweep over what it returns ends exactly where one over
 * them all does. Made once for each set.
 */
export function nearBoxes(boxes: readonly Box[]): NearBoxes {
	let near = made.get(boxes);
	if (!near) made.set(boxes, (near = gridOf(boxes)));
	return near;
}

const made = new WeakMap<readonly Box[], NearBoxes>();

function gridOf(boxes: readonly Box[]): NearBoxes {
	const grid = new Map<number, number[]>();
	const cell = (v: number) => Math.floor(v / CELL);
	const key = (x: number, y: number, z: number) =>
		((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);
	const each = (lo: Vec3, hi: Vec3, visit: (k: number) => void) => {
		for (let x = cell(lo.x); x <= cell(hi.x); x++)
			for (let y = cell(lo.y); y <= cell(hi.y); y++)
				for (let z = cell(lo.z); z <= cell(hi.z); z++) visit(key(x, y, z));
	};
	boxes.forEach((b, i) => {
		const { center: c } = b;
		const r = reachOf(b);
		each(
			{ x: c.x - r.x, y: c.y - r.y, z: c.z - r.z },
			{ x: c.x + r.x, y: c.y + r.y, z: c.z + r.z },
			(k) => {
				const list = grid.get(k);
				if (list) list.push(i);
				else grid.set(k, [i]);
			}
		);
	});
	return (from, to, reach, slack = SLACK) => {
		const m = reach + slack;
		const found = new Set<number>();
		each(
			{
				x: Math.min(from.x, to.x) - m,
				y: Math.min(from.y, to.y) - m,
				z: Math.min(from.z, to.z) - m
			},
			{
				x: Math.max(from.x, to.x) + m,
				y: Math.max(from.y, to.y) + m,
				z: Math.max(from.z, to.z) + m
			},
			(k) => {
				for (const i of grid.get(k) ?? []) found.add(i);
			}
		);
		return [...found].sort((a, b) => a - b).map((i) => boxes[i]!);
	};
}

/**
 * `floorBelow` over boxes on a grid, looking `depth` metres down and no
 * farther: past that it finds no floor. For the landing gear over the SDF-1,
 * which cares about the last 60 m.
 */
export function floorNear(near: NearBoxes, depth: number): FloorIndex {
	return {
		below: (x, y, z) => floorBelow(near({ x, y, z }, { x, y: y - depth, z }, 0, 0), x, y, z)
	};
}
