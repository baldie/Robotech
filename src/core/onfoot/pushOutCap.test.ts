// The push-out velocity cap (#1693, from #1684's review): what a wall's
// push-out adds is never carried speed (#1679). A standing pilot whose circle
// overlaps a wall (no overhang involved, so the headroom check does not
// apply) is shoved clear in one step, and must come out no faster than it
// went in, or one step out of a box would slide on for metres.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, STAND_STILL, stepPilot } from './pilot';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 50, y: 1, z: 50 });
/** A tall wall whose face is at x = 1. */
const wall: Box = box({ x: 2, y: 3, z: 0 }, { x: 1, y: 3, z: 10 });

describe('the push-out never becomes carried speed (#1693)', () => {
	it('a standing pilot overlapping a wall comes out of one step no faster than it went in', () => {
		// The circle reaches 0.3 m into the wall.
		const start = createPilot({ x: 1 - PILOT.radius + 0.3, y: 0, z: 0 }, 0);
		expect(Math.hypot(start.vx, start.vz)).toBe(0);
		const step = stepPilot(start, STAND_STILL, STEP_MS, PILOT, [floor, wall]).pilot;
		// It was shoved clear: the test is of a push that happened.
		expect(start.position.x - step.position.x).toBeGreaterThan(0.25);
		expect(Math.hypot(step.vx, step.vz)).toBeLessThanOrEqual(Math.hypot(start.vx, start.vz) + 1e-9);
	});
});
