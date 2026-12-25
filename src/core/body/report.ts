/**
 * Every foe reports what it did this step (#971 S4, audit #963), in one
 * place: each foe of `allFoes` before the step against itself after (by id, #1540),
 * read off the foe's own state. Its legs (core/body/gait `gaitStep`) give the
 * `step` and `land` (and a wave's touchdown, #1033, its `land` too), its health (left by core/body/hurt) the `hit`,
 * `smoking` and `down`, its alert (#449) the `alert`. Nothing upstream adds
 * these per foe or per kind, so the lead and every escort, of any model,
 * report the same things the same way.
 *
 * Engine-free.
 */
import { healthFraction, isDown, isSmoking } from '../combat/damage';
import type { Awareness } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { FOE_LOOKS, foeModel, type PodTuning } from '../foes/pods';
import { talkBegun } from '../foes/mien';
import type { BodyEvent, CallEvent, FoeRef } from './events';
import { allFoes, idOf, slotOf, type FoeHolder } from './foes';
import { gaitStep } from './gait';

export type { BodyEvent } from './events';

const RANK: Readonly<Record<Awareness, number>> = { unaware: 0, heard: 1, spotted: 2 };

/** Whose body `foe` at `index` is: its id (#1540), and its model. */
export function foeRef(foe: Lead, index: number, pods: PodTuning | null | undefined): FoeRef {
	return { foe: idOf(foe, index), model: foeModel(foe, pods) };
}

/** A foe's events between `was` and `now`, the same slot a fixed step of `stepMs` apart. */
export function foeEvents(
	was: Lead | null,
	now: Lead | null,
	index: number,
	pods: PodTuning | null | undefined,
	stepMs: number
): BodyEvent[] {
	if (!was || !now) return [];
	const who = foeRef(now, index, pods);
	const at = now.position;
	const out: BodyEvent[] = [];
	const { weight } = FOE_LOOKS[who.model];
	const fall = gaitStep(was, now, stepMs);
	if (fall?.kind === 'step') out.push({ kind: 'step', who, at, weight });
	else if (fall) out.push({ kind: 'land', who, at, weight, speed: fall.speed });
	// A wave's touchdown (#1033): its arrival came down onto the street, whatever its kind.
	else if (was.drop?.stage === 'down' && now.drop?.stage === 'landed')
		out.push({ kind: 'land', who, at, weight, speed: now.drop.speed });
	// Its health: as a share, so a shield carving its hull out of it (#796) is no hit.
	if (!isDown(was.health)) {
		if (healthFraction(now.health) < healthFraction(was.health) - 1e-9)
			out.push({ kind: 'hit', who, at });
		if (isDown(now.health))
			out.push({ kind: 'down', who, at, ...(now.hitBy ? { by: now.hitBy } : {}) });
		else if (isSmoking(now.health) && !isSmoking(was.health))
			out.push({ kind: 'smoking', who, at });
	}
	const raised = now.roam?.alert?.state ?? 'unaware';
	// Turned to somebody else (#3031), what it has of them is news to them.
	const player = now.hunt?.after;
	const about = player ? { player } : {};
	const another = !!player && player !== was.hunt?.after;
	const before = another ? 'unaware' : (was.roam?.alert?.state ?? 'unaware');
	if (raised !== 'unaware' && RANK[raised] > RANK[before])
		out.push({ kind: 'alert', who, at, level: raised, ...about });
	// The boss's swarm (#1395, core/foes/bossMoves): the lock, then the salvo, read off its bay.
	const bay = now.boss,
		then = was.boss;
	if (bay && !isDown(now.health)) {
		// Whoever it was locked on to gone, the next has the warning too (#3031).
		if ((bay.locks > (then?.locks ?? 0) || (another && bay.bay === 'lock')) && bay.lockedAt)
			out.push({ kind: 'lock', who, at, on: bay.lockedAt, ...about });
		if (bay.salvos > (then?.salvos ?? 0)) out.push({ kind: 'salvo', who, at });
	}
	// Its calls to the others (#1257), read off its own state: a find shouted,
	// the officer's callout (its `sinceCall` starts again the step one goes out,
	// guide/tactics), the boss's sweep laid out for a new spot.
	if (!isDown(now.health)) {
		const why = callOf(was, now, raised);
		// With body language on (#1394, core/foes/mien), only a call that starts a talk
		// is heard: a lone intruder keeps its own counsel, and the chatter lands with the gestures.
		if (why && (!now.mien || talkBegun(now))) out.push({ kind: 'call', who, at, why });
	}
	return out;
}

/** What `now` called to the others this step, if anything (#1257). */
export function callOf(was: Lead, now: Lead, raised: Awareness): CallEvent['why'] | null {
	const then = was.roam?.tactic;
	const tactic = now.roam?.tactic;
	if (tactic && then && (tactic.sinceCall ?? Infinity) < (then.sinceCall ?? Infinity))
		return 'callout';
	const swept = tactic?.swept;
	const before = then?.swept;
	if (swept && (!before || swept.x !== before.x || swept.z !== before.z)) return 'sweep';
	if (raised === 'spotted' && (was.roam?.alert?.state ?? 'unaware') !== 'spotted') return 'spotted';
	return null;
}

/** Every foe's events, `before` the step to `after` it, each against itself by id (#1540). */
export function reportBodies(
	before: FoeHolder,
	after: FoeHolder,
	pods: PodTuning | null | undefined,
	stepMs: number
): BodyEvent[] {
	const was = allFoes(before);
	return allFoes(after).flatMap((foe, k) => {
		const then = foe ? (was[slotOf(was, idOf(foe, k))] ?? null) : null;
		return foeEvents(then, foe, k, pods, stepMs);
	});
}

/** A foe at `index` fired this step. */
export function fireEvent(foe: Lead, index: number, pods: PodTuning | null | undefined): BodyEvent {
	return { kind: 'fire', who: foeRef(foe, index, pods), at: foe.position };
}
