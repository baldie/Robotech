// How the foes are shaded (#1256). #436's SD figures (the Regult and Glaug
// pods) come out of the kit bake with no normals (tools/assets/kit.ts drops
// them: the city's props make their own for the inked shader), but the foes
// are drawn as plain glTF with Babylon's PBR material, which then lights each
// pixel by its triangle's screen-space face normal: every facet its own flat
// shade, where the VF-1's model carries smooth normals. David's verdict
// (2026-12-13): smooth, for every intruder. So every foe mesh without normals
// gets them at load, smoothed across facets that meet at less than
// `CREASE_DEGREES` and kept hard at sharper folds; a model that ships its own
// (the Queadluun-Rau's, like the VF-1's) keeps them. The topology is untouched
// (the leg rig, render/podRig.ts, finds the Glaug's pieces by it).
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Scene } from '@babylonjs/core/scene';
import { foeCelMaterial, inkFoeMeshes, isFoeCel } from './foeCel';

export type FoeShade = 'flat' | 'smooth' | 'cel';

/**
 * Experimental > Intruder shading (#1419; first #1323's Pod shading): every
 * intruder kind side by side. `smooth` (no word), the standard (#1256);
 * `?foeshade=flat` (or `off`, the old kill switch) for flat facets; or
 * `?foeshade=cel`, the city's inked bands (render/foeCel.ts). `?podshade=`,
 * the old word, still works when `foeshade` is absent. `view`: only how the
 * foes are drawn.
 */
export function pickFoeShade(search: string): FoeShade {
	const params = new URLSearchParams(search);
	const word = (params.get('foeshade') ?? params.get('podshade'))?.trim().toLowerCase();
	if (word === 'flat' || word === 'off') return 'flat';
	return word === 'cel' ? 'cel' : 'smooth';
}

/** Facets meeting at less than this fold are shaded as one smooth surface. */
export const CREASE_DEGREES = 50;

/** Positions closer than this (metres) are one corner, for smoothing across seams. */
const WELD = 1e-4;

/**
 * Per-vertex normals for an indexed triangle list, in glTF's winding (front
 * faces counter-clockwise: `(p2 - p1) x (p3 - p1)`; the loader's root flip
 * turns them with the mesh, so Babylon's own ComputeNormals winding would
 * point them inward). Each vertex averages,
 * by area, the faces at its corner (at its position, whichever vertex they
 * use) that lie within `crease` degrees of its own faces' mean.
 */
export function creaseNormals(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	crease = CREASE_DEGREES
): Float32Array {
	const vertexCount = positions.length / 3;
	const faceCount = Math.floor(indices.length / 3);
	// Area-weighted face normals: the cross product's length is twice the area.
	const faces = new Float32Array(faceCount * 3);
	for (let f = 0; f < faceCount; f++) {
		const a = indices[f * 3]! * 3,
			b = indices[f * 3 + 1]! * 3,
			c = indices[f * 3 + 2]! * 3;
		const ux = positions[a]! - positions[b]!,
			uy = positions[a + 1]! - positions[b + 1]!,
			uz = positions[a + 2]! - positions[b + 2]!;
		const vx = positions[c]! - positions[b]!,
			vy = positions[c + 1]! - positions[b + 1]!,
			vz = positions[c + 2]! - positions[b + 2]!;
		faces[f * 3] = uz * vy - uy * vz;
		faces[f * 3 + 1] = ux * vz - uz * vx;
		faces[f * 3 + 2] = uy * vx - ux * vy;
	}
	// Each vertex's own faces, and each corner's (vertices welded by position).
	const own: number[][] = Array.from({ length: vertexCount }, () => []);
	for (let f = 0; f < faceCount; f++) {
		for (let k = 0; k < 3; k++) own[indices[f * 3 + k]!]!.push(f);
	}
	const cornerOf = new Int32Array(vertexCount);
	const cornerIds = new Map<string, number>();
	const cornerSets: Set<number>[] = [];
	for (let v = 0; v < vertexCount; v++) {
		const key = [0, 1, 2].map((k) => Math.round(positions[v * 3 + k]! / WELD)).join(',');
		let id = cornerIds.get(key);
		if (id === undefined) {
			id = cornerSets.length;
			cornerIds.set(key, id);
			cornerSets.push(new Set());
		}
		cornerOf[v] = id;
		for (const f of own[v]!) cornerSets[id]!.add(f);
	}
	const cornerFaces = cornerSets.map((set) => [...set]);
	const unit = (x: number, y: number, z: number): [number, number, number] => {
		const l = Math.hypot(x, y, z);
		return l > 0 ? [x / l, y / l, z / l] : [0, 0, 0];
	};
	const cos = Math.cos((crease * Math.PI) / 180);
	const normals = new Float32Array(vertexCount * 3);
	for (let v = 0; v < vertexCount; v++) {
		let mx = 0,
			my = 0,
			mz = 0;
		for (const f of own[v]!) {
			mx += faces[f * 3]!;
			my += faces[f * 3 + 1]!;
			mz += faces[f * 3 + 2]!;
		}
		const [ox, oy, oz] = unit(mx, my, mz);
		let sx = 0,
			sy = 0,
			sz = 0;
		for (const f of cornerFaces[cornerOf[v]!]!) {
			const fx = faces[f * 3]!,
				fy = faces[f * 3 + 1]!,
				fz = faces[f * 3 + 2]!;
			const [nx, ny, nz] = unit(fx, fy, fz);
			if (nx * ox + ny * oy + nz * oz < cos) continue;
			sx += fx;
			sy += fy;
			sz += fz;
		}
		// A vertex whose own faces cancel out (a sliver folded back on itself)
		// keeps the first face it has: never a zero normal, which draws black.
		if (sx * sx + sy * sy + sz * sz === 0 && own[v]!.length > 0) {
			const f = own[v]![0]!;
			sx = faces[f * 3]!;
			sy = faces[f * 3 + 1]!;
			sz = faces[f * 3 + 2]!;
		}
		const [x, y, z] = unit(sx, sy, sz);
		normals[v * 3] = x;
		normals[v * 3 + 1] = y;
		normals[v * 3 + 2] = z;
	}
	return normals;
}

