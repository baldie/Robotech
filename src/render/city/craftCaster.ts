/**
 * The player's craft in the city's shadow maps as merged draws while its
 * pose holds (#2207, #2230).
 *
 * `shadowRig.ts` picks up to `CRAFT_BUDGET` triangles of the Veritech's largest
 * parts (~49 meshes on desktop, ~34 on low power) and draws every one with the
 * position-only `City shadow hull` material (`backFaceCulling = false`). Upper
 * body parts and leg parts are watched in separate buckets under the alignment
 * pivot (#2230): while walking in Guardian or Battloid the upper body stays
 * baked in one draw and only the leg parts swing live, and each bucket waits
 * `settleFrames` before baking so sub-step render frames never thrash VBOs,
 * a few parts a frame (bakeTurns.ts, #2703).
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Matrix } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { takeBakeTurn, uploadVertices } from '../bakeTurns';
import { shadowOnly } from '../casters';
import {
	applyBounds,
	isKeptLive,
	placeUnder,
	POSE_SETTLE_FRAMES,
	splitLimbs,
	splitWings
} from '../craftPose';
import { joinIndices, ownVertices } from '../craftVertices';
import { WORLD_GROUP } from '../groups';

/** The layer no camera draws: render targets, which ignore it, still do. */
const HIDDEN_FROM_CAMERAS = 0x10000000;

/** What a vertex of it uploads: a position. */
const VERTEX_BYTES = 12;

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

