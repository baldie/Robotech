import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { GLASS } from '../../core/city/glass';
import type { Building, CityLayout, Part } from '../../core/city/layout';
import { OVERLAY_PULL, createGlassKit } from './glassView';
import { CITY_LOOK } from './looks';

const part = (over: Partial<Part>): Part => ({
	x0: 0,
	x1: 120,
	z0: 0,
	z1: 30,
	y0: 0,
	y1: 4.4,
	shape: 'box',
	facade: 'plain',
	color: 0,
	shops: false,
	...over
});
const layout = {
	buildings: [
		{
			lot: { x0: 0, x1: 120, z0: 0, z1: 30 },
			archetype: 'podium',
			roof: 'bare',
			parapet: false,
			parts: [part({ shops: true }), part({ y0: 4.4, y1: 120, facade: 'curtain' })]
		} satisfies Building
	]
} as unknown as CityLayout;

describe('the glass, drawn', () => {
	it('draws nothing until something breaks, then at most three calls; a new run clears it', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const eye = { x: 40, y: 3, z: -30 };
		kit.frame(16, eye);
		expect(kit.stats()).toMatchObject({ panes: 0, drawCalls: 0, triangles: 0 });
		const n = kit.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		expect(n).toBeGreaterThan(0);
		let heard = 0;
		for (let t = 0; t < 1000; t += 16) heard += kit.frame(16, eye).length;
		expect(heard).toBe(n);
		const mid = kit.stats();
		expect(mid.panes).toBe(n);
		expect(mid.shards).toBeGreaterThan(0);
		expect(mid.drawCalls).toBeLessThanOrEqual(3);
		for (let t = 0; t < 8000; t += 16) kit.frame(16, eye);
		const after = kit.stats();
		// The shards are down: the panes stay broken, glitter on the pavement.
		expect(after).toMatchObject({ panes: n, shards: 0 });
		expect(after.glitter).toBeGreaterThan(0);
		kit.reset();
		kit.frame(16, eye);
		expect(kit.stats()).toMatchObject({ panes: 0, shards: 0, glitter: 0, drawCalls: 0 });
	});

	it('holds its caps through a worst case: hit after hit all along a tower', () => {
		for (const lowPower of [false, true]) {
			const power = lowPower ? 'lowPower' : 'desktop';
			const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower });
			const eye = { x: 60, y: 20, z: -60 };
			let peak = { shards: 0, glitter: 0, triangles: 0 };
			for (let k = 0; k < 40; k++) {
				kit.hit('missile', { x: 3 * k, y: 2 + 2.5 * k, z: -2 });
				for (let t = 0; t < 10; t++) {
					kit.frame(16, eye);
					const s = kit.stats();
					peak = {
						shards: Math.max(peak.shards, s.shards),
						glitter: Math.max(peak.glitter, s.glitter),
						triangles: Math.max(peak.triangles, s.triangles)
					};
				}
			}
			expect(peak.shards).toBe(GLASS.shards[power]);
			expect(peak.glitter).toBeLessThanOrEqual(GLASS.glitter[power]);
			expect(kit.stats().drawCalls).toBeLessThanOrEqual(3);
		}
	});
});

describe('the broken pane in depth (David, 2026-12-09: it flickered against its glass)', () => {
	it('slides toward the eye more with range, within its cap', () => {
		const pull = (d: number) =>
			Math.min(OVERLAY_PULL.max, OVERLAY_PULL.base + d * OVERLAY_PULL.perMetre);
		expect(pull(10)).toBeGreaterThan(0.03);
		expect(pull(200)).toBeGreaterThan(pull(10));
		expect(pull(200)).toBeGreaterThanOrEqual(0.5);
		expect(pull(5000)).toBe(OVERLAY_PULL.max);
		// Never past the camera's near plane at the closest a pane is seen.
		expect(pull(5)).toBeLessThan(5);
	});
});
