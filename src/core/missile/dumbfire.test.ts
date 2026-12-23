import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import {
	createMissiles,
	stepMissiles,
	type Missile,
	type MissileWorld,
	type Burst
} from './missile';
import {
	BLAST_LOOK,
	backblast,
	blastHits,
	blastKillsPilot,
	blastPoints,
	DUMBFIRE
} from './dumbfire';

const STEP = 1000 / 60;
const craft: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 150
};

function fly(world: MissileWorld, steps: number) {
	const state = createMissiles();
	const out: Burst[] = [];
	let launched = 0;
	for (let i = 0; i < steps; i++) {
		const s = stepMissiles(state, i === 0, true, craft, world, STEP);
		launched += s.launched;
		out.push(...s.bursts);
	}
	return { state, bursts: out, launched };
}

describe('the dumbfire in flight (#445)', () => {
	it('is one missile, straight down the nose, that never locks', () => {
		const world: MissileWorld = {
			occluders: null,
			target: { x: 0, y: 0, z: 600 },
			load: 'dumbfire'
		};
		const state = createMissiles();
		for (let i = 0; i < 120; i++) stepMissiles(state, false, true, craft, world, STEP);
		expect(state.lock.progress).toBe(0);
		const s = stepMissiles(state, true, true, craft, world, STEP);
		expect(s.salvo).toBe(true);
		expect(s.launched).toBe(1);
		for (let i = 0; i < 10; i++) stepMissiles(state, false, true, craft, world, STEP);
		const live = state.slots.filter((m) => m.live);
		expect(live).toHaveLength(1);
		expect(Math.abs((live[0] as Missile).position.x)).toBeLessThan(1e-6);
	});

	it('bursts on the wall it meets, flagged for the big blast', () => {
		const wall = box({ x: 0, y: 0, z: 300 }, { x: 50, y: 50, z: 2 });
		const { bursts, launched } = fly(
			{ occluders: boxOccluders([wall]), target: null, load: 'dumbfire' },
			120
		);
		expect(launched).toBe(1);
		expect(bursts).toHaveLength(1);
		expect(bursts[0]!.dumb).toBe(true);
		expect(bursts[0]!.at.z).toBeGreaterThan(296);
		expect(bursts[0]!.at.z).toBeLessThan(300);
	});

	it('bursts near the intruder on its wide fuse, unguided: off the line it flies past', () => {
		const near = fly({ occluders: null, target: { x: 12, y: 0, z: 500 }, load: 'dumbfire' }, 200);
		expect(near.bursts[0]!.onTarget).toBe(true);
		const wide = fly({ occluders: null, target: { x: 60, y: 0, z: 500 }, load: 'dumbfire' }, 300);
		expect(wide.bursts[0]!.onTarget).toBe(false);
	});

	it('bursts in the air when its motor is spent', () => {
		const { bursts } = fly({ occluders: null, target: null, load: 'dumbfire' }, 260);
		expect(bursts).toHaveLength(1);
		expect(bursts[0]!.at.z).toBeGreaterThan(800);
	});
});

describe('the blast (#445)', () => {
	const at = { x: 0, y: 10, z: 0 };

	it('hits the intruder hardest at its middle, less at its edge, not at all past it', () => {
		expect(blastHits(at, at)).toBe(DUMBFIRE.hitsAtCentre);
		expect(blastHits(at, { x: DUMBFIRE.radius - 0.01, y: 10, z: 0 })).toBe(DUMBFIRE.hitsAtEdge);
		expect(blastHits(at, { x: DUMBFIRE.radius + 1, y: 10, z: 0 })).toBe(0);
		expect(blastHits(at, null)).toBe(0);
	});

	it('catches the player too close: harder nearer, through to the hull point blank', () => {
		const close = backblast(at, { x: 10, y: 10, z: 0 })!;
		const far = backblast(at, { x: 50, y: 10, z: 0 })!;
		expect(close.through).toBe(true);
		expect(far.through).toBe(false);
		expect(close.damage).toBeGreaterThan(far.damage);
		expect(close.from).toEqual({ x: -1, y: 0, z: 0 });
		expect(backblast(at, { x: DUMBFIRE.selfRadius + 1, y: 10, z: 0 })).toBeNull();
	});

	it('kills a pilot on foot inside its reach', () => {
		expect(blastKillsPilot(at, { x: 20, y: 0, z: 0 })).toBe(true);
		expect(blastKillsPilot(at, { x: 80, y: 0, z: 0 })).toBe(false);
	});

	it('shows as its middle and a ring round it', () => {
		const points = blastPoints(at);
		expect(points).toHaveLength(BLAST_LOOK.ring + 1);
		expect(points[0]).toEqual(at);
		for (const p of points.slice(1))
			expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThanOrEqual(BLAST_LOOK.spread + 1e-9);
	});
});
