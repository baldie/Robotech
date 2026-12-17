/**
 * The stick's ranges (spec section 4.4): what a real device can make. The relay
 * room (core/net/mp/wire `clampWire`) and the local server (core/net/input
 * `handsOnly`) clamp through these same functions, so both step the same record.
 *
 * Sticks to [-1, 1], the throttle to [0, 1]. The pilot's look (`turn`, `tilt`)
 * and the aim are not stick axes and are left to the caller (phase 1a).
 */

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const axis = (v: number) => clamp(v, -1, 1);

interface FlightAxes {
	readonly pitch: number;
	readonly yaw: number;
	readonly roll: number;
	readonly throttle: number;
	readonly ground?: { readonly turn: number; readonly strafe: number } | null;
}

/** The flight and ground axes into range; a missing ground stays missing, a null one null. */
export function clampFlight<T extends FlightAxes>(intent: T): T {
	return {
		...intent,
		pitch: axis(intent.pitch),
		yaw: axis(intent.yaw),
		roll: axis(intent.roll),
		throttle: clamp(intent.throttle, 0, 1),
		...(intent.ground
			? { ground: { turn: axis(intent.ground.turn), strafe: axis(intent.ground.strafe) } }
			: {})
	};
}

/** The pilot's walk into range: `forward` and `right` only. */
export function clampWalk<T extends { readonly forward: number; readonly right: number }>(
	foot: T
): T {
	return { ...foot, forward: axis(foot.forward), right: axis(foot.right) };
}
