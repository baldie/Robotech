import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import type { Quat, Vec3 } from '../math';
import { FLYBY, FLYBY_IDLE, nearestSide, sideDistance, stepFlyby, type Flyby } from './flyby';

const LEVEL: Quat = { x: 0, y: 0, z: 0, w: 1 };

/** A block 10 m wide (x 10..20), `length` m deep from z 0, 120 m tall. */
const block = (z0 = 0, length = 60, x = 15): Box =>
	box({ x, y: 60, z: z0 + length / 2 }, { x: 5, y: 60, z: length / 2 });

/**
 * Flies straight up +z at `speed` m/s, `off` m from the block's near wall
 * (x 10), at height `y`, from z -200 for `seconds`: every pass it makes.
 */
function fly(
	walls: readonly Box[],
	{ speed = 200, off = 6, y = 40, seconds = 4, flying = true } = {}
): Flyby[] {
	let state = FLYBY_IDLE;
	const passes: Flyby[] = [];
	const steps = Math.round((seconds * 1000) / STEP_MS);
	for (let i = 0; i < steps; i++) {
		const position: Vec3 = { x: 10 - off, y, z: -200 + (speed * i * STEP_MS) / 1000 };
		const step = stepFlyby(state, { position, orientation: LEVEL, speed }, flying, walls, STEP_MS);
		state = step.state;
		if (step.pass) passes.push(step.pass);
	}
	return passes;
}

describe('sideDistance', () => {
	it("measures to a building's side on plan, and the wall point", () => {
		const side = sideDistance(block(), { x: 4, y: 40, z: 30 })!;
		expect(side.distance).toBeCloseTo(6);
		expect(side.wall).toEqual({ x: 10, y: 40, z: 30 });
		// Off a corner: the diagonal.
		expect(sideDistance(block(), { x: 7, y: 40, z: -4 })!.distance).toBeCloseTo(5);
	});

	it('is not a side over the roof, under the foot, or inside', () => {
		expect(sideDistance(block(), { x: 4, y: 130, z: 30 })).toBeNull();
		expect(sideDistance(block(), { x: 4, y: -5, z: 30 })).toBeNull();
		expect(sideDistance(block(), { x: 15, y: 40, z: 30 })).toBeNull();
	});

	it('reads a turned building in its own frame', () => {
		const s = Math.sin(Math.PI / 8);
		const c = Math.cos(Math.PI / 8);
		// Turned 45 degrees about y: its corner points down -x from its centre.
		const turned = box({ x: 0, y: 60, z: 0 }, { x: 5, y: 60, z: 5 }, { x: 0, y: s, z: 0, w: c });
		const corner = 5 * Math.SQRT2;
		expect(sideDistance(turned, { x: -corner - 3, y: 40, z: 0 })!.distance).toBeCloseTo(3);
	});

	it('picks the nearest of several', () => {
		const near = nearestSide([block(0, 60, 40), block()], { x: 4, y: 40, z: 30 });
		expect(near!.distance).toBeCloseTo(6);
		expect(nearestSide([], { x: 0, y: 0, z: 0 })).toBeNull();
	});
});

describe('stepFlyby (#1382)', () => {
	it('a fast pass near a building is one fly-by, at the wall it passed', () => {
		const passes = fly([block()]);
		expect(passes).toHaveLength(1);
		expect(passes[0]!.speed).toBe(200);
		expect(passes[0]!.wall.x).toBe(10);
		expect(10 - passes[0]!.at.x).toBeLessThanOrEqual(FLYBY.reach);
	});

	it('a slow pass is none, however close', () => {
		expect(fly([block()], { speed: FLYBY.minSpeed - 1, off: 2, seconds: 8 })).toEqual([]);
		expect(fly([block()], { speed: FLYBY.minSpeed })).toHaveLength(1);
	});

	it('a pass wide of the wall, over the roof or not in the fighter is none', () => {
		expect(fly([block()], { off: FLYBY.reach + 1 })).toEqual([]);
		expect(fly([block()], { y: 150 })).toEqual([]);
		expect(fly([block()], { flying: false })).toEqual([]);
		expect(fly([])).toEqual([]);
	});

	it('hugging a long wall is one fly-by, not a machine gun', () => {
		expect(fly([block(0, 2000)], { off: 3, seconds: 12 })).toHaveLength(1);
	});

	it('a street of separate blocks: one per block, never closer than the cooldown', () => {
		// Blocks 60 m long with 60 m gaps: at 200 m/s, one every 0.6 s, under the cooldown.
		const row = Array.from({ length: 12 }, (_, i) => block(i * 120));
		const passes = fly(row, { seconds: 9 });
		const gapMs = (FLYBY.cooldownMs * 200) / 1000;
		expect(passes.length).toBeGreaterThan(1);
		for (let i = 1; i < passes.length; i++)
			expect(passes[i]!.at.z - passes[i - 1]!.at.z).toBeGreaterThanOrEqual(gapMs - 1e-6);
		// Spread past the cooldown, every block sounds.
		const spread = Array.from({ length: 4 }, (_, i) => block(i * 400));
		expect(fly(spread, { seconds: 9 })).toHaveLength(4);
	});

	it('a gap shorter than the leave distance keeps one wall one pass', () => {
		const pair = [block(0, 60), block(60 + FLYBY.leave, 60)];
		expect(fly(pair, { off: 3, seconds: 3 })).toHaveLength(1);
	});

	it('holds still on a zero step, and ignores a bad speed', () => {
		const at: Vec3 = { x: 4, y: 40, z: 30 };
		const once = stepFlyby(
			FLYBY_IDLE,
			{ position: at, orientation: LEVEL, speed: 200 },
			true,
			[block()],
			0
		);
		expect(once.pass).not.toBeNull();
		const bad = stepFlyby(
			FLYBY_IDLE,
			{ position: at, orientation: LEVEL, speed: Number.NaN },
			true,
			[block()],
			STEP_MS
		);
		expect(bad.pass).toBeNull();
	});
});
