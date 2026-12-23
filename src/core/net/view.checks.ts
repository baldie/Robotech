import { allFoes } from '../body/foes';
import { pickPodWalk } from '../foes/podGait';
import { foeLook, PODS } from '../foes/pods';
import { tellOf } from '../guide/lead';
import { capsOf, playerModeOf } from '../playerMode';
import {
	activeHold,
	canReplay,
	countdownLeft,
	driveOffer,
	engineLit,
	heldBy,
	lockedAt,
	missileReady,
	msSinceEnd,
	racksOut,
	repairNow,
	roofDollsOut,
	runThrust,
	spaceGunReady,
	stepReads,
	storeNow,
	useOffer,
	type Run,
	type RunRules
} from '../run';

/**
 * What the page asks core of its run (main.ts, the HUD), by name (#2431): each
 * must answer the same off a view (core/net/view) as off the server's run.
 */
export const reads = (rules: RunRules): Readonly<Record<string, (run: Run) => unknown>> => ({
	stepReads: (r) => stepReads(r, rules),
	msSinceEnd,
	canReplay,
	racksOut,
	countdownLeft: (r) => countdownLeft(r, rules),
	repairNow: (r) => repairNow(r, rules),
	activeHold: (r) => activeHold(r, rules),
	useOffer: (r) => useOffer(r, rules),
	driveOffer: (r) => driveOffer(r, rules),
	storeNow: (r) => storeNow(r, rules),
	heldBy: (r) => heldBy(r, rules),
	roofDollsOut: (r) => roofDollsOut(r, rules),
	runThrust: (r) => runThrust(r, 0.5),
	engineLit: (r) => engineLit(r, null),
	missileReady,
	lockedAt,
	spaceGunReady: (r) => spaceGunReady(r, rules),
	playerModeOf,
	capsOf,
	foeTell: (r) => allFoes(r).map((f) => f && tellOf(f)),
	foeLook: (r) =>
		allFoes(r).map((f) => f && foeLook(f, rules.pods ?? PODS, pickPodWalk(''), 0.4, true))
});
