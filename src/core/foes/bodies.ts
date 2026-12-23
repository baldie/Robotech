/**
 * The intruders' bodies (#953): a few upright boxes per foe that follow its
 * position and its heading, never its render mesh. Since #971 S3 they are
 * the foes' shapes in the contact step's registry (core/world/contact
 * BODY_KINDS), where every body meets them; what follows is how they met
 * the player before, still what `?contact=off` reads. The pilot on foot (core/onfoot stepPilot) and the Veritech's
 * walking forms (core/guardian stepGuardian) slide along them as along a
 * building, and a pod stepping onto either shoves it aside (they are pushed
 * out through the nearer side). The flying Fighter never sees them: its
 * contact with the intruder is the ram's (collision/ram), unchanged.
 *
 * A foe brought down is gone from the city (core/guide/lead: "it stops where
 * it fell, and main.ts no longer draws it"), so a down foe has no body here.
 *
 * Cost: two boxes a foe, a handful of foes, only those within reach.
 */
import type { Box } from '../collision/proxy';
import { leadAlive, type Lead } from '../guide/lead';
import { rotateVector, type Quat, type Vec3 } from '../math';
import { FOE_LOOKS, foeModel, type FoeModelId, type PodTuning } from './pods';

/** One box of a foe's body, in its own upright frame: +z its front, y from its soles (or, flying, its centre). */
export interface BodyPart {
	readonly center: Vec3;
	readonly half: Vec3;
}

/**
 * Each model's body, read off the kit's bounds (core/city/kits: the Regult
 * 8.2 x 18.7 x 8.7 m, the Glaug 10.8 x 16.6 x 17.2 m, the power armour
 * 10.2 x 16.8 x 8.8 m): the hull, and one block round both legs. A walker's
 * parts stand on its soles; the power armour's are about its centre.
 */
export const FOE_BODIES: Readonly<Record<FoeModelId, readonly BodyPart[]>> = {
	// The egg 13 m up (FOE_LOOKS), from the hip ball to the launchers; the legs under it.
	regult: [
		{ center: { x: 0, y: 13, z: 0 }, half: { x: 4, y: 5.4, z: 4.3 } },
		{ center: { x: 0, y: 4, z: 0.2 }, half: { x: 3.2, y: 4, z: 3 } }
	],
	// The hull 10.5 m up, long fore and aft; the legs hung under its rear.
	glaug: [
		{ center: { x: 0, y: 11.3, z: 0 }, half: { x: 5.4, y: 5.25, z: 7.5 } },
		{ center: { x: 0, y: 3.2, z: -0.5 }, half: { x: 3.6, y: 3.2, z: 3.5 } }
	],
	// The Torrak (#1836, 16 x 18.7 x 11.1 m): its torso and the arms hung
	// beside it, from the hip axle to the hull's top; its legs under them.
	torrak: [
		{ center: { x: 0, y: 12.4, z: 0 }, half: { x: 7.9, y: 4.7, z: 5.25 } },
		{ center: { x: 0, y: 4, z: 0.5 }, half: { x: 5.7, y: 4, z: 3.7 } }
	],
	// The Male Power Armor (#2047, 13.3 x 16.4 x 9.9 m): its torso, shoulder
	// pods, arms and the gun held forward in its left hand (+x as loaded, after
	// glTF's x mirror), from the hips up; its legs and feet under them.
	battlesuit: [
		{ center: { x: 1, y: 11, z: 1.4 }, half: { x: 6.6, y: 5.4, z: 4.9 } },
		{ center: { x: 0, y: 2.8, z: 0 }, half: { x: 4.2, y: 2.8, z: 3.2 } }
	],
	// Flying, on its bob: one block about its body.
	queadluun: [{ center: { x: 0, y: 0, z: 0 }, half: { x: 4, y: 8.4, z: 4.2 } }],
	// Miriya (#1289), about her pivot, her soles 8.4 m under it (11.8 x 18.7 x
	// 11.8 m): her torso, shoulder pods and forearms; her legs under them.
	miriya: [
		{ center: { x: 0, y: 3.3, z: 0 }, half: { x: 5.9, y: 7, z: 5.5 } },
		{ center: { x: 0, y: -5, z: 0 }, half: { x: 3.2, y: 3.4, z: 2.6 } }
	]
};

/** The furthest any part reaches from a foe's position on plan, m: what `near` tests first. */
const REACH = 10;

/** A foe's heading, upright: a walker stands up whatever its flight said (core/foes/pods foeLook). */
function upright(q: Quat): Quat {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	const psi = Math.hypot(f.x, f.z) < 1e-6 ? 0 : Math.atan2(f.x, f.z);
	return { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
}

/** One foe's body boxes where it stands now; none while it is down. */
export function foeBody(foe: Lead, pods: PodTuning | null | undefined): Box[] {
	if (!leadAlive(foe)) return [];
	const model = foeModel(foe, pods);
	// Hung by its model, as it is drawn: a pod flying in has no `walker` yet (#2692).
	const stand = FOE_LOOKS[model].stand ?? 0;
	const orientation = upright(foe.orientation);
	const soles = { x: foe.position.x, y: foe.position.y - stand, z: foe.position.z };
	return FOE_BODIES[model].map((part) => {
		const off = rotateVector(orientation, part.center);
		return {
			center: { x: soles.x + off.x, y: soles.y + off.y, z: soles.z + off.z },
			half: part.half,
			orientation
		};
	});
}

/**
 * Every foe's body within `reach` metres of (x, z) on plan: the boxes the
 * pilot or the walking Veritech is stepped against this step.
 */
export function foeBodiesNear(
	foes: readonly (Lead | null | undefined)[],
	pods: PodTuning | null | undefined,
	x: number,
	z: number,
	reach: number
): Box[] {
	const out: Box[] = [];
	for (const foe of foes) {
		if (!foe) continue;
		const r = REACH + reach;
		const dx = foe.position.x - x;
		const dz = foe.position.z - z;
		if (dx * dx + dz * dz > r * r) continue;
		for (const b of foeBody(foe, pods)) out.push(b);
	}
	return out;
}

/**
 * How high its body's centre stands over its soles, metres (#1033): a
 * walker's `stand`; the power armour, held about its centre, half its height.
 * A foe touching down on the street stands its centre this far up.
 */
export function standOf(model: FoeModelId): number {
	const stand = FOE_LOOKS[model].stand;
	if (stand !== null) return stand;
	return Math.max(...FOE_BODIES[model].map((p) => p.half.y - p.center.y));
}
