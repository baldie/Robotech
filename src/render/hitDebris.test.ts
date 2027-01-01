// The chips a blow knocks off an Invid (#4333): out of where it landed, gone in a moment, and none for nothing.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { createHitDebrisView, HIT_DEBRIS } from './hitDebris';

const engines: NullEngine[] = [];
afterEach(() => {
	for (const e of engines.splice(0)) e.dispose();
});
function view(lowPower = false) {
	const engine = new NullEngine();
	engines.push(engine);
	return createHitDebrisView(new Scene(engine), { lowPower });
}
const AT = { x: 12, y: 3, z: -40 };
const blow = { who: 'scout', at: AT, out: { x: 1, y: 0, z: 0 } } as const;

describe('chips off an Invid (#4333)', () => {
	it('draws nothing till something is hit', () => {
		const v = view();
		v.frame(16);
		expect([v.live(), v.mesh.isVisible]).toEqual([0, false]);
	});

	it('sprays out of where the blow landed, the way it came, and is soon gone', () => {
		const v = view();
		v.burst(blow);
		v.frame(16);
		expect(v.live()).toBe(HIT_DEBRIS.amount);
		// Read afresh: Babylon keeps the list it first made.
		const where = () => {
			v.mesh._thinInstanceDataStorage.worldMatrices = null;
			return v.mesh.thinInstanceGetWorldMatrices().map((m) => m.getTranslation());
		};
		for (const p of where()) expect(Math.hypot(p.x - 12, p.y - 3, p.z + 40)).toBeLessThan(0.5);
		for (let ms = 16; ms < 300; ms += 16) v.frame(16);
		const on = where();
		expect(on.reduce((sum, p) => sum + p.x - AT.x, 0) / on.length).toBeGreaterThan(0.5);
		for (let ms = 300; ms < HIT_DEBRIS.lifeMs * 1.3; ms += 16) v.frame(16);
		expect([v.live(), v.mesh.isVisible]).toEqual([0, false]);
	});

	it('keeps to its pool and its one mesh however many are hit', () => {
		for (const low of [false, true]) {
			const v = view(low);
			for (let i = 0; i < 60; i++) v.burst(blow);
			v.frame(16);
			expect(v.live()).toBe(HIT_DEBRIS.pool[low ? 'lowPower' : 'desktop']);
			expect(v.mesh.getScene().meshes).toHaveLength(1);
		}
	});
});
