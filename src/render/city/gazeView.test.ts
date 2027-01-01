import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { auditShadows } from '../shadowPolicy';
import { createGazeView } from './gazeView';

it('is a shaft of light from the eye to what it looks at, and nothing at all when it is not looking (#2913)', () => {
	const scene = new Scene(new NullEngine());
	const view = createGazeView(scene);
	const lit = () => scene.meshes.filter((m) => m.isEnabled());
	const [from, to] = [
		{ x: 3, y: 1.7, z: -4 },
		{ x: 9, y: 0.4, z: 4 }
	];
	view.frame({ from, to, ground: true });
	expect(lit().length).toBeGreaterThan(0);
	const [shaft] = lit();
	shaft!.computeWorldMatrix(true);
	const at = (z: number) =>
		Vector3.TransformCoordinates(new Vector3(0, 0, z), shaft!.getWorldMatrix());
	expect(Vector3.Distance(at(0), new Vector3(from.x, from.y, from.z))).toBeLessThan(0.01);
	expect(Vector3.Distance(at(1), new Vector3(to.x, to.y, to.z))).toBeLessThan(0.01);
	expect(auditShadows(scene)).toEqual([]);
	// On boards (#4330) it leaves none on the ground.
	const all = lit().length;
	view.frame({ from, to, ground: false });
	expect(lit()).toHaveLength(all - 1);
	view.frame(null);
	expect(lit()).toEqual([]);
	view.dispose();
	expect(scene.meshes).toEqual([]);
});

it('waits hidden with the shader it will show with, so none is built when it first looks (#3283)', () => {
	const scene = new Scene(new NullEngine());
	const view = createGazeView(scene);
	// Babylon's own word for a mesh whose shader is built for uneven scale.
	const stretched = () => scene.meshes.map((m) => m.nonUniformScaling);
	expect(scene.meshes.some((m) => m.isEnabled())).toBe(false);
	const waiting = stretched();
	view.frame({ from: { x: 3, y: 1.7, z: -4 }, to: { x: 9, y: 0.4, z: 4 }, ground: true });
	for (const m of scene.meshes) m.computeWorldMatrix(true);
	expect(waiting).toEqual([true, true]);
	expect(stretched()).toEqual(waiting);
	view.dispose();
});
