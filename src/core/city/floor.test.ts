import { describe, expect, it } from 'vitest';
import { defaultGuardianTuning, tapForm, createMode } from '../guardian/guardian';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { cityRules, layout, pose, proxies, start, within } from './hold.checks';
import { floorCases, floorSample } from './floor.checks';
import { stepRun, type Run } from '../run';

/** Whether a column `height` tall standing at `p`'s x, z overlaps any box rising over a step (a building's part, a wall). */
function standsInside(boxes: readonly Box[], p: Vec3, height: number): boolean {
	return boxes.some(
		(b) =>
			b.center.y + b.half.y > 1.6 &&
			b.center.y - b.half.y < height &&
			Math.abs(p.x - b.center.x) < b.half.x &&
			Math.abs(p.z - b.center.z) < b.half.z
	);
}

/**
 * Macross City's floor (#902): the Veritech never ends up under the street,
 * in any mode, however low or slow it meets it. A sample here; every case in
 * floor.sweep.test.ts.
 */
describe("the city's floor holds (#902)", () => {
	it('holds a fighter skimming the boulevard 4 m up at zero throttle, then pressing transform', () => {
		const boulevard = layout.streets.find((s) => s.median > 0)!.at;
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: 4, z: boulevard + 12 }, { x: 1, y: 0, z: 0 })
		});
		let step = 0;
		const input = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
			transform: () => step++ === 2
		};
		const run = within(start(r), input, r, 60 * 4);
		expect(run.mode).toMatchObject({ form: 'guardian', grounded: true });
		expect(run.craft.position.y).toBeCloseTo(defaultGuardianTuning.parkFootHeight, 3);
	});

	floorSample(
		'drives the Veritech at the street across a seeded sample of points and modes',
		floorCases(902, 9)
	);

	it('the backstop: a Guardian found under the floor beneath a building stands on the street outside it', () => {
		const r = cityRules({ intro: null });
		const b = layout.buildings.find((b) =>
			b.parts.some((p) => p.x1 - p.x0 > 30 && p.z1 - p.z0 > 30)
		)!;
		const p = b.parts[0]!;
		const x = (p.x0 + p.x1) / 2,
			z = (p.z0 + p.z1) / 2;
		const mode = { ...tapForm(createMode()), progress: 1, grounded: false, vy: -20 };
		let run: Run = {
			...start(r),
			mode,
			craft: { ...start(r).craft, position: { x, y: -40, z }, speed: 0 }
		};
		run = stepRun(
			run,
			{
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
			},
			r
		).run;
		const t = defaultGuardianTuning;
		expect(run.craft.position.y).toBeGreaterThan(0);
		expect(run.mode?.grounded).toBe(true);
		expect(standsInside(proxies, run.craft.position, 2 * t.footHeight)).toBe(false);
		// Then it stays up.
		run = within(
			run,
			{
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
			},
			r,
			120
		);
		expect(run.mode?.grounded).toBe(true);
	});
});
