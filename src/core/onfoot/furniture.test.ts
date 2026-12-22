import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import type { Box } from '../collision/proxy';
import { macrossCity } from '../city/levels';
import { furnishOfficeFloor } from '../city/office';
import { pickupsFor, protocultureCounts } from '../city/protoculture';
import { rotateVector } from '../math';
import { boxOf, furnitureBoxes } from './furniture';
import { createPilot, PILOT } from './pilot';
import { walkTo, type Waypoint } from './walk';
import { createFootWorld } from './world';

// The grid city (#664's avenue off): the buildings and spots below were picked in it.
const layout = macrossCity(1, { avenue: false, hull: false });
const proxies = cityProxies(layout);
const plain = createFootWorld(layout, proxies);
const offices = createFootWorld(layout, proxies, { offices: true });
/** Small, tall and every plan. */
const SAMPLE = [0, 1, 2, 14, 23, 50, 120];

/** The metres from (x, z) to a box's plan footprint: 0 inside. */
function distance(b: ReturnType<typeof furnitureBoxes>[number], x: number, z: number): number {
	const q = b.orientation;
	const l = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: x - b.center.x, y: 0, z: z - b.center.z }
	);
	return Math.hypot(Math.max(Math.abs(l.x) - b.half.x, 0), Math.max(Math.abs(l.z) - b.half.z, 0));
}

