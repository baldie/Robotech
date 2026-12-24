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

/** Grid cell (m) of `nearColumns`: a machine's legs span one or two. */
const COLUMN = 16;
/** A box wider than this on plan (m, half) stands on the always-list: the street, the hold's slabs. */
const WIDE = 200;

/** The boxes whose plan comes within `reach` metres of (x, z) on either axis, and maybe a few more, in the order they were given. */
export type NearColumns = (x: number, z: number, reach: number) => readonly Box[];

/**
 * A grid on plan alone (#2999), for what stands on the city: its legs, its
 * floor, its head-room. Height is left out on purpose. A building coming down
 * moves its boxes in place (core/city/ruin `sinkBoxes`), but only down and only
 * inside the plan they stood on, so the grid stays right through a fall, where
 * one with height in it would not. Make it while the city stands whole. Made
 * once for each set.
 */
export function nearColumns(boxes: readonly Box[]): NearColumns {
	let near = columns.get(boxes);
	if (!near) columns.set(boxes, (near = columnsOf(boxes)));
	return near;
}

const columns = new WeakMap<readonly Box[], NearColumns>();

function columnsOf(boxes: readonly Box[]): NearColumns {
	const always: number[] = [];
	const grid = new Map<number, number[]>();
	const cell = (v: number) => Math.floor(v / COLUMN);
	const key = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768);
	boxes.forEach((b, i) => {
		const { center: c } = b;
		const r = reachOf(b);
		if (r.x > WIDE || r.z > WIDE) {
			always.push(i);
			return;
		}
		for (let x = cell(c.x - r.x - 1e-6); x <= cell(c.x + r.x + 1e-6); x++)
			for (let z = cell(c.z - r.z - 1e-6); z <= cell(c.z + r.z + 1e-6); z++) {
				const k = key(x, z);
				const list = grid.get(k);
				if (list) list.push(i);
				else grid.set(k, [i]);
			}
	});
	// A machine stands in the same cells for many steps: the last answer is kept.
	let kept: { x0: number; x1: number; z0: number; z1: number; boxes: readonly Box[] } | null = null;
	return (x, z, reach) => {
		const x0 = cell(x - reach),
			x1 = cell(x + reach),
			z0 = cell(z - reach),
			z1 = cell(z + reach);
		if (kept && kept.x0 === x0 && kept.x1 === x1 && kept.z0 === z0 && kept.z1 === z1)
			return kept.boxes;
		const found = new Set(always);
		for (let cx = x0; cx <= x1; cx++)
			for (let cz = z0; cz <= z1; cz++) for (const i of grid.get(key(cx, cz)) ?? []) found.add(i);
		const near = [...found].sort((a, b) => a - b).map((i) => boxes[i]!);
		kept = { x0, x1, z0, z1, boxes: near };
		return near;
	};
}
