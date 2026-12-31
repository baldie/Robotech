// The pilot held, dropped and thrown (#4073, ./tossed), stepped by `stepPilot`.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, stepPilot, type FootIntent, type Pilot } from './pilot';
import { lyingOn, TOSSED, type Tossed } from './tossed';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const wall: Box = box({ x: 0, y: 5, z: 4 }, { x: 50, y: 5, z: 0.5 });
/** Everything pressed at once, looking round. The radar held is a slow walk once they are up. */
const ALL: FootIntent = {
	...{ forward: 1, right: 1, turn: 0.01, tilt: 0.002, sprint: true },
	...{ jump: true, crouch: false, radar: true }
};
const at = (y: number, facing = 0): Pilot => ({
	...createPilot({ x: 0, y, z: 0 }, facing),
	pitch: 0,
	grounded: y === 0
});
function go(pilot: Pilot, ms: number, boxes: readonly Box[] = [floor], intent = ALL): Pilot[] {
	const out: Pilot[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		pilot = stepPilot(pilot, intent, STEP_MS, PILOT, boxes).pilot;
		out.push(pilot);
	}
	return out;
}
const thrown = (facing: number, side: 'back' | 'front', vz = 11): Pilot => ({
	...at(2.6, facing),
	...{ vz, vy: 5 },
	tossed: { how: 'thrown', ms: 0, side }
});

describe('the pilot in something’s hands (#4073)', () => {
	it('is drawn up to where it holds them and stays there, their look their own and nothing else', () => {
		const spot = { x: 1, y: 2.6, z: 1.5 };
		const seen = go({ ...at(0), tossed: { how: 'held', ms: 0, at: spot } }, 1000);
		expect(seen[0]!.position.y, 'drawn, not put').toBeLessThan(0.3);
		const end = seen.at(-1)!;
		expect(end.position).toEqual(spot);
		expect(end.grounded).toBe(false);
		expect([end.vx, end.vy, end.vz]).toEqual([0, 0, 0]);
		expect(end.yaw).toBeCloseTo(0.6, 1);
		expect(end.radar?.on ?? false).toBe(false);
	});

	it('let go of, falls onto its feet and is its own again at once', () => {
		const seen = go({ ...at(2.6), tossed: { how: 'dropped', ms: 0 } }, 1500);
		const landed = seen.findIndex((p) => p.grounded);
		expect(landed).toBeGreaterThan(20);
		expect(seen.slice(0, landed).every((p) => p.tossed?.how === 'dropped' && p.vx === 0)).toBe(
			true
		);
		expect(seen.some((p) => lyingOn(p.tossed))).toBe(false);
		expect(seen[landed + 1]!).not.toHaveProperty('tossed');
		expect(Math.hypot(seen.at(-1)!.vx, seen.at(-1)!.vz)).toBeGreaterThan(1.5);
	});

	it.each([
		['back', Math.PI],
		['front', 0]
	] as const)('thrown, lands on its %s, slides, lies a while, gets up and runs', (side, facing) => {
		const seen = go(thrown(facing, side), 5000);
		const landed = seen.findIndex((p) => p.grounded);
		const first = seen[landed]!.tossed!;
		expect(first).toMatchObject({ how: 'down', side, hurts: true });
		expect(lyingOn(first)).toBe(side);
		expect(seen[landed]!.position.z).toBeGreaterThan(4);
		const up = seen.findIndex((p, t) => t > landed && !p.tossed);
		const ms = (up - landed) * STEP_MS;
		expect(ms).toBeGreaterThan(TOSSED.lieMs + TOSSED.riseMs - 2 * STEP_MS);
		expect(ms).toBeLessThan(TOSSED.lieMs + TOSSED.riseMs + 3 * STEP_MS);
		const lies = seen.filter((p) => lyingOn(p.tossed)).length * STEP_MS;
		expect(Math.abs(lies - TOSSED.lieMs)).toBeLessThan(3 * STEP_MS);
		// It slides to a stop, slowing all the way, and turns with nothing the hands do.
		for (let t = landed + 1; t < up; t++) {
			expect(Math.hypot(seen[t]!.vx, seen[t]!.vz)).toBeLessThanOrEqual(
				Math.hypot(seen[t - 1]!.vx, seen[t - 1]!.vz) + 1e-9
			);
			expect(seen[t]!.facing).toBeCloseTo(seen[landed]!.facing, 9);
			expect(seen[t]!.grounded).toBe(true);
		}
		expect(Math.hypot(seen[up - 1]!.vx, seen[up - 1]!.vz)).toBe(0);
		expect(Math.hypot(seen.at(-1)!.vx, seen.at(-1)!.vz), 'theirs again').toBeGreaterThan(1.5);
	});

	it('thrown at a wall, stops at it', () => {
		const seen = go(thrown(0, 'front'), 3000, [floor, wall]);
		expect(seen.some((p) => lyingOn(p.tossed) === 'front')).toBe(true);
		for (const p of seen) expect(p.position.z).toBeLessThanOrEqual(3.5 - PILOT.radius + 1e-6);
	});

	it('is plain data', () => {
		const tossed: Tossed | undefined = go(thrown(0, 'back'), 1200).at(-1)!.tossed;
		expect(tossed?.how).toBe('down');
		expect(JSON.parse(JSON.stringify(tossed))).toEqual(tossed);
	});
});
