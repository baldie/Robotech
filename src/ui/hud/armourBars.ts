/**
 * The Cyclone's bars in armour (#2915): the Veritech's own three rows, so there
 * is nothing new to learn: its missiles filling back up, the blows it can still
 * take, and the gun's rounds before it is hot. They sit with the tank's row,
 * which is there the whole time. A ui guess (Taste.md), not yet seen by David.
 */
import { inArmour, type ArmourTuning } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import type { MeterBars } from '../../core/meters/meters';

/** How loaded its missiles are: 0 as they leave .. 1. */
export const armourLoaded = (d: Pick<Drive, 'armour'>, t: ArmourTuning): number => {
	const m = d.armour?.missiles;
	return !m ? 1 : m.queued > 0 ? 0 : 1 - m.reloadMs / t.missiles.reloadMs;
};

/** The bars of `d` in armour, of `health` hits whole, with `salvo` missiles per salvo (#3439). */
export function armourBars(
	d: Pick<Drive, 'armour' | 'health'>,
	health: number,
	t: ArmourTuning,
	salvo = t.missiles.salvo
): MeterBars | null {
	if (!d.armour) return null;
	return {
		missiles: { level: Math.floor(salvo * armourLoaded(d, t) + 1e-6), max: salvo },
		bay: 'salvo',
		shield: { level: 0, max: 0 },
		hull: { level: d.health, max: health },
		gun: d.armour.gun.gun
	};
}

/**
 * The Cyclone's bars whenever it is ridden (#4335): in armour the three rows above; as a
 * motorcycle only its hull, since it has no missiles or gun to show. Same HULL row either
 * way, so the hits it has left read the same through the fold and the stand.
 */
export function cycloneBars(
	d: Pick<Drive, 'armour' | 'health'>,
	health: number,
	t: ArmourTuning,
	salvo = t.missiles.salvo
): MeterBars | null {
	if (inArmour(d)) return armourBars(d, health, t, salvo);
	// `armour` is made at the first fold: a motorcycle that never folded has none yet.
	return {
		missiles: { level: 0, max: 0 },
		bay: 'salvo',
		shield: { level: 0, max: 0 },
		hull: { level: d.health, max: health },
		gun: { level: 0, max: 0 }
	};
}

/** The Alpha Fighter's (#4473): its hull and no more, for its gun and its missiles are never short. */
export const alphaBars = (hull: NonNullable<MeterBars['hull']> | null): MeterBars | null =>
	hull && {
		missiles: { level: 0, max: 0 },
		bay: 'salvo',
		shield: { level: 0, max: 0 },
		hull,
		gun: { level: 0, max: 0 }
	};
