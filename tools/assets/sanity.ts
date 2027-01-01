import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { PropertyType } from '@gltf-transform/core';
import type { Document, Node, Primitive, Scene, Skin, Texture } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import { ALL_DECODERS, loadInBabylon, messageOf } from './babylon';
import type { DecoderName, LoadedScene } from './babylon';
import type { ModelConfig, VariantConfig } from './config';
import { TEXTURE_SLOT_KINDS, countTriangles } from './stages';

export type Severity = 'fail' | 'warn';

export interface Finding {
	severity: Severity;
	check: string;
	detail: string;
}

type Vec3 = [number, number, number];

const fail = (check: string, detail: string): Finding => ({ severity: 'fail', check, detail });
const warn = (check: string, detail: string): Finding => ({ severity: 'warn', check, detail });

/** `n` as a percentage with one decimal. */
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

/** The first `max` of `items`, with a count of what was left out. */
function summarise(items: string[], max = 5): string {
	if (items.length <= max) return items.join(', ');
	return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

// ---------------------------------------------------------------------------
// Thresholds
//
// Every number here was measured on the four source models, not chosen. The
// rule they follow: a check must stay silent on output the pipeline is supposed
// to produce, with enough margin that it does not start crying wolf after a
// tuning change — a warning that fires on every run gets ignored.
// ---------------------------------------------------------------------------

/**
 * How far the output bounding box may drift from the source's, scaled by the
 * factor `normaliseScale` applied, as a fraction of the model's longest axis.
 * Measured drift on the four models: 0, 0, 0.13% (meltrandi) and 0.16%
 * (vermillion slice, on y). 5% is the brief's figure and leaves 30x headroom.
 *
 * The error is taken relative to the longest axis rather than to each axis's
 * own extent, so a model that is nearly flat on one axis is not judged against
 * a near-zero denominator.
 */
const BOUNDS_TOLERANCE = 0.05;

/** How far the output's longest axis may sit from `realWorldLength`. */
const SCALE_TOLERANCE = 0.005;

/**
 * How far the *skinned* extent may sit from `realWorldLength`. Looser than
 * SCALE_TOLERANCE because `normaliseScale` fits the unskinned bounds, which is
 * the whole reason this check exists: `getBounds` ignores skinning, so nothing
 * in the pipeline has ever measured the size a renderer will draw. Measured
 * difference on the vermillion rig, the only skinned output: 0.0000%.
 */
const SKINNED_SCALE_TOLERANCE = 0.02;

/**
 * A scale factor past these bounds means the source was authored in millimetres
 * or kilometres rather than in its own arbitrary units. Measured factors:
 * vermillion 0.728, meltrandi 8.50, veritech 9.42, sdf1 605. The sdf1 figure is
 * legitimate — a 1,210 m ship modelled two units long — and leaves only 1.65x
 * of margin, so this is deliberately a warning rather than a failure.
 */
const SCALE_FACTOR_MAX = 1000;
const SCALE_FACTOR_MIN = 0.001;

/**
 * WebGL2 guarantees only 256 vertex uniform vectors, and a skin costs roughly
 * four per joint, so past this a minimum-spec device can fail to render the
 * mesh at all — silently. The vermillion rig has 90 joints and trips it.
 */
const MAX_SAFE_JOINTS = 64;

/**
 * Cells along the model's longest axis in the occupancy grid. 16 was chosen by
 * measurement: at 16 the vermillion rig, whose geometry the pipeline does not
 * touch, scores exactly 100.00% globally and 100% on every one of its 200
 * parts, so the check has no false-positive floor at all; at 24 and 32 the
 * same model's legitimate simplification error drags individual parts down to
 * 91% and 80%, which would eat the margin below.
 */
export const OCCUPANCY_RESOLUTION = 16;

/**
 * A sample this close to a cell boundary, as a fraction of a cell, also marks
 * the neighbour across it. Modelled surfaces sit on round coordinates, which
 * land exactly on grid planes, so without this a float32 bake or a meshopt
 * quantisation flips cells and the vermillion rig reads 98.6% instead of 100%.
 * Applied to the output side only: the source snapshot stays crisp.
 */
const OCCUPANCY_INFLATION = 0.02;

/**
 * Global share of the source's occupied cells the output must still cover.
 * Measured on the four models: 100.00% (vermillion rig, sdf1, veritech),
 * 99.43% (vermillion slice, a 1.6:1 simplification) and 98.75% (meltrandi,
 * 12:1). The warn line sits below the worst legitimate figure with 3.75 points
 * of margin; the fail line is far past anything simplification does.
 */
const OCCUPANCY_WARN = 0.95;
const OCCUPANCY_FAIL = 0.85;

/**
 * Share of one source part's own cells the output must still cover, for parts
 * large enough to judge. Worst legitimate figure measured at this resolution:
 * 95% (one vermillion part of 41 cells); every other part of every model scored
 * 99% or 100%.
 *
 * Read the limits on `region-occupancy` before trusting a green result here.
 */
const REGION_OCCUPANCY_WARN = 0.85;
const REGION_OCCUPANCY_FAIL = 0.5;

/**
 * Smallest part this check will judge. Below four cells the retention figure is
 * too granular to mean anything: losing one cell of two reads as 50%.
 */
const MIN_JUDGED_REGION_CELLS = 4;

// ---------------------------------------------------------------------------
// Geometry walking
// ---------------------------------------------------------------------------

/** glTF draw modes that produce triangles. */
const TRIANGLE_MODES: ReadonlySet<number> = new Set([4, 5, 6]);

function sceneOf(doc: Document): Scene | null {
	return doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0] ?? null;
}

