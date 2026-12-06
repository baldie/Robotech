/**
 * How far each source part's surface moved, per candidate.
 *
 * **Why this exists.** Per-part collapse detection was cut from the pipeline's
 * sanity checks (`CutList.md`, 2026-12-05): `joinByMaterial` destroys primitive
 * identity, so all that was left was an occupancy grid, and measurement put its
 * detection rate at roughly one lost part in six. The recorded mitigation for
 * that cut is **David's eye on the comparison page**, which is why this page was
 * told to make the hero's three worst-distorted parts findable. This module is
 * what points his eye at them.
 *
 * **The measure.** One-sided surface distance. Every source part is sampled on
 * its own surface, and each sample is measured to the nearest point on the
 * *whole* candidate surface — not to the nearest point of the same part, which
 * no longer exists after the join. Distances are reported as a fraction of the
 * model's longest axis, so they are comparable across models and against the
 * simplifier's own error bound (`SIMPLIFY_ERROR = 0.01` of each mesh's radius).
 *
 * This is the approach `CutList.md` names as the one a future attempt should
 * take: *"a one-sided distance check with its tolerance tied to the
 * simplifier's error bound (~1% of length — tunable, unlike bin geometry)"*.
 * It is deliberately **not** centroid proximity, which `Decisions/0007` records
 * as killed and equally blind: in interpenetrating panels there is geometry near
 * every centroid whether or not that panel survived. A panel's *surface*, by
 * contrast, sits in the gap between its neighbours' surfaces, so losing it moves
 * the nearest surface away by roughly the gap.
 *
 * **What it still cannot see,** stated here rather than only in a report: a part
 * flush against a surviving neighbour. If two surfaces are coincident, deleting
 * one leaves the other at distance ~0 and this reads as no change. The measured
 * detection rate on the hero is in `deviation.test.ts`, which deletes real parts
 * one at a time and counts how many the measure would rank into a page-sized
 * shortlist. Read that number before trusting a quiet result.
 */
import type { Document, Node, Primitive } from '@gltf-transform/core';

export type Vec3 = [number, number, number];

/** glTF draw modes that produce triangles: TRIANGLES, TRIANGLE_STRIP, TRIANGLE_FAN. */
const TRIANGLE_MODES: ReadonlySet<number> = new Set([4, 5, 6]);

/**
 * One named part's triangles in world space, as flat xyz triples — nine numbers
 * per triangle. Flat rather than objects because the hero's source carries
 * 231,189 of them and this runs four times per build.
 */
export interface PartSurface {
	name: string;
	tris: Float64Array;
}

/** Triangles in a part. */
export const triangleCount = (part: PartSurface): number => part.tris.length / 9;

/**
 * Every triangle-bearing part of a document, in world space.
 *
 * Nodes are the unit, not meshes: scale and pivot offset live on a wrapper node
 * (`scale.ts`), so anything measuring real positions has to go through the
 * hierarchy. Part naming matches `sanity.ts` so the names on the page are the
 * names the `region-occupancy` finding would print.
 *
 * Skinned primitives are skipped. A renderer places them by their joints, which
 * `getWorldMatrix` knows nothing about, so sampling them here would measure a
 * position nothing will ever draw.
 */
export function readPartSurfaces(doc: Document): PartSurface[] {
	const parts: PartSurface[] = [];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const prims = mesh.listPrimitives();
		for (let i = 0; i < prims.length; i++) {
			const prim = prims[i]!;
			if (!TRIANGLE_MODES.has(prim.getMode())) continue;
			if (!prim.getAttribute('POSITION')) continue;
			if (prim.getAttribute('JOINTS_0')) continue;
			const base = node.getName() || mesh.getName() || 'unnamed';
			const tris = worldTriangles(node, prim);
			if (tris.length === 0) continue;
			parts.push({ name: prims.length > 1 ? `${base}#${i}` : base, tris });
		}
	}
	return parts;
}

