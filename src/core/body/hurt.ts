/**
 * The only change to a foe's health (#971 S4, audit #963): `hurt`, called by
 * core/run `applyHit` alone, whatever the blow (a round, a missile, a blast,
 * a shell, a ram). Its shield first (#796) when the foes wear them, then its
 * health. What it did is reported once per step from the health it left
 * (core/body/report: `hit`, `smoking`, `down`), so no weapon reports a kill.
 *
 * Engine-free.
 */
import type { HitEvent } from '../combat/damage';
import { isDown } from '../combat/damage';
import { armFoe, shootShielded, type FoeShieldTuning } from '../combat/foeShield';
import { foeModel, type PodTuning } from '../foes/pods';
import { shootLead, type Lead } from '../guide/lead';
import type { Vec3 } from '../math';

/** What stands between a blow and a foe's health. */
export interface Armour {
	/** The foes' shields (#796); null, bare. */
	readonly shields: FoeShieldTuning | null;
	readonly pods: PodTuning | null;
	/** Where the blow came from: the shield flares toward it. */
	readonly from: Vec3;
	readonly atMs: number;
}

/** `hits` blows of `damage` each on `foe`: its shield, then its health. */
export function hurt(
	foe: Lead,
	hits: number,
	damage: number,
	armour: Armour
): { lead: Lead; events: readonly HitEvent[]; hull: boolean } {
	const { shields, pods } = armour;
	if (!shields || !shields.models[foeModel(foe.role, pods)] || isDown(foe.health))
		return { ...shootLead(foe, hits, damage), hull: false };
	const shot = shootShielded(
		armFoe(foe, shields),
		hits,
		damage,
		armour.from,
		armour.atMs,
		shields.shield
	);
	return { lead: shot.foe, events: shot.events, hull: shot.hull > 0 };
}