function extentOf(scene: Scene): Vec3 {
	const { min, max } = getBounds(scene);
	return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}

const longestOf = (extent: Vec3) => Math.max(extent[0], extent[1], extent[2]);
const AXES = ['x', 'y', 'z'] as const;
const longestAxisOf = (extent: Vec3) => AXES[extent.indexOf(longestOf(extent))]!;

/**
 * Every triangle-bearing primitive with its node, in document order. Nodes are
 * the unit of measurement rather than meshes because Task 5 leaves scale and
 * pivot offset on a wrapper node: a primitive's local vertex positions are
 * pre-scale, and anything measuring real size has to go through the hierarchy.
 */
function* trianglePrimitives(
	doc: Document
): Generator<{ node: Node; prim: Primitive; part: string }> {
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const prims = mesh.listPrimitives();
		for (let i = 0; i < prims.length; i++) {
			const prim = prims[i]!;
			if (!TRIANGLE_MODES.has(prim.getMode())) continue;
			if (!prim.getAttribute('POSITION')) continue;
			const name = node.getName() || mesh.getName() || 'unnamed';
			yield { node, prim, part: prims.length > 1 ? `${name}#${i}` : name };
		}
	}
}

/** Calls `visit` with each triangle of `prim` in world space. */
function forEachWorldTriangle(
	node: Node,
	prim: Primitive,
	visit: (a: Vec3, b: Vec3, c: Vec3) => void
): void {
	const position = prim.getAttribute('POSITION')!;
	const indices = prim.getIndices();
	const count = indices ? indices.getCount() : position.getCount();
	const m = node.getWorldMatrix();
	const local = [0, 0, 0];
	const corners: Vec3[] = [
		[0, 0, 0],
		[0, 0, 0],
		[0, 0, 0]
	];
	for (let i = 0; i + 2 < count; i += 3) {
		for (let k = 0; k < 3; k++) {
			position.getElement(indices ? indices.getScalar(i + k) : i + k, local);
			const [x, y, z] = local as [number, number, number];
			corners[k] = [
				m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
				m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
				m[2]! * x + m[6]! * y + m[10]! * z + m[14]!
			];
		}
		visit(corners[0]!, corners[1]!, corners[2]!);
	}
}

// ---------------------------------------------------------------------------
// Occupancy
// ---------------------------------------------------------------------------

export interface PartOccupancy {
	name: string;
	cells: number[];
}

export interface OccupancySnapshot {
	resolution: number;
	/** Every cell the source covered, as packed grid indices. */
	cells: number[];
	/**
	 * The same, split by the part that covered it. Taken from the source because
	 * `joinByMaterial` destroys primitive identity: after it runs, a part that
	 * folded flat inside a joined group has no primitive of its own to measure.
	 */
	parts: PartOccupancy[];
}

interface Grid {
	min: Vec3;
	cell: number;
	dim: number;
}

/**
 * The grid a document is sampled on, derived from its own world bounds. Sizing
 * the cell by the longest axis makes the grid scale- and position-invariant, so
 * the source snapshot stays comparable after `normaliseScale` and `centrePivot`
 * have moved everything.
 */
