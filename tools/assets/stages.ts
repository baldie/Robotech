import { PropertyType } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import type { PBRSpecularGlossiness, Specular } from '@gltf-transform/extensions';
import {
	clearNodeParent,
	clearNodeTransform,
	draco,
	getGLPrimitiveCount,
	join,
	meshopt,
	prune,
	simplifyPrimitive,
	transformPrimitive,
	weld
} from '@gltf-transform/functions';
import type {
	Document,
	GLTF,
	Material,
	Node,
	Primitive,
	Scene,
	Texture,
	mat4
} from '@gltf-transform/core';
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

/**
 * Which `MapKind` each texture slot belongs to, keyed by the name the property
 * graph gives the edge. Extension slots are in here too: the core five are not
 * the whole story, and before this map existed `keepMaps: ['baseColor']` still
 * shipped meltrandi's 366 KB `specularGlossinessTexture`, because the slot
 * belongs to `KHR_materials_pbrSpecularGlossiness` rather than to the material.
 *
 * A slot missing from here is left alone rather than guessed at — see
 * `pruneMaps` — and `checkOutput` warns about it, which is the signal to add it.
 */
export const TEXTURE_SLOT_KINDS: Readonly<Record<string, MapKind>> = {
	baseColorTexture: 'baseColor',
	normalTexture: 'normal',
	metallicRoughnessTexture: 'metallicRoughness',
	emissiveTexture: 'emissive',
	occlusionTexture: 'occlusion',
	// KHR_materials_pbrSpecularGlossiness: diffuse is the albedo under another
	// name, and specular-glossiness is the same job as metallic-roughness.
	//
	// Assumption, recorded because it is a semantic judgment rather than a fact:
	// mapping specularGlossinessTexture to 'metallicRoughness' treats the two
	// workflows as the same slot. They are not the same encoding — one packs
	// specular colour and glossiness, the other metalness and roughness — but
	// they answer the same question about a surface, so a config that declines
	// metallic-roughness means to decline specular-glossiness too. If a variant
	// ever wants one without the other, this needs a MapKind of its own.
	diffuseTexture: 'baseColor',
	specularGlossinessTexture: 'metallicRoughness'
};

/**
 * Removes texture slots not in `keep`, then drops textures nothing references.
 *
 * Extension slots go through the property graph rather than through typed
 * setters, because every extension spells its own, and a slot whose kind is
 * unknown is kept: deleting a texture on a guess is worse than shipping it, and
 * `checkOutput` raises a warning for anything retained that `keep` did not ask
 * for.
 */
export async function pruneMaps(doc: Document, keep: MapKind[]): Promise<void> {
	const kept = new Set(keep);
	const graph = doc.getGraph();
	for (const material of doc.getRoot().listMaterials()) {
		if (!kept.has('metallicRoughness')) await foldDroppedSurfaceMaps(material);
		for (const kind of Object.keys(SLOTS) as MapKind[]) {
			if (!kept.has(kind) && SLOTS[kind](material)) CLEAR[kind](material);
		}
		for (const extension of material.listExtensions()) {
			for (const edge of graph.listChildEdges(extension)) {
				if (edge.getChild().propertyType !== PropertyType.TEXTURE) continue;
				const kind = TEXTURE_SLOT_KINDS[edge.getName()];
				if (kind && !kept.has(kind)) edge.dispose();
			}
		}
	}
	for (const texture of doc.getRoot().listTextures()) {
		const used = texture.listParents().some((p) => p.propertyType !== 'Root');
		if (!used) texture.dispose();
	}
}

/**
 * Sets the named materials' alphaMode to OPAQUE; returns the names it changed.
 * Throws on a name the document does not have, so a renamed or dropped part
 * fails the run instead of quietly shipping blended again.
 *
 * For alpha that is decoration, not a cut-out: the SDF-1's bridge tower (1016)
 * is BLEND for a glass strip in its albedo's alpha, and Babylon draws a blended
 * mesh without writing depth, so the tower's own inner faces drew over its
 * outer walls and the hull read as hollow (#169). Opaque, the glass is a lit
 * window and the tower writes depth and casts its shadow like every other part.
 * Only named materials, so a real cut-out elsewhere keeps its alpha.
 */
