/**
 * The craft drawn in a few dozen calls while it holds a pose (#795). The
 * Veritech is about 170 meshes over 45 materials, one draw each, every frame:
 * most of the city's draws wherever the craft is in view. While nothing moves
 * against the flight pivot (craftPose.ts), the parts that share a material are
 * drawn as one mesh baked in that pose: the same triangles, the same material,
 * the same transforms, so the same pixels, in one draw a material.
 *
 * The live parts stay where they are, hidden by their layer mask while the
 * snapshot stands in: from the cameras and from the canopy's background,
 * which minds the mask and draws the snapshot instead (canopy.ts), but not
 * from the shadow passes, which ignore it and still draw the parts. The
 * moment the pose moves the snapshot goes and the parts draw again, until it
 * holds.
 *
 * Left live: blended parts (drawn back to front), parts with a skeleton,
 * morphs or instances, and a material's only part (nothing to merge).
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { craftStandIns } from './casters';
import { placeUnder, shows, watchPose } from './craftPose';

/** The layer no camera draws: render targets, which ignore it, still do. */
const HIDDEN_FROM_CAMERAS = 0x10000000;

/** The vertex data a merge carries; a part with anything else stays live. */
const KINDS = [
	VertexBuffer.PositionKind,
	VertexBuffer.NormalKind,
	VertexBuffer.TangentKind,
	VertexBuffer.UVKind,
	VertexBuffer.UV2Kind,
	VertexBuffer.ColorKind
];

interface Part {
	readonly mesh: Mesh;
	readonly data: Map<string, Float32Array>;
	readonly offset: number;
	readonly count: number;
	readonly layerMask: number;
}

interface Group {
	readonly mesh: Mesh;
	readonly parts: Part[];
	readonly kinds: string[];
	readonly out: Map<string, Float32Array>;
}

export interface CraftSnapshot {
	/** Whether the snapshot stands in for the parts this frame. */
	readonly standing: boolean;
	/** The snapshot's meshes (for the debug and the tests). */
	readonly meshes: readonly Mesh[];
	dispose(): void;
}

function mergeable(mesh: AbstractMesh): mesh is Mesh {
	if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager) return false;
	if (mesh.hasThinInstances || mesh.instances.length || mesh.subMeshes?.length !== 1) return false;
	const m = mesh.material;
	if (!m || m.needAlphaBlending()) return false;
	if (!mesh.getIndices()?.length) return false;
	return mesh.getVerticesDataKinds().every((k) => KINDS.includes(k));
}