function gridFor(doc: Document): Grid | null {
	const scene = sceneOf(doc);
	if (!scene) return null;
	const { min, max } = getBounds(scene);
	const extent: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
	const longest = longestOf(extent);
	if (!Number.isFinite(longest) || longest <= 0) return null;
	// One row of slack per axis absorbs a sample landing exactly on the far face.
	return {
		min: [min[0], min[1], min[2]],
		cell: longest / OCCUPANCY_RESOLUTION,
		dim: OCCUPANCY_RESOLUTION + 2
	};
}

/**
 * Samples the document's surface into grid cells. Triangles are subdivided
 * until their samples are at most half a cell apart, so a single triangle
 * spanning many cells still marks all of them.
 *
 * Skinned primitives are skipped on both sides of the comparison: a renderer
 * places them by their joints, which `getWorldMatrix` knows nothing about, so
 * sampling them here would put them somewhere nothing will ever draw them. The
 * `skinned-scale` check covers the rig's one skinned part instead.
 */
function sampleOccupancy(
	doc: Document,
	inflation: number
): { cells: Set<number>; parts: PartOccupancy[] } {
	const grid = gridFor(doc);
	const cells = new Set<number>();
	const parts: PartOccupancy[] = [];
	if (!grid) return { cells, parts };
	const { min, cell, dim } = grid;
	const clamp = (i: number) => Math.min(dim - 1, Math.max(0, i));
	let local = new Set<number>();
	const mark = (p: Vec3) => {
		const base = [0, 0, 0];
		const lo = [0, 0, 0];
		const hi = [0, 0, 0];
		for (let axis = 0; axis < 3; axis++) {
			const t = (p[axis]! - min[axis]!) / cell;
			const floor = Math.floor(t);
			base[axis] = clamp(floor);
			lo[axis] = inflation > 0 && t - floor < inflation ? -1 : 0;
			hi[axis] = inflation > 0 && t - floor > 1 - inflation ? 1 : 0;
		}
		for (let dx = lo[0]!; dx <= hi[0]!; dx++) {
			for (let dy = lo[1]!; dy <= hi[1]!; dy++) {
				for (let dz = lo[2]!; dz <= hi[2]!; dz++) {
					local.add(
						clamp(base[0]! + dx) + dim * (clamp(base[1]! + dy) + dim * clamp(base[2]! + dz))
					);
				}
			}
		}
	};
	const span = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
	for (const { node, prim, part } of trianglePrimitives(doc)) {
		if (prim.getAttribute('JOINTS_0')) continue;
		local = new Set<number>();
		forEachWorldTriangle(node, prim, (a, b, c) => {
			const longestEdge = Math.max(span(a, b), span(b, c), span(c, a));
			// 16 steps cover a triangle eight cells across, which is the largest
			// in the source set; a bigger one is sampled coarsely rather than
			// allowed to cost quadratic time.
			const steps = Math.min(16, Math.max(1, Math.ceil(longestEdge / (cell / 2))));
			if (steps === 1) {
				mark(a);
				mark(b);
				mark(c);
				return;
			}
			for (let i = 0; i <= steps; i++) {
				for (let j = 0; i + j <= steps; j++) {
					const u = i / steps;
					const v = j / steps;
					const w = 1 - u - v;
					mark([
						a[0] * w + b[0] * u + c[0] * v,
						a[1] * w + b[1] * u + c[1] * v,
						a[2] * w + b[2] * u + c[2] * v
					]);
				}
			}
		});
		if (local.size === 0) continue;
		for (const key of local) cells.add(key);
		parts.push({ name: part, cells: [...local] });
	}
	return { cells, parts };
}

/** Cells the output covers, with boundary samples spilling into the neighbour. */
export function occupiedCells(doc: Document): Set<number> {
	return sampleOccupancy(doc, OCCUPANCY_INFLATION).cells;
}

// ---------------------------------------------------------------------------
// Source measurement
// ---------------------------------------------------------------------------

export interface SourceMeasurement {
	/** Triangles before any stage ran. */
	triangles: number;
	/** World-space extent per axis, before any stage ran. */
	extent: Vec3;
	occupancy: OccupancySnapshot;
}

/**
 * Everything `checkOutput` needs about the source, taken from the freshly read
 * document before any stage has touched it. Must be called first: half of what
 * it records — per-part occupancy above all — stops existing once
 * `bakeToRestPose` and `joinByMaterial` have run.
 */
