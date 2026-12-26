/**
 * The Flowers of Life's part of `stepRun` (#3227; the patches are ./flowers):
 * the hold that pulls a pod, the plant tearing, and what the Invid feel of it.
 * `stepRun` calls these; the order is its own.
 *
 * What they feel is where their own plant was torn, never who tore it
 * (Decision 0021): one more pulse (./feel), and what they do about it is ./scout's.
 */
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { facesPlace, handNow, heldBy, type Run, type RunRules, type RunStep } from '../run';
import type { Cells } from './cells';
import type { Pulse } from './feel';
import { crying, grown, PATCH, ripeFlowers, type FlowerTuning, type Patch } from './flowers';

/** The flowers' rules, on Earth alone. */
export interface FlowerRules {
	readonly tuning: FlowerTuning;
	/** Their own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof FLOWER_CODE;
	readonly at: readonly Patch[];
}

/** The ripe patch the pilot could pull at now: hands empty, on their feet, beside it and facing it. Null for none. */
function patchNow(run: Run, rules: RunRules): number | null {
	const kit = rules.flowers;
	const pilot = run.foot;
	if (!kit || !run.flowers || !run.cells || !pilot?.grounded) return null;
	if (run.drive || run.tramRide || run.lift || run.death.mia || heldBy(run, rules)) return null;
	const { near, level } = kit.tuning;
	const { x, y, z } = pilot.position;
	const k = kit.at.findIndex(
		(p, i) =>
			Math.hypot(p.x - x, p.z - z) <= near &&
			Math.abs(y) <= level &&
			grown(run.flowers, i, run.clock, kit.tuning) >= 1 &&
			facesPlace(run, rules, { x: p.x, z: p.z }, PATCH.ring[1])
	);
	return k < 0 ? null : k;
}

/** What the Use says of it: the hold alone, or a tap for what lies at the pilot's feet as well. */
function pullOffer(run: Run, rules: RunRules): 'pull' | 'pickPull' | null {
	if (patchNow(run, rules) === null) return null;
	return handNow(run, rules) && !rules.useAtOnce ? 'pickPull' : 'pull';
}

/** The pull's hold (core/hold `pull`), while there is one. */
const pullHold = (run: Run, rules: RunRules): Hold | null =>
	run.cells?.pull && patchNow(run, rules) === run.cells.pull.patch
		? { action: 'pull', heldMs: run.cells.pull.heldMs }
		: null;

/**
 * The Use's press toward a pull, one step: begun by a press beside a ripe
 * patch, and done once it has been held long enough from that press. Let go,
 * or walked away from, it is as if it had never been.
 */
function holdPull(
	run: Run,
	rules: RunRules,
	pressed: boolean,
	held: boolean,
	tapped: boolean
): {
	run: Run;
	/** The Use is the pull's to hold, so a press waits to see which it is. */ offered: boolean;
	/** The patch that tears now. */ tears: number | null;
	/** It was let go early: a tap, for what else there is. */ taps: boolean;
} {
	const was = run.cells;
	const patch = patchNow(run, rules);
	const offered = patch !== null;
	if (!was || (!was.pull && !offered)) return { run, offered, tears: null, taps: false };
	const at = was.pull?.patch === patch ? was.pull : undefined;
	const taps = offered && tapped && (pressed || !!at);
	// Held already and now not: let go.
	const goes = offered && !tapped && (pressed || (!!at && (held || !at.heldMs)));
	let pull: Cells['pull'];
	let tears: number | null = null;
	if (goes) {
		const from: Hold = { action: 'pull', heldMs: at?.heldMs ?? 0 };
		const { hold, done } = held
			? stepHold(fromPress(from), true, STEP_MS)
			: { hold: from, done: false };
		if (done) tears = patch;
		else pull = { patch, heldMs: hold.heldMs };
	}
	const cells: { -readonly [K in keyof Cells]: Cells[K] } = { ...was };
	if (pull) cells.pull = pull;
	else delete cells.pull;
	return { run: { ...run, cells }, offered, tears, taps };
}

const footOf = (p: Patch): Vec3 => ({ x: p.x, y: 0, z: p.z });

/**
 * Patch `k` torn: the pod is in the pilot's hands, and the plant calls. In the
 * lull between waves (#2906) that ends it, as Ready does.
 */
function tear(step: RunStep, k: number, rules: RunRules): RunStep {
	const kit = rules.flowers;
	const { run } = step;
	if (!kit || !run.flowers || !run.cells) return step;
	const torn = run.flowers.torn.map((t, i) => (i === k ? run.clock : t));
	const next: RunStep = {
		...step,
		run: { ...run, flowers: { torn }, cells: { ...run.cells, held: true, pod: true } },
		flowers: { torn: footOf(kit.at[k]!) }
	};
	return rules.invid?.code.called(next, rules) ?? next;
}

/** Those crying now, as the Invid feel them: louder than an engine, nobody riding it, and rooted where they know. */
const tornPulses = (run: Run, rules: RunRules): Pulse[] =>
	(rules.flowers?.at ?? []).flatMap((p, k) =>
		crying(run.flowers, k, run.clock, rules.flowers!.tuning)
			? [
					{
						at: footOf(p),
						reach: rules.flowers!.tuning.reach,
						runs: true,
						loose: true,
						rooted: true
					}
				]
			: []
	);

/** What `RunRules.flowers` brings with it, for `stepRun` and the page. */
export const FLOWER_CODE = {
	ripeFlowers,
	pullOffer,
	pullHold,
	holdPull,
	tear,
	tornPulses
} as const;
