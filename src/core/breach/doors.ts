import type { Point2, TearMesh } from './tear';

/**
 * The doors that close behind the craft (#200, `?autopilot=on`), as plain
 * geometry in the breach's frame (tear.ts: `u` across, `v` up, `d` in). Two
 * plates slide in from either side of the torn hole and meet in the middle.
 * render/breach draws them through the hole's stencil, so they are seen only
 * through the opening: they come out of the hull's edges, wherever those are.
 * The timing is core/mission/doors.ts.
 */

/** How far behind the portal plane the plates run: inside the torn lip, in front of the city. */
export const DOOR_DEPTH = 30;
/** How far past the hole's widest and tallest point the plates reach. */
const MARGIN = 8;
/** Each plate runs this far past the centre, under the other: no crack where they meet. */
const OVERLAP = 1;
const THICK = 6;
/** How far short of the meeting edge the ribs stop: inside the seal, clear of the other plate's ribs (#1028). */
const RIB_SHORT = OVERLAP + 0.5;

const extent = (outline: readonly Point2[]) => ({
	wide: Math.max(...outline.map((p) => Math.abs(p.u))) + MARGIN,
	tall: Math.max(...outline.map((p) => Math.abs(p.v))) + MARGIN
});

/** Adds a box from (u0, v0, d0) to (u1, v1, d1), each face its own four vertices, flat-shaded. */
function slab(
	mesh: TearMesh,
	[u0, u1]: [number, number],
	[v0, v1]: [number, number],
	[d0, d1]: [number, number],
	burn: number,
	/** False for a slab built on the plate: its back face would lie on the plate's face, unseen, in its plane (#1028). */
	back = true
) {
	const faces: [number, number, number][][] = [
		// The face the player sees (towards the plane, d0), then the back, then the four sides.
		[
			[u0, v0, d0],
			[u1, v0, d0],
			[u1, v1, d0],
			[u0, v1, d0]
		],
		[
			[u0, v0, d1],
			[u0, v1, d1],
			[u1, v1, d1],
			[u1, v0, d1]
		],
		[
			[u0, v0, d0],
			[u0, v1, d0],
			[u0, v1, d1],
			[u0, v0, d1]
		],
		[
			[u1, v0, d0],
			[u1, v0, d1],
			[u1, v1, d1],
			[u1, v1, d0]
		],
		[
			[u0, v0, d0],
			[u0, v0, d1],
			[u1, v0, d1],
			[u1, v0, d0]
		],
		[
			[u0, v1, d0],
			[u1, v1, d0],
			[u1, v1, d1],
			[u0, v1, d1]
		]
	];
	for (const [i, face] of faces.entries()) {
		if (i === 1 && !back) continue;
		const base = mesh.positions.length / 3;
		for (const [u, v, d] of face) {
			mesh.positions.push(u, v, d);
			mesh.shade.push(burn);
		}
		mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
	}
}

/**
 * One plate, closed: `side` -1 is the one from the left (-u), 1 from the right.
 * Plating with a few raised ribs across it and a dark seal along the edge
 * that meets the other. The right plate sits a metre deeper, so where they
 * overlap they never fight for the same depth, and reaches a metre further up
 * and down, so their tops and feet never share a plane either. The ribs stop
 * short of the meeting edge, inside the seal and clear of the other plate's
 * ribs: ending flush with it, their ends lay on the seal's end face and fought
 * it (#1028). Nor do the ribs and the seal carry a back face: it would lie on
 * the plate's face.
 */
export function doorPlate(outline: readonly Point2[], side: -1 | 1): TearMesh {
	const { wide } = extent(outline);
	const tall = extent(outline).tall + (side > 0 ? 1 : 0);
	const mesh: TearMesh = { positions: [], indices: [], shade: [] };
	const d = DOOR_DEPTH + (side > 0 ? 1 : 0);
	const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
	const across = span(side * wide, -side * OVERLAP);
	slab(mesh, across, [-tall, tall], [d, d + THICK], 0.05);
	// Ribs: the plate is a structural door, not a sheet.
	const ribs = span(side * wide, -side * (OVERLAP - RIB_SHORT));
	for (const at of [-0.62, -0.2, 0.2, 0.62]) {
		const v = at * tall;
		slab(mesh, ribs, [v - 2, v + 2], [d - 2, d], 0.2, false);
	}
	// The seal along the meeting edge, near black.
	slab(mesh, span(-side * OVERLAP, side * 5), [-tall, tall], [d - 2.5, d], 0.85, false);
	return mesh;
}

/**
 * How far a plate stands from closed along `u`, by how shut the doors are (0
 * open, 1 shut). Open, its leading edge is clear of the hole's widest tooth.
 */
export function doorShift(closed: number, side: -1 | 1, outline: readonly Point2[]): number {
	return side * (extent(outline).wide + OVERLAP + 1) * (1 - closed);
}