export function measureSource(doc: Document): SourceMeasurement {
	const scene = sceneOf(doc);
	const { cells, parts } = sampleOccupancy(doc, 0);
	return {
		triangles: countTriangles(doc),
		extent: scene ? extentOf(scene) : [0, 0, 0],
		occupancy: { resolution: OCCUPANCY_RESOLUTION, cells: [...cells], parts }
	};
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function checkVertexData(doc: Document): Finding[] {
	const findings: Finding[] = [];
	const broken: string[] = [];
	const empty: string[] = [];
	const unlit: string[] = [];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const prims = mesh.listPrimitives();
		for (let i = 0; i < prims.length; i++) {
			const prim = prims[i]!;
			const name = `${node.getName() || 'unnamed'}${prims.length > 1 ? `#${i}` : ''}`;
			const position = prim.getAttribute('POSITION');
			if (!position) {
				broken.push(`${name} has no POSITION`);
				continue;
			}
			const array = position.getArray();
			if (!array || array.some((v: number) => !Number.isFinite(v))) broken.push(name);
			if (!TRIANGLE_MODES.has(prim.getMode())) continue;
			const indices = prim.getIndices();
			if ((indices ? indices.getCount() : position.getCount()) < 3) empty.push(name);
			if (!prim.getAttribute('NORMAL')) unlit.push(name);
		}
	}
	if (broken.length > 0) {
		findings.push(
			fail(
				'vertex-positions',
				`${broken.length} primitive(s) with unusable positions: ${summarise(broken)}`
			)
		);
	}
	if (empty.length > 0) {
		findings.push(
			warn(
				'empty-primitive',
				`${empty.length} primitive(s) with no triangles left: ${summarise(empty)}`
			)
		);
	}
	if (unlit.length > 0) {
		// Babylon generates normals at load time, which costs time on every load
		// and gives flat shading where the author meant smooth.
		findings.push(
			warn('normals', `${unlit.length} primitive(s) with no NORMAL attribute: ${summarise(unlit)}`)
		);
	}
	return findings;
}

/** Every texture reference reachable from a material, core slot or extension. */
function listTextureSlots(doc: Document): { material: string; slot: string; texture: Texture }[] {
	const graph = doc.getGraph();
	const slots: { material: string; slot: string; texture: Texture }[] = [];
	for (const material of doc.getRoot().listMaterials()) {
		for (const owner of [material, ...material.listExtensions()]) {
			for (const edge of graph.listChildEdges(owner)) {
				const child = edge.getChild();
				if (child.propertyType !== PropertyType.TEXTURE) continue;
				slots.push({
					material: material.getName() || 'unnamed',
					slot: edge.getName(),
					texture: child as Texture
				});
			}
		}
	}
	return slots;
}

/** Extensions a loader needs in order to decode an image. */
const TEXTURE_EXTENSIONS = new Set(['EXT_texture_webp', 'KHR_texture_basisu']);

function checkTextures(doc: Document, cfg: VariantConfig): Finding[] {
	const findings: Finding[] = [];
	const root = doc.getRoot();
	const kept = new Set(cfg.keepMaps);
	const dangling: string[] = [];
	const unrequested: string[] = [];
	for (const { material, slot, texture } of listTextureSlots(doc)) {
		const image = texture.getImage();
		if (!image || image.byteLength === 0) dangling.push(`${material}.${slot}`);
		const kind = TEXTURE_SLOT_KINDS[slot];
		if (!kind || !kept.has(kind)) unrequested.push(`${material}.${slot}`);
	}
	if (dangling.length > 0) {
		findings.push(
			fail(
				'texture-reference',
				`${dangling.length} slot(s) point at a texture with no image: ${summarise(dangling)}`
			)
		);
	}
	if (unrequested.length > 0) {
		findings.push(
			warn(
				'unrequested-texture',
				`keepMaps asked for [${cfg.keepMaps.join(', ')}] but ${unrequested.length} slot(s) survived: ` +
					`${summarise(unrequested)}. Extend TEXTURE_SLOT_KINDS in stages.ts if the slot should be pruned.`
			)
		);
	}
	const declared = new Set(
		[...root.listExtensionsUsed(), ...root.listExtensionsRequired()].map((e) => e.extensionName)
	);
	const textures = root.listTextures();
	for (const name of declared) {
		// A document requiring a texture extension it never uses is refused
		// outright by some loaders, and veritech has no images at all.
		if (TEXTURE_EXTENSIONS.has(name) && textures.length === 0) {
			findings.push(
				fail('texture-extension', `${name} is declared but the document has no textures`)
			);
		}
	}
	if (textures.some((t) => t.getMimeType() === 'image/webp') && !declared.has('EXT_texture_webp')) {
		findings.push(
			fail('texture-extension', 'a texture is image/webp but EXT_texture_webp is not declared')
		);
	}
	return findings;
}