const smoothed = new WeakSet<Geometry>();

/** Gives each mesh without normals crease-smoothed ones (once per geometry: copies share it). */
export function smoothFoeNormals(meshes: readonly AbstractMesh[]): void {
	for (const mesh of meshes) {
		if (!('geometry' in mesh)) continue;
		const geometry = (mesh as { geometry: Geometry | null }).geometry;
		if (!geometry || smoothed.has(geometry)) continue;
		if (geometry.isVerticesDataPresent(VertexBuffer.NormalKind)) continue;
		const positions = geometry.getVerticesData(VertexBuffer.PositionKind);
		const indices = geometry.getIndices();
		if (!positions || !indices || indices.length < 3) continue;
		geometry.setVerticesData(VertexBuffer.NormalKind, creaseNormals(positions, indices), false, 3);
		smoothed.add(geometry);
	}
}

/**
 * Flat facets (#1419): each foe mesh's normals (and the tangents built on
 * them) taken off, so the PBR shader lights each pixel by its triangle's
 * screen-space face normal. The pods' kit bakes none; the Queadluun-Rau ships
 * its own, so this is what flattens it. Copies share the geometry.
 */
export function flattenFoeNormals(meshes: readonly AbstractMesh[]): void {
	for (const mesh of meshes) {
		if (!('geometry' in mesh)) continue;
		const geometry = (mesh as { geometry: Geometry | null }).geometry;
		if (!geometry) continue;
		geometry.removeVerticesData(VertexBuffer.NormalKind);
		geometry.removeVerticesData(VertexBuffer.TangentKind);
	}
}

/** The colour map a foe's glTF material draws with, if any (the Queadluun-Rau's paint). */
function mapOf(mesh: AbstractMesh): BaseTexture | null {
	const material = mesh.material as {
		albedoTexture?: BaseTexture | null;
		diffuseTexture?: BaseTexture | null;
	} | null;
	return material?.albedoTexture ?? material?.diffuseTexture ?? null;
}

/**
 * Every foe mesh shaded as `shade` says (#1419), whatever its kind: the one
 * call on each model's load (before its leg rig and shader compile) and on
 * each copy (render/mission foeMeshes). Smooth gives normal-less meshes
 * smoothed normals (exactly as before); flat takes the normals off; cel inks
 * each geometry as a city kit and dresses each mesh in the city's banded
 * shader, keeping the mesh's own colour map. Instances share their source's
 * geometry and material, so they are left to it.
 */
export function shadeFoes(scene: Scene, meshes: readonly AbstractMesh[], shade: FoeShade): void {
	if (shade === 'smooth') return smoothFoeNormals(meshes);
	if (shade === 'flat') return flattenFoeNormals(meshes);
	for (const mesh of inkFoeMeshes(meshes)) {
		if (mesh.getClassName() === 'InstancedMesh' || mesh.getTotalVertices() === 0) continue;
		if (isFoeCel(mesh.material)) continue;
		mesh.material = foeCelMaterial(scene, mapOf(mesh));
	}
}