export function makeOpaque(doc: Document, names: readonly string[]): string[] {
	const materials = doc.getRoot().listMaterials();
	const missing = names.filter((name) => !materials.some((m) => m.getName() === name));
	if (missing.length > 0) {
		throw new Error(`makeOpaque: no material named ${missing.join(', ')}`);
	}
	const changed: string[] = [];
	for (const material of materials) {
		if (!names.includes(material.getName()) || material.getAlphaMode() === 'OPAQUE') continue;
		material.setAlphaMode('OPAQUE');
		changed.push(material.getName());
	}
	return changed;
}

/**
 * Sets the named materials' alphaMode to MASK at the given cutoff; returns the
 * names it changed. Throws on a name the document does not have, as makeOpaque
 * does, and on a cutoff outside 0..1.
 *
 * For alpha that is a real cut-out: the VF-1's insignia decals (#177) are BLEND
 * in the source, and drawn opaque they show their square backgrounds. Masked,
 * they keep their shapes, write depth like the hull they sit on, and leave the
 * blended pass (and its per-frame sort) to the canopy.
 */
export function makeMask(doc: Document, cutoffs: Readonly<Record<string, number>>): string[] {
	const materials = doc.getRoot().listMaterials();
	const names = Object.keys(cutoffs);
	const missing = names.filter((name) => !materials.some((m) => m.getName() === name));
	if (missing.length > 0) {
		throw new Error(`makeMask: no material named ${missing.join(', ')}`);
	}
	for (const name of names) {
		const cutoff = cutoffs[name]!;
		if (!(cutoff >= 0 && cutoff <= 1)) {
			throw new Error(`makeMask: ${name} cutoff ${cutoff} is outside 0..1`);
		}
	}
	const changed: string[] = [];
	for (const material of materials) {
		const cutoff = cutoffs[material.getName()];
		if (cutoff === undefined) continue;
		if (material.getAlphaMode() !== 'MASK' || material.getAlphaCutoff() !== cutoff) {
			changed.push(material.getName());
		}
		material.setAlphaMode('MASK').setAlphaCutoff(cutoff);
	}
	return changed;
}

/**
 * Overrides the metallic factor of the named materials (#212), for a model
 * that leaves it to glTF's default of 1 without a metallic map to go under it:
 * a fully metallic surface reflects only its environment, and the battle's is
 * black space, so the hull drew near black. Only the named materials change;
 * a name the model does not have fails the run.
 */
export function setMetallic(doc: Document, factors: Readonly<Record<string, number>>): string[] {
	const materials = doc.getRoot().listMaterials();
	const names = Object.keys(factors);
	const missing = names.filter((name) => !materials.some((m) => m.getName() === name));
	if (missing.length > 0) {
		throw new Error(`setMetallic: no material named ${missing.join(', ')}`);
	}
	for (const name of names) {
		const factor = factors[name]!;
		if (!(factor >= 0 && factor <= 1)) {
			throw new Error(`setMetallic: ${name} metallic ${factor} is outside 0..1`);
		}
	}
	const changed: string[] = [];
	for (const material of materials) {
		const factor = factors[material.getName()];
		if (factor === undefined) continue;
		if (material.getMetallicFactor() !== factor) changed.push(material.getName());
		material.setMetallicFactor(factor);
	}
	return changed;
}

/** What two materials may differ in and still be drawn as one (#258). */
const COLOUR_ONLY = new Set(['name', 'extras', 'baseColorFactor', 'roughnessFactor']);

/**
 * Folds materials that differ only in their base colour factor into one, and
 * carries each one's colour on its vertices instead (COLOR_0, which glTF
 * multiplies into the base colour exactly as it does the factor), so a later
 * `joinByMaterial` leaves one draw where there were several (#258). Returns the
 * material count before and after.
 *
 * Everything else about two materials (maps, metallic, extensions, alpha mode)
 * must be equal for them to merge, but for roughness, which may differ by up
 * to `roughness`: no vertex attribute carries it, so a merged group takes the
 * roughness of its most-drawn member. 0 merges only exact matches, and leaves
 * the look exactly as it was.
 *
 * A colour the vertices already carry is multiplied by the factor, as the
 * renderer would have done. Written as VEC3: a VEC4 colour makes Babylon blend
 * the mesh, and these are opaque (every vertex alpha in the hero is 1).
 * Blended materials, and any whose factor has an alpha below 1, are left
 * alone: the factor's alpha is the point of them. Identical materials merge
 * with no colour written at all. A KHR_materials_specular left at its defaults
 * is dropped first: it draws exactly as no extension does, and would keep two
 * otherwise equal materials apart.
 *
 * A primitive whose material reads no map also loses its texture coordinates:
 * nothing samples them, and the join keeps primitives apart whose attributes
 * differ, so a stray TEXCOORD_1 on one part would cost a draw of its own.
 */
