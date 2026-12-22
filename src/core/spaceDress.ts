/**
 * Dressing the intruder chase in space with pieces cut from EH98's Low Poly
 * Everything Bundle (#1023): the torn hull (standard since David's verdict on
 * #2440, #2456). Plates bent up out of the hull round the breach, struts and
 * pipes laid bare, radiators and vents, charred toward the wound (the
 * `holdjoin` kit), shown once the hole is blown.
 *
 * It is drawn only (`still`): no collision, nothing breaks. The wreckage that
 * bursts out of the hole is core/spaceWreck, the hardware on the Prometheus's
 * deck core/deckGear.
 *
 * Engine-free: where each piece stands. render/spaceDressView.ts draws them.
 */
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { shipLength } from './sdf1';
import { seeded } from './breach/random';
import type { Placement } from './city/dressing';
import type { ItemRef } from './city/kits';
import type { Vec3 } from './math';

/**
 * The yaw, tip and roll (render/city/kitFrame's order: roll about its own z,
 * tip about its own x, then yaw about +y) that stand an item's own y along
 * `up` with its own z along `front`. `front` must be square to `up`.
 */
export function orient(up: Vec3, front: Vec3): { yaw: number; tip: number; roll: number } {
	const tip = Math.asin(Math.max(-1, Math.min(1, -front.y)));
	const yaw = Math.atan2(front.x, front.z);
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip);
	const roll = Math.atan2(-up.x * cy + up.z * sy, up.x * st * sy + up.y * ct + up.z * st * cy);
	return { yaw, tip, roll };
}

/** One kind of torn piece: its item, its scale range, and how often it is picked. */
interface Piece {
	readonly item: ItemRef;
	readonly scale: readonly [number, number];
	readonly weight: number;
}

/** Torn hull round the breach: bent plates, bared struts and pipes, panels. */
const RIM_PIECES: readonly Piece[] = [
	{ item: 'holdjoin/plate', scale: [10, 18], weight: 3 },
	{ item: 'holdjoin/plate-b', scale: [10, 18], weight: 3 },
	{ item: 'holdjoin/plate-vented', scale: [8, 14], weight: 1.5 },
	{ item: 'holdjoin/radiator', scale: [12, 18], weight: 1 },
	{ item: 'holdjoin/greeble', scale: [14, 22], weight: 1.5 },
	{ item: 'holdjoin/piston', scale: [20, 34], weight: 2 },
	{ item: 'holdjoin/pipe', scale: [4, 6], weight: 2 }
];

function pick(pieces: readonly Piece[], rnd: () => number): Piece {
	const total = pieces.reduce((s, p) => s + p.weight, 0);
	let r = rnd() * total;
	for (const p of pieces) if ((r -= p.weight) <= 0) return p;
	return pieces[pieces.length - 1]!;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The tuning, in one place: every figure is a taste guess, cheap to change. */
export const SPACE_DRESS_LOOK = {
	/** Torn pieces round the breach (half on low power). */
	rimCount: 84,
	/** The ring they lie in, in ellipse radii of the hole. */
	rimRing: [1.05, 2.1] as readonly [number, number]
} as const;

/** The breach hole's half size on the hull (core/breach/tear's HALF_U, HALF_V). */
const HOLE_HALF = { u: shipLength(7.5), v: shipLength(5.75) };
/** The hull's face round the hole, behind the portal plane (core/breach/tear: the elbow's face, 2 m canon). */
const HULL_DEPTH = shipLength(2);

const addS = (a: Vec3, b: Vec3, k: number): Vec3 => ({
	x: a.x + b.x * k,
	y: a.y + b.y * k,
	z: a.z + b.z * k
});
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3): Vec3 => {
	const l = len(a) || 1;
	return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross = (a: Vec3, b: Vec3): Vec3 => ({
	x: a.y * b.z - a.z * b.y,
	y: a.z * b.x - a.x * b.z,
	z: a.x * b.y - a.y * b.x
});

function rim(lowPower: boolean): Placement[] {
	const L = SPACE_DRESS_LOOK;
	const rnd = seeded(10231);
	const { center, normal, up } = NEW_SDF1_LAYOUT.breach;
	const side = cross(normal, up);
	const out: Placement[] = [];
	const count = lowPower ? Math.round(L.rimCount / 2) : L.rimCount;
	for (let i = 0; i < count; i++) {
		const angle = (i / count) * Math.PI * 2 + rnd() * 0.25;
		const ring = lerp(L.rimRing[0], L.rimRing[1], Math.pow(rnd(), 1.6));
		const radial = norm(
			addS(
				addS({ x: 0, y: 0, z: 0 }, side, Math.cos(angle) * HOLE_HALF.v),
				up,
				Math.sin(angle) * HOLE_HALF.u
			)
		);
		const onHull = addS(
			addS(
				addS(center, side, Math.cos(angle) * HOLE_HALF.u * ring),
				up,
				Math.sin(angle) * HOLE_HALF.v * ring
			),
			normal,
			-HULL_DEPTH
		);
		const piece = pick(RIM_PIECES, rnd);
		const plate = piece.item.includes('plate') || piece.item.includes('radiator');
		// A plate near the hole is bent up off the hull, peeled away from it; a strut or pipe lies along the hull, bared.
		const bend = plate ? (0.15 + 0.6 * rnd()) * (ring < 1.5 ? 1 : 0.4) : 0.1 * rnd();
		const n = norm(
			addS(addS({ x: 0, y: 0, z: 0 }, normal, Math.cos(bend)), radial, Math.sin(bend))
		);
		// Its own z: a plate's out along the tear, a strut's across the ring at a slant.
		const along = plate ? radial : norm(addS(cross(normal, radial), radial, (rnd() - 0.5) * 1.2));
		const front = norm(addS(along, n, -(along.x * n.x + along.y * n.y + along.z * n.z)));
		const { yaw, tip, roll } = orient(n, front);
		const scale = lerp(piece.scale[0], piece.scale[1], rnd());
		out.push({
			item: piece.item,
			x: onHull.x,
			y: onHull.y,
			z: onHull.z,
			yaw,
			tip,
			roll,
			scale,
			prop: RIM_PROP,
			still: true,
			// Charred toward the wound.
			char: Math.max(0, Math.min(1, 0.75 - (ring - L.rimRing[0]) * 0.6 + 0.15 * rnd()))
		});
	}
	return out;
}

/**
 * The `prop` a rim piece carries (Placement.prop, -1 for the others): the view
 * hides these until the breach is blown open, as the hole itself is.
 */
export const RIM_PROP = -1023;

/** The torn hull round the breach: the same every run. */
export function spaceDressPlacements(lowPower = false): Placement[] {
	return rim(lowPower);
}

/** Metres within which each piece is drawn: big pieces from afar, the wreck's spilled stores near. */
export function spaceDressReach(item: ItemRef, lowPower: boolean): number {
	const k = lowPower ? 0.6 : 1;
	if (item.startsWith('depotstores/')) return 1600 * k;
	return 2200 * k;
}