/** A primitive's triangles, transformed by its node's world matrix. */
function worldTriangles(node: Node, prim: Primitive): Float64Array {
	const position = prim.getAttribute('POSITION')!;
	const indices = prim.getIndices();
	const count = indices ? indices.getCount() : position.getCount();
	const triangles = Math.floor(count / 3);
	const out = new Float64Array(triangles * 9);
	const m = node.getWorldMatrix();
	const local = [0, 0, 0];
	for (let t = 0; t < triangles; t++) {
		for (let k = 0; k < 3; k++) {
			const vertex = t * 3 + k;
			position.getElement(indices ? indices.getScalar(vertex) : vertex, local);
			const [x, y, z] = local as Vec3;
			const o = t * 9 + k * 3;
			out[o] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
			out[o + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
			out[o + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
		}
	}
	return out;
}

/** Axis-aligned bounds of a set of parts, or null when there is no geometry. */
export function boundsOf(parts: readonly PartSurface[]): { min: Vec3; max: Vec3 } | null {
	const min: Vec3 = [Infinity, Infinity, Infinity];
	const max: Vec3 = [-Infinity, -Infinity, -Infinity];
	let any = false;
	for (const part of parts) {
		const { tris } = part;
		for (let i = 0; i < tris.length; i += 3) {
			any = true;
			for (let axis = 0; axis < 3; axis++) {
				const v = tris[i + axis]!;
				if (v < min[axis]!) min[axis] = v;
				if (v > max[axis]!) max[axis] = v;
			}
		}
	}
	return any ? { min, max } : null;
}

/** The largest bounding-box dimension of a set of parts, or 0. */
export function longestAxisOf(parts: readonly PartSurface[]): number {
	const bounds = boundsOf(parts);
	if (!bounds) return 0;
	return Math.max(
		bounds.max[0] - bounds.min[0],
		bounds.max[1] - bounds.min[1],
		bounds.max[2] - bounds.min[2]
	);
}

// ---------------------------------------------------------------------------
// Nearest-surface index
// ---------------------------------------------------------------------------

/**
 * Cells along the longest axis of the indexed surface. Only a speed knob: the
 * search below is exact at any resolution, because a triangle is registered in
 * every cell its bounding box touches and the ring search does not stop until no
 * unexamined cell could hold anything closer. 64 keeps the hero's 231k
 * triangles at a few per cell.
 */
const GRID_RESOLUTION = 64;

/** A triangle soup with a uniform grid over it, for nearest-point queries. */
export interface SurfaceIndex {
	/** Flat xyz triples, nine per triangle. */
	tris: Float64Array;
	/** Which part each triangle came from, by index into the parts array. */
	owner: Int32Array;
	cells: Map<number, number[]>;
	min: Vec3;
	cell: number;
	dim: Vec3;
}

/** Builds a nearest-surface index over `parts`. Null when they hold no geometry. */
export function indexSurfaces(parts: readonly PartSurface[]): SurfaceIndex | null {
	const bounds = boundsOf(parts);
	if (!bounds) return null;
	const extent: Vec3 = [
		bounds.max[0] - bounds.min[0],
		bounds.max[1] - bounds.min[1],
		bounds.max[2] - bounds.min[2]
	];
	const longest = Math.max(extent[0], extent[1], extent[2]);
	if (!Number.isFinite(longest) || longest <= 0) return null;
	const cell = longest / GRID_RESOLUTION;
	const dim: Vec3 = [
		Math.max(1, Math.ceil(extent[0] / cell) + 1),
		Math.max(1, Math.ceil(extent[1] / cell) + 1),
		Math.max(1, Math.ceil(extent[2] / cell) + 1)
	];

	let total = 0;
	for (const part of parts) total += triangleCount(part);
	const tris = new Float64Array(total * 9);
	const owner = new Int32Array(total);
	let t = 0;
	for (let p = 0; p < parts.length; p++) {
		const part = parts[p]!;
		tris.set(part.tris, t * 9);
		owner.fill(p, t, t + triangleCount(part));
		t += triangleCount(part);
	}

	const index: SurfaceIndex = { tris, owner, cells: new Map(), min: bounds.min, cell, dim };
	for (let i = 0; i < total; i++) {
		const o = i * 9;
		const lo = [0, 0, 0];
		const hi = [0, 0, 0];
		for (let axis = 0; axis < 3; axis++) {
			const a = tris[o + axis]!;
			const b = tris[o + 3 + axis]!;
			const c = tris[o + 6 + axis]!;
			lo[axis] = cellIndex(index, Math.min(a, b, c), axis);
			hi[axis] = cellIndex(index, Math.max(a, b, c), axis);
		}
		for (let x = lo[0]!; x <= hi[0]!; x++) {
			for (let y = lo[1]!; y <= hi[1]!; y++) {
				for (let z = lo[2]!; z <= hi[2]!; z++) {
					const key = keyOf(index, x, y, z);
					const bucket = index.cells.get(key);
					if (bucket) bucket.push(i);
					else index.cells.set(key, [i]);
				}
			}
		}
	}
	return index;
}

function cellIndex(index: SurfaceIndex, value: number, axis: number): number {
	const i = Math.floor((value - index.min[axis]!) / index.cell);
	return Math.min(index.dim[axis]! - 1, Math.max(0, i));
}

const keyOf = (index: SurfaceIndex, x: number, y: number, z: number): number =>
	x + index.dim[0]! * (y + index.dim[1]! * z);

/**
 * Distance from `p` to the nearest point on the indexed surface, skipping any
 * triangle owned by `exclude`.
 *
 * Exact. Rings of cells are examined outward from the query point and the search
 * stops only once the best distance found is no greater than the closest an
 * unexamined cell could be — so the result does not depend on
 * `GRID_RESOLUTION`. `exclude` exists for the blindness probe in the tests,
 * which asks what the measure would read if one part were gone.
 */
export function nearestDistance(index: SurfaceIndex, p: Vec3, exclude = -1): number {
	const centre = [cellIndex(index, p[0], 0), cellIndex(index, p[1], 1), cellIndex(index, p[2], 2)];
	const reach = Math.max(index.dim[0]!, index.dim[1]!, index.dim[2]!);
	let best = Infinity;
	for (let r = 0; r <= reach; r++) {
		// Everything not yet examined sits at least (r - 1) cells away, so once the
		// best distance fits inside that, nothing further can beat it.
		if (r > 0 && best <= (r - 1) * index.cell) break;
		for (let x = centre[0]! - r; x <= centre[0]! + r; x++) {
			if (x < 0 || x >= index.dim[0]!) continue;
			const onXShell = Math.abs(x - centre[0]!) === r;
			for (let y = centre[1]! - r; y <= centre[1]! + r; y++) {
				if (y < 0 || y >= index.dim[1]!) continue;
				const onYShell = Math.abs(y - centre[1]!) === r;
				for (let z = centre[2]! - r; z <= centre[2]! + r; z++) {
					if (z < 0 || z >= index.dim[2]!) continue;
					// The shell only, so each cell is visited once across all r.
					if (!onXShell && !onYShell && Math.abs(z - centre[2]!) !== r) continue;
					const bucket = index.cells.get(keyOf(index, x, y, z));
					if (!bucket) continue;
					for (const i of bucket) {
						if (index.owner[i] === exclude) continue;
						const d = pointTriangleDistanceSq(p, index.tris, i * 9);
						if (d < best) best = d;
					}
				}
			}
		}
	}
	return best === Infinity ? Infinity : Math.sqrt(best);
}

/**
 * Squared distance from a point to a triangle, by the standard region test
 * (Ericson, *Real-Time Collision Detection*, §5.1.5): project onto the
 * triangle's plane, then clamp into the triangle through its edges and corners.
 */
function pointTriangleDistanceSq(p: Vec3, tris: Float64Array, o: number): number {
	const ax = tris[o]!;
	const ay = tris[o + 1]!;
	const az = tris[o + 2]!;
	const abx = tris[o + 3]! - ax;
	const aby = tris[o + 4]! - ay;
	const abz = tris[o + 5]! - az;
	const acx = tris[o + 6]! - ax;
	const acy = tris[o + 7]! - ay;
	const acz = tris[o + 8]! - az;
	const apx = p[0] - ax;
	const apy = p[1] - ay;
	const apz = p[2] - az;

	const d1 = abx * apx + aby * apy + abz * apz;
	const d2 = acx * apx + acy * apy + acz * apz;
	if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

	const bpx = apx - abx;
	const bpy = apy - aby;
	const bpz = apz - abz;
	const d3 = abx * bpx + aby * bpy + abz * bpz;
	const d4 = acx * bpx + acy * bpy + acz * bpz;
	if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

	const vc = d1 * d4 - d3 * d2;
	if (vc <= 0 && d1 >= 0 && d3 <= 0) {
		const v = d1 / (d1 - d3);
		return lengthSq(apx - v * abx, apy - v * aby, apz - v * abz);
	}

	const cpx = apx - acx;
	const cpy = apy - acy;
	const cpz = apz - acz;
	const d5 = abx * cpx + aby * cpy + abz * cpz;
	const d6 = acx * cpx + acy * cpy + acz * cpz;
	if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) {
		const w = d2 / (d2 - d6);
		return lengthSq(apx - w * acx, apy - w * acy, apz - w * acz);
	}

	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
		const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
		return lengthSq(bpx + w * (cpx - bpx), bpy + w * (cpy - bpy), bpz + w * (cpz - bpz));
	}

	const denom = va + vb + vc;
	if (!(denom > 0)) return apx * apx + apy * apy + apz * apz;
	const v = vb / denom;
	const w = vc / denom;
	return lengthSq(apx - (v * abx + w * acx), apy - (v * aby + w * acy), apz - (v * abz + w * acz));
}

