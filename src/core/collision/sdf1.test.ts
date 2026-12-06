import { describe, expect, it } from 'vitest';
import { pushOut, sweep } from './proxy';
import { sdf1Proxies, sdf1SealedProxies } from './sdf1';
import { defaultGrazeTuning } from './graze';

const r = defaultGrazeTuning.radius;

describe('SDF-1 proxies', () => {
	it('sit inside the measured hull envelope', () => {
		// Rendered model bounds: x -653..-47, y -605..605, z -245..245.
		for (const proxy of sdf1Proxies) {
			const { center: c, half: h } = proxy;
			expect(c.x - h.x).toBeGreaterThanOrEqual(-653.5);
			expect(c.x + h.x).toBeLessThanOrEqual(-46.5);
			expect(Math.abs(c.y) + h.y).toBeLessThanOrEqual(605.5);
			expect(Math.abs(c.z) + h.z).toBeLessThanOrEqual(245.5);
		}
	});

	it('leave the spawn and the opening fly-by clear', () => {
		const spawn = { x: 0, y: 0, z: -1150 };
		expect(pushOut(sdf1Proxies, spawn, r)).toBeNull();
		const passed = sweep(sdf1Proxies, spawn, { x: 0, y: 0, z: 1150 }, r);
		expect(passed.normal).toBeNull();
	});

	it('stop a straight run through the ship centre', () => {
		const hit = sweep(sdf1Proxies, { x: -500, y: 0, z: -1150 }, { x: -500, y: 0, z: 0 }, r);
		expect(hit.normal).not.toBeNull();
		expect(hit.position.z).toBeLessThan(-200);
	});

	it('catch the cannon booms, the legs and both arms', () => {
		const probes = [
			{ x: -600, y: 400, z: 77 },
			{ x: -600, y: 400, z: -79 },
			{ x: -490, y: -500, z: -107 },
			{ x: -490, y: -500, z: 105 },
			{ x: -150, y: -150, z: -164 },
			{ x: -150, y: -150, z: 167 }
		];
		for (const probe of probes) expect(pushOut(sdf1Proxies, probe, r)).not.toBeNull();
	});

	it('leave the breach window open so the craft can fly into the portal', () => {
		// Portal: 60 x 40 m at x -436, y -40..0, z -30..30, facing +x (mission PR #56).
		for (const [y, z] of [
			[-20, 0],
			[-40, -30],
			[0, 30],
			[-40, 30],
			[0, -30]
		] as const) {
			const result = sweep(sdf1Proxies, { x: -300, y, z }, { x: -440, y, z }, r);
			expect(result.normal).toBeNull();
			expect(pushOut(sdf1Proxies, { x: -436, y, z }, r)).toBeNull();
		}
		// Just outside the window the chest is still solid.
		expect(pushOut(sdf1Proxies, { x: -436, y: -60, z: 0 }, r)).not.toBeNull();
	});

	it('keep the breach shut until it opens, so the chest is solid before the entry phase', () => {
		for (const [y, z] of [
			[-20, 0],
			[-40, -30],
			[0, 30]
		] as const) {
			const result = sweep(sdf1SealedProxies, { x: -300, y, z }, { x: -440, y, z }, r);
			expect(result.normal).not.toBeNull();
			// Stopped short of the portal plane, not 8 m into the visible chest.
			expect(result.position.x).toBeGreaterThan(-436);
		}
		// Sealed is the open set plus a plug: nothing else differs.
		expect(sdf1SealedProxies.slice(0, sdf1Proxies.length)).toEqual(sdf1Proxies);
	});
});
