/**
 * The pile's part of `stepRun` (#4368; what there is and what it costs is ./alphaPile):
 * what the pilot carries joins it as they come in, a hold at the bench takes a canister
 * back for the Cyclone, and a hold at a part of the repaired jet pays for its next level.
 * ./alphaHangarStep runs the holds, as it does the repair's.
 *
 * It counts once it is home: on foot, on the Cyclone or in the Alpha, whoever comes in from
 * outside puts all they have on them there. What they take off it in there stays on them
 * until they have been out again.
 */
import { clamp, type Vec3 } from '../math';
import { facesPlace, type Run, type RunRules, type RunStep } from '../run';
import { ALPHA_HANGAR, hangarPlan, hangarSolids, type HangarPlace } from './alphaHangar';
import { ALPHA_PILE, partPrice, pileCans, type AlphaPart, type PartOffer } from './alphaPile';
import { CELLS, withCells } from './cells';
import { within } from './garage';
import { BELT, PICKUP } from './pickups';

// ---- Bringing it home ----

/** Where the pilot is, whatever they are in. */
function whereNow(run: Run, rules: RunRules): Vec3 | null {
	if (rules.alphaHangar?.flight.inAlpha(run)) return run.craft.position;
	return run.drive ?? run.foot?.position ?? null;
}

/** Whether `p` is in the hangar, not on its roof. */
const indoors = (at: HangarPlace, p: Vec3): boolean =>
	p.y < ALPHA_HANGAR.eaves && within(hangarPlan(at), p.x, p.z, 0);

/** What the pilot carries joins the pile as they come in from outside. */
export function broughtHome(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const { alphaHangar: h, cells } = run;
	const kit = rules.alphaHangar;
	const at = kit && whereNow(run, rules);
	if (!kit || !h || !cells || !at || run.death.mia) return step;
	if (!indoors(kit.at, at)) return run.haul ? step : { ...step, run: { ...run, haul: true } };
	if (!run.haul) return step;
	const { haul: _, ...home } = run;
	void _;
	const stored = cells.belt;
	if (!(stored > 0)) return { ...step, run: home };
	return {
		...step,
		run: {
			...home,
			cells: withCells(cells, { belt: 0, whole: 0 }),
			alphaHangar: { ...h, pile: (h.pile ?? 0) + stored }
		},
		alphaHangar: { at: benchAt(kit.at), ...step.alphaHangar, stored }
	};
}

// ---- At the bench ----

/** The top of the bench, its middle. */
export function benchAt(at: HangarPlace): Vec3 {
	const { center, half } = hangarSolids(at).bench;
	return { x: center.x, y: center.y + half.y, z: center.z };
}

/** Whether there is nothing the pilot is in or on that keeps them from either. */
const free = (run: Run): boolean =>
	!!run.foot?.grounded &&
	!run.drive &&
	!run.tramRide &&
	!run.lift &&
	!run.opening &&
	!run.death.mia;

/** At the bench, facing it: a canister to take, or only what is there to be told. */
export function pileNow(run: Run, rules: RunRules): 'takeCan' | 'pileIs' | null {
	const kit = rules.alphaHangar;
	const { foot: pilot, cells } = run;
	if (!kit || !run.alphaHangar || !cells || !pilot || !free(run) || pilot.position.y > 1)
		return null;
	const { center: c, half } = hangarSolids(kit.at).bench;
	const { x: px, z: pz } = pilot.position;
	const x = clamp(px, c.x - half.x, c.x + half.x);
	const z = clamp(pz, c.z - half.z, c.z + half.z);
	if (Math.hypot(px - x, pz - z) > ALPHA_PILE.reach) return null;
	// Once at it they may look round, as at the jet.
	if (run.hangarHold?.on !== 'takeCan' && !facesPlace(run, rules, { x, z }, 0.5)) return null;
	const takes = pileCans(run.alphaHangar) > 0 && BELT - cells.belt >= PICKUP.room - 1e-6;
	return takes ? 'takeCan' : 'pileIs';
}

/** `run` with a canister off the pile on the pilot's belt, or as much of one as it has room for. */
export function canTaken(run: Run): Run {
	const { cells, alphaHangar: h } = run;
	const ticks = Math.min(CELLS.cell, BELT - cells!.belt);
	return {
		...run,
		cells: withCells(cells!, { belt: cells!.belt + ticks, whole: cells!.whole + ticks }),
		alphaHangar: { ...h!, pile: Math.max(0, h!.pile! - ticks) }
	};
}

// ---- At the jet ----

/** Which part of the jet somebody at `p` stands at: its guns at the nose, its shields beside the cockpit, its missiles by the wings. */
function partAt(at: HangarPlace, p: Vec3): AlphaPart {
	const out = Math.sin(at.yaw) * (p.x - at.x) + Math.cos(at.yaw) * (p.z - at.z);
	const ahead = out - ALPHA_HANGAR.alpha;
	if (ahead > ALPHA_PILE.gunsFrom) return 'guns';
	return ahead > ALPHA_PILE.shieldsFrom ? 'shields' : 'missiles';
}

/** What is to be had at the part of the jet the pilot stands at: it is whole and in its stall, and they could get in. */
export function partNow(run: Run, rules: RunRules): PartOffer | null {
	const kit = rules.alphaHangar;
	const { alphaHangar: h, foot: pilot } = run;
	if (!kit || !h || !pilot || (h.jet && !h.jet.home)) return null;
	// Once at it they may look round.
	if (!kit.flight.boards(run, rules, run.hangarHold?.on !== 'upgrade')) return null;
	const part = partAt(kit.at, pilot.position);
	const price = partPrice(h, part);
	if (!price) return null;
	const short = pileCans(h) < price.cans || (run.scrap?.have ?? 0) < price.scrap;
	return { part, ...price, short };
}