export function mergeByVertexColour(
	doc: Document,
	{ roughness = 0 }: { roughness?: number } = {}
): { before: number; after: number } {
	const prims = doc
		.getRoot()
		.listMeshes()
		.flatMap((mesh) => mesh.listPrimitives());
	const uses = new Map<Material, number>();
	for (const prim of prims) {
		const material = prim.getMaterial();
		if (material) uses.set(material, (uses.get(material) ?? 0) + 1);
	}
	const materials = doc.getRoot().listMaterials();
	const before = materials.length;
	for (const material of materials) dropDefaultSpecular(material);
	// Most-drawn first, so each group is led by the member whose roughness it keeps.
	const ranked = [...materials].sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0));
	const groups: Material[][] = [];
	for (const material of ranked) {
		if (material.getAlphaMode() === 'BLEND' || material.getBaseColorFactor()[3] !== 1) continue;
		const group = groups.find(
			([lead]) =>
				lead!.equals(material, COLOUR_ONLY) &&
				Math.abs(lead!.getRoughnessFactor() - material.getRoughnessFactor()) <= roughness
		);
		if (group) group.push(material);
		else groups.push([material]);
	}
	const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
	for (const group of groups) {
		if (group.length < 2) continue;
		const [kept] = group as [Material];
		const factor = (m: Material) => m.getBaseColorFactor().join();
		const coloured = group.some((m) => factor(m) !== factor(kept));
		for (const prim of prims) {
			const material = prim.getMaterial();
			if (!material || !group.includes(material)) continue;
			if (coloured) colourVertices(doc, buffer, prim, material.getBaseColorFactor());
			prim.setMaterial(kept);
		}
		if (coloured) kept.setBaseColorFactor([1, 1, 1, 1]);
		for (const gone of group.slice(1)) gone.dispose();
	}
	for (const prim of prims) {
		const material = prim.getMaterial();
		if (!material || readsMaps(doc, material)) continue;
		for (const semantic of prim.listSemantics()) {
			if (semantic.startsWith('TEXCOORD_')) prim.setAttribute(semantic, null);
		}
	}
	return { before, after: doc.getRoot().listMaterials().length };
}

/** Removes a KHR_materials_specular that holds only the extension's defaults, which draw as none. */
function dropDefaultSpecular(material: Material): void {
	const specular = material.getExtension<Specular>('KHR_materials_specular');
	if (
		specular &&
		specular.getSpecularFactor() === 1 &&
		specular.getSpecularColorFactor().every((c) => c === 1) &&
		!specular.getSpecularTexture() &&
		!specular.getSpecularColorTexture()
	) {
		material.setExtension('KHR_materials_specular', null);
	}
}

/** Whether a material, or any of its extensions, references a texture. */
function readsMaps(doc: Document, material: Material): boolean {
	const graph = doc.getGraph();
	const textured = (p: Parameters<typeof graph.listChildren>[0]) =>
		graph.listChildren(p).some((c) => c.propertyType === PropertyType.TEXTURE);
	return textured(material) || material.listExtensions().some(textured);
}

/** Writes `factor` (times any colour already there) onto a primitive's vertices, as VEC3. */
function colourVertices(
	doc: Document,
	buffer: ReturnType<Document['createBuffer']>,
	prim: Primitive,
	factor: readonly number[]
): void {
	const position = prim.getAttribute('POSITION');
	if (!position) return;
	const count = position.getCount();
	const existing = prim.getAttribute('COLOR_0');
	const array = new Float32Array(count * 3);
	const el = [1, 1, 1, 1];
	for (let i = 0; i < count; i++) {
		if (existing) existing.getElement(i, el);
		for (let k = 0; k < 3; k++) array[i * 3 + k] = el[k]! * factor[k]!;
	}
	prim.setAttribute(
		'COLOR_0',
		doc.createAccessor().setType('VEC3').setArray(array).setBuffer(buffer)
	);
}

