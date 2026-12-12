import type { Box } from '../collision/proxy';
import type { BodyPart } from '../foes/bodies';
import type { Supply, SupplyKind } from '../meters/supplies';
import type { Body } from './contact';

/**
 * The mech pickups as bodies of the world (#987): every supply lying in the
 * city (#443, render/city/supplyView draws them) is a body of the contact
 * step, one body kind per supply kind, so a new kind of supply is a compile
 * error in contact's `BODY_KINDS` and `CONTACT` until it has its rows.
 *
 * Their rows (core/world/contact): solid to the pilot on foot, who walks
 * round one like a car or a bench; passed through by the Veritech in every
 * form, which takes it (run.ts scavenge). Bodies, not boxes of the biome's
 * one box set (core/world/world): they are laid out afresh every run and gone
 * the step they are taken, and the box set is built once per biome.
 *
 * Engine-free, and free of contact's values: contact reads these.
 */

/** A supply's kind as a body. */
export type SupplyBody = `${SupplyKind}Supply`;

export const supplyBody = (kind: SupplyKind): SupplyBody => `${kind}Supply`;

/**
 * Each kind's box in its own frame (x along it, y up from the ground under
 * it): round its model in render/city/supplyView, the stand-in the kits were
 * baked to the size of (#539). Metres.
 */
export const SUPPLY_PARTS: { readonly [K in SupplyKind]: BodyPart } = {
	/** The tank on its skids, 3.2 m, the filler on top. */
	fuel: { center: { x: 0, y: 0.8, z: 0 }, half: { x: 1.62, y: 0.8, z: 0.65 } },
	/** The crate on its runners, 2.8 m. */
	missiles: { center: { x: 0, y: 0.69, z: 0 }, half: { x: 1.4, y: 0.69, z: 0.6 } },
	/** The one round in its cradle, nozzle to nose cap. */
	dumbfire: { center: { x: 0, y: 0.62, z: 0 }, half: { x: 2.02, y: 0.62, z: 0.55 } },
	/** The grey case. */
	shield: { center: { x: 0, y: 0.68, z: 0 }, half: { x: 0.82, y: 0.68, z: 0.62 } }
};

/** `s`'s box in the world, turned along its kerb. */
export function supplyBox(s: Supply): Box {
	const p = SUPPLY_PARTS[s.kind];
	const c = Math.cos(s.yaw);
	const sn = Math.sin(s.yaw);
	// Its local x is (cos, 0, -sin) in the world, as supplyView's instance matrix turns it.
	return {
		center: {
			x: s.x + c * p.center.x + sn * p.center.z,
			y: s.y + p.center.y,
			z: s.z - sn * p.center.x + c * p.center.z
		},
		half: p.half,
		orientation: { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) }
	};
}

/** `s` as a body of the contact step: it lies still where it was laid. */
export function supplyAsBody(s: Supply): Body {
	const at = { x: s.x, y: s.y, z: s.z };
	return {
		kind: supplyBody(s.kind),
		at,
		from: at,
		boxes: [supplyBox(s)],
		base: s.y,
		grounded: true
	};
}

/**
 * How far (x, z) is from `s`'s footprint on plan, metres: 0 on it. What the
 * pilot pressed against a long one is measured by (meters/supplies reaches).
 */
export function offFootprint(s: Supply, x: number, z: number): number {
	const p = SUPPLY_PARTS[s.kind];
	const c = Math.cos(s.yaw);
	const sn = Math.sin(s.yaw);
	const dx = x - s.x;
	const dz = z - s.z;
	// Into its frame: local x along (c, -sn), local z along (sn, c).
	const lx = dx * c - dz * sn - p.center.x;
	const lz = dx * sn + dz * c - p.center.z;
	return Math.hypot(Math.max(0, Math.abs(lx) - p.half.x), Math.max(0, Math.abs(lz) - p.half.z));
}
