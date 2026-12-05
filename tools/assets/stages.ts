import { EXTTextureWebP } from '@gltf-transform/extensions';
import {
	draco,
	getGLPrimitiveCount,
	meshopt,
	simplifyPrimitive,
	weld
} from '@gltf-transform/functions';
import type { Document, GLTF, Material, Primitive, Texture } from '@gltf-transform/core';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import type { MapKind } from './config';

const WEBP = 'image/webp';
const WEBP_QUALITY = 80;

const SLOTS: Record<MapKind, (m: Material) => Texture | null> = {
	baseColor: (m) => m.getBaseColorTexture(),
	normal: (m) => m.getNormalTexture(),
	metallicRoughness: (m) => m.getMetallicRoughnessTexture(),
	emissive: (m) => m.getEmissiveTexture(),
	occlusion: (m) => m.getOcclusionTexture()
};

const CLEAR: Record<MapKind, (m: Material) => void> = {
	baseColor: (m) => void m.setBaseColorTexture(null),
	normal: (m) => void m.setNormalTexture(null),
	metallicRoughness: (m) => void m.setMetallicRoughnessTexture(null),
	emissive: (m) => void m.setEmissiveTexture(null),
	occlusion: (m) => void m.setOcclusionTexture(null)
};

/** Removes texture slots not in `keep`, then drops textures nothing references. */
export async function pruneMaps(doc: Document, keep: MapKind[]): Promise<void> {
	const kept = new Set(keep);
	for (const material of doc.getRoot().listMaterials()) {
		for (const kind of Object.keys(SLOTS) as MapKind[]) {
			if (!kept.has(kind) && SLOTS[kind](material)) CLEAR[kind](material);
		}
	}
	for (const texture of doc.getRoot().listTextures()) {
		const used = texture.listParents().some((p) => p.propertyType !== 'Root');
		if (!used) texture.dispose();
	}
}

function nearestPowerOfTwo(n: number): number {
	return 2 ** Math.max(0, Math.round(Math.log2(n)));
}

/**
 * Clamps the longest edge to `maxSize`, keeping aspect ratio and snapping each
 * edge to a power of two. Textures already within `maxSize` are left untouched.
 */
export async function resizeTextures(doc: Document, maxSize: number): Promise<void> {
	for (const texture of doc.getRoot().listTextures()) {
		const image = texture.getImage();
		if (!image) continue;
		const { width, height } = await sharp(image).metadata();
		if (!width || !height || Math.max(width, height) <= maxSize) continue;
		const scale = maxSize / Math.max(width, height);
		const w = Math.min(maxSize, nearestPowerOfTwo(width * scale));
		const h = Math.min(maxSize, nearestPowerOfTwo(height * scale));
		const resized = await sharp(image).resize(w, h, { fit: 'fill' }).toBuffer();
		texture.setImage(new Uint8Array(resized));
	}
}

/** Re-encodes textures as WebP, or leaves them alone. */
export async function compressTextures(doc: Document, mode: 'webp' | 'none'): Promise<void> {
	if (mode === 'none') return;
	const textures = doc.getRoot().listTextures();
	if (textures.length === 0) return;
	doc.createExtension(EXTTextureWebP).setRequired(true);
	// The writer keys images by URI, so a.png and a.jpeg both becoming a.webp
	// would silently overwrite one with the other. Refuse instead.
	const taken = new Set(textures.map((t) => t.getURI()).filter((uri) => uri !== ''));
	for (const texture of textures) {
		const image = texture.getImage();
		if (!image || texture.getMimeType() === WEBP) continue;
		const webp = await sharp(image).webp({ quality: WEBP_QUALITY }).toBuffer();
		texture.setImage(new Uint8Array(webp)).setMimeType(WEBP);
		const uri = texture.getURI();
		if (!uri) continue;
		const next = uri.replace(/\.[^./]+$/, '') + '.webp';
		if (next !== uri && taken.has(next)) {
			throw new Error(`compressTextures: two textures would both be written to '${next}'`);
		}
		taken.delete(uri);
		taken.add(next);
		texture.setURI(next);
	}
}

/**
 * glTF draw modes that produce triangles: TRIANGLES, TRIANGLE_STRIP and
 * TRIANGLE_FAN. Spelled as numbers because `Primitive.Mode` is a plain record,
 * which `noUncheckedIndexedAccess` widens to `| undefined`. Line and point
 * primitives are counted as primitives but never simplified.
 */
