/**
 * What a pickup granted (#1157): each bar's max before and after it, so the
 * pickup word can say it ("+1 MAX SHLD  +1 MAX MSL", David) from the gain
 * that was applied, never from a hard-coded figure. A later tuning change to
 * protoculture (core/meters/meters PROTOCULTURE_TICKS) keeps the word honest.
 *
 * The #813 pattern: main.ts measures the run either side of the pickup and
 * puts this on the `robotech:collected` event; the word only reads the event.
 * Engine-free.
 */
import { shieldCapacity, type ShieldState, type ShieldTuning } from '../collision/shield';
import type { Meters } from './meters';

/** How much each bar's max rose: 0 for one it left alone. The shield's is in full hits. */
export interface MaxGains {
	readonly shield: number;
	readonly missiles: number;
	readonly fuel: number;
	readonly gun: number;
}

/** What the gains are read from: the run's bars and shield, either side of the pickup. */
export interface GainedFrom {
	readonly meters: Meters | null;
	readonly shield: ShieldState;
}

export const NO_GAINS: MaxGains = { shield: 0, missiles: 0, fuel: 0, gun: 0 };

/**
 * The max each bar gained from `before` to `after`. Without the meters
 * (`?meters=off`) nothing was granted; without a shield tuning, no shield.
 */
export function maxGains(
	before: GainedFrom,
	after: GainedFrom,
	shieldTuning: ShieldTuning | null | undefined
): MaxGains {
	const a = before.meters;
	const b = after.meters;
	const up = (x: number, y: number) => Math.max(0, y - x);
	return {
		shield: shieldTuning
			? up(shieldCapacity(before.shield, shieldTuning), shieldCapacity(after.shield, shieldTuning))
			: 0,
		missiles: a && b ? up(a.missiles.max, b.missiles.max) : 0,
		fuel: a && b ? up(a.fuel.max, b.fuel.max) : 0,
		gun: a && b ? up(a.gun.max, b.gun.max) : 0
	};
}
