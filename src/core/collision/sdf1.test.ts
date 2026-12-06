import { describe, expect, it } from 'vitest';
import { pushOut, sweep } from './proxy';
import { sdf1Proxies, sdf1SealedProxies } from './sdf1';
import { defaultGrazeTuning } from './graze';
import { SDF1_BREACH, SDF1_HULL } from '../mission/breach';
import { SDF1_POSITION, SDF1_SCALE, SPAWN_POSITION, shipPoint } from '../sdf1';

const r = defaultGrazeTuning.radius;
/** A canon-size probe point, where it lands on the scaled ship. */
const at = (x: number, y: number, z: number) => shipPoint({ x, y, z });

describe('SDF-1 proxies', () => {
	it('sit inside the measured hull envelope, scaled with the ship', () => {
		// Rendered model bounds at canon size: x -653..-47, y -605..605, z -245..245.
		const lo = at(-653.5, -605.5, -245.5);
		const hi = at(-46.5, 605.5, 245.5);
		for (const proxy of sdf1Proxies) {
			const { center: c, half: h } = proxy;
			expect(c.x - h.x).toBeGreaterThanOrEqual(lo.x);
			expect(c.x + h.x).toBeLessThanOrEqual(hi.x);
			expect(c.y - h.y).toBeGreaterThanOrEqual(lo.y);
			expect(c.y + h.y).toBeLessThanOrEqual(hi.y);
			expect(c.z - h.z).toBeGreaterThanOrEqual(lo.z);
			expect(c.z + h.z).toBeLessThanOrEqual(hi.z);
		}
	});

	it('fill the hull box the mission uses, to within a few canon metres on every side', () => {
		const slack = SDF1_SCALE * 1.5;
		const min = { x: Infinity, y: Infinity, z: Infinity };
		const max = { x: -Infinity, y: -Infinity, z: -Infinity };
		for (const { center: c, half: h } of sdf1Proxies) {
			for (const a of ['x', 'y', 'z'] as const) {
				min[a] = Math.min(min[a], c[a] - h[a]);
				max[a] = Math.max(max[a], c[a] + h[a]);
			}
		}
		for (const a of ['x', 'y', 'z'] as const) {
			expect(Math.abs(min[a] - SDF1_HULL.min[a])).toBeLessThan(slack);
			expect(Math.abs(max[a] - SDF1_HULL.max[a])).toBeLessThan(slack);
		}
		// And the model's root, where scene.ts puts it, is the hull's x centre.
		expect((SDF1_HULL.min.x + SDF1_HULL.max.x) / 2).toBeCloseTo(SDF1_POSITION.x, -1);
	});

	it('leave the spawn and the opening fly-by clear', () => {
		expect(pushOut(sdf1Proxies, SPAWN_POSITION, r)).toBeNull();
		const passed = sweep(
			sdf1Proxies,
			SPAWN_POSITION,
			{ ...SPAWN_POSITION, z: -SPAWN_POSITION.z },
			r
		);
		expect(passed.normal).toBeNull();
	});

	it('stop a straight run through the ship centre', () => {
		const hit = sweep(sdf1Proxies, at(-500, 0, -1150), at(-500, 0, 0), r);
		expect(hit.normal).not.toBeNull();
		expect(hit.position.z).toBeLessThan(at(0, 0, -200).z);
	});

	it('catch the cannon booms, the legs and both arms', () => {
		const probes = [
			at(-600, 400, 77),
			at(-600, 400, -79),
			at(-490, -500, -107),
			at(-490, -500, 105),
			at(-150, -150, -164),
			at(-150, -150, 167)
		];
		for (const probe of probes) expect(pushOut(sdf1Proxies, probe, r)).not.toBeNull();
	});

	it('leave the breach window open so the craft can fly into the portal', () => {
		const { center: c, halfWidth: w, halfHeight: h } = SDF1_BREACH;
		for (const [dy, dz] of [
			[0, 0],
			[-h, -w],
			[h, w],
			[-h, w],
			[h, -w]
		] as const) {
			const y = c.y + dy,
				z = c.z + dz;
			const result = sweep(sdf1Proxies, { x: c.x + 700, y, z }, { x: c.x - 20, y, z }, r);
			expect(result.normal).toBeNull();
			expect(pushOut(sdf1Proxies, { x: c.x, y, z }, r)).toBeNull();
		}
		// Just outside the window the chest is still solid.
		expect(pushOut(sdf1Proxies, at(-436, -60, 0), r)).not.toBeNull();
	});

	it('keep the breach shut until it opens, so the chest is solid before the entry phase', () => {
		const { center: c, halfWidth: w, halfHeight: h } = SDF1_BREACH;
		for (const [dy, dz] of [
			[0, 0],
			[-h, -w],
			[h, w]
		] as const) {
			const y = c.y + dy,
				z = c.z + dz;
			const result = sweep(sdf1SealedProxies, { x: c.x + 700, y, z }, { x: c.x - 20, y, z }, r);
			expect(result.normal).not.toBeNull();
			// Stopped short of the portal plane, not into the visible chest.
			expect(result.position.x).toBeGreaterThan(c.x);
		}
		// Sealed is the open set plus a plug: nothing else differs.
		expect(sdf1SealedProxies.slice(0, sdf1Proxies.length)).toEqual(sdf1Proxies);
	});
});
