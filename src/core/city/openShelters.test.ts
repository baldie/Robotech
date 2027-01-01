// A bus shelter, a bandstand and a rotunda are solid only where they are drawn
// (#4222): each stood as its whole bounding box, so the pilot stopped dead at
// open sides. Their own frame is the drawn one (the pack's x mirrored): the
// shelter's back wall is at +z, its open front at -z.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { describe, expect, it } from 'vitest';
import { kitTriangles } from '../../../tools/assets/towerSolid';
import type { Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { createPilot, PILOT, STAND_STILL, stepPilot, turnBetween } from '../onfoot/pilot';
import { createFootWorld } from '../onfoot/world';
import { footBoxes, groundBoxes } from '../world/city';
import { LAYER } from '../world/layers';
import type { Placement } from './dressing';
import { itemSize, type ItemRef } from './kits';
import { dressedCity } from './solids.checks';
import { kitBoxes } from './solids';

const { layout, placements, world } = dressedCity(7);
const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });

type Spot = readonly [x: number, z: number];

/** A spot of `p`'s own frame out in the city, and back. */
const out = (p: Placement, [x, z]: Spot) => ({
	x: p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
	z: p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw)
});
const into = (p: Placement, at: { x: number; z: number }): Spot => {
	const [dx, dz] = [at.x - p.x, at.z - p.z];
	const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
	return [dx * c - dz * s, dx * s + dz * c];
};
/** The spot `r` m out from the middle, `deg` round from the front. */
const round = (deg: number, r: number): Spot => [
	Math.sin((deg * Math.PI) / 180) * r,
	Math.cos((deg * Math.PI) / 180) * r
];

/** The city's `item`s with nothing else of the pilot's standing within `room` m of their sides. */
function clear(item: ItemRef, room: number): Placement[] {
	const others = world.boxes.filter(
		(e) => e.layers & (LAYER.DRESSING | LAYER.POST | LAYER.CAR | LAYER.BUILDING | LAYER.STRUCTURE)
	);
	const reach = itemSize(item)[0] / 2 + room;
	return placements.filter(
		(p) =>
			p.item === item &&
			!others.some(
				({ box: b, placement }) =>
					placement !== p &&
					b.center.y - b.half.y < p.y + 4 &&
					b.center.y + b.half.y > p.y + 0.3 &&
					Math.hypot(b.center.x - p.x, b.center.z - p.z) < reach + Math.hypot(b.half.x, b.half.z)
			)
	);
}

/** Where a pilot set down at `from` gets to heading for `to`, in `p`'s frame, its feet over `p`'s foot. */
function walk(p: Placement, from: Spot, to: Spot, jump = false) {
	const start = out(p, from);
	const goal = out(p, to);
	let pilot = { ...createPilot({ ...start, y: p.y + 0.5 }, 0), grounded: false };
	for (let i = 0; i < 6 * 60; i++) {
		const { x, y, z } = pilot.position;
		const [dx, dz] = [goal.x - x, goal.z - z];
		const input =
			i < 60 || Math.hypot(dx, dz) < 0.1
				? STAND_STILL
				: {
						...STAND_STILL,
						forward: 1,
						turn: turnBetween(pilot.yaw, Math.atan2(dx, dz)),
						jump: jump && pilot.grounded && y - p.y < 0.6
					};
		const near = foot.near(x, z, 2.5, y - 3, y + PILOT.height + 3);
		pilot = stepPilot(pilot, input, STEP_MS, PILOT, near).pilot;
	}
	const [x, z] = into(p, pilot.position);
	return { x, z, y: pilot.position.y - p.y, off: Math.hypot(x - to[0], z - to[1]) };
}

const alone = (item: ItemRef, yaw = 0): Placement => ({
	item,
	x: 0,
	y: 0,
	z: 0,
	yaw,
	scale: 1,
	prop: -1
});

/** How far a point is outside a box, 0 inside it. */
function gap(b: Box, x: number, y: number, z: number): number {
	const { x: qx, y: qy, z: qz, w } = b.orientation;
	const l = rotateVector(
		{ x: -qx, y: -qy, z: -qz, w },
		{ x: x - b.center.x, y: y - b.center.y, z: z - b.center.z }
	);
	return Math.hypot(
		Math.max(0, Math.abs(l.x) - b.half.x),
		Math.max(0, Math.abs(l.y) - b.half.y),
		Math.max(0, Math.abs(l.z) - b.half.z)
	);
}