/**
 * World-space bounds with linear blend skinning applied, which is where a
 * renderer actually draws the mesh. `getBounds` reads node transforms and
 * ignores skins, so for a rig it measures the wrong thing entirely. The method
 * is the one `stages.variants.bake.test.ts` uses: joint world matrix times inverse
 * bind matrix, blended by each vertex's weights.
 *
 * Only the first joint/weight set is read. A primitive with JOINTS_1 falls back
 * to its node transform rather than being measured half-right, and is named in
 * `unmeasured` so the caller can say so rather than fail open.
 */
function skinnedExtent(doc: Document): { extent: Vec3; unmeasured: string[] } | null {
	const min: Vec3 = [Infinity, Infinity, Infinity];
	const max: Vec3 = [-Infinity, -Infinity, -Infinity];
	const unmeasured: string[] = [];
	let measured = false;
	const cover = (p: Vec3) => {
		measured = true;
		for (const axis of [0, 1, 2] as const) {
			min[axis] = Math.min(min[axis], p[axis]);
			max[axis] = Math.max(max[axis], p[axis]);
		}
	};
	for (const { node, prim, part } of trianglePrimitives(doc)) {
		const skin = node.getSkin();
		const joints = prim.getAttribute('JOINTS_0');
		const weights = prim.getAttribute('WEIGHTS_0');
		if (!skin || !joints || !weights || prim.getAttribute('JOINTS_1')) {
			// A skinned primitive with a second influence set is the only case worth
			// reporting: the others are simply not skinned.
			if (skin && prim.getAttribute('JOINTS_1')) unmeasured.push(part);
			forEachWorldTriangle(node, prim, (a, b, c) => {
				cover(a);
				cover(b);
				cover(c);
			});
			continue;
		}
		const inverseBind = skin.getInverseBindMatrices();
		const matrices = skin.listJoints().map((joint, i) => ({
			world: joint.getWorldMatrix(),
			bind: inverseBind?.getElement(i, new Array<number>(16))
		}));
		const position = prim.getAttribute('POSITION')!;
		const vertex = [0, 0, 0];
		const jointIds = [0, 0, 0, 0];
		const vertexWeights = [0, 0, 0, 0];
		for (let i = 0; i < position.getCount(); i++) {
			position.getElement(i, vertex);
			joints.getElement(i, jointIds);
			weights.getElement(i, vertexWeights);
			const out: Vec3 = [0, 0, 0];
			for (let k = 0; k < 4; k++) {
				const weight = vertexWeights[k]!;
				if (weight === 0) continue;
				const entry = matrices[jointIds[k]!];
				if (!entry) continue;
				const bound = entry.bind ? applyMatrix(entry.bind, vertex as Vec3) : (vertex as Vec3);
				const world = applyMatrix(entry.world, bound);
				for (const axis of [0, 1, 2] as const) out[axis] += weight * world[axis];
			}
			cover(out);
		}
	}
	if (!measured) return null;
	return { extent: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], unmeasured };
}

/** `m * p` for a column-major 4x4 matrix and a point. */
function applyMatrix(m: readonly number[], p: Vec3): Vec3 {
	return [
		m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
		m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
		m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!
	];
}

function checkSkins(doc: Document): Finding[] {
	const findings: Finding[] = [];
	for (const skin of doc.getRoot().listSkins() as Skin[]) {
		const joints = skin.listJoints().length;
		if (joints > MAX_SAFE_JOINTS) {
			findings.push(
				warn(
					'skin-joints',
					`a skin has ${joints} joints, needing about ${joints * 4} vertex uniform vectors; ` +
						`WebGL2 only guarantees 256, so a minimum-spec device may draw nothing at all`
				)
			);
		}
	}
	return findings;
}

