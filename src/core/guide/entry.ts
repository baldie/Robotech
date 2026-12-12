/**
 * Where the intruder is when the player comes down into Macross City (#499).
 * David: "when the player enters the city biome, the Zentraedi intruder is
 * too close". It rode the arrival's route 130 m ahead (#226), so the stick
 * came back with it on the nose, well inside the missiles' lock range: one
 * salvo on the first frames, and the round was won.
 *
 * Now, wherever it roams (#411), it has gone on ahead into the city: it is
 * at an intersection out past the far reach of a lock, and, where the
 * street grid allows, behind the buildings from where the player takes the
 * stick. It does not know the player is there (#449: past every earshot and
 * past its sight), and it roams back toward a Veritech that is far off
 * (ROAM.prowlArmed), so it is found in a few blocks.
 *
 * Rules, not a spot: the nearest intersection to the arrival's end that is
 * `clear` metres off it and out of its sight line; failing a hidden one, the
 * nearest `clear` off; failing that, the farthest there is.
 *
 * Engine-free. Taste call (taste:pacing): `clear` is a guess, not yet seen by
 * David. `?roam=off` keeps #226's lead-in, on the route ahead of the player.
 */
import { createHealth, type Tier } from '../combat/damage';
import { length, sub, type Vec3 } from '../math';
import { MISSILE } from '../missile/missile';
import { lookRotation } from '../mission/sequencer';
import { clearLine } from './alert';
import { LEAD_TIER, type Lead } from './lead';
import { ROAM, startRoam, type RoamRules, type RoamWorld } from './roam';
import { openNode } from '../city/ways';

export const ENTRY = {
	/**
	 * Metres from where the player takes the stick: past the lock's reach even
	 * once held (lockRange × 1.15, 1610 m), and a margin for the first second
	 * or two of flying straight at it (it drifts toward the player too,
	 * ROAM.prowlArmed): 1860 m, the far end of the hold, about where #226's
	 * lead-in used to wait by the window wall.
	 */
	clear: Math.round(MISSILE.lockRange * 1.15) + 250,
	/** The height it waits at: its prowl over the streets. */
	height: ROAM.height.wander
} as const;

export type EntryTuning = typeof ENTRY;

/**
 * The intersection it waits at, seen from `from` (where the player takes the
 * stick): the nearest one `clear` off and hidden by the buildings, else the
 * nearest `clear` off, else the farthest.
 */
export function entrySpot(w: RoamWorld, from: Vec3, t: EntryTuning = ENTRY): Vec3 {
	let hidden: { at: Vec3; d: number } | null = null;
	let open: { at: Vec3; d: number } | null = null;
	let farthest: { at: Vec3; d: number } | null = null;
	for (const [i, x] of w.xs.entries())
		for (const [j, z] of w.zs.entries()) {
			// Not inside the hull (#672): no street leads out of there.
			if (!openNode(w.closed, w.xs, w.zs, i, j)) continue;
			const at = { x, y: t.height, z };
			const d = length(sub(at, from));
			if (!farthest || d > farthest.d) farthest = { at, d };
			if (d < t.clear) continue;
			if (!clearLine(w, from, at)) {
				if (!hidden || d < hidden.d) hidden = { at, d };
			} else if (!open || d < open.d) open = { at, d };
		}
	return (hidden ?? open ?? farthest)!.at;
}

/**
 * The intruder as the player comes in: at its `entrySpot`, facing on away
 * from the player, already loose in the city (roam) and knowing nothing.
 */
export function entryLead(
	rules: RoamRules,
	from: Vec3,
	tier: Tier = LEAD_TIER,
	t: EntryTuning = ENTRY,
	spot: Vec3 | null = null
): Lead {
	// A raid's run (#834) picks its own spot; else the rules here.
	const position = spot ?? entrySpot(rules.world, from, t);
	const away = sub(position, from);
	const flat = Math.hypot(away.x, away.z) || 1;
	const orientation = lookRotation({ x: away.x / flat, y: 0, z: away.z / flat });
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation,
			moving: false,
			health: createHealth(tier)
		},
		rules
	);
}