const lengthSq = (x: number, y: number, z: number): number => x * x + y * y + z * z;

// ---------------------------------------------------------------------------
// Sampling and scoring
// ---------------------------------------------------------------------------

/** Samples per part. Enough to see a face of a panel go; small enough to run four times. */
export const SAMPLES_PER_PART = 192;

/**
 * Points on a part's surface: each triangle's three corners and its centroid,
 * thinned evenly to at most `limit`. Thinning is by stride rather than at random
 * so a rerun measures the same points and the numbers on the page are stable.
 */
export function samplePart(part: PartSurface, limit = SAMPLES_PER_PART): Float64Array {
	const triangles = triangleCount(part);
	const available = triangles * 4;
	const take = Math.min(limit, available);
	const out = new Float64Array(take * 3);
	for (let k = 0; k < take; k++) {
		const i = Math.floor((k * available) / take);
		const t = Math.floor(i / 4);
		const corner = i % 4;
		const o = t * 9;
		for (let axis = 0; axis < 3; axis++) {
			out[k * 3 + axis] =
				corner === 3
					? (part.tris[o + axis]! + part.tris[o + 3 + axis]! + part.tris[o + 6 + axis]!) / 3
					: part.tris[o + corner * 3 + axis]!;
		}
	}
	return out;
}