const TRIANGLE_MODES: ReadonlySet<GLTF.MeshPrimitiveMode> = new Set([4, 5, 6]);

function listTrianglePrimitives(doc: Document): Primitive[] {
	return doc
		.getRoot()
		.listMeshes()
		.flatMap((mesh) => mesh.listPrimitives())
		.filter((prim) => TRIANGLE_MODES.has(prim.getMode()));
}

/** Primitives across every mesh, whatever their draw mode. */
export function countPrimitives(doc: Document): number {
	return doc
		.getRoot()
		.listMeshes()
		.reduce((total, mesh) => total + mesh.listPrimitives().length, 0);
}

/** Triangles across every mesh. Line and point primitives contribute nothing. */
export function countTriangles(doc: Document): number {
	return listTrianglePrimitives(doc).reduce((total, prim) => total + getGLPrimitiveCount(prim), 0);
}

/**
 * Merges bitwise identical vertices and gives every primitive an index buffer.
 * Must run before `simplifyTo`: meshoptimizer collapses edges between shared
 * vertices, so an unwelded primitive barely reduces at all.
 */
export async function weldVertices(doc: Document): Promise<void> {
	await doc.transform(weld());
}

/**
 * Ceiling on simplification error, as a fraction of each mesh's radius. The
 * ratio is the control; this is only the guard that stops a part deforming to
 * reach it. meshoptimizer's own default of 0.0001 quits so early that a
 * 473k-triangle model stops at 267k, and past 0.01 a higher ceiling buys
 * nothing — both measured on the source set.
 */
const SIMPLIFY_ERROR = 0.01;

/** Floor per primitive, so a 201-part model still has 201 parts afterwards. */
const MIN_TRIANGLES_PER_PRIMITIVE = 12;

function keepCount(triangles: number, ratio: number): number {
	return Math.min(triangles, Math.max(MIN_TRIANGLES_PER_PRIMITIVE, Math.floor(triangles * ratio)));
}

/** The largest ratio whose per-primitive keep counts still fit the budget. */
function solveRatio(counts: number[], targetTriangles: number): number {
	const total = (ratio: number) => counts.reduce((sum, c) => sum + keepCount(c, ratio), 0);
	let low = 0;
	let high = 1;
	// 40 halvings resolve the ratio far finer than a triangle, and the search
	// reads only triangle counts, so it is both cheap and deterministic.
	for (let i = 0; i < 40; i++) {
		const mid = (low + high) / 2;
		if (total(mid) > targetTriangles) high = mid;
		else low = mid;
	}
	return low;
}

/**
 * Decimates geometry towards `targetTriangles`, reducing every primitive by the
 * same proportion so a many-part model keeps its part proportions. Primitives
 * are simplified one at a time rather than through the `simplify` transform,
 * which applies a single ratio and disposes any primitive it collapses to
 * nothing — that would quietly delete the small parts of a 201-part mech.
 *
 * A model already at or under the target is left exactly as it is.
 */
export async function simplifyTo(
	doc: Document,
	targetTriangles: number
): Promise<{ before: number; after: number }> {
	const before = countTriangles(doc);
	if (before <= targetTriangles) return { before, after: before };
	await MeshoptSimplifier.ready;
	const primitives = listTrianglePrimitives(doc);
	const ratio = solveRatio(
		primitives.map((prim) => getGLPrimitiveCount(prim)),
		targetTriangles
	);
	for (const prim of primitives) {
		const triangles = getGLPrimitiveCount(prim);
		const keep = keepCount(triangles, ratio);
		if (keep >= triangles) continue;
		if (!prim.getIndices()) {
			throw new Error('simplifyTo: primitive has no indices; run weldVertices first');
		}
		simplifyPrimitive(prim, {
			simplifier: MeshoptSimplifier,
			ratio: keep / triangles,
			error: SIMPLIFY_ERROR
		});
	}
	return { before, after: countTriangles(doc) };
}

/**
 * Declares a geometry compression extension on the document. Both encoders run
 * at write time, so the `NodeIO` doing the writing needs their dependencies
 * registered — see `createIO` in run.ts.
 */
export async function compressGeometry(
	doc: Document,
	mode: 'draco' | 'meshopt' | 'none'
): Promise<void> {
	if (mode === 'none' || countPrimitives(doc) === 0) return;
	if (mode === 'draco') {
		await doc.transform(draco());
		return;
	}
	await MeshoptEncoder.ready;
	await doc.transform(meshopt({ encoder: MeshoptEncoder }));
}
