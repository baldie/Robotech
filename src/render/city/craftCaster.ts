/**
 * The player's craft in the city's shadow maps as one merged draw while its
 * pose holds (#2207, after #795's lighting/standIn.ts).
 *
 * `shadowRig.ts` picks up to `CRAFT_BUDGET` triangles of the Veritech's largest
 * parts (~49 meshes on desktop, ~34 on low power) and draws every one with the
 * position-only `City shadow hull` material (`backFaceCulling = false`). While
 * nothing moves under the flight pivot (`placeUnder` from `craftPose.ts`), the
 * selected parts bake into one position-only mesh hung on that pivot: the very
 * same world positions and packed depths in one draw call. On any frame where a
 * part moves (a transformation, the gear, the canopy, a part shown or hidden),
 * the live parts draw again until the pose holds for a frame.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Matrix } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { shadowOnly } from '../casters';
import { placeUnder } from '../craftPose';
import { WORLD_GROUP } from '../groups';

/** The layer no camera draws: render targets, which ignore it, still do. */
const HIDDEN_FROM_CAMERAS = 0x10000000;

interface Part {
	readonly mesh: Mesh;
	readonly positions: Float32Array;
	readonly offset: number;
	readonly baked: Float32Array;
	shown: boolean;
}

export interface CityCraftCaster {
	/** The mesh(es) to draw for the craft in this frame's city shadow passes. */
	meshes(): readonly AbstractMesh[];
	dispose(): void;
}

function mergeable(mesh: AbstractMesh): mesh is Mesh {
	if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager) return false;
	if (mesh.hasThinInstances || mesh.instances.length) return false;
	return !!mesh.getVerticesData(VertexBuffer.PositionKind) && !!mesh.getIndices()?.length;
}

function same(a: Float32Array, b: Matrix): boolean {
	const m = b.m;
	for (let i = 0; i < 16; i++) if (a[i] !== m[i]) return false;
	return true;
}

function partShown(mesh: AbstractMesh): boolean {
	return mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 && !mesh.isDisposed();
}

export function createCityCraftCaster(
	scene: Scene,
	root: TransformNode | null,
	selected: readonly AbstractMesh[],
	material: Material,
	/** Whether the shadow pass can draw the merged stand-in yet (its effect compiled). */
	ready: (mesh: Mesh) => boolean,
	onBake?: () => void
): CityCraftCaster {
	if (!root || selected.length < 2) {
		return {
			meshes: () => selected,
			dispose() {}
		};
	}
	const parts: Part[] = [];
	const unmerged: AbstractMesh[] = [];
	let vertices = 0;
	const indices: number[] = [];
	const chain = new Matrix();
	for (const mesh of selected) {
		if (!mergeable(mesh) || !placeUnder(mesh, root, chain)) {
			unmerged.push(mesh);
			continue;
		}
		const positions = Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind)!);
		const count = positions.length / 3;
		for (const idx of mesh.getIndices()!) indices.push(vertices + idx);
		parts.push({
			mesh,
			positions,
			offset: vertices,
			baked: new Float32Array(16).fill(NaN),
			shown: false
		});
		vertices += count;
	}
	if (parts.length < 2) {
		return {
			meshes: () => selected,
			dispose() {}
		};
	}

	const mesh = new Mesh('City shadow craft stand-in', scene);
	shadowOnly(scene).add(mesh);
	const positions = new Float32Array(vertices * 3);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setIndices(indices, vertices);
	mesh.parent = root;
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.layerMask = HIDDEN_FROM_CAMERAS;
	mesh.isPickable = false;
	mesh.receiveShadows = false;

	const mergedOut: AbstractMesh[] = [mesh, ...unmerged];
	let checkedFrame = -1;
	let valid = false;
	let moved = true;
	let anyShown = false;

	const bake = () => {
		let anchorX = 0,
			anchorY = 0,
			anchorZ = 0,
			anchored = false;
		for (const p of parts) {
			if (!p.shown || !p.positions.length) continue;
			placeUnder(p.mesh, root, chain);
			const m = chain.m;
			const x = p.positions[0]!,
				y = p.positions[1]!,
				z = p.positions[2]!;
			anchorX = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
			anchorY = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
			anchorZ = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
			anchored = true;
			break;
		}
		anyShown = anchored;
		if (!anchored) return;
		for (const p of parts) {
			placeUnder(p.mesh, root, chain);
			const m = chain.m;
			const base = p.offset * 3;
			const count = p.positions.length / 3;
			for (let i = 0; i < count; i++) {
				const o = base + i * 3;
				if (!p.shown) {
					// Hidden: collapsed onto one shown vertex so it rasterises nothing and never inflates bounds.
					positions[o] = anchorX;
					positions[o + 1] = anchorY;
					positions[o + 2] = anchorZ;
					continue;
				}
				const x = p.positions[i * 3]!,
					y = p.positions[i * 3 + 1]!,
					z = p.positions[i * 3 + 2]!;
				positions[o] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
				positions[o + 1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
				positions[o + 2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
			}
		}
		mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
		mesh.refreshBoundingInfo();
		onBake?.();
	};

	const step = () => {
		const now = scene.getFrameId();
		if (now === checkedFrame) return;
		checkedFrame = now;
		let changed = false;
		let placeable = true;
		for (const p of parts) {
			const shown = partShown(p.mesh);
			const placed = placeUnder(p.mesh, root, chain);
			if (!placed) placeable = false;
			if (shown !== p.shown || !placed || !same(p.baked, chain)) {
				changed = true;
				p.shown = shown;
				p.baked.set(chain.m);
			}
		}
		if (!placeable || changed) {
			valid = false;
			moved = true;
		} else if (moved) {
			bake();
			moved = false;
		}
		if (!moved && !valid) valid = ready(mesh);
	};

	return {
		meshes() {
			if (root.isDisposed()) return selected;
			step();
			if (!valid) return selected;
			return anyShown ? mergedOut : unmerged;
		},
		dispose() {
			shadowOnly(scene).delete(mesh);
			mesh.dispose(true, false);
		}
	};
}
