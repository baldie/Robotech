/**
 * Pods stare at Minmei dolls (#2582, Options > Experimental, off by default):
 * a tactical battle pod that is not fighting, walking by a window doll
 * (city/windowDolls) it can see, stops, turns to the window, squats and stares
 * at it, its body tilting one way and then the other (core/foes/curiosity).
 *
 * It is the peek of #1394 with something to look at: core/foes/mien starts and
 * ends it on the pod's own record (`Mien.dolls`), so whichever mind drives the
 * pod (the rules, Gen 1 or Gen 2) is held the same way and picks up after.
 *
 * - **It sees the doll, or it knows nothing of it** (Decision 0021): within
 *   `near`, inside its eyes' cone, down a line in through that window's glass
 *   (guide/alert `sightLine`), never through a wall.
 * - **Rapt, not deaf.** A held pod's senses rest (#2113), but one staring keeps
 *   listening and looking (`staring`): a noise, a hit or the sight of the player
 *   snaps it out. Its eyes are on the window, so it no longer notices what is
 *   close behind it: that is the player's opening.
 * - **Once a doll.** Each pod falls for each doll once.
 *
 * Officers, bosses and every other model are not fooled. Engine-free.
 * Taste calls (pacing): every number in DOLL_STARE is a guess, not yet seen by
 * David (Taste.md).
 */
import type { WindowDoll } from '../city/windowDolls';
import { dollMiddle } from '../guardian/reachTargets';
import { ALERT, sightLine, type AlertTuning } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { awareOf, faces, type Quarry, type RoamRules } from '../guide/roam';
import { skilled } from '../guide/skill';
import type { Vec3 } from '../math';

export interface DollStareTuning {
	/** It notices a doll this far off (m, on plan): [least, most]. */
	readonly near: readonly [number, number];
	/** How long it stares once it faces the window, ms: [least, most]. */
	readonly ms: readonly [number, number];
	/** Ms between its looks for a doll: a sight line is not free. */
	readonly lookMs: number;
	/** Ms after it takes to the streets before its first look: the dolls are still being placed (#1619). */
	readonly firstMs: number;
	/** It squats once it faces the doll within this, rad. */
	readonly square: number;
}

export const DOLL_STARE: DollStareTuning = {
	near: [6, 45],
	ms: [5500, 6500],
	lookMs: 250,
	firstMs: 3000,
	square: 0.1
};

/** `?dollstare=on` (#2582), Options > Experimental: `sim`, the stare changes what a pod does. Off by default. */
export function pickDollStare(search: string): DollStareTuning | null {
	const word = new URLSearchParams(search).get('dollstare')?.trim().toLowerCase();
	return word === 'on' ? DOLL_STARE : null;
}

/** A doll as a pod's eyes take it: which, and where its middle is. */
export interface StareDoll {
	readonly id: string;
	readonly at: Vec3;
}

/** What a pod's search is given of the dolls (core/foes/mien `MienSense.dolls`). */
export interface DollSense {
	readonly tuning: DollStareTuning;
	/** The window dolls still to take. */
	out(): readonly StareDoll[];
	/** Whether the pod, as it stands and faces, sees the point. */
	sees(at: Vec3): boolean;
}

/** The dolls a step's pods may notice, asked for only when one looks. */
export type DollsOut = () => readonly WindowDoll[];

/** What `foe` makes of the dolls: null for all but a tactical battle pod on its legs. */
export function dollSense(
	foe: Lead,
	model: string,
	rules: RoamRules,
	dolls: DollsOut,
	tuning: DollStareTuning
): DollSense | null {
	if (model !== 'regult' || (foe.role ?? 'tactical') !== 'tactical' || !foe.walker) return null;
	// Its own eyes: its type's cone (guide/skill).
	const cone = () => (skilled(rules, foe.role, foe.edge, foe.ace).rules.alert ?? ALERT).cone;
	return {
		tuning,
		out: () => dolls().map((d) => ({ id: d.id, at: dollMiddle(d) })),
		sees: (at) =>
			faces(foe.position, foe.orientation, at, (cone() * Math.PI) / 180) &&
			sightLine(rules.world, foe.position, at) === 'window'
	};
}

/** Whether `foe` is staring at a doll now. */
export const staring = (foe: Lead): boolean => foe.mien?.hold === 'peek' && !!foe.mien.dolls?.now;

/**
 * A staring pod's ears and eyes this step: what it hears, and what it sees
 * ahead of it (nothing close behind it, `near` 0). A search it broke off waits
 * where it was, as in any hold, unless there is something new.
 */
export function raptAlert(foe: Lead, rules: RoamRules, quarry: Quarry, dtMs: number): Lead {
	const was = foe.roam?.alert;
	if (!foe.roam || !was) return foe;
	const rapt = (t: AlertTuning): AlertTuning => ({ ...t, near: 0 });
	const alert = awareOf(foe, rules, quarry, dtMs, rapt)?.alert;
	if (!alert) return foe;
	const waits = was.state === 'heard' && alert.state === 'heard' && alert.ms > 0;
	return { ...foe, roam: { ...foe.roam, alert: waits ? { ...alert, ms: was.ms } : alert } };
}