describe('office furniture as colliders (#374)', () => {
	it('stand where the pieces are drawn, turned the way they face', () => {
		const inside = offices.interior(0);
		const floor = inside.floors[1]!;
		const off: string[] = [];
		for (const p of furnishOfficeFloor(inside, 1)) {
			const b = boxOf(p, floor);
			if (!b) continue;
			const x = rotateVector(b.orientation, { x: 1, y: 0, z: 0 });
			if (Math.hypot(x.x - Math.cos(p.yaw), x.z + Math.sin(p.yaw)) > 1e-6) off.push(p.item);
			if (Math.hypot(b.center.x - p.x, b.center.z - p.z) > 1e-9) off.push(p.item);
		}
		expect(off).toEqual([]);
	});

	it('are in the way with both toggles on, and absent with office off', () => {
		const offenders: string[] = [];
		for (const id of SAMPLE) {
			const inside = offices.interior(id);
			for (let k = 0; k < Math.min(inside.floors.length, 3); k++) {
				const boxes = furnitureBoxes(inside, k);
				if (!boxes.length) continue;
				const b = boxes[0]!;
				const floor = inside.floors[k]!;
				const at = (w: typeof offices) =>
					w
						.near(b.center.x, b.center.z, 1, floor.y - 1, floor.y + 2.5)
						.some(
							(o) => o.center.x === b.center.x && o.center.z === b.center.z && o.half.x === b.half.x
						);
				if (!at(offices)) offenders.push(`${id}/${k} missing`);
				const got = plain.near(b.center.x, b.center.z, 1, floor.y - 1, floor.y + 2.5);
				if (
					got.some((o) =>
						boxes.some(
							(f) => f.center.x === o.center.x && f.center.z === o.center.z && f.half.x === o.half.x
						)
					)
				)
					offenders.push(`${id}/${k} in plain`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('leave the street doors, the stair core door and the protoculture clear', () => {
		const offenders: string[] = [];
		// Few buildings hold protoculture (#439): add three that do.
		const holders = [...protocultureCounts(layout).keys()].slice(0, 3);
		expect(holders.length).toBe(3);
		for (const id of [...SAMPLE, ...holders]) {
			const inside = offices.interior(id);
			const spots: [string, number, number, number][] = [
				['stair door', inside.stair.door[0], inside.stair.door[1], 0.35]
			];
			for (const d of inside.doors)
				if (d.street)
					for (const m of [0, 1])
						spots.push([
							`door+${m}`,
							(d.a[0] + d.b[0]) / 2 - d.out[0] * m,
							(d.a[1] + d.b[1]) / 2 - d.out[1] * m,
							PILOT.radius
						]);
			for (const p of pickupsFor(layout, inside, { offices: true }))
				spots.push([`pickup ${p.id}`, p.x, p.z, 0.3]);
			for (const [name, x, z, r] of spots) {
				const k = name.startsWith('pickup') ? Number(name.split('.')[1]) : 0;
				for (const b of furnitureBoxes(inside, k))
					if (distance(b, x, z) < r) offenders.push(`${id} ${name}`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('stops the pilot at a desk and lets them slide off its edge', () => {
		const inside = offices.interior(736);
		const floor = inside.floors[0]!;
		// The first big piece with a side clear to start from (a lobby's lounge, #1313,
		// is two sofas and a table close together: none of its sides is clear).
		let walked: ReturnType<typeof walkTo> | null = null;
		let desk: Box | null = null;
		for (const box of furnitureBoxes(inside, 0).filter((b) => b.half.x * b.half.z > 0.3)) {
			// Straight at its middle, off-centre, from whichever side has room to start.
			const q = box.orientation;
			const along = rotateVector(q, { x: 0.3, y: 0, z: 0 });
			const near = offices
				.near(box.center.x, box.center.z, 6, floor.y + 0.5, floor.y + 1.6)
				.filter((b) => b.center.y + b.half.y > floor.y + 0.5);
			for (const [sx, sz] of [
				[0, -1],
				[0, 1],
				[-1, 0],
				[1, 0]
			] as const) {
				const back = rotateVector(q, { x: sx * (box.half.x + 2), y: 0, z: sz * (box.half.z + 2) });
				const from = { x: box.center.x + back.x, y: floor.y, z: box.center.z + back.z };
				if (near.some((b) => b !== box && distance(b, from.x, from.z) < 1.5)) continue;
				const into = { x: box.center.x + along.x, z: box.center.z + along.z, within: 0.01 };
				walked = walkTo(createPilot(from, 0), [into], offices, PILOT, { seconds: 8 });
				desk = box;
				break;
			}
			if (desk) break;
		}
		expect(walked, 'a side to come at it from').not.toBeNull();
		const p = walked!.pilot.position;
		expect(distance(desk!, p.x, p.z)).toBeGreaterThan(PILOT.radius - 0.05);
		expect(distance(desk!, p.x, p.z)).toBeLessThan(PILOT.radius + 0.4);
	});

	for (const id of SAMPLE) {
		it(`lets the pilot walk building ${id} from the street door to the stair core`, () => {
			const inside = offices.interior(id);
			const d =
				inside.doors.find((d) => d.street && !d.shop) ?? inside.doors.find((d) => d.street)!;
			const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] as const;
			const from: XZ = [m[0] - d.out[0] * 1.2, m[1] - d.out[1] * 1.2];
			const to: XZ = [inside.stair.door[0], inside.stair.door[1]];
			// Everything standing in the way at body height, as the pilot meets it.
			const all = offices
				.near(from[0], from[1], 90, 0.6, 1.6)
				.filter((b) => b.center.y + b.half.y > 0.5 && b.center.y - b.half.y < 1.6);
			const route = plan(all, from, to);
			expect(route.length, 'a route on the floor plan').toBeGreaterThan(0);
			const path: Waypoint[] = route.map(([x, z]) => ({ x, z, within: 0.45 }));
			const start = createPilot({ x: m[0] + d.out[0] * 3, y: 0, z: m[1] + d.out[1] * 3 }, 0);
			const walked = walkTo(start, path, offices, PILOT, { seconds: 120 });
			expect(walked.reached).toBe(path.length);
		});
	}
});

type XZ = [number, number];
const CELL = 0.25;

/** A route over a grid between two points, clear of `boxes` by the pilot's radius; empty if none. */
function plan(boxes: readonly Box[], from: XZ, to: XZ): XZ[] {
	const clear = (x: number, z: number) => {
		for (const b of boxes) {
			if (
				Math.abs(b.center.x - x) > 12 + b.half.x + b.half.z ||
				Math.abs(b.center.z - z) > 12 + b.half.x + b.half.z
			)
				continue;
			if (distance(b, x, z) < PILOT.radius + 0.08) return false;
		}
		return true;
	};
	const R = 40;
	const n = Math.round((2 * R) / CELL);
	const at = (i: number, j: number): XZ => [from[0] - R + i * CELL, from[1] - R + j * CELL];
	const cache = new Map<number, boolean>();
	const free = (i: number, j: number) => {
		if (i < 0 || j < 0 || i >= n || j >= n) return false;
		const k = j * n + i;
		let f = cache.get(k);
		if (f === undefined) cache.set(k, (f = clear(...at(i, j))));
		return f;
	};
	const cell = (p: XZ) => {
		const ci = Math.round((p[0] - from[0] + R) / CELL),
			cj = Math.round((p[1] - from[1] + R) / CELL);
		for (let r = 0; r <= 4; r++)
			for (let j = cj - r; j <= cj + r; j++)
				for (let i = ci - r; i <= ci + r; i++) if (free(i, j)) return [i, j] as const;
		return null;
	};
	const s = cell(from),
		t = cell(to);
	if (!s || !t) return [];
	const prev = new Map<number, number>([[s[1] * n + s[0], -1]]);
	const queue = [s[1] * n + s[0]];
	const goal = t[1] * n + t[0];
	for (let head = 0; head < queue.length && !prev.has(goal); head++) {
		const k = queue[head]!;
		const i = k % n,
			j = (k - i) / n;
		for (const [di, dj] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			const a = i + di,
				b = j + dj;
			if (!free(a, b) || prev.has(b * n + a)) continue;
			prev.set(b * n + a, k);
			queue.push(b * n + a);
		}
	}
	if (!prev.has(goal)) return [];
	const cells: XZ[] = [];
	for (let k = goal; k >= 0; k = prev.get(k)!) cells.push(at(k % n, (k - (k % n)) / n));
	cells.reverse();
	return cells.filter((_, i) => i % 3 === 0 || i === cells.length - 1);
}