/** Mean of each RGBA channel, 0..1, whatever the image's own channel layout. */
async function meanRGBA(image: Uint8Array): Promise<[number, number, number, number]> {
	const { data, info } = await sharp(image)
		.toColourspace('srgb')
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const sums = [0, 0, 0, 0];
	for (let i = 0; i < data.length; i += info.channels) {
		for (let c = 0; c < 4; c++) sums[c]! += data[i + c]!;
	}
	const pixels = data.length / info.channels;
	return sums.map((s) => s / pixels / 255) as [number, number, number, number];
}

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * A factor multiplies its map, so dropping a surface map and keeping its factor
 * ships the factor alone — and the factors were authored to sit under a map.
 * glTF defaults metallic and roughness to 1, so the SDF-1's non-metallic,
 * fairly glossy plating shipped as rough bare metal; meltrandi's specular and
 * glossiness were 1, and spec-gloss scales diffuse by (1 - specular), so the
 * Queadluun-Rau shipped as a black mirror. Folding the map's mean into the
 * factor keeps what the map contributed on average, which is the most a single
 * number can keep.
 *
 * Specular colour in a spec-gloss map is sRGB-encoded (glossiness, in alpha, is
 * linear); the mean is taken before linearising, which is close enough for a
 * stand-in value.
 */
async function foldDroppedSurfaceMaps(material: Material): Promise<void> {
	const mr = material.getMetallicRoughnessTexture()?.getImage();
	if (mr) {
		const [, g, b] = await meanRGBA(mr);
		material.setRoughnessFactor(material.getRoughnessFactor() * g);
		material.setMetallicFactor(material.getMetallicFactor() * b);
	}
	const sg = material.getExtension<PBRSpecularGlossiness>('KHR_materials_pbrSpecularGlossiness');
	const sgImage = sg?.getSpecularGlossinessTexture()?.getImage();
	if (sg && sgImage) {
		const [r, g, b, a] = await meanRGBA(sgImage);
		const [sr, sgF, sb] = sg.getSpecularFactor();
		sg.setSpecularFactor([sr * srgbToLinear(r), sgF * srgbToLinear(g), sb * srgbToLinear(b)]);
		sg.setGlossinessFactor(sg.getGlossinessFactor() * a);
	}
}

function powerOfTwoAtMost(n: number): number {
	return 2 ** Math.max(0, Math.floor(Math.log2(n)));
}

/**
 * Clamps the longest edge to the largest power of two that fits inside
 * `maxSize`, then derives the other edge from the true aspect ratio - so the
 * short edge is usually *not* a power of two. Textures already within
 * `maxSize` are left untouched.
 *
 * Power-of-two on *both* edges and a preserved aspect ratio are incompatible
 * unless the ratio is itself a power of two, and the previous version resolved
 * that silently in favour of the snap, with `fit: 'fill'`. `1200x800 @1024`
 * became `1024x512`, stretching the image under UVs authored for 3:2;
 * `4096x3000 @1024` *upscaled* the short edge to 1024, spending bytes against
 * the budget to overshoot the fit. Both are invisible to every automated check
 * and land squarely in the owner's visual channel, which is why the fit wins.
 *
 * Nothing downstream needs power-of-two anyway: the target is WebGL2 and the
 * outputs are WebP, both of which mipmap non-power-of-two textures. The snap
 * on the long edge survives only because it costs nothing wherever
 * `maxTextureSize` is itself a power of two, and `powerOfTwoAtMost` keeps the
 * long edge inside `maxSize` where it is not - the test's `@1000` case holds
 * that, so this does not depend on the rung values staying as they are.
 *
 * Every source texture today is square, so this distinction is dormant and a
 * square fixture cannot hold it. `stages.textures.test.ts` pins `1200x800`
 * and `4096x3000` precisely because the next download is what this is for.
 */
export async function resizeTextures(doc: Document, maxSize: number): Promise<void> {
	for (const texture of doc.getRoot().listTextures()) {
		const image = texture.getImage();
		if (!image) continue;
		const { width, height } = await sharp(image).metadata();
		if (!width || !height || Math.max(width, height) <= maxSize) continue;
		const longEdge = powerOfTwoAtMost(maxSize);
		const scale = longEdge / Math.max(width, height);
		// `fit: 'fill'` would stretch, but these dimensions already are the true
		// ratio to within the half-pixel of rounding, so there is nothing to
		// stretch; it only stops sharp letterboxing or cropping that rounding.
		const w = width >= height ? longEdge : Math.max(1, Math.round(width * scale));
		const h = height > width ? longEdge : Math.max(1, Math.round(height * scale));
		const resized = await sharp(image).resize(w, h, { fit: 'fill' }).toBuffer();
		texture.setImage(new Uint8Array(resized));
	}
}

