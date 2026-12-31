// An overturned dumpster is solid where it is drawn (#4214): its box stood half
// a dumpster behind the shell, so the open-mouthed front was walked and shot
// through and an unseen block stood behind it. Its own frame: mouth +z.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { describe, expect, it } from 'vitest';
import { kitTriangles } from '../../../tools/assets/towerSolid';
import type { Placement } from '../city/dressing';
import { kitBoxes } from '../city/solids';
import * as onFoot from '../onfoot';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { hands, walking } from '../players/hands.checks';
import type { Run } from '../run';
import { begin, last, play, rules, sim } from './scrap.checks';

const ITEM = 'salvage/dumpster-rusty';
const dumpsters = [
	...new Set(sim.world.boxes.flatMap((b) => (b.placement?.item === ITEM ? [b.placement] : [])))
];

/** A point of `p`'s own frame out in the town, and back. */
const out = (p: Placement, x: number, z: number) => ({
	x: p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
	y: p.y,
	z: p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw)
});
const into = (p: Placement, at: { x: number; z: number }) => {
	const [dx, dz] = [at.x - p.x, at.z - p.z];
	const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
	return { x: dx * c - dz * s, z: dx * s + dz * c };
};

/** The pilot `SIDE` m to the side of `p` at its own `z`, facing across it (its -x). */
const SIDE = 2.6;
const beside = (p: Placement, z: number): Run =>
	placePilot(begin(), rules, out(p, SIDE, z), Math.atan2(-Math.cos(p.yaw), Math.sin(p.yaw)));

/** Where a walk across `p` at its own `z` gets to, 2 s on. */
const walked = (p: Placement, z: number) =>
	into(p, last(play(beside(p, z), 2000, walking)).foot!.position);

/** Where one shot across `p` at its own `z` lands, aimed half a metre up over its middle. */
function shot(p: Placement, z: number) {
	// The reticle is over the right shoulder (+z here): the pilot stands that far back of the line.
	const run = beside(p, z - SHOULDER.right);
	const pitch = Math.atan2(0.5 - (onFoot.PILOT.height - 0.12 + SHOULDER.up), SIDE);
	const aimed = { ...run, foot: { ...run.foot!, pitch } };
	const [step] = play(aimed, 1, hands({ shoot: () => true }));
	return into(p, step!.blaster!.shot!.to);
}

describe('an overturned dumpster is solid where it is drawn (#4214)', () => {
	it('has a box over its baked shell, back to mouth', async () => {
		const tris = (await kitTriangles('salvage')).get('dumpster-rusty')!;
		// Nothing is drawn behind its back; at its mouth the shell alone stands this tall, over the bags.
		let [back, mouth] = [Infinity, -Infinity];
		for (let i = 0; i < tris.length; i += 3) {
			back = Math.min(back, tris[i + 2]!);
			if (tris[i + 1]! > 1.14) mouth = Math.max(mouth, tris[i + 2]!);
		}
		const boxes = kitBoxes({ item: ITEM, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 });
		expect(boxes).toHaveLength(1);
		const { center, half } = boxes[0]!;
		expect(Math.abs(center.z - half.z - back)).toBeLessThan(0.05);
		expect(Math.abs(center.z + half.z - mouth)).toBeLessThan(0.05);
	});

	it('stops a pilot walking across its open front half', () => {
		expect(dumpsters.length).toBeGreaterThan(2);
		for (const p of dumpsters) expect(walked(p, 0.55).x).toBeGreaterThan(1);
	});

	it('stops a shot across its open front half', () => {
		for (const p of dumpsters) {
			// By its mouth: the hand is left of the sight, so nearer the middle the round met the old box.
			const at = shot(p, 0.7);
			expect(at.x).toBeGreaterThan(0.95);
			expect(at.x).toBeLessThan(1.1);
		}
	});

	it('lets a pilot and a shot by behind it, where nothing is drawn', () => {
		for (const p of dumpsters) {
			expect(walked(p, -0.9).x).toBeLessThan(-1.1);
			expect(shot(p, -0.85).x).toBeLessThan(0.9);
		}
	});
});
