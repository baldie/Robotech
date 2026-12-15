import type { KeyAction } from './bindings';

/**
 * The fighter's keys (#908). David: "in fighter mode, lets have left and right
 * roll, and 'a' and 'd' yaw instead". In Fighter the arrows (`yawLeft`,
 * `yawRight` in the binding table) roll and A/D (`rollLeft`, `rollRight`) yaw.
 * The table's names stay as they are: Guardian and Battloid strafe on A/D and
 * turn on the arrows (#657), and the pilot runs on WASD and turns on the
 * arrows (#222), so only the fighter reads the two pairs the other way round.
 *
 * Standard; `?fighterkeys=old` (a debug kill switch) brings back the old
 * mapping: the arrows turn, A/D roll. Gamepad and touch are not touched.
 */

/** Swapped (today's standard) unless `?fighterkeys=old` says otherwise. */
export function pickFighterKeys(search: string): boolean {
	const raw = new URLSearchParams(search).get('fighterkeys')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'old' || raw === 'off' || raw === '0' || raw === 'false');
}

/** Which key pair turns and which rolls, in the fighter. */
export function fighterPairs(swapped: boolean): {
	yaw: readonly [KeyAction, KeyAction];
	roll: readonly [KeyAction, KeyAction];
} {
	return swapped
		? { yaw: ['rollLeft', 'rollRight'], roll: ['yawLeft', 'yawRight'] }
		: { yaw: ['yawLeft', 'yawRight'], roll: ['rollLeft', 'rollRight'] };
}

/**
 * The keyboard's yaw and roll for one step, -1..1 each. `fighter` is false in
 * Guardian, Battloid and on foot, which keep the table's own reading.
 */
export function keyYawRoll(
	held: (action: KeyAction) => number,
	fighter: boolean,
	swapped: boolean
): { yaw: number; roll: number } {
	const { yaw, roll } = fighterPairs(fighter && swapped);
	return { yaw: held(yaw[1]) - held(yaw[0]), roll: held(roll[1]) - held(roll[0]) };
}