export function createCraftSnapshot(
	scene: Scene,
	pivot: TransformNode,
	root: TransformNode,
	meshes: readonly AbstractMesh[]
): CraftSnapshot {
	const place = new Matrix();
	// Grouped by material and vertex layout, in the parts' own order.
	const byKey = new Map<string, Mesh[]>();
	for (const mesh of meshes) {
		if (!mergeable(mesh) || !placeUnder(mesh, root, place) || place.determinant() <= 0) continue;
		const key = [
			mesh.material!.uniqueId,
			mesh.getVerticesDataKinds().sort().join(','),
			mesh.renderingGroupId,
			mesh.receiveShadows,
			mesh.layerMask,
			mesh.alphaIndex,
			mesh.useVertexColors,
			mesh.hasVertexAlpha,
			// The glTF loader winds its parts clockwise; the merged mesh must match.
			mesh.sideOrientation
		].join('|');
		byKey.set(key, [...(byKey.get(key) ?? []), mesh]);
	}
	const groups: Group[] = [];
	for (const list of byKey.values()) {
		if (list.length < 2) continue;
		const first = list[0]!;
		const kinds = first.getVerticesDataKinds();
		const parts: Part[] = [];
		const indices: number[] = [];
		let vertices = 0;
		for (const mesh of list) {
			const data = new Map<string, Float32Array>();
			for (const k of kinds) data.set(k, Float32Array.from(mesh.getVerticesData(k)!));
			const count = data.get(VertexBuffer.PositionKind)!.length / 3;
			for (const i of mesh.getIndices()!) indices.push(vertices + i);
			parts.push({ mesh, data, offset: vertices, count, layerMask: mesh.layerMask });
			vertices += count;
		}
		const mesh = new Mesh(`Craft snapshot: ${first.material!.name}`, scene);
		const out = new Map<string, Float32Array>();
		for (const k of kinds) {
			const stride = first.getVertexBuffer(k)!.getSize();
			const buffer = new Float32Array(vertices * stride);
			out.set(k, buffer);
			mesh.setVerticesData(k, buffer, true, stride);
		}
		mesh.setIndices(indices, vertices);
		mesh.material = first.material;
		mesh.parent = root;
		mesh.renderingGroupId = first.renderingGroupId;
		mesh.receiveShadows = first.receiveShadows;
		mesh.layerMask = first.layerMask;
		mesh.alphaIndex = first.alphaIndex;
		mesh.sideOrientation = first.sideOrientation;
		mesh.useVertexColors = first.useVertexColors;
		mesh.hasVertexAlpha = first.hasVertexAlpha;
		mesh.isPickable = false;
		mesh.setEnabled(false);
		// Lit by what lights its parts: a light that names its meshes names this too.
		for (const light of scene.lights) {
			if (light.includedOnlyMeshes.includes(first)) light.includedOnlyMeshes.push(mesh);
			if (light.excludedMeshes.includes(first)) light.excludedMeshes.push(mesh);
		}
		craftStandIns(scene).add(mesh);
		groups.push({ mesh, parts, kinds, out });
	}
	// Its shaders compiled ahead (#795): the first time it held a pose, compiling
	// them took a 45-110 ms frame mid-flight. After the first frame drawn, once
	// the sun's shadows and the lights are as the snapshot will draw under them
	// (compiled before, they were other shaders). It stands in only once they
	// are ready either way.
	scene.onAfterRenderObservable.addOnce(() => {
		for (const g of groups)
			if (!g.mesh.isDisposed())
				g.mesh.material?.forceCompilationAsync(g.mesh).catch((error: unknown) => {
					console.warn('A craft snapshot shader did not compile ahead.', error);
				});
	});
	const merged = groups.flatMap((g) => g.parts.map((p) => p.mesh));
	const pose = watchPose(scene, pivot, merged);
	// A part part-faded draws blended: the snapshot cannot stand in for it.
	const fading = (m: AbstractMesh) =>
		m.isEnabled() && m.isVisible && m.visibility > 0 && m.visibility < 1;
	const normal = new Matrix();
	let baked = -1;
	let standing = false;

	const bake = () => {
		for (const g of groups) {
			for (const p of g.parts) {
				placeUnder(p.mesh, root, place);
				const m = place.m;
				const on = shows(p.mesh);
				for (const k of g.kinds) {
					const src = p.data.get(k)!;
					const dst = g.out.get(k)!;
					const stride = src.length / p.count;
					const base = p.offset * stride;
					if (k === VertexBuffer.PositionKind) {
						for (let i = 0; i < p.count; i++) {
							const o = base + i * 3,
								s = i * 3;
							if (!on) {
								// Hidden: every vertex at its first, nothing to rasterise.
								dst[o] = src[0]!;
								dst[o + 1] = src[1]!;
								dst[o + 2] = src[2]!;
								continue;
							}
							const x = src[s]!,
								y = src[s + 1]!,
								z = src[s + 2]!;
							dst[o] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
							dst[o + 1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
							dst[o + 2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
						}
					} else if (k === VertexBuffer.NormalKind || k === VertexBuffer.TangentKind) {
						// As Babylon's shaders turn them: by the place's 3x3 (its inverse transpose
						// for a part scaled unevenly), the length left for the shader to normalise.
						const n = p.mesh.nonUniformScaling
							? (place.invertToRef(normal), normal.transposeToRef(normal), normal.m)
							: m;
						const t = k === VertexBuffer.TangentKind ? m : n;
						for (let i = 0; i < p.count; i++) {
							const o = base + i * stride,
								s = i * stride;
							const a = src[s]!,
								b = src[s + 1]!,
								c = src[s + 2]!;
							dst[o] = a * t[0]! + b * t[4]! + c * t[8]!;
							dst[o + 1] = a * t[1]! + b * t[5]! + c * t[9]!;
							dst[o + 2] = a * t[2]! + b * t[6]! + c * t[10]!;
							if (stride === 4) dst[o + 3] = src[s + 3]!;
						}
					} else dst.set(src, base);
				}
			}
			for (const k of g.kinds) g.mesh.updateVerticesData(k, g.out.get(k)!);
			g.mesh.refreshBoundingInfo();
		}
	};
	const show = (on: boolean) => {
		if (on === standing) return;
		standing = on;
		for (const g of groups) {
			g.mesh.setEnabled(on);
			for (const p of g.parts) p.mesh.layerMask = on ? HIDDEN_FROM_CAMERAS : p.layerMask;
		}
	};
	// After the watch's own observer: it has looked at this frame's pose.
	const observer = scene.onBeforeRenderObservable.add(() => {
		if (!groups.length) return;
		if (pose.held === 0 || !pose.placeable || merged.some(fading)) {
			show(false);
			return;
		}
		if (baked !== pose.version) {
			bake();
			baked = pose.version;
		}
		// Not until every snapshot mesh can draw: a frame without the craft is a frame wrong.
		show(groups.every((g) => g.mesh.isReady(true)));
	});
	return {
		get standing() {
			return standing;
		},
		meshes: groups.map((g) => g.mesh),
		dispose() {
			show(false);
			scene.onBeforeRenderObservable.remove(observer);
			pose.dispose();
			for (const g of groups) {
				craftStandIns(scene).delete(g.mesh);
				for (const light of scene.lights) {
					const i = light.includedOnlyMeshes.indexOf(g.mesh);
					if (i >= 0) light.includedOnlyMeshes.splice(i, 1);
					const j = light.excludedMeshes.indexOf(g.mesh);
					if (j >= 0) light.excludedMeshes.splice(j, 1);
				}
				g.mesh.dispose(false, false);
			}
		}
	};
}
