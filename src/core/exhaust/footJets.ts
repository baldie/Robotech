/**
 * Foot jets on an airborne foe (#785). David: "whenever the intruders are high
 * off the ground jumping or flying, their feet should show thrusters." A foe
 * in a legged form, well off the street, burns its sole nozzles; they scale
 * with how hard it is holding itself up (harder climbing, softer dropping)
 * and go out as it comes down to the street or lands on its legs.
 *
 * The feet burn as the player's do (#398): the `foot` nozzle group, dark at
 * zero thrust and growing out of nothing, so the two read the same, though in
 * the foe's own colours (the armour's blue, #808 B). Today the
 * Female Power Armor is the one foe with nozzles in its soles; the pods'
 * boosted hops (#770) get theirs as a follow-up.
 *
 * Engine-free; render/mission drives the plumes. `?footjets=off` (a kill
 * switch) puts the soles back on the main thrust as the verniers they were.
 * Taste call (taste:colour-lighting): the levels below are guesses, not yet
 * seen by David.
 */
import type { Nozzle } from './nozzles';

export const FOOT_JETS = {
	/**
	 * Out with its pivot this low over the street (y = 0), metres: the power
	 * armour's soles hang 8.4 m under its pivot (core/craft), so its feet are
	 * then within a couple of metres of the street.
	 */
	groundedBelow: 10,
	/** Fully lit from this height, metres. */
	liftedAbove: 16,
	/** Holding a hover. */
	hover: 0.65,
	/** Added per m/s of climb, taken away per m/s of drop. */
	perClimb: 0.05,
	/** The least it burns while dropping, still holding itself up. */
	falling: 0.3
} as const;

function smoothstep(a: number, b: number, x: number): number {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}

/**
 * The thrust (0-1) a foe's foot jets ease toward, at `height` metres over the
 * street, climbing at `climb` m/s (negative dropping). `walking`: on its legs,
 * they are out.
 */
export function footJetThrust(height: number, climb: number, walking = false): number {
	if (walking) return 0;
	const lift = smoothstep(FOOT_JETS.groundedBelow, FOOT_JETS.liftedAbove, height);
	if (lift <= 0) return 0;
	const effort = Math.min(
		1,
		Math.max(FOOT_JETS.falling, FOOT_JETS.hover + FOOT_JETS.perClimb * climb)
	);
	return lift * effort;
}

/**
 * The nozzles a foe's burner is built with: as the craft lists them, or with
 * the kill switch, its feet back to the verniers they were before #785.
 */
export function footJetNozzles(nozzles: readonly Nozzle[], on: boolean): readonly Nozzle[] {
	if (on) return nozzles;
	return nozzles.map((n) => (n.group === 'foot' ? { ...n, group: 'vernier' as const } : n));
}

/** `?footjets=off` (a kill switch): the soles burn with the main thrust, as before. */
export function footJetsOn(search: string): boolean {
	const raw = new URLSearchParams(search).get('footjets')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
