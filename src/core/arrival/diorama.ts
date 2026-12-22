/**
 * Space behind every breach (#1398): the box the space diorama
 * (render/arrival/space) is drawn on, behind each way into the hold through
 * a wall: the end wall's doors (#594) and every hole a raid blasts (#834).
 *
 * It was one quad in the opening, so a craft waiting behind the wall came
 * out through its face. Now it is a closed box behind the opening, open only
 * at its mouth, `depth` metres deep: the hold's wall is cut out in the mouth
 * (render/city `breaches`), so the fighter and every wave fly in out of real
 * distance, and the box's far faces stay behind every craft's whole path.
 * Its shader looks along the eye's ray, so space still reads at infinity
 * whatever the box's shape.
 *
 * Engine-free: the render draws it, and the tests hold every craft's path
 * inside it, for every breach, seed and wave.
 */
import type { Vec3 } from '../math';
import type { CeilingBreach } from './arrival';

export const DIORAMA = {
	/** How far the box runs back behind the wall, metres: well past where the fighter starts (ARRIVAL.lead). */
	depth: 600,
	/**
	 * Its mouth stands this far proud of the wall, into the hold: under the
	 * wound's soot (render/arrival/wall, 0.3), so a ray that slips past the
	 * soot's inner edge meets the box's side, never the wall's cut edge.
	 */
	proud: 0.25
} as const;

/** The doors' frame bars, metres wide (render/arrival/wall FRAME.bar): the doorway is inside them. */
export const DOOR_FRAME_BAR = 4;

/** The box behind one breach, in its frame: `across` and `up` span the mouth, `inward` points into the hold. */
export interface Diorama {
	/** The mouth's centre, on the wall's face. */
	readonly centre: Vec3;
	readonly inward: Vec3;
	readonly across: Vec3;
	readonly up: Vec3;
	/** Half the mouth across and up, metres: the opening the hold's wall is cut out in. */
	readonly u: number;
	readonly v: number;
	readonly depth: number;
}

/**
 * The opening space shows through, half across (u) and up (v): the doorway
 * inside the doors' frame bars, or a raid's whole torn hole (no frame).
 */
export function breachOpening(breach: CeilingBreach, framed: boolean): { u: number; v: number } {
	const inset = framed ? DOOR_FRAME_BAR : 0;
	return { u: breach.half.z - inset, v: (breach.half.y ?? 0) - inset };
}

/** The box behind `breach` (a wall's: the ceiling's hole, `?entry=ceiling`, has none). */
export function diorama(breach: CeilingBreach, framed: boolean): Diorama {
	const h = breach.heading;
	const { u, v } = breachOpening(breach, framed);
	return {
		centre: { ...breach.hole },
		inward: { x: h.x, y: 0, z: h.z },
		across: { x: -h.z, y: 0, z: h.x },
		up: { x: 0, y: 1, z: 0 },
		u,
		v,
		depth: DIORAMA.depth
	};
}

/** `p` in the box's frame: across, up, and how far behind the wall (negative: in the hold). */
export function dioramaLocal(d: Diorama, p: Vec3): { u: number; v: number; back: number } {
	const r = { x: p.x - d.centre.x, y: p.y - d.centre.y, z: p.z - d.centre.z };
	const dot = (a: Vec3) => r.x * a.x + r.y * a.y + r.z * a.z;
	return { u: dot(d.across), v: dot(d.up), back: -dot(d.inward) };
}

/**
 * Whether `p` is inside the box, `reach` metres clear of its sides (across
 * and up) and far end (the larger). A point in the hold (in front of the
 * wall) counts as inside: past the mouth the box no longer stands behind it.
 */
export function insideDiorama(
	d: Diorama,
	p: Vec3,
	reach: { readonly u: number; readonly v: number } = { u: 0, v: 0 }
): boolean {
	const l = dioramaLocal(d, p);
	if (l.back <= 0) return true;
	return (
		Math.abs(l.u) <= d.u - reach.u &&
		Math.abs(l.v) <= d.v - reach.v &&
		l.back <= d.depth - Math.max(reach.u, reach.v)
	);
}

/**
 * The box's corners, world metres: the mouth's four (proud of the wall), then
 * the far end's, each round from (-u, -v) to (+u, -v), (+u, +v), (-u, +v).
 */
export function dioramaCorners(d: Diorama): Vec3[] {
	const at = (a: number, b: number, back: number): Vec3 => ({
		x: d.centre.x + d.across.x * a * d.u + d.up.x * b * d.v - d.inward.x * back,
		y: d.centre.y + d.across.y * a * d.u + d.up.y * b * d.v - d.inward.y * back,
		z: d.centre.z + d.across.z * a * d.u + d.up.z * b * d.v - d.inward.z * back
	});
	const ring = (back: number) => [
		at(-1, -1, back),
		at(1, -1, back),
		at(1, 1, back),
		at(-1, 1, back)
	];
	return [...ring(-DIORAMA.proud), ...ring(d.depth)];
}
