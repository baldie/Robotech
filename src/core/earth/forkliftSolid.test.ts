// A wrecked forklift is solid where it is drawn (#4230): its box stopped half a
// metre short of its rear, which was walked and shot through, and its forks' box
// ran on past them. Its own frame: forks +z, battery at the rear.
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

const ITEM = 'salvage/forklift';
const forklifts = [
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
const SIDE = 2.2;
const beside = (p: Placement, z: number): Run =>
	placePilot(begin(), rules, out(p, SIDE, z), Math.atan2(-Math.cos(p.yaw), Math.sin(p.yaw)));

/** Everywhere a walk across `p` at its own `z` goes in 2 s. */
const walked = (p: Placement, z: number) =>
	play(beside(p, z), 2000, walking).map((s) => into(p, last([s]).foot!.position));

/** Where one shot across `p` at its own `z` lands, aimed half a metre up over its middle. */
function shot(p: Placement, z: number) {
	// The reticle is over the right shoulder (+z here): the pilot stands that far back of the line.
	const run = beside(p, z - SHOULDER.right);
	const pitch = Math.atan2(0.5 - (onFoot.PILOT.height - 0.12 + SHOULDER.up), SIDE);
	const aimed = { ...run, foot: { ...run.foot!, pitch } };
	const [step] = play(aimed, 1, hands({ shoot: () => true }));
	return into(p, step!.blaster!.shot!.to);
}

describe('a wrecked forklift is solid where it is drawn (#4230)', () => {
	it('has boxes from its drawn rear to the ends of its forks', async () => {
		const tris = (await kitTriangles('salvage')).get('forklift')!;
		let [rear, forks] = [Infinity, -Infinity];
		for (let i = 2; i < tris.length; i += 3) {
			rear = Math.min(rear, tris[i]!);
			forks = Math.max(forks, tris[i]!);
		}
		const boxes = kitBoxes({ item: ITEM, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 });
		const back = Math.min(...boxes.map((b) => b.center.z - b.half.z));
		const front = Math.max(...boxes.map((b) => b.center.z + b.half.z));
		expect(Math.abs(back - rear)).toBeLessThan(0.05);
		expect(Math.abs(front - forks)).toBeLessThan(0.05);
	});

	it('stops a pilot walking across its rear', () => {
		expect(forklifts.length).toBeGreaterThan(1);
		for (const p of forklifts) {
			// Stopped by its side, they are turned along it and round behind: never into it.
			const way = walked(p, -1.45);
			expect(Math.min(...way.map((at) => at.x))).toBeLessThan(0.9);
			expect(way.filter((at) => Math.abs(at.x) < 0.5 && at.z > -1.6)).toEqual([]);
		}
	});

	it('stops a shot across its rear', () => {
		for (const p of forklifts) {
			const at = shot(p, -1.45);
			expect(at.x).toBeGreaterThan(0.4);
			expect(at.x).toBeLessThan(0.7);
		}
	});

	it('lets a pilot and a shot by behind it, where nothing is drawn', () => {
		for (const p of forklifts) {
			const way = walked(p, -2);
			expect(way.at(-1)!.x).toBeLessThan(-0.6);
			for (const at of way) expect(at.z).toBeCloseTo(-2, 1);
			expect(shot(p, -1.75).x).toBeLessThan(0.4);
		}
	});
});
