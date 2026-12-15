/**
 * The pilot's shadow on foot (#935). Two parts: a cast shadow from the city's
 * sun, drawn into its own small map round the pilot (render/city/shadowRig),
 * so the static city maps never redraw for a walking pilot; and a soft contact
 * shadow under the feet (render/city/pilotView), which is all there is indoors,
 * where the insides take no sun, and on a device with no cast shadows. Both
 * are standard; `?pilotshadow=off` is the debug kill switch.
 */

export function pickPilotShadow(search: string): boolean {
	const raw = new URLSearchParams(search).get('pilotshadow')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

export const FOOT_CONTACT = {
	/** The disc's radius (m) standing on the floor: a little wider than the boots' stance. */
	radius: 0.42,
	/** How dark its middle is, standing on the floor: soft, never a black hole. */
	alpha: 0.42,
	/** Metres above the floor where it has faded out: a jump's height and some. */
	fade: 2.4,
	/** It grows by this much (a fraction) at the top of the fade, as a shadow softens. */
	spread: 0.5,
	/** Metres below the floor it was on before the pilot is taken to have dropped off it. */
	drop: 0.05
} as const;

/**
 * The floor under the feet (m), carried a frame on: where the pilot stands
 * whenever on the ground (or riding a lift car), kept through a jump, and
 * forgotten once the pilot is below it (stepped off a roof's edge or a ledge).
 */
export function floorUnder(prev: number | null, y: number, grounded: boolean): number | null {
	if (grounded) return y;
	if (prev === null || y < prev - FOOT_CONTACT.drop) return null;
	return prev;
}

/** The contact shadow at a height (m) above its floor: how dark, how big; null for none. */
export function contactShadow(height: number): { alpha: number; scale: number } | null {
	const t = Math.max(0, height) / FOOT_CONTACT.fade;
	if (t >= 1) return null;
	return {
		alpha: FOOT_CONTACT.alpha * (1 - t) * (1 - t),
		scale: 1 + FOOT_CONTACT.spread * t
	};
}