/** How far one source part's surface sits from the candidate's, as fractions of the model's longest axis. */
export interface PartDeviation {
	name: string;
	/** Triangles the part had in the source. */
	triangles: number;
	samples: number;
	mean: number;
	p95: number;
	max: number;
	/** Centre of the part's source bounding box, in the source's own frame. */
	centre: Vec3;
	/** Half-diagonal of that box, in the source's own frame. */
	radius: number;
	/**
	 * Half-extent of that box along each axis, in the source's own frame.
	 *
	 * `radius` alone cannot size a marker that hugs its part. A long thin panel
	 * and a cube of the same diagonal share a radius, so a cube built from it is
	 * as wide as the panel is long — which is how the hero's markers came to be
	 * 11–19% of the aircraft and were read as defects in the model rather than
	 * annotations on it.
	 */
	halfExtents: Vec3;
}

/**
 * Deviation of every source part from the candidate surface, worst first by
 * `p95`.
 *
 * `p95` leads rather than `max` because one stray sample on a seam is noise
 * while a twentieth of a panel's surface moving is not — and rather than `mean`,
 * because a part half of which is gone still has a small mean.
 *
 * `scale` is the length distances are reported as fractions of; it defaults to
 * the source's longest axis, which is what makes the figures comparable across
 * models.
 */
