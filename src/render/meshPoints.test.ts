import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it } from 'vitest';
import { keepNoPoints } from './meshPoints';

const babylons = Mesh.prototype.refreshBoundingInfo;
afterEach(() => void (Mesh.prototype.refreshBoundingInfo = babylons));

/** A copy of a box whose one bone has moved it 5 m up. */
function copied() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const box = CreateBox('box', { size: 2 }, scene);
	const n = box.getTotalVertices();
	const skeleton = new Skeleton('s', 's', scene);
	new Bone('b', skeleton, null, Matrix.Identity()).setPosition(
		Matrix.Translation(0, 5, 0).getTranslation()
	);
	box.setVerticesData(VertexBuffer.MatricesIndicesKind, new Float32Array(n * 4));
	const whole = Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1));
	box.setVerticesData(VertexBuffer.MatricesWeightsKind, whole);
	box.skeleton = skeleton;
	const copy = box.clone('copy');
	const { minimum, maximum } = copy.getBoundingInfo();
	const got = {
		points: (copy as unknown as { _positions: unknown[] | null })._positions?.length ?? 0,
		bounds: [minimum.asArray(), maximum.asArray()]
	};
	engine.dispose();
	return got;
}

it('keeps no points on a copied skinned mesh, and the same bounds', () => {
	const before = copied();
	// What Babylon does on its own: if this is 0, it has stopped, and meshPoints.ts can go.
	expect(before.points).toBe(24);
	keepNoPoints();
	const after = copied();
	expect(after.points).toBe(0);
	expect(after.bounds).toEqual(before.bounds);
	expect(after.bounds[1]![1]).toBeCloseTo(6);
});
