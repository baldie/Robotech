/**
 * Turns at baking the craft's merged copies (#2703). A form change ends with
 * every merge of the craft due at once: its snapshot (craftSnapshot.ts), its
 * shadow stand-in (lighting/standIn.ts) and its city caster
 * (city/craftCaster.ts), some 17 MB of vertices written and uploaded in one
 * long frame. They share one allowance a frame instead: each bakes the parts
 * that fit, and the live parts draw until its last one is in.
 *
 * Turns only start once a pose has settled (`POSE_SETTLE_FRAMES`, #2230), and
 * a pose that moves meanwhile starts its bake over.
 */
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

/** Vertex bytes all the bakes of a scene may write in one frame. */
export const BAKE_BYTES_PER_FRAME = 1_500_000;

const turns = new WeakMap<Scene, { frame: number; spent: number }>();

/** Takes `bytes` of this frame's allowance; the frame's first bake always may, however big. */
export function takeBakeTurn(scene: Scene, bytes: number): boolean {
	const frame = scene.getFrameId();
	let turn = turns.get(scene);
	if (!turn) turns.set(scene, (turn = { frame, spent: 0 }));
	if (turn.frame !== frame) {
		turn.frame = frame;
		turn.spent = 0;
	}
	if (turn.spent > 0 && turn.spent + bytes > BAKE_BYTES_PER_FRAME) return false;
	turn.spent += bytes;
	return true;
}

/**
 * Uploads vertices `from` to `to` of `data`, the array `mesh` was given for
 * `kind`: only the parts this turn baked, not the whole buffer again.
 */
export function uploadVertices(
	mesh: Mesh,
	kind: string,
	data: Float32Array,
	from: number,
	to: number
): void {
	const vertices = mesh.getVertexBuffer(kind);
	const buffer = vertices?.getBuffer();
	if (!vertices || !buffer || to <= from) return;
	const stride = vertices.getSize();
	mesh
		.getEngine()
		.updateDynamicVertexBuffer(
			buffer,
			data.subarray(from * stride, to * stride),
			from * stride * Float32Array.BYTES_PER_ELEMENT
		);
}
