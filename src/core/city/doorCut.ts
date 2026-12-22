/**
 * The box an open door cuts out of the facade (#222, #410, #1250). Near the
 * pilot, the city's shader discards every fragment of the facade inside it, so
 * the doorway shows the lobby, or the floor at a footbridge's end, beyond.
 *
 * The box used to be the doorway exactly: its sides the opening's sides, its
 * floor the sill, its ceiling the head. At a footbridge (#866, #996) those are
 * faces of their own: the door frame's jambs stand on the opening's sides, the
 * deck's top is the sill and the lintel's underside the head. A face lying in
 * the plane where the discard test flips is cut on some pixels and drawn on
 * others, and which changes as the camera moves: it flickered like z-fighting
 * (#1250, David: "2 textures living on the same plane, fighting to be shown").
 * So the box stands CUT_INSET inside the doorway on every side but its depth:
 * every frame face and the deck stay whole, and only the wall between goes.
 *
 * Engine-free: render/city/index feeds it to the shader, and the tests check
 * no face of the city lies on it.
 */

/** A doorway on its facade: its two sides on the wall's plane, its sill and head. */
export interface CutDoor {
	readonly a: readonly [number, number];
	readonly b: readonly [number, number];
	readonly y0: number;
	readonly y1: number;
}

/** How far inside the doorway the cut stands, metres: well over a float's error a kilometre out. */
export const CUT_INSET = 0.01;
/** How far either side of the wall's plane the cut reaches, metres: the facade's depth and some. */
export const CUT_DEPTH = 0.8;

/** The cut as the shader reads it: centre, unit along the wall, half extents. */
export interface CutBox {
	readonly center: readonly [number, number, number];
	/** Unit vector along the wall (x, z), from `a` to `b`. */
	readonly along: readonly [number, number];
	/** Half width along the wall, half height, half depth across it. */
	readonly halfWidth: number;
	readonly halfHeight: number;
	readonly halfDepth: number;
}

export function doorCutBox(door: CutDoor): CutBox {
	const [ax, az] = door.a,
		[bx, bz] = door.b;
	const w = Math.hypot(bx - ax, bz - az) || 1;
	return {
		center: [(ax + bx) / 2, (door.y0 + door.y1) / 2, (az + bz) / 2],
		along: [(bx - ax) / w, (bz - az) / w],
		halfWidth: Math.max(w / 2 - CUT_INSET, 0),
		halfHeight: Math.max((door.y1 - door.y0) / 2 - CUT_INSET, 0),
		halfDepth: CUT_DEPTH
	};
}

/** Whether `p` is inside the cut, as the shader tests it (strictly). */
export function inCut(box: CutBox, p: readonly [number, number, number]): boolean {
	const dx = p[0] - box.center[0],
		dy = p[1] - box.center[1],
		dz = p[2] - box.center[2];
	const [ux, uz] = box.along;
	return (
		Math.abs(dx * ux + dz * uz) < box.halfWidth &&
		Math.abs(dy) < box.halfHeight &&
		Math.abs(-dx * uz + dz * ux) < box.halfDepth
	);
}
