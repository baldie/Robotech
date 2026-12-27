// Where a jointed model's barrels are (#3296), however it is posed at the moment: the
// middle of the light each gun has in its mouth. For whatever leaves them.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Vec3 } from '../../core/math';
import type { JointedModel } from './jointedModel';

/**
 * The barrels of `model`, a joint each, in the world: call it once it is posed and placed.
 * `mouths` is how the mesh of their lights is named, by its end.
 */
export function barrelsOf<J extends string>(
	model: JointedModel<J>,
	mouths: string,
	joints: readonly J[]
): () => Vec3[] {
	const mesh = model.meshes.find((m) => m.name.endsWith(mouths));
	if (!mesh?.skeleton) throw new Error(`${model.root.name} has no ${mouths}`);
	const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
	const nodes = model.root.getChildTransformNodes(false);
	const barrels = joints.map((joint) => {
		const bone = mesh.skeleton!.bones.findIndex((b) => b.name === joint);
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = lo.negate();
		for (let i = 0; i < at.length / 3; i++) {
			if (by[i * 4] !== bone) continue;
			lo.minimizeInPlace(Vector3.FromArray(at, i * 3));
			hi.maximizeInPlace(Vector3.FromArray(at, i * 3));
		}
		const node = nodes.find((n) => n.name === joint);
		if (!node || lo.x > hi.x) throw new Error(`${model.root.name} has no barrel on ${joint}`);
		// As its joint has it, however that turns.
		const { at: seat, turned } = model.stands(joint);
		const held = Vector3.Center(lo, hi)
			.subtract(seat)
			.rotateByQuaternionToRef(Quaternion.Inverse(turned), new Vector3());
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = node; n; n = n.parent as TransformNode | null)
			chain.unshift(n);
		return { held, node, chain };
	});
	return () =>
		barrels.map(({ held, node, chain }) => {
			// Posed since the last frame was drawn: nothing has worked these out yet.
			for (const n of chain) n.computeWorldMatrix(true);
			const p = Vector3.TransformCoordinates(held, node.getWorldMatrix());
			return { x: p.x, y: p.y, z: p.z };
		});
}