function checkExtent(
	doc: Document,
	model: ModelConfig,
	source: SourceMeasurement,
	scaleFactor: number
): Finding[] {
	const scene = sceneOf(doc);
	if (!scene) return [fail('geometry', 'the document has no scene')];
	const extent = extentOf(scene);
	const longest = longestOf(extent);
	if (!Number.isFinite(longest) || longest <= 0) {
		return [fail('geometry', `the output has no measurable extent: [${extent.join(', ')}]`)];
	}
	const findings: Finding[] = [];
	const sourceLongest = longestOf(source.extent);
	if (sourceLongest > 0) {
		const expected = source.extent.map((e) => e * scaleFactor) as Vec3;
		const scale = longestOf(expected);
		const off = AXES.map((axis, i) => ({
			axis,
			drift: Math.abs(extent[i]! - expected[i]!) / scale,
			got: extent[i]!,
			want: expected[i]!
		})).filter((a) => a.drift > BOUNDS_TOLERANCE);
		if (off.length > 0) {
			findings.push(
				fail(
					'bounds',
					`the output bounding box does not match the scaled source on ` +
						summarise(
							off.map(
								(a) =>
									`${a.axis} (${a.got.toFixed(3)} against ${a.want.toFixed(3)}, ${pct(a.drift)} of the model)`
							)
						)
				)
			);
		}
	}
	if (Math.abs(longest / model.realWorldLength - 1) > SCALE_TOLERANCE) {
		findings.push(
			fail(
				'scale',
				`the longest axis measures ${longest.toFixed(3)} m, not the ${model.realWorldLength} m canon gives it`
			)
		);
	}
	const axis = longestAxisOf(extent);
	if (axis !== model.longestAxis) {
		findings.push(
			fail(
				'longest-axis',
				`the longest axis is ${axis} (${extent.map((e) => e.toFixed(2)).join(', ')}), but ` +
					`realWorldLength describes ${model.longestAxis}: the model is scaled by the ratio between two of its own dimensions`
			)
		);
	}
	if (scaleFactor >= SCALE_FACTOR_MAX || scaleFactor <= SCALE_FACTOR_MIN) {
		findings.push(
			warn(
				'units',
				`normaliseScale applied a factor of ${scaleFactor}, which suggests the source was authored in the wrong units`
			)
		);
	}
	if (doc.getRoot().listSkins().length > 0) {
		const skinned = skinnedExtent(doc);
		const skinnedLongest = skinned ? longestOf(skinned.extent) : 0;
		if (skinned && skinned.unmeasured.length > 0) {
			findings.push(
				warn(
					'skin-influences',
					`${skinned.unmeasured.length} primitive(s) blend across more than four joints ` +
						`(JOINTS_1), so the skinned size check measured their node transform instead: ` +
						`${summarise(skinned.unmeasured)}`
				)
			);
		}
		if (
			skinnedLongest > 0 &&
			Math.abs(skinnedLongest / model.realWorldLength - 1) > SKINNED_SCALE_TOLERANCE
		) {
			findings.push(
				fail(
					'skinned-scale',
					`skinned, the longest axis measures ${skinnedLongest.toFixed(3)} m against the ` +
						`${model.realWorldLength} m it is scaled to; normaliseScale fitted the unskinned bounds`
				)
			);
		}
	}
	return findings;
}

function checkTriangleCeiling(doc: Document, cfg: VariantConfig): Finding[] {
	if (cfg.maxTriangles === null) return [];
	const triangles = countTriangles(doc);
	if (triangles <= cfg.maxTriangles) return [];
	const over = triangles / cfg.maxTriangles - 1;
	return [
		fail(
			'triangles',
			`${triangles} triangles against a ceiling of ${cfg.maxTriangles}, ${pct(over)} over`
		)
	];
}

/**
 * Occupancy, in two bands: how much of the source's volume the whole output
 * still covers, and how much of it each individual source part still covers.
 *
 * `boundsFailed` skips the whole check, and the dependency is not incidental.
 * Both grids are anchored to their own document's bounding box, which is the
 * only way the source snapshot survives `normaliseScale` and `centrePivot` —
 * but it holds only while those two are the *only* things that moved the box.
 * Lose geometry at an extremity and the output's box shrinks, the two grids
 * stop describing the same space, and the retention figure becomes a number
 * with no meaning attached. Reporting it beside a `bounds` failure would be
 * worse than reporting nothing, so when `bounds` has already failed this stays
 * quiet and lets the louder finding stand on its own.
 */
