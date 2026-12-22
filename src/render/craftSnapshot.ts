/**
 * The craft drawn in a few dozen calls while it holds a pose (#795, #2230).
 * The Veritech is about 170 meshes over 45 materials, one draw each, every
 * frame: most of the city's draws wherever the craft is in view. While nothing
 * moves against the alignment pivot (craftPose.ts), the parts that share a
 * material are drawn as one mesh baked in that pose: the same triangles, the
 * same material, the same transforms, so the same pixels, in one draw a
 * material.
 *
 * Upper-body parts (~151 meshes) and leg parts (~26 meshes) are watched in
 * separate pose buckets (#2230), so walking in Guardian or Battloid keeps the
 * entire upper body merged in camera and canopy passes while only the swinging
 * leg parts draw live, and each bucket waits `settleFrames` before baking so
 * render frames between fixed 60 Hz steps never trigger mid-animation bakes.
 *
 * Left live: blended parts (drawn back to front), parts with a skeleton,
 * morphs or instances, and a material's only part in its bucket.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { craftStandIns } from './casters';
import {
	applyBounds,
	isKeptLive,
	isLegPart,
	placeUnder,
	POSE_SETTLE_FRAMES,
	shows,
	watchPose,
	type PoseWatch
} from './craftPose';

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

interface Bucket {
	readonly groups: Group[];
	readonly merged: Mesh[];
	readonly pose: PoseWatch;
	baked: number;
	standing: boolean;
}

export interface CraftSnapshot {
	/** Whether every bucket of the snapshot stands in for its parts this frame. */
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
	meshes: readonly AbstractMesh[],
	settleFrames = POSE_SETTLE_FRAMES,
	// A craft whose legs never walk (the fighter-only variant) keeps one bucket (#2311).
	splitLegs = true
): CraftSnapshot {
	const place = new Matrix();
	// Grouped by body/leg bucket, material and vertex layout, in the parts' own order.
	const byKey = new Map<string, { limb: 'body' | 'leg'; list: Mesh[] }>();
	for (const mesh of meshes) {
		if (isKeptLive(mesh)) continue;
		if (!mergeable(mesh) || !placeUnder(mesh, root, place) || place.determinant() <= 0) continue;
		const limb: 'body' | 'leg' = splitLegs && isLegPart(mesh, root) ? 'leg' : 'body';
		const key = [
			limb,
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
		const existing = byKey.get(key);
		if (existing) existing.list.push(mesh);
		else byKey.set(key, { limb, list: [mesh] });
	}
	const byLimb: Record<'body' | 'leg', Group[]> = { body: [], leg: [] };
	const allGroups: Group[] = [];
	for (const { limb, list } of byKey.values()) {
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
		const suffix = limb === 'leg' ? ' (legs)' : '';
		const mesh = new Mesh(`Craft snapshot: ${first.material!.name}${suffix}`, scene);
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
		const group: Group = { mesh, parts, kinds, out };
		byLimb[limb].push(group);
		allGroups.push(group);
	}
	// Its shaders compiled ahead (#795): after the first frame drawn, once the
	// sun's shadows and lights are as the snapshot will draw under them.
	scene.onAfterRenderObservable.addOnce(() => {
		for (const g of allGroups)
			if (!g.mesh.isDisposed())
				g.mesh.material?.forceCompilationAsync(g.mesh).catch((error: unknown) => {
					console.warn('A craft snapshot shader did not compile ahead.', error);
				});
	});
	const buckets: Bucket[] = [];
	for (const limb of ['body', 'leg'] as const) {
		const groups = byLimb[limb];
		if (!groups.length) continue;
		const merged = groups.flatMap((g) => g.parts.map((p) => p.mesh));
		buckets.push({
			groups,
			merged,
			pose: watchPose(scene, pivot, merged),
			baked: -1,
			standing: false
		});
	}
	// A part part-faded draws blended: the snapshot cannot stand in for it.
	const fading = (m: AbstractMesh) =>
		m.isEnabled() && m.isVisible && m.visibility > 0 && m.visibility < 1;
	const normal = new Matrix();

	const bakeGroup = (g: Group) => {
		let minX = Infinity,
			minY = Infinity,
			minZ = Infinity;
		let maxX = -Infinity,
			maxY = -Infinity,
			maxZ = -Infinity;
		let anchorX = 0,
			anchorY = 0,
			anchorZ = 0,
			anchored = false;
		for (const p of g.parts) {
			if (!shows(p.mesh)) continue;
			const src = p.data.get(VertexBuffer.PositionKind)!;
			if (!src.length) continue;
			placeUnder(p.mesh, root, place);
			const m = place.m;
			const x = src[0]!,
				y = src[1]!,
				z = src[2]!;
			anchorX = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
			anchorY = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
			anchorZ = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
			anchored = true;
			break;
		}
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
					if (!on) {
						const hx = anchored ? anchorX : 0;
						const hy = anchored ? anchorY : 0;
						const hz = anchored ? anchorZ : 0;
						for (let i = 0; i < p.count; i++) {
							const o = base + i * 3;
							dst[o] = hx;
							dst[o + 1] = hy;
							dst[o + 2] = hz;
						}
						continue;
					}
					for (let i = 0; i < p.count; i++) {
						const o = base + i * 3,
							s = i * 3;
						const x = src[s]!,
							y = src[s + 1]!,
							z = src[s + 2]!;
						const px = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
						const py = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
						const pz = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
						dst[o] = px;
						dst[o + 1] = py;
						dst[o + 2] = pz;
						if (px < minX) minX = px;
						if (py < minY) minY = py;
						if (pz < minZ) minZ = pz;
						if (px > maxX) maxX = px;
						if (py > maxY) maxY = py;
						if (pz > maxZ) maxZ = pz;
					}
				} else if (k === VertexBuffer.NormalKind || k === VertexBuffer.TangentKind) {
					// As Babylon's shaders turn them: by the place's 3x3 (its inverse transpose
					// for a part scaled unevenly), the length left for the shader to normalise.
					const n = p.mesh.nonUniformScaling
						? (place.invertToRef(normal), normal.transposeToRef(normal), normal.m)
						: m;
					const t = k === VertexBuffer.TangentKind ? m : n;
					const t0 = t[0]!,
						t1 = t[1]!,
						t2 = t[2]!;
					const t4 = t[4]!,
						t5 = t[5]!,
						t6 = t[6]!;
					const t8 = t[8]!,
						t9 = t[9]!,
						t10 = t[10]!;
					for (let i = 0; i < p.count; i++) {
						const o = base + i * stride,
							s = i * stride;
						const a = src[s]!,
							b = src[s + 1]!,
							c = src[s + 2]!;
						dst[o] = a * t0 + b * t4 + c * t8;
						dst[o + 1] = a * t1 + b * t5 + c * t9;
						dst[o + 2] = a * t2 + b * t6 + c * t10;
						if (stride === 4) dst[o + 3] = src[s + 3]!;
					}
				} else dst.set(src, base);
			}
		}
		for (const k of g.kinds) g.mesh.updateVerticesData(k, g.out.get(k)!);
		applyBounds(g.mesh, minX, minY, minZ, maxX, maxY, maxZ);
	};

	const showBucket = (bucket: Bucket, on: boolean) => {
		if (on === bucket.standing) return;
		bucket.standing = on;
		for (const g of bucket.groups) {
			g.mesh.setEnabled(on);
			for (const p of g.parts) p.mesh.layerMask = on ? HIDDEN_FROM_CAMERAS : p.layerMask;
		}
	};

	// After each bucket watch's own observer: it has looked at this frame's pose.
	const observer = scene.onBeforeRenderObservable.add(() => {
		for (const bucket of buckets) {
			if (bucket.pose.held < settleFrames || !bucket.pose.placeable || bucket.merged.some(fading)) {
				showBucket(bucket, false);
				continue;
			}
			if (bucket.baked !== bucket.pose.version) {
				for (const g of bucket.groups) bakeGroup(g);
				bucket.baked = bucket.pose.version;
			}
			// Not until every snapshot mesh in the bucket can draw: a frame without the craft is wrong.
			showBucket(
				bucket,
				bucket.groups.every((g) => g.mesh.isReady(true))
			);
		}
	});
	return {
		get standing() {
			return buckets.length > 0 && buckets.every((b) => b.standing);
		},
		meshes: allGroups.map((g) => g.mesh),
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			for (const bucket of buckets) {
				showBucket(bucket, false);
				bucket.pose.dispose();
			}
			for (const g of allGroups) {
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