export function measureDeviation(
	sources: readonly PartSurface[],
	candidate: SurfaceIndex,
	opts: { scale?: number; limit?: number } = {}
): PartDeviation[] {
	const scale = opts.scale ?? longestAxisOf(sources);
	if (!(scale > 0)) return [];
	const out: PartDeviation[] = [];
	for (const part of sources) {
		const samples = samplePart(part, opts.limit ?? SAMPLES_PER_PART);
		const count = samples.length / 3;
		if (count === 0) continue;
		const distances = new Float64Array(count);
		let sum = 0;
		for (let k = 0; k < count; k++) {
			const d = nearestDistance(candidate, [
				samples[k * 3]!,
				samples[k * 3 + 1]!,
				samples[k * 3 + 2]!
			]);
			distances[k] = d;
			sum += d;
		}
		const bounds = boundsOf([part])!;
		const sorted = Float64Array.from(distances).sort();
		out.push({
			name: part.name,
			triangles: triangleCount(part),
			samples: count,
			mean: sum / count / scale,
			p95: sorted[Math.floor(0.95 * (count - 1))]! / scale,
			max: sorted[count - 1]! / scale,
			centre: [
				(bounds.min[0] + bounds.max[0]) / 2,
				(bounds.min[1] + bounds.max[1]) / 2,
				(bounds.min[2] + bounds.max[2]) / 2
			],
			radius:
				Math.hypot(
					bounds.max[0] - bounds.min[0],
					bounds.max[1] - bounds.min[1],
					bounds.max[2] - bounds.min[2]
				) / 2,
			halfExtents: [
				(bounds.max[0] - bounds.min[0]) / 2,
				(bounds.max[1] - bounds.min[1]) / 2,
				(bounds.max[2] - bounds.min[2]) / 2
			]
		});
	}
	return out.sort((a, b) => b.p95 - a.p95 || b.max - a.max);
}

/**
 * What the measure would read for each part if that part alone were deleted and
 * nothing else changed: its own samples against its own siblings' surfaces.
 *
 * This is how the measure's detection rate is established. It needs no pipeline
 * run, because the question is purely geometric — does anything else in the
 * model cover where this part's surface was?
 */
export function deviationIfLost(
	sources: readonly PartSurface[],
	opts: { scale?: number; limit?: number } = {}
): PartDeviation[] {
	const index = indexSurfaces(sources);
	const scale = opts.scale ?? longestAxisOf(sources);
	if (!index || !(scale > 0)) return [];
	const out: PartDeviation[] = [];
	for (let p = 0; p < sources.length; p++) {
		const part = sources[p]!;
		const samples = samplePart(part, opts.limit ?? SAMPLES_PER_PART);
		const count = samples.length / 3;
		if (count === 0) continue;
		const distances = new Float64Array(count);
		let sum = 0;
		for (let k = 0; k < count; k++) {
			const d = nearestDistance(
				index,
				[samples[k * 3]!, samples[k * 3 + 1]!, samples[k * 3 + 2]!],
				p
			);
			// A part that is the model's only geometry has nothing to measure to.
			distances[k] = Number.isFinite(d) ? d : scale;
			sum += distances[k]!;
		}
		const sorted = Float64Array.from(distances).sort();
		out.push({
			name: part.name,
			triangles: triangleCount(part),
			samples: count,
			mean: sum / count / scale,
			p95: sorted[Math.floor(0.95 * (count - 1))]! / scale,
			max: sorted[count - 1]! / scale,
			centre: [0, 0, 0],
			radius: 0,
			halfExtents: [0, 0, 0]
		});
	}
	return out.sort((a, b) => b.p95 - a.p95);
}