function createBucketCaster(
	scene: Scene,
	root: TransformNode,
	name: string,
	selected: readonly AbstractMesh[],
	material: Material,
	ready: (mesh: Mesh) => boolean,
	onBake: (() => void) | undefined,
	settleFrames: number
): CityCraftCaster {
	if (selected.length < 2) {
		return {
			meshes: () => selected,
			dispose() {}
		};
	}
	const parts: Part[] = [];
	const unmerged: AbstractMesh[] = [];
	let vertices = 0;
	const chain = new Matrix();
	for (const mesh of selected) {
		if (!mergeable(mesh) || !placeUnder(mesh, root, chain)) {
			unmerged.push(mesh);
			continue;
		}
		const positions = ownVertices(mesh, VertexBuffer.PositionKind);
		const count = positions.length / 3;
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

	const mesh = new Mesh(name, scene);
	shadowOnly(scene).add(mesh);
	const positions = new Float32Array(vertices * 3);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setIndices(joinIndices(parts, vertices), vertices);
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
	let held = 0;
	let anyShown = false;

	/** The next part to bake (#2703), and the pose's bounds so far. */
	let next = 0;
	let minX = Infinity,
		minY = Infinity,
		minZ = Infinity;
	let maxX = -Infinity,
		maxY = -Infinity,
		maxZ = -Infinity;
	let anchorX = 0,
		anchorY = 0,
		anchorZ = 0;

	/** Clears the bounds and finds where the hidden parts collapse to: the first shown vertex. */
	const startBake = () => {
		next = 0;
		minX = minY = minZ = Infinity;
		maxX = maxY = maxZ = -Infinity;
		let anchored = false;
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
	};

	/** Bakes the parts this frame's turn allows; true once the last is in. */
	const bakeSome = (): boolean => {
		if (next === 0) startBake();
		if (!anyShown) {
			applyBounds(mesh, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
			return true;
		}
		const first = next;
		for (; next < parts.length; next++) {
			const p = parts[next]!;
			const base = p.offset * 3;
			const count = p.positions.length / 3;
			if (!takeBakeTurn(scene, count * VERTEX_BYTES)) break;
			if (!p.shown) {
				// Hidden: collapsed onto one shown vertex so it rasterises nothing and never inflates bounds.
				for (let i = 0; i < count; i++) {
					const o = base + i * 3;
					positions[o] = anchorX;
					positions[o + 1] = anchorY;
					positions[o + 2] = anchorZ;
				}
				continue;
			}
			placeUnder(p.mesh, root, chain);
			const m = chain.m;
			const m0 = m[0]!,
				m1 = m[1]!,
				m2 = m[2]!;
			const m4 = m[4]!,
				m5 = m[5]!,
				m6 = m[6]!;
			const m8 = m[8]!,
				m9 = m[9]!,
				m10 = m[10]!;
			const m12 = m[12]!,
				m13 = m[13]!,
				m14 = m[14]!;
			for (let i = 0; i < count; i++) {
				const o = base + i * 3;
				const s = i * 3;
				const x = p.positions[s]!,
					y = p.positions[s + 1]!,
					z = p.positions[s + 2]!;
				const px = x * m0 + y * m4 + z * m8 + m12;
				const py = x * m1 + y * m5 + z * m9 + m13;
				const pz = x * m2 + y * m6 + z * m10 + m14;
				positions[o] = px;
				positions[o + 1] = py;
				positions[o + 2] = pz;
				if (px < minX) minX = px;
				if (py < minY) minY = py;
				if (pz < minZ) minZ = pz;
				if (px > maxX) maxX = px;
				if (py > maxY) maxY = py;
				if (pz > maxZ) maxZ = pz;
			}
		}
		if (next > first) {
			const last = parts[next - 1]!;
			const from = parts[first]!.offset;
			const to = last.offset + last.positions.length / 3;
			uploadVertices(mesh, VertexBuffer.PositionKind, positions, from, to);
		}
		if (next < parts.length) return false;
		applyBounds(mesh, minX, minY, minZ, maxX, maxY, maxZ);
		onBake?.();
		return true;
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
			held = 0;
			valid = false;
			moved = true;
			next = 0;
		} else {
			held++;
			if (moved && held >= settleFrames && bakeSome()) moved = false;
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

export function createCityCraftCaster(
	scene: Scene,
	root: TransformNode | null,
	all: readonly AbstractMesh[],
	material: Material,
	/** Whether the shadow pass can draw the merged stand-in yet (its effect compiled). */
	ready: (mesh: Mesh) => boolean,
	onBake?: () => void,
	settleFrames = POSE_SETTLE_FRAMES
): CityCraftCaster {
	// A head that follows the aim (#2603) casts by its own parts, beside the merged rest.
	const live = all.filter(isKeptLive);
	if (live.length) {
		const rest = all.filter((m) => !isKeptLive(m));
		const caster = createCityCraftCaster(scene, root, rest, material, ready, onBake, settleFrames);
		return { meshes: () => [...caster.meshes(), ...live], dispose: () => caster.dispose() };
	}
	// Each wing that can sweep casts merged on its own hinge (#3021): it turns whole.
	const { rest: selected, wings } = splitWings(all);
	if (root && wings.size) {
		const casters = [
			createCityCraftCaster(scene, root, selected, material, ready, onBake, settleFrames),
			...[...wings].map(([hinge, parts]) =>
				createBucketCaster(
					scene,
					hinge,
					'City shadow craft wing stand-in',
					parts,
					material,
					ready,
					onBake,
					settleFrames
				)
			)
		];
		return {
			meshes: () => casters.flatMap((c) => c.meshes()),
			dispose: () => casters.forEach((c) => c.dispose())
		};
	}
	if (!root || selected.length < 2) {
		return {
			meshes: () => selected,
			dispose() {}
		};
	}
	const bucket = (name: string, parts: readonly AbstractMesh[], on: TransformNode = root) =>
		createBucketCaster(scene, on, name, parts, material, ready, onBake, settleFrames);
	const limbs = splitLimbs(selected, root);
	// The torso and the arms of one that takes aim (#4077) each turn on their own pivot, whatever their size.
	if (limbs.every(({ on }) => !on) && (limbs.length < 2 || limbs.some((l) => l.meshes.length < 2)))
		return bucket('City shadow craft stand-in', selected);
	const names = { body: '', leg: ' legs', arms: ' arms', hips: ' hips' } as const;
	const casters = limbs.map(({ limb, on, meshes }) =>
		bucket(`City shadow craft${names[limb]} stand-in`, meshes, on ?? root)
	);
	const out: AbstractMesh[] = [];
	return {
		meshes() {
			if (root.isDisposed()) return selected;
			out.length = 0;
			for (const caster of casters) for (const m of caster.meshes()) out.push(m);
			return out;
		},
		dispose() {
			for (const caster of casters) caster.dispose();
		}
	};
}
