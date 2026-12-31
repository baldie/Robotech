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
 * render frames between fixed 60 Hz steps never trigger mid-animation bakes. A
 * settled bucket bakes a few parts a frame (bakeTurns.ts, #2703), and stands in
 * once the last is in.
 *
 * A Battloid that takes aim (#4077) has two more buckets, the arms with the gun
 * and the hips; its arms and its torso each hang on the pivot they turn on and
 * are watched under it, so both stay merged while they follow the aim.
 *
 * Wings that can sweep (#3021) go last in each mesh, watched apart: while they
 * turn, the mesh draws only up to them and they draw live, and once they hold
 * still, at either end, only their own vertices are baked again. A wing has one
 * part a material, so a merge of its own would save no draws here.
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
import { takeBakeTurn, uploadVertices } from './bakeTurns';
import { craftStandIns } from './casters';
import {
	applyBounds,
	isKeptLive,
	limbOf,
	placeUnder,
	POSE_SETTLE_FRAMES,
	shows,
	watchPose,
	wingHinge,
	type Limb,
	type PoseWatch
} from './craftPose';
import { joinIndices, ownVertices } from './craftVertices';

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
	/** Its parts, those on a sweeping wing last (#3021). */
	readonly parts: Part[];
	/** How many of them are not on a sweeping wing, and their indices: what draws while the wings turn. */
	readonly fixed: number;
	readonly fixedIndices: number;
	readonly indices: number;
	/** What the last bake of each section covers. */
	readonly box: Record<'body' | 'wings', Box>;
	readonly kinds: string[];
	readonly out: Map<string, Float32Array>;
	/** Bytes a vertex takes over all its kinds. */
	readonly vertexBytes: number;
}

interface Box {
	readonly min: [number, number, number];
	readonly max: [number, number, number];
}

/** How far a section's bake has got (#2703). */
interface Progress {
	/** The pose it bakes; a pose that moved on starts it over. */
	version: number;
	group: number;
	part: number;
	/** Where the group's hidden parts collapse to. */
	readonly anchor: [number, number, number];
}

/** The parts of a bucket that hold a pose together: all but the sweeping wings, or those (#3021). */
interface Section {
	readonly of: 'body' | 'wings';
	readonly merged: Mesh[];
	readonly pose: PoseWatch;
	baked: number;
	readonly progress: Progress;
}

interface Bucket {
	readonly groups: Group[];
	/** What its merges hang from, and its parts are placed under. */
	readonly under: TransformNode;
	readonly body: Section;
	readonly wings: Section | null;
	standing: boolean;
	/** Whether it stands in for its sweeping wings too: only while they hold still. */
	wingsIn: boolean;
}

export interface CraftSnapshot {
	/** Whether every bucket of the snapshot stands in for its parts this frame, but for wings that are turning (#3021). */
	readonly standing: boolean;
	/** The snapshot's meshes (for the debug and the tests). */
	readonly meshes: readonly Mesh[];
	/** Whether any bucket has stood in since it was made. */
	readonly stood: boolean;
	/**
	 * Steps aside for good and frees its vertices, but keeps its meshes' compiled
	 * shaders until `dispose` (#2703): Babylon deletes a shader with its last
	 * mesh, so the snapshot made next would compile the same ones again.
	 */
	retire(): void;
	dispose(): void;
}

const emptyBox = (): Box => ({ min: [0, 0, 0], max: [0, 0, 0] });

/** The parts of `g` in a section: the sweeping wings' are its last (#3021). */
function partsOf(g: Group, of: Section['of']): readonly Part[] {
	return of === 'body' ? g.parts.slice(0, g.fixed) : g.parts.slice(g.fixed);
}

function mergeable(mesh: AbstractMesh): mesh is Mesh {
	if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager) return false;
	if (mesh.hasThinInstances || mesh.instances.length || mesh.subMeshes?.length !== 1) return false;
	const m = mesh.material;
	if (!m || m.needAlphaBlending()) return false;
	if (!mesh.getIndices()?.length) return false;
	return mesh.getVerticesDataKinds().every((k) => KINDS.includes(k));
}

/**
 * Stores a part's indices in 16 bits where its vertices allow (#2703). Babylon
 * compiles a shader of its own for 32-bit indices, though WebGL draws both the
 * same: the live parts then shared none with the snapshot, and the first form
 * change after a restart compiled two.
 */
export function narrowIndices(meshes: readonly AbstractMesh[]): void {
	for (const mesh of meshes) {
		if (!(mesh instanceof Mesh) || mesh.subMeshes?.length !== 1) continue;
		const indices = mesh.getIndices();
		if (!(indices instanceof Uint32Array) || mesh.getTotalVertices() > 0xffff) continue;
		mesh.setIndices(Uint16Array.from(indices), mesh.getTotalVertices());
	}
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
	const byKey = new Map<string, { limb: Limb; on: TransformNode | null; list: Mesh[] }>();
	for (const mesh of meshes) {
		if (isKeptLive(mesh)) continue;
		if (!mergeable(mesh) || !placeUnder(mesh, root, place) || place.determinant() <= 0) continue;
		const { limb, on } = splitLegs ? limbOf(mesh, root) : { limb: 'body' as const, on: null };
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
		else byKey.set(key, { limb, on, list: [mesh] });
	}
	const byLimb: Record<Limb, Group[]> = { body: [], leg: [], arms: [], hips: [] };
	const hangs = new Map<Limb, TransformNode>();
	const allGroups: Group[] = [];
	for (const { limb, on, list } of byKey.values()) {
		if (list.length < 2) continue;
		if (on) hangs.set(limb, on);
		list.sort((a, b) => Number(!!wingHinge(a)) - Number(!!wingHinge(b)));
		const first = list[0]!;
		const kinds = first.getVerticesDataKinds();
		const parts: Part[] = [];
		let vertices = 0;
		for (const mesh of list) {
			const data = new Map<string, Float32Array>();
			for (const k of kinds) data.set(k, ownVertices(mesh, k));
			const count = data.get(VertexBuffer.PositionKind)!.length / 3;
			parts.push({ mesh, data, offset: vertices, count, layerMask: mesh.layerMask });
			vertices += count;
		}
		const suffix = { body: '', leg: ' (legs)', arms: ' (arms)', hips: ' (hips)' }[limb];
		const mesh = new Mesh(`Craft snapshot: ${first.material!.name}${suffix}`, scene);
		const out = new Map<string, Float32Array>();
		for (const k of kinds) {
			const stride = first.getVertexBuffer(k)!.getSize();
			const buffer = new Float32Array(vertices * stride);
			out.set(k, buffer);
			mesh.setVerticesData(k, buffer, true, stride);
		}
		mesh.setIndices(joinIndices(parts, vertices), vertices);
		mesh.material = first.material;
		mesh.parent = on ?? root;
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
		let floats = 0;
		for (const buffer of out.values()) floats += buffer.length / vertices;
		const vertexBytes = floats * Float32Array.BYTES_PER_ELEMENT;
		const still = parts.filter((p) => !wingHinge(p.mesh));
		const indicesOf = (of: readonly Part[]) =>
			of.reduce((n, p) => n + p.mesh.getIndices()!.length, 0);
		const group: Group = {
			mesh,
			parts,
			fixed: still.length,
			fixedIndices: indicesOf(still),
			indices: indicesOf(parts),
			box: { body: emptyBox(), wings: emptyBox() },
			kinds,
			out,
			vertexBytes
		};
		byLimb[limb].push(group);
		allGroups.push(group);
	}
	// Its shaders compiled ahead (#795): after the first frame drawn, once the
	// sun's shadows and lights are as the snapshot will draw under them.
	scene.onAfterRenderObservable.addOnce(() => {
		for (const g of allGroups)
			if (g.mesh.geometry && !g.mesh.isDisposed())
				g.mesh.material?.forceCompilationAsync(g.mesh).catch((error: unknown) => {
					console.warn('A craft snapshot shader did not compile ahead.', error);
				});
	});
	const buckets: Bucket[] = [];
	for (const limb of ['body', 'leg', 'arms', 'hips'] as const) {
		const groups = byLimb[limb];
		if (!groups.length) continue;
		const section = (of: Section['of']): Section => {
			const merged = groups.flatMap((g) => partsOf(g, of).map((p) => p.mesh));
			return {
				of,
				merged,
				pose: watchPose(scene, hangs.get(limb) ?? pivot, merged),
				baked: -1,
				progress: { version: -1, group: 0, part: 0, anchor: [0, 0, 0] }
			};
		};
		const sweeps = groups.some((g) => g.fixed < g.parts.length);
		buckets.push({
			groups,
			under: hangs.get(limb) ?? root,
			body: section('body'),
			wings: sweeps ? section('wings') : null,
			standing: false,
			wingsIn: false
		});
	}
	// A part part-faded draws blended: the snapshot cannot stand in for it.
	const fading = (m: AbstractMesh) =>
		m.isEnabled() && m.isVisible && m.visibility > 0 && m.visibility < 1;
	const normal = new Matrix();

	/** Clears the group's bounds and finds where its hidden parts collapse to: its first shown vertex. */
	const startGroup = (g: Group, of: Section['of'], at: Progress, under: TransformNode) => {
		at.part = 0;
		g.box[of].min.fill(Infinity);
		g.box[of].max.fill(-Infinity);
		at.anchor.fill(0);
		for (const p of partsOf(g, of)) {
			if (!shows(p.mesh)) continue;
			const src = p.data.get(VertexBuffer.PositionKind)!;
			if (!src.length) continue;
			placeUnder(p.mesh, under, place);
			const m = place.m;
			const x = src[0]!,
				y = src[1]!,
				z = src[2]!;
			at.anchor[0] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
			at.anchor[1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
			at.anchor[2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
			break;
		}
	};

	const bakePart = (g: Group, p: Part, { min, max }: Box, at: Progress, under: TransformNode) => {
		placeUnder(p.mesh, under, place);
		const m = place.m;
		const on = shows(p.mesh);
		for (const k of g.kinds) {
			const src = p.data.get(k)!;
			const dst = g.out.get(k)!;
			const stride = src.length / p.count;
			const base = p.offset * stride;
			if (k === VertexBuffer.PositionKind) {
				if (!on) {
					const hx = at.anchor[0];
					const hy = at.anchor[1];
					const hz = at.anchor[2];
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
					if (px < min[0]) min[0] = px;
					if (py < min[1]) min[1] = py;
					if (pz < min[2]) min[2] = pz;
					if (px > max[0]) max[0] = px;
					if (py > max[1]) max[1] = py;
					if (pz > max[2]) max[2] = pz;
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
	};

	/** Bakes the parts this frame's turn allows; true once the whole section is in. */
	const bakeSome = ({ groups, under }: Bucket, section: Section): boolean => {
		const { of, pose, progress: at } = section;
		if (at.version !== pose.version) {
			at.version = pose.version;
			at.group = 0;
			startGroup(groups[0]!, of, at, under);
		}
		while (at.group < groups.length) {
			const g = groups[at.group]!;
			const parts = partsOf(g, of);
			const first = at.part;
			while (at.part < parts.length) {
				const p = parts[at.part]!;
				if (!takeBakeTurn(scene, p.count * g.vertexBytes)) break;
				bakePart(g, p, g.box[of], at, under);
				at.part++;
			}
			if (at.part > first) {
				const last = parts[at.part - 1]!;
				const from = parts[first]!.offset;
				for (const k of g.kinds)
					uploadVertices(g.mesh, k, g.out.get(k)!, from, last.offset + last.count);
			}
			if (at.part < parts.length) return false;
			at.group++;
			if (at.group < groups.length) startGroup(groups[at.group]!, of, at, under);
		}
		section.baked = pose.version;
		return true;
	};

	let stood = false;
	const showBucket = (bucket: Bucket, on: boolean, wingsIn = false) => {
		if (on === bucket.standing && wingsIn === bucket.wingsIn) return;
		bucket.standing = on;
		bucket.wingsIn = wingsIn;
		if (on) stood = true;
		for (const g of bucket.groups) {
			g.mesh.setEnabled(on && (wingsIn || g.fixed > 0));
			g.parts.forEach((p, i) => {
				p.mesh.layerMask = on && (wingsIn || i < g.fixed) ? HIDDEN_FROM_CAMERAS : p.layerMask;
			});
			if (!on) continue;
			// The wings' triangles are the last: drawn only while they are in (#3021).
			for (const sub of g.mesh.subMeshes) sub.indexCount = wingsIn ? g.indices : g.fixedIndices;
			const { body, wings } = g.box;
			const low = (k: 0 | 1 | 2) => (wingsIn ? Math.min(body.min[k], wings.min[k]) : body.min[k]);
			const high = (k: 0 | 1 | 2) => (wingsIn ? Math.max(body.max[k], wings.max[k]) : body.max[k]);
			applyBounds(g.mesh, low(0), low(1), low(2), high(0), high(1), high(2));
		}
	};
	/** Whether a section's parts have settled and are all baked as they are; bakes what this frame allows. */
	const settled = (bucket: Bucket, section: Section): boolean => {
		const { pose, merged } = section;
		if (pose.held < settleFrames || !pose.placeable || merged.some(fading)) return false;
		return section.baked === pose.version || bakeSome(bucket, section);
	};

	// After each bucket watch's own observer: it has looked at this frame's pose.
	const observer = scene.onBeforeRenderObservable.add(() => {
		for (const bucket of buckets) {
			const { groups, body, wings } = bucket;
			// Not until every snapshot mesh in the bucket can draw: a frame without the craft is wrong.
			const on = settled(bucket, body) && groups.every((g) => g.mesh.isReady(true));
			showBucket(bucket, on, on && !!wings && settled(bucket, wings));
		}
	});
	let retired = false;
	const retire = () => {
		if (retired) return;
		retired = true;
		scene.onBeforeRenderObservable.remove(observer);
		for (const bucket of buckets) {
			showBucket(bucket, false);
			bucket.body.pose.dispose();
			bucket.wings?.pose.dispose();
		}
		for (const g of allGroups) {
			craftStandIns(scene).delete(g.mesh);
			for (const light of scene.lights) {
				const i = light.includedOnlyMeshes.indexOf(g.mesh);
				if (i >= 0) light.includedOnlyMeshes.splice(i, 1);
				const j = light.excludedMeshes.indexOf(g.mesh);
				if (j >= 0) light.excludedMeshes.splice(j, 1);
			}
			g.mesh.geometry?.dispose();
			// Out of the scene: its ready checks would compile a shader for a mesh with no vertices.
			scene.removeMesh(g.mesh);
			// Its copies of the vertices go too: all it is kept for is the shaders.
			g.parts.length = 0;
			g.out.clear();
		}
	};
	return {
		get standing() {
			return buckets.length > 0 && buckets.every((b) => b.standing);
		},
		meshes: allGroups.map((g) => g.mesh),
		get stood() {
			return stood;
		},
		retire,
		dispose() {
			retire();
			for (const g of allGroups) g.mesh.dispose(false, false);
		}
	};
}