function checkOccupancy(
	doc: Document,
	source: SourceMeasurement,
	boundsFailed: boolean
): Finding[] {
	if (boundsFailed) return [];
	const snapshot = source.occupancy;
	if (snapshot.cells.length === 0) {
		// Failing open in silence is how a check quietly stops existing. Every
		// triangle-bearing primitive in the source was skinned, so there was
		// nothing to snapshot and nothing below ran.
		return [
			warn(
				'occupancy',
				'the source filled no grid cells, so no occupancy comparison was made; ' +
					'every triangle primitive in it is skinned'
			)
		];
	}
	const findings: Finding[] = [];
	const covered = occupiedCells(doc);
	const kept = snapshot.cells.filter((c) => covered.has(c)).length;
	const retention = kept / snapshot.cells.length;
	if (retention < OCCUPANCY_WARN) {
		const detail =
			`the output covers ${pct(retention)} of the ${snapshot.cells.length} grid cells the source filled; ` +
			`${snapshot.cells.length - kept} are now empty`;
		findings.push(
			retention < OCCUPANCY_FAIL ? fail('occupancy', detail) : warn('occupancy', detail)
		);
	}
	// Named for the scale it works at, not the scale it is indexed by. The cells
	// belong to one source part, but whether they are still covered depends on
	// every part near them, so what this detects is a *region* of the model going
	// empty — a limb, a wing, a joined group with space of its own.
	//
	// A single small part vanishing inside a joined group is NOT detected. The
	// hero's 201 parts interpenetrate, so a neighbouring panel keeps covering the
	// cells a lost one vacated: measured at this resolution, deleting a part
	// outright is caught for only about one part in six (21 of 125 judged parts
	// would read below the warn line). A finer grid does not fix it — it raises
	// the noise floor faster than it raises the signal, with legitimate
	// simplification error reaching 20% per part by resolution 32. Per-part
	// collapse detection is cut; see CutList.md for the two approaches a future
	// attempt should take instead. The mitigation in the meantime is a human eye
	// on the model in play, which is a far better detector of a missing panel
	// than any of this.
	const scored = snapshot.parts
		.filter((part) => part.cells.length >= MIN_JUDGED_REGION_CELLS)
		.map((part) => ({
			name: part.name,
			cells: part.cells.length,
			retention: part.cells.filter((c) => covered.has(c)).length / part.cells.length
		}))
		.filter((part) => part.retention < REGION_OCCUPANCY_WARN)
		.sort((a, b) => a.retention - b.retention);
	for (const severity of ['fail', 'warn'] as const) {
		const band = scored.filter((part) =>
			severity === 'fail'
				? part.retention < REGION_OCCUPANCY_FAIL
				: part.retention >= REGION_OCCUPANCY_FAIL
		);
		if (band.length === 0) continue;
		findings.push({
			severity,
			check: 'region-occupancy',
			detail:
				`${band.length} region(s) of the source are no longer covered where they were, ` +
				`named by the part that filled them: ` +
				summarise(band.map((p) => `${p.name} (${pct(p.retention)} of ${p.cells} cells)`))
		});
	}
	return findings;
}

/**
 * Findings over the processed document. Never throws on a judgment call: a
 * malformed output is reported, not raised, so one bad model does not hide the
 * findings for the rest. `run.ts` decides what a `fail` costs.
 */
export function checkOutput(
	doc: Document,
	model: ModelConfig,
	cfg: VariantConfig,
	source: SourceMeasurement,
	scaleFactor: number
): Finding[] {
	// Order matters once: occupancy reads whether the bounding box checks passed,
	// because its grid alignment depends on them. See `checkOccupancy`.
	const extent = checkExtent(doc, model, source, scaleFactor);
	const boundsFailed = extent.some(
		(f) => f.severity === 'fail' && (f.check === 'bounds' || f.check === 'geometry')
	);
	return [
		...checkVertexData(doc),
		...checkTextures(doc, cfg),
		...checkSkins(doc),
		...checkTriangleCeiling(doc, cfg),
		...extent,
		...checkOccupancy(doc, source, boundsFailed)
	];
}

/**
 * What `checkOutput` can still ask of a model once another's parts are on it (./graft):
 * its size, its place and the room it takes are checked before they go on.
 */
