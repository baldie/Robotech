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
 * Ships standard; `?hop=off` is the kill switch. `?hop=high` (#2354, the
 * Options > Experimental choice) is the bigger, snappier hop. Every number is
 * a taste guess (pacing), logged in Taste.md. Engine-free.
 */
import type { ModeState } from './mode';

export interface HopTuning {
	/** m/s up the instant it pushes off: the legs. */
	readonly speed: number;
	/** m/s^2 up from the thrusters while they burn, against gravity. */
	readonly thrust: number;
	/** Seconds the thrusters burn from the push: the visible flare. */
	readonly burnSeconds: number;
	/**
	 * m/s^2 down on a Battloid all the way up and off its feet, in place of the
	 * city's gravity (#2354): a heavier machine that rises quickly and comes
	 * down hard. Absent: the city's gravity.
	 */
	readonly gravity?: number;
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

/**
 * The high hop (#2354, `?hop=high`): about 20 m, onto most mid-rise roofs, at
 * the top in about 1.07 s (today's 1.7) and down again in 2.1 s (3.3). A 30 m/s
 * push and 0.3 s of burn at 36 m/s^2, against 38 m/s^2 of the Battloid's own
 * weight in the air: quicker than the city's 9.81 lets anything rise that far.
 * Lands at about 39 m/s (today's 15). Still a hop: no hover.
 */
export const highHopTuning: HopTuning = {
	speed: 30,
	thrust: 36,
	burnSeconds: 0.3,
	gravity: 38
};

/**
 * `?hop=off` (#705) the kill switch, `?hop=high` (#2354) the Experimental
 * choice. The hop is on unless it says off. A `sim` switch: it changes the rules.
 */
export function pickHopTuning(search: string): HopTuning | null {
	const raw = new URLSearchParams(search).get('hop')?.trim().toLowerCase();
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	return raw === 'high' ? highHopTuning : defaultHopTuning;
}

/** Whether the hop is on (`?hop=off`, #705). */
export function pickHop(search: string): boolean {
	return pickHopTuning(search) !== null;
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

/**
 * How high (m) the soles rise on a hop under `gravity` (the tuning's own, if it
 * has one), for the tests and the tuning's comment. Continuous: the 60 Hz step
 * lands within a few centimetres.
 */
export function hopPeak(t: HopTuning, city: number): number {
	const gravity = t.gravity ?? city;
	const net = t.thrust - gravity;
	const v = t.speed + net * t.burnSeconds;
	const burn = t.speed * t.burnSeconds + 0.5 * net * t.burnSeconds ** 2;
	return burn + (v * v) / (2 * gravity);
}

/** Seconds from the push to the top of a hop under `city` gravity (or the tuning's own). */
export function hopRise(t: HopTuning, city: number): number {
	const gravity = t.gravity ?? city;
	const v = t.speed + (t.thrust - gravity) * t.burnSeconds;
	return t.burnSeconds + v / gravity;
}