/** At most this many colours, a texture is a palette atlas. */
export const PALETTE_COLOURS = 256;

async function isPalette(image: Uint8Array): Promise<boolean> {
	const data = await sharp(image).removeAlpha().raw().toBuffer();
	const seen = new Set<number>();
	for (let i = 0; i < data.length; i += 3) {
		seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
		if (seen.size > PALETTE_COLOURS) return false;
	}
	return true;
}

/**
 * Re-encodes textures as WebP, or leaves them alone. `lossless: 'palettes'`
 * keeps a palette atlas (a texture of PALETTE_COLOURS colours or fewer: the
 * low-poly car packs, #330) exact: lossy WebP's chroma subsampling bleeds an
 * atlas's cells into each other, and a yellow headlight goes grey. Painted
 * textures stay lossy, where it costs nothing to see and saves the bytes.
 * Returns the palette atlases it kept exact.
 */
export async function compressTextures(
	doc: Document,
	mode: 'webp' | 'none',
	{ lossless = false }: { lossless?: boolean | 'palettes' } = {}
): Promise<Set<Texture>> {
	const palettes = new Set<Texture>();
	if (mode === 'none') return palettes;
	const textures = doc.getRoot().listTextures();
	if (textures.length === 0) return palettes;
	doc.createExtension(EXTTextureWebP).setRequired(true);
	// The writer keys images by URI, so a.png and a.jpeg both becoming a.webp
	// would silently overwrite one with the other. Refuse instead.
	const taken = new Set(textures.map((t) => t.getURI()).filter((uri) => uri !== ''));
	for (const texture of textures) {
		const image = texture.getImage();
		if (!image || texture.getMimeType() === WEBP) continue;
		const palette = lossless === 'palettes' && (await isPalette(image));
		if (palette) palettes.add(texture);
		const exact = palette || lossless === true;
		const webp = await sharp(image)
			.webp(exact ? { lossless: true } : { quality: WEBP_QUALITY })
			.toBuffer();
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
	return palettes;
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
 *
 * `positionBits` overrides the library's 14-bit position quantization. Both
 * encoders quantize against each primitive's own bounding box, so the error is
 * a fixed fraction of the part's size and grows with any scale applied later.
 * Omitted, the library default applies, which keeps every existing output
 * byte-identical.
 */
export async function compressGeometry(
	doc: Document,
	mode: 'draco' | 'meshopt' | 'none',
	positionBits?: number
): Promise<void> {
	if (mode === 'none' || countPrimitives(doc) === 0) return;
	const bits = positionBits === undefined ? {} : { quantizePosition: positionBits };
	if (mode === 'draco') {
		await doc.transform(draco(bits));
		return;
	}
	await MeshoptEncoder.ready;
	await doc.transform(meshopt({ encoder: MeshoptEncoder, ...bits }));
}

/** Animation channels across every clip in the document. */
export function countAnimationChannels(doc: Document): number {
	return doc
		.getRoot()
		.listAnimations()
		.reduce((total, animation) => total + animation.listChannels().length, 0);
}

/**
 * `a * b`, both column-major 4x4 matrices. Duplicated in stages.variants.test.ts
 * on purpose: it keeps that test's placement check independent of this code.
 */
function matrixProduct(a: readonly number[], b: readonly number[]): mat4 {
	const out = new Array<number>(16);
	for (let col = 0; col < 4; col++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[col * 4 + k]!;
			out[col * 4 + row] = sum;
		}
	}
	return out as mat4;
}

/** A weight this close to 1 is treated as binding a vertex to one joint alone. */
const RIGID_WEIGHT_EPSILON = 1e-3;

/**
 * The single joint that every vertex of a primitive is bound to with full
 * weight, so one matrix bakes the whole primitive. Null when the primitive
 * blends between joints, or when its vertices follow different joints — neither
 * can be baked this way.
 */
function rigidJoint(prim: Primitive): number | null {
	const joints = prim.getAttribute('JOINTS_0');
	const weights = prim.getAttribute('WEIGHTS_0');
	if (!joints || !weights || prim.getAttribute('JOINTS_1')) return null;
	const jointElement = [0, 0, 0, 0];
	const weightElement = [0, 0, 0, 0];
	let only: number | null = null;
	for (let i = 0; i < joints.getCount(); i++) {
		joints.getElement(i, jointElement);
		weights.getElement(i, weightElement);
		let bound: number | null = null;
		for (let k = 0; k < 4; k++) {
			if (weightElement[k]! > 1 - RIGID_WEIGHT_EPSILON) bound = jointElement[k]!;
		}
		if (bound === null) return null;
		if (only === null) only = bound;
		else if (only !== bound) return null;
	}
	return only;
}

/**
 * Replaces a rigidly skinned node's vertex data with its skinned positions and
 * drops the skin. Returns whether anything was baked.
 *
 * The hero is the only skinned model in the set and is rigid: one of its 201
 * primitives carries weights, 24 vertices all bound to a single joint. Blend
 * skinning is refused rather than approximated, because the quiet failure is a
 * part rendered in the wrong place.
 */
function bakeSkinnedNode(node: Node): boolean {
	const skin = node.getSkin();
	if (!skin) return false;
	// A renderer ignores a skinned node's own transform, so the baked vertices
	// are already in world space and the node's place in the hierarchy is
	// discarded rather than baked. That only holds if nothing hangs off it.
	if (node.listChildren().length > 0) {
		throw new Error(`bakeToRestPose: skinned node '${node.getName()}' has children`);
	}
	const joints = skin.listJoints();
	const inverseBind = skin.getInverseBindMatrices();
	for (const prim of node.getMesh()?.listPrimitives() ?? []) {
		if (!prim.getAttribute('JOINTS_0')) continue;
		const index = rigidJoint(prim);
		if (index === null) {
			throw new Error(
				`bakeToRestPose: node '${node.getName()}' is blend-skinned, which cannot be baked`
			);
		}
		const joint = joints[index];
		if (!joint) {
			throw new Error(
				`bakeToRestPose: node '${node.getName()}' names joint ${index} of ${joints.length}`
			);
		}
		const bind = inverseBind?.getElement(index, new Array<number>(16));
		transformPrimitive(
			prim,
			bind ? matrixProduct(joint.getWorldMatrix(), bind) : joint.getWorldMatrix()
		);
		for (const semantic of prim.listSemantics()) {
			if (semantic.startsWith('JOINTS_') || semantic.startsWith('WEIGHTS_')) {
				prim.setAttribute(semantic, null);
			}
		}
	}
	node.setSkin(null);
	return true;
}

const IDENTITY: mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

interface Pivot {
	/** The source node (a bone) whose subtree moves as one part. */
	readonly bone: Node;
	/** The new node the part hangs from, at the bone's world position. */
	readonly node: Node;
}

/**
 * One pivot node per articulated part (#229), added to the scene at its bone's
 * world position with no rotation or scale, so a renderer turns the part about
 * the model's own axes. Throws on a bone name the model does not have.
 */
function articulationPivots(
	doc: Document,
	scene: Scene,
	parts: Readonly<Record<string, string>>
): Pivot[] {
	const nodes = doc.getRoot().listNodes();
	return Object.entries(parts).map(([name, boneName]) => {
		const bone = nodes.find((n) => n.getName() === boneName);
		if (!bone) throw new Error(`bakeToRestPose: no node named '${boneName}' for part '${name}'`);
		const w = bone.getWorldMatrix();
		const node = doc.createNode(name).setTranslation([w[12], w[13], w[14]]);
		scene.addChild(node);
		return { bone, node };
	});
}

/** The pivot of the nearest articulated bone above `node`, if any. */
function pivotOf(node: Node, pivots: readonly Pivot[]): Pivot | undefined {
	for (let up = node.getParentNode(); up; up = up.getParentNode()) {
		const pivot = pivots.find((p) => p.bone === up);
		if (pivot) return pivot;
	}
	return undefined;
}

/**
 * Freezes the model in its rest pose: animation clips and the skin go, and each
 * mesh node's world transform is baked into its vertex data so the node ends up
 * a direct child of the scene with no transform.
 *
 * Must run before `joinByMaterial`. Nearly every part of the hero sits at a
 * local identity and takes its placement from the bone chain above it, so a
 * join that merged those parts first would stack 201 of them on the origin —
 * and `join` only merges siblings, which is the other reason to flatten here.
 *
 * Disposing an `Animation` leaves its channels alive, and a live channel still
 * counts as a reference to its target node: without the explicit channel and
 * sampler disposal below, 94 dead bones survive the prune and ship.
 *
 * `parts` names subtrees to keep movable (#229), part name -> bone name: every
 * mesh under that bone is baked into the frame of a new node, named for the
 * part, at the bone's world position. Its vertices stay exactly where they were;
 * only the pivot node moves them. The landing gear is the use: the slice stays
 * skinless and joined, and the gear can still swing.
 */
export async function bakeToRestPose(
	doc: Document,
	parts: Readonly<Record<string, string>> = {}
): Promise<void> {
	for (const animation of doc.getRoot().listAnimations()) {
		for (const channel of animation.listChannels()) channel.dispose();
		for (const sampler of animation.listSamplers()) sampler.dispose();
		animation.dispose();
	}
	for (const scene of doc.getRoot().listScenes()) {
		// Snapshot the mesh nodes first: the loop below reparents as it goes.
		const meshNodes: Node[] = [];
		scene.traverse((node) => {
			if (node.getMesh()) meshNodes.push(node);
		});
		// Baking writes into vertex data, so two nodes sharing a mesh would both
		// bake into the same arrays and the second would land displaced.
		for (const node of meshNodes) {
			const mesh = node.getMesh()!;
			const shared = mesh
				.listParents()
				.some((parent) => parent.propertyType === PropertyType.NODE && parent !== node);
			if (shared) node.setMesh(mesh.clone());
		}
		// Assumption: no mesh node is an ancestor of a joint. Clearing a mesh
		// node's parent and transform changes its descendants' world matrices, so
		// a later skinned bake would read a modified joint tree and misplace its
		// part. Throw rather than bake wrong.
		const meshNodeSet = new Set(meshNodes);
		for (const skin of doc.getRoot().listSkins()) {
			for (const joint of skin.listJoints()) {
				for (let up = joint.getParentNode(); up; up = up.getParentNode()) {
					if (meshNodeSet.has(up)) {
						throw new Error(
							`bakeToRestPose: mesh node '${up.getName()}' is an ancestor of joint '${joint.getName()}'`
						);
					}
				}
			}
		}
		const pivots = articulationPivots(doc, scene, parts);
		for (const node of meshNodes) {
			// Found before clearNodeParent cuts the node from its bone.
			const pivot = pivotOf(node, pivots);
			if (pivot && node.getSkin()) {
				throw new Error(`bakeToRestPose: articulated node '${node.getName()}' is skinned`);
			}
			const wasSkinned = bakeSkinnedNode(node);
			clearNodeParent(node);
			if (wasSkinned) {
				node.setMatrix(IDENTITY);
				continue;
			}
			if (pivot) {
				// Into the pivot's frame: the world matrix less the hinge's position.
				const [px, py, pz] = pivot.node.getTranslation();
				const m = node.getMatrix();
				m[12] -= px;
				m[13] -= py;
				m[14] -= pz;
				node.setMatrix(m);
				clearNodeTransform(node);
				scene.removeChild(node);
				pivot.node.addChild(node);
				continue;
			}
			clearNodeTransform(node);
		}
	}
	for (const skin of doc.getRoot().listSkins()) skin.dispose();
	// The bone chain is inert now, and an empty node still costs bytes.
	await doc.transform(prune({ propertyTypes: [PropertyType.NODE], keepLeaves: false }));
}

/**
 * Merges primitives that share a material, taking the hero from 201 draw calls
 * to 54. It also turns former primitive borders into interior edges the
 * simplifier may collapse, but that is a small effect: the hero's achieved
 * triangle count improves only 3.6% (152,647 to 147,118). See the task 4
 * report — the simplifier's floor is set by attribute seams inside each part,
 * not by the borders between parts.
 *
 * `join` only merges siblings, skips nodes an animation targets and skips
 * skinned nodes, so it does real work only after `bakeToRestPose`. `keepNamed`
 * is off deliberately: every node in the source set is named, so leaving it on
 * would merge nothing at all.
 */
export async function joinByMaterial(doc: Document): Promise<{ before: number; after: number }> {
	const before = countPrimitives(doc);
	await doc.transform(join({ keepMeshes: false, keepNamed: false }));
	return { before, after: countPrimitives(doc) };
}