export function checkGrafted(doc: Document, cfg: VariantConfig): Finding[] {
	return [
		...checkVertexData(doc),
		...checkTextures(doc, cfg),
		...checkSkins(doc),
		...checkTriangleCeiling(doc, cfg)
	];
}

/** The filename every output directory must carry its CC-BY credit in. */
const CREDIT_FILE = 'license.txt';

/**
 * The downloaded source models are CC-BY-4.0, or CC-BY-NC-SA-4.0 (#212), so
 * every processed output has to keep its author's *verbatim* credit reachable. Present-and-non-blank is not the
 * obligation: the bytes have to match the source's, or the credit has been
 * edited and the licence term is broken. This is why it is a failure and not a
 * warning.
 */
export async function checkCredit(dir: string, sourceDir: string): Promise<Finding[]> {
	let shipped: Buffer;
	try {
		shipped = await readFile(join(dir, CREDIT_FILE));
	} catch {
		return [
			fail('credit', `${CREDIT_FILE} is missing: CC-BY-4.0 requires the credit beside the asset`)
		];
	}
	if (shipped.toString('utf8').trim() === '') {
		return [fail('credit', `${CREDIT_FILE} is empty, which credits nobody`)];
	}
	let original: Buffer;
	try {
		original = await readFile(join(sourceDir, CREDIT_FILE));
	} catch {
		return [
			fail(
				'credit',
				`the source directory has no ${CREDIT_FILE}, so the shipped credit cannot be checked against it`
			)
		];
	}
	if (!shipped.equals(original)) {
		return [
			fail(
				'credit',
				`${CREDIT_FILE} is not the source's byte for byte (${shipped.byteLength} bytes ` +
					`against ${original.byteLength}); CC-BY-4.0 requires the credit verbatim`
			)
		];
	}
	return [];
}

/**
 * The one check that asks the actual runtime. Everything above measures the
 * document the pipeline is about to write, with the same library that writes
 * it; this loads the file that *was* written through Babylon's glTF loader on a
 * headless engine. A file that round-trips through `@gltf-transform` and then
 * throws in the game is exactly what it is here to catch, and the compressed
 * variants make that a live risk: both Draco and meshopt need a decoder that
 * Babylon has to obtain somehow. See `babylon.ts` for how, and why none of it
 * touches the network.
 *
 * Never throws: like `checkOutput`, a broken asset comes back as a finding.
 *
 * What it proves: the glTF parses in Babylon, the buffers resolve, the accessors
 * build, both geometry decoders work on the real compressed data, skins and
 * materials construct, every referenced image file is present and readable, and
 * the result contains geometry.
 *
 * **Where it stops: image bytes are fetched but never decoded.** A `NullEngine`
 * has nothing to decode them with, so a `.webp` replaced with arbitrary bytes
 * passes this check — measured, and pinned by a test that asserts the blindness
 * so a green verdict is never read as more assurance than it is. A *missing*
 * image does fail, which is the more likely pipeline bug of the two. See
 * `CutList.md` (2026-12-05) for the gap and the cheaper way to close it, which
 * does not involve Babylon at all.
 *
 * `decoders` names the decoders that may be used. The default is all of them;
 * the pipeline never passes anything else. Narrowing it is how the check's own
 * failure path is tested, and it is also what a machine missing one of the
 * decoder packages would look like — never a reason to fetch one.
 *
 * That second case is a `fail` and not the `warn` the plan's severity ruling
 * gives to "could not be verified here", and the collapse is deliberate: a
 * decoder package that will not load is a broken install, not an environment
 * limitation, and it breaks the game the same way a broken asset does. The
 * `warn` tier is for a decoder this check cannot reach *by design* — there is
 * no such decoder today, which is why no code emits one.
 */
export async function checkLoadsInBabylon(
	path: string,
	decoders: readonly DecoderName[] = ALL_DECODERS
): Promise<Finding[]> {
	let loaded: LoadedScene;
	try {
		loaded = await loadInBabylon(path, decoders);
	} catch (error) {
		// The loader's own message, unembellished: it names the file and the
		// reason, and anything added here would only get in the way of it.
		return [fail('babylon-load', messageOf(error))];
	}
	if (loaded.vertices === 0) {
		return [
			fail(
				'babylon-load',
				`${basename(path)} loaded in Babylon with no geometry in it: ` +
					`${loaded.meshes} mesh(es), 0 vertices`
			)
		];
	}
	return [];
}
