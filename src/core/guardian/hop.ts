/**
 * Battloid's thruster hop (#705, David's comment on #689: "Battloid might also
 * be able to jump with its thrusters"). A short burst on the leg thrusters
 * takes it up onto a low roof, over a wreck, across a street-level gap. It is
 * a hop, not flight: Guardian and the fighter own the air, so a Battloid in
 * the air has no hover of its own (`defaultBattloidTuning.hoverThrust`), and
 * the hop is one push and one burn, from its feet only.
 *
 * Jump stays its own control, as on foot (#416): Space, the pad's X, and on
 * a phone its own button in the thumb column. Never the Use button.
 *
 * Ships standard; `?hop=off` is the kill switch. Every number is a taste
 * guess (pacing), logged in Taste.md. Engine-free.
 */
import type { ModeState } from './mode';

export interface HopTuning {
	/** m/s up the instant it pushes off: the legs. */
	readonly speed: number;
	/** m/s^2 up from the thrusters while they burn, against gravity. */
	readonly thrust: number;
	/** Seconds the thrusters burn from the push: the visible flare. */
	readonly burnSeconds: number;
}

/**
 * About 12 m of rise at the city's gravity (`hopPeak`): over a wreck with room
 * to spare, and, with Battloid's 1.6 m step up at the top, onto a 12 m podium
 * roof (core/city/layout builds them 8 to 16 m). About 3.3 s in the air.
 */
export const defaultHopTuning: HopTuning = {
	speed: 6,
	thrust: 24,
	burnSeconds: 0.45
};

/** `?hop=off` (#705): the kill switch. The hop is on unless it says off. */
export function pickHop(search: string): boolean {
	const raw = new URLSearchParams(search).get('hop')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Whether a press hops now: a Battloid all the way up, on its feet, not on its
 * knee or in cover, and not on its way to another form.
 */
export function canHop(mode: ModeState): boolean {
	return (
		mode.form === 'battloid' &&
		mode.progress >= 1 &&
		mode.stand >= 1 &&
		mode.grounded &&
		!mode.cover &&
		(mode.crouch ?? 0) === 0
	);
}

/** How high (m) the soles rise on a hop under `gravity`, for the tests and the tuning's comment. */
export function hopPeak(t: HopTuning, gravity: number): number {
	const net = t.thrust - gravity;
	const v = t.speed + net * t.burnSeconds;
	const burn = t.speed * t.burnSeconds + 0.5 * net * t.burnSeconds ** 2;
	return burn + (v * v) / (2 * gravity);
}