describe('a bus shelter, a bandstand and a rotunda are open where they are drawn open (#4222)', () => {
	it('lets the pilot into a bus shelter by its front', () => {
		const shelters = clear('megaprops/shelter', 0.8).slice(0, 5);
		expect(shelters.length).toBeGreaterThan(2);
		for (const p of shelters) expect(walk(p, [-0.3, -1.6], [-0.3, -0.25]).off).toBeLessThan(0.15);
	});

	it('stops the pilot at a bus shelter’s back, its ends and its bench', () => {
		for (const p of clear('megaprops/shelter', 0.8).slice(0, 5)) {
			expect(walk(p, [-0.3, 1.6], [-0.3, 0]).z).toBeGreaterThan(0.63 + PILOT.radius);
			expect(walk(p, [2.4, 0.1], [-0.3, 0.1]).x).toBeGreaterThan(1.04 + PILOT.radius);
			expect(walk(p, [-2.4, 0], [-0.3, 0]).x).toBeLessThan(-1.62 - PILOT.radius);
			expect(walk(p, [-0.3, -1.6], [-0.3, 0.3]).z).toBeLessThan(0.17 - PILOT.radius);
		}
	});

	it('lets the pilot jump up onto a bandstand between its posts, and only jump', () => {
		const stands = clear('rcprops/bandstand', 1.5);
		expect(stands.length).toBeGreaterThan(0);
		for (const p of stands) {
			// A post stands every 45 degrees and a low rail post halfway between.
			const up = walk(p, round(11, 6.8), [0, 0], true);
			expect(up.off).toBeLessThan(0.15);
			expect(up.y).toBeCloseTo(0.9, 2);
			const low = walk(p, round(11, 6.8), [0, 0]);
			expect(Math.hypot(low.x, low.z)).toBeGreaterThan(5.4 * Math.cos(Math.PI / 8));
			// The drawn floor's flat side, not its bounding box's.
			const side = walk(p, round(22.5, 6.8), [0, 0]);
			expect(Math.hypot(side.x, side.z)).toBeLessThan(5.4);
		}
	});

	it('lets the pilot up a rotunda’s steps between its columns, and stops at a column', () => {
		const rotundas = clear('rcprops/rotunda', 1.5);
		expect(rotundas.length).toBeGreaterThan(0);
		for (const p of rotundas) {
			for (const deg of [22.5, 112.5, 202.5, 292.5]) {
				const inside = walk(p, round(deg, 6.4), [0, 0]);
				expect(inside.off).toBeLessThan(0.15);
				expect(inside.y).toBeCloseTo(0.5, 2);
			}
			// Straight at a column's middle, not past it.
			const [cx, cz] = round(45, 4.2);
			const at = walk(p, round(45, 6.4), [cx, cz]);
			expect(Math.hypot(at.x - cx, at.z - cz)).toBeGreaterThan(PILOT.radius + 0.15);
		}
	});

	it('has a box at everything drawn a pilot can reach, turned with the item', async () => {
		for (const [kit, id, top] of [
			// Its bus sign, over head height at its end, is a thin plate and is left out.
			['megaprops', 'shelter', 2.3],
			['rcprops', 'bandstand', 4.2],
			['rcprops', 'rotunda', 4.5]
		] as const) {
			const tris = (await kitTriangles(kit)).get(id)!;
			for (const yaw of [0, 0.7]) {
				const p = alone(`${kit}/${id}`, yaw);
				const boxes = kitBoxes(p);
				let worst = 0;
				for (let i = 0; i < tris.length; i += 3) {
					const y = tris[i + 1]!;
					if (y > top) continue;
					const { x, z } = out(p, [-tris[i]!, tris[i + 2]!]);
					worst = Math.max(worst, Math.min(...boxes.map((b) => gap(b, x, y, z))));
				}
				// A column's moulded foot and head stand 0.12 m proud of its shaft.
				expect(worst, `${id} at ${yaw}`).toBeLessThan(0.13);
			}
		}
	});

	it('keeps their roofs over them, so nothing falls through', () => {
		for (const [item, y] of [
			['megaprops/shelter', 2.47],
			['rcprops/bandstand', 4.3],
			['rcprops/rotunda', 4.9]
		] as const) {
			const over = kitBoxes(alone(item));
			for (const x of [-1, 0, 1]) expect(Math.min(...over.map((b) => gap(b, x, y, 0)))).toBe(0);
			// And air under it, at head height.
			expect(Math.min(...over.map((b) => gap(b, 0, 1.6, -0.2)))).toBeGreaterThan(0.3);
		}
	});
});
