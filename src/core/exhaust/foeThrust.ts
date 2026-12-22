/**
 * How hard a city foe's thrusters burn (#481): David, "when the enemy is in
 * the air, its thrusters should always be engaged". Airborne, the intruder
 * and every wave foe (#447) burn at full whether they are moving or holding
 * a hover; only on the ground does the old rule hold, full while it moves and
 * a low burn while it stands. Engine-free; render/mission drives the plumes.
 *
 * `?foeburn=off` (a debug kill switch) goes back to the old rule everywhere.
 * Taste call (taste:colour-lighting): the numbers are today's plume levels.
 */
export const FOE_THRUST = {
	/** Full burn, while it flies (render/mission's level for the intruder since #78). */
	full: 0.75,
	/** A low burn, while it stands. */
	idle: 0.2,
	/**
	 * Airborne once its pivot is this far over the street (y = 0), metres: the
	 * Queadluun-Rau stands 16.75 m (Canon.md), so a foe standing on the street
	 * holds its pivot well under this.
	 */
	airborneAbove: 12
} as const;

/** The thrust (0-1) a foe's plumes ease toward, at `height` metres over the street. */
export function foeThrust(moving: boolean, height: number, alwaysLit = true): number {
	if (alwaysLit && height > FOE_THRUST.airborneAbove) return FOE_THRUST.full;
	return moving ? FOE_THRUST.full : FOE_THRUST.idle;
}

/** `?foeburn=off` (debug): the old rule, full only while it moves. */
export function foeBurnAlways(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('foeburn')?.trim().toLowerCase() !== 'off';
}
