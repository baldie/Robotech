/**
 * A lift's shaft (#1747): the one shape both lifts down under the street use,
 * so a fix to it reaches both.
 *
 * - The U.N. Spacy hangar's lift (#1258, core/city/spacyHangar): its pad on
 *   plan, from the street down to the hall's ceiling, where it opens into the
 *   hall.
 * - The Destroid's floor hatch (#1030, core/beacon/hatch): the hatch's
 *   opening, turned to its street, from the street down past the lift deck's
 *   lowest stop, closed by a floor. David, 2026-12-16: "the destruction
 *   currently rises through and descends into a black texture. Let's fix that
 *   to be similar to the lift in the bunker".
 *
 * Four walls, concrete, the two facing one way darker than the two facing the
 * other, down to a band of hazard yellow that takes the shaft's last metre:
 * one face each, never a stripe painted over a wall in its plane (#1488). The
 * walls run up to the street's level, where the paving's kerb (hangar) or the
 * hatch's rim takes over: no gap under the lip.
 *
 * Engine-free: faces as world points and a tone; render/city/liftShaftView
 * draws them in the cel look. Taste (materials), a guess not yet seen by David.
 */
import type { Rect } from '../city/layout';

type XZ = readonly [number, number];
export type P = readonly [number, number, number];

export const SHAFT = {
	/** The hazard band round the shaft's foot, m tall. */
	stripe: 1,
	/** The lift deck's thickness (m): its top is where a rider stands. */
	deck: 0.6,
	/** A floored shaft's floor this far (m) under the deck's underside at its lowest stop. */
	under: 1
} as const;

/** What a face is painted: the walls' two greys, the hazard band, the floor. */
export type ShaftTone = 'wall' | 'wallDark' | 'hazard' | 'floor';

export interface LiftShaft {
	/** The shaft's inside on plan, four corners in turn (the hangar's pad: x0z0, x1z0, x1z1, x0z1). */
	readonly corners: readonly [XZ, XZ, XZ, XZ];
	/** The street's level: the walls' tops. */
	readonly top: number;
	/** The walls' foot. */
	readonly foot: number;
	/** A floor across the foot: the hatch's shaft is closed; the hangar's opens into the hall. */
	readonly floored: boolean;
}

export interface ShaftFace {
	/** A quad, its corners in turn. */
	readonly at: readonly [P, P, P, P];
	readonly tone: ShaftTone;
}

/** The hangar's shaft (#1258): its pad on plan, from the street down to the hall's ceiling. */
export function padShaft(pad: Rect, top: number, foot: number): LiftShaft {
	return {
		corners: [
			[pad.x0, pad.z0],
			[pad.x1, pad.z0],
			[pad.x1, pad.z1],
			[pad.x0, pad.z1]
		],
		top,
		foot,
		floored: false
	};
}

/**
 * A shaft `across` by `along` m centred on `at`, turned to `yaw` (radians
 * about +y, 0 = along +z): the Destroid's hatch (#1030), across and along its
 * street. Its corners go round as a pad's do, so its faces turn the same way.
 */
export function turnedShaft(
	at: { readonly x: number; readonly z: number },
	yaw: number,
	across: number,
	along: number,
	top: number,
	foot: number
): LiftShaft {
	const ux = Math.sin(yaw),
		uz = Math.cos(yaw);
	// render/city/strikeView's frame: across is (uz, -ux), along (ux, uz).
	const c = (a: number, l: number): XZ => [at.x + uz * a + ux * l, at.z - ux * a + uz * l];
	const a = across / 2,
		l = along / 2;
	return { corners: [c(-a, -l), c(a, -l), c(a, l), c(-a, l)], top, foot, floored: true };
}

/** The shaft's faces in the world: the four walls, the hazard band round their foot, and its floor if it has one. */
export function shaftFaces(s: LiftShaft, stripe: number = SHAFT.stripe): ShaftFace[] {
	const out: ShaftFace[] = [];
	const band = Math.min(s.top, s.foot + stripe);
	const k = s.corners;
	for (let i = 0; i < 4; i++) {
		const a = k[i]!,
			b = k[(i + 1) % 4]!;
		out.push({
			at: [
				[a[0], band, a[1]],
				[b[0], band, b[1]],
				[b[0], s.top, b[1]],
				[a[0], s.top, a[1]]
			],
			tone: i % 2 === 0 ? 'wallDark' : 'wall'
		});
	}
	for (let i = 0; i < 4; i++) {
		const a = k[i]!,
			b = k[(i + 1) % 4]!;
		out.push({
			at: [
				[a[0], s.foot, a[1]],
				[b[0], s.foot, b[1]],
				[b[0], band, b[1]],
				[a[0], band, a[1]]
			],
			tone: 'hazard'
		});
	}
	// Wound back the other way, so it faces up into the shaft.
	const f = (p: XZ): P => [p[0], s.foot, p[1]];
	if (s.floored) out.push({ at: [f(k[0]), f(k[3]), f(k[2]), f(k[1])], tone: 'floor' });
	return out;
}
