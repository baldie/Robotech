/**
 * Whether the learned Regult twitches (#790): a pod let loose in city `seed`
 * with the player near enough for its mind to drive, measured by how often
 * the way it is drawn facing (its pod's heading, core/mind/learned) reverses
 * its turn. Shared by dither.test.ts (a seed or two, a short run) and
 * dither.sweep.test.ts (more seeds, longer).
 *
 * David (#790): "the battle pod is often stuck in the same spot twitching by
 * turning left and then turning right, very fast in sequence." Found: the
 * mind's motors sit at their limits and flip sign decision to decision, and
 * the body swung its pod and legs on each flip, about ten reversals a second.
 */
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { ALERT } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { lookRotation } from '../mission/sequencer';
import { createLearned } from './learned';
import type { Net } from './net';
import { REGULT } from './regult';

/**
 * A reversal is turning back at least this far (rad) from the furthest it
 * turned the other way: a swing you can see, not a tremor under a degree.
 */
export const SWING = 2 * (Math.PI / 180);

/** Most a pod reverses its turn in any one second, and on average a second (#790). */
export const WORST_SECOND = 4;
export const PER_SECOND = 1;

/** Who it hunts: the pilot on foot circling it, or the Veritech flying rings round it. */
export type DitherQuarry = 'pilot' | 'veritech';

export interface Dither {
	/** Turn reversals a second, over the run, and the most in any one second. */
	readonly perSecond: number;
	readonly worstSecond: number;
	/** The step that worst second ended on, to trace it. */
	readonly worstAt: number;
	/** The share of its steps the learned mind drove (#697): the run must exercise it. */
	readonly mindShare: number;
	/** The longest its mind (with no mind, the rules) kept it within `STUCK` metres of one spot, ms. */
	readonly stuckMs: number;
}

/** Stuck: within this many metres of one spot. */
export const STUCK = 3;

function quarryAt(kind: DitherQuarry, at: { x: number; z: number }, t: number): Quarry {
	if (kind === 'pilot')
		return {
			position: { x: at.x + 120 * Math.cos(t * 0.05), y: 0, z: at.z + 120 * Math.sin(t * 0.05) },
			afoot: true,
			forward: null
		};
	return {
		position: { x: at.x + 300 * Math.cos(t * 0.2), y: 60, z: at.z + 300 * Math.sin(t * 0.2) },
		afoot: false,
		forward: { x: 0, y: 0, z: 1 }
	};
}

/**
 * Lets a Regult hunt `kind` in city `seed` for `seconds`, and counts how it
 * twitches: driven by `net` (the learned mind, `?regultai=off`) or, null, by
 * the rules roam the Glaug runs (#898, standard).
 */
export function dither(seed: number, kind: DitherQuarry, seconds: number, net: Net | null): Dither {
	const layout = macrossCity(seed);
	const world = roamWorld(layout, cityWorld(layout));
	const rules = {
		...roamRules(world, undefined, null, ALERT),
		learned: net ? createLearned(net, layout, () => []) : null,
		// The learned mind (`?regultai=off`) predates foes and glass (#1391): its runs keep the
		// grunt's havoc, which holds it about the pilot's circle long enough for the mind to engage.
		...(net ? { foeGlass: false } : {})
	};
	const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
	let lead: Lead = startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth('grunt'),
			role: 'tactical',
			walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
		},
		rules
	);
	const steps = Math.round((seconds * 1000) / STEP_MS);
	const perSecond = Math.round(1000 / STEP_MS);
	let heading = 0;
	// Where it has turned since its last reversal, unwrapped, and its furthest that way.
	let unwrapped = 0;
	let extreme = 0;
	let turning = 0;
	let reversals = 0;
	let minded = 0;
	let worst = 0;
	let worstAt = 0;
	let anchor = lead.position;
	let still = 0;
	let stuckMs = 0;
	const window: number[] = [];
	let inWindow = 0;
	for (let k = 0; k < steps; k++) {
		lead = stepRoam(lead, rules, quarryAt(kind, at, (k * STEP_MS) / 1000), STEP_MS).lead;
		const minding = lead.roam?.mind !== undefined && !lead.roam.mind.ruled;
		if (minding) minded++;
		const p = lead.position;
		// Stuck counts whoever drives it: the mind, or with no mind the rules (#898).
		if ((net && !minding) || Math.hypot(p.x - anchor.x, p.z - anchor.z) > STUCK) {
			anchor = p;
			still = 0;
		} else stuckMs = Math.max(stuckMs, (still += STEP_MS));
		const f = rotateVector(lead.orientation, { x: 0, y: 0, z: 1 });
		const h = Math.atan2(f.x, f.z);
		const d = Math.atan2(Math.sin(h - heading), Math.cos(h - heading));
		heading = h;
		if (k === 0) continue;
		unwrapped += d;
		let reversed = 0;
		if (turning === 0) {
			if (Math.abs(unwrapped - extreme) >= SWING) {
				turning = Math.sign(unwrapped - extreme);
				extreme = unwrapped;
			}
		} else if ((unwrapped - extreme) * turning > 0) extreme = unwrapped;
		else if ((extreme - unwrapped) * turning >= SWING) {
			reversed = 1;
			turning = -turning;
			extreme = unwrapped;
		}
		reversals += reversed;
		window.push(reversed);
		inWindow += reversed;
		if (window.length > perSecond) inWindow -= window.shift()!;
		if (inWindow > worst) {
			worst = inWindow;
			worstAt = k;
		}
	}
	return {
		perSecond: reversals / seconds,
		worstSecond: worst,
		worstAt,
		mindShare: minded / steps,
		stuckMs
	};
}
