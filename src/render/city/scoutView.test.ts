import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { SCOUT, scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { auditShadows } from '../shadowPolicy';
import { createScoutView } from './scoutView';

const scout = scoutAt(townOf(5).world, { x: 0, z: 0 }, 0);
const setup = () => {
	const scene = new Scene(new NullEngine());
	return { scene, view: createScoutView(scene) };
};
/** The size of everything drawn, metres. */
function sizeOf(scene: Scene) {
	for (const m of scene.meshes) m.computeWorldMatrix(true);
	const boxes = scene.meshes.map((m) => m.getBoundingInfo().boundingBox);
	const span = (a: 'x' | 'y' | 'z') =>
		Math.max(...boxes.map((b) => b.maximumWorld[a])) -
		Math.min(...boxes.map((b) => b.minimumWorld[a]));
	return { x: span('x'), y: span('y'), z: span('z') };
}

describe('the Invid Scout’s stand-in (#2895)', () => {
	it('is plain blocks at its true size, that cast a shadow', () => {
		const { scene, view } = setup();
		view.frame([scout], 1);
		expect(scene.meshes.length).toBeGreaterThan(0);
		const size = sizeOf(scene);
		for (const a of ['x', 'y', 'z'] as const) expect(size[a]).toBeCloseTo(SCOUT.size[a], 3);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('raises its claws before it strikes, and is gone once it is down', () => {
		const { scene, view } = setup();
		view.frame([scout], 1);
		const rest = sizeOf(scene).z;
		const raised: Scout = { ...scout, claw: { phase: 'raise', ms: SCOUT.claw.raiseMs } };
		view.frame([raised], 1);
		expect(sizeOf(scene).z).toBeLessThan(rest - 0.3);
		view.frame([{ ...scout, health: { max: 6, left: 0 } }], 1);
		expect(scene.meshes.filter((m) => m.isEnabled())).toEqual([]);
	});
});
