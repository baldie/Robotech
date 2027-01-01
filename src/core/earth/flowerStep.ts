/**
 * The Flowers of Life's part of `stepRun` (#3227; the patches are ./flowers):
 * the hold that pulls a pod off, the plant tearing, and what the Invid feel of
 * that; and a pilot pushing through one (#3371), slowed and told of once.
 * `stepRun` calls these; the order is its own.
 *
 * What the Invid are told is where their own plant was torn, never who did it
 * (Decision 0021): one more pulse (./feel). What they make of it is ./scout's.
 */
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import type { FootIntent } from '../onfoot/pilot';
import {
	applyHit,
	facesPlace,
	handNow,
	heldBy,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import { withCells, type Cells } from './cells';
import type { Pulse } from './feel';
import {
	atFlowers,
	crying,
	grown,
	PATCH,
	podsIn,
	ripeFlowers,
	shelterOf,
	type FlowerTuning,
	type Patch,
	type Shelter
} from './flowers';
import { hallucinationMove, stepHallucination } from './hallucination';
import { mindedBy, NO_PLANTS, type Plants, type Scout } from './scout';

/** The flowers' rules, on Earth alone. */
export interface FlowerRules {
	readonly tuning: FlowerTuning;
	/** Their own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof FLOWER_CODE;
	/** The town's patches, in `Flowers.torn`'s order. */
	readonly at: readonly Patch[];
	/** They hide whoever is in or behind one from Invid attacks (#3586, standard since #3733). Absent with `?flowershelter=off`. */
	readonly shelter?: true;
}

const foot = ({ x, z }: Patch): Vec3 => ({ x, y: 0, z });

/** The ripe patch the pilot can pull at now, on their feet with an empty hand, beside it and facing it. Null for none. */
function patchNow(run: Run, rules: RunRules): number | null {
	const kit = rules.flowers;
	const pilot = run.foot;
	if (!kit || !run.flowers || !run.cells || !pilot?.grounded) return null;
	if (run.drive || run.tramRide || run.lift || run.death.mia || heldBy(run, rules)) return null;
	const { near, level } = kit.tuning;
	const { x, y, z } = pilot.position;
	if (Math.abs(y) > level) return null;
	const k = kit.at.findIndex(
		(p, i) =>
			p.kind !== 'hive' &&
			Math.hypot(p.x - x, p.z - z) <= near &&
			grown(run.flowers, i, run.clock, kit.tuning) >= 1 &&
			facesPlace(run, rules, p, PATCH.ring[1])
	);
	return k < 0 ? null : k;
}

/** What the Use says of it: the hold alone, or a tap for what lies at the pilot's feet as well. */
function pullOffer(run: Run, rules: RunRules): 'pull' | 'pickPull' | null {
	if (patchNow(run, rules) === null) return null;
	// With a Use that never taps, there is no tap to offer.
	return handNow(run, rules) && !rules.useAtOnce ? 'pickPull' : 'pull';
}

/** The pull's hold (core/hold `pull`), while there is one. */
function pullHold(run: Run, rules: RunRules): Hold | null {
	const pull = run.cells?.pull;
	return pull && patchNow(run, rules) === pull.patch
		? { action: 'pull', heldMs: pull.heldMs }
		: null;
}

/** What the Use did toward a pull this step. */
interface Pulling {
	readonly run: Run;
	/** A patch has the Use's hold, so a press waits to see whether it is one. */
	readonly offered: boolean;
	/** The patch whose pod comes away now; null for none. */
	readonly tears: number | null;
	/** It was let go early: a tap, for what else there is. */
	readonly taps: boolean;
}

/**
 * The Use on a pull, one step: a press beside a ripe patch begins one, and once
 * it has been down long enough from that press the pod comes away. Let go,
 * walked or turned away from, it is as if it had never been.
 */
function holdPull(
	run: Run,
	rules: RunRules,
	pressed: boolean,
	held: boolean,
	tapped: boolean
): Pulling {
	const { cells } = run;
	const patch = patchNow(run, rules);
	const offered = patch !== null;
	if (!cells || (!offered && !cells.pull)) return { run, offered, tears: null, taps: false };

	/** How long this press has been on this patch; null when none is. */
	const been = cells.pull && cells.pull.patch === patch ? cells.pull.heldMs : pressed ? 0 : null;
	// The record's `held` comes only once a press is past a tap: until then, no news is still down.
	const down = held || !been;
	let pull: Cells['pull'];
	let tears: number | null = null;
	if (offered && been !== null && !tapped && down) {
		const from: Hold = { action: 'pull', heldMs: been };
		const { hold, done } = held
			? stepHold(fromPress(from), true, STEP_MS)
			: { hold: from, done: false };
		if (done) tears = patch;
		else pull = { patch, heldMs: hold.heldMs };
	}
	const next: { -readonly [K in keyof Cells]: Cells[K] } = { ...cells };
	delete next.pull;
	if (pull) next.pull = pull;
	const taps = offered && been !== null && tapped;
	return { run: { ...run, cells: next }, offered, tears, taps };
}

/**
 * Patch `k` torn: its pod is in the pilot's hands and the plant calls. In the
 * lull between waves (#2906) that ends it, as Ready does.
 */
function tear(step: RunStep, k: number, rules: RunRules): RunStep {
	const { run } = step;
	const patch = rules.flowers?.at[k];
	if (!patch || !run.flowers || !run.cells) return step;
	const flowers = { torn: run.flowers.torn.map((was, i) => (i === k ? run.clock : was)) };
	const next: RunStep = {
		...step,
		run: {
			...run,
			flowers,
			cells: withCells(run.cells, { pod: rules.flowers.tuning.pod, deaf: 'held' })
		},
		flowers: { torn: foot(patch) }
	};
	return rules.invid?.code.called(next, rules) ?? next;
}

/** Those calling now, as the Invid feel them: further than an engine, with nobody riding it, and where they know. */
function tornPulses(run: Run, rules: RunRules): Pulse[] {
	const kit = rules.flowers;
	if (!kit) return [];
	return kit.at
		.filter((_, k) => crying(run.flowers, k, run.clock, kit.tuning))
		.map((p) => ({
			at: foot(p),
			reach: kit.tuning.reach,
			runs: true,
			loose: true,
			rooted: true
		}));
}

/** What Scout `k` of `scouts` knows of the plants (#3228): which are bare, and which another is seeing to. */
function plantsNow(run: Run, rules: RunRules, scouts: readonly Scout[], k: number): Plants {
	const kit = rules.flowers;
	if (!kit || !rules.scouts) return NO_PLANTS;
	const back = (i: number) => grown(run.flowers, i, run.clock, kit.tuning);
	return {
		bare: kit.at.flatMap((_, i) => (back(i) < 1 ? [i] : [])),
		minded: mindedBy(scouts, k, rules.scouts.world.places)
	};
}

/** Whether the pilot, on foot or riding, is among the vines of any patch, or within `by` m of them: not over the top of them. */
function amongVines(run: Run, kit: FlowerRules, by = 0): boolean {
	const at = run.drive ?? run.foot?.position;
	return !!at && at.y < PATCH.tall[1] && atFlowers(kit.at, at.x, at.z, by);
}

/** `it` a step of the vines' drag on: whatever speed it has over `most` (m/s) dies away, the way it goes kept. */
function dragged<T extends { readonly vx: number; readonly vz: number }>(
	it: T,
	most: number,
	drag: number
): T {
	const v = Math.hypot(it.vx, it.vz);
	if (v <= most) return it;
	const k = (most + (v - most) * Math.exp((-drag * STEP_MS) / 1000)) / v;
	return { ...it, vx: it.vx * k, vz: it.vz * k };
}

/**
 * The pilot pushing through a patch (#3371) or slowed by the Flowers of Life
 * hallucination spell / recovery (#3713), as the step begins: their stick worth
 * less on their feet, what they came in with dragged down, and the steering all
 * theirs. Null when clear and unaffected: the step runs as ever.
 */
function wade(
	run: Run,
	intent: FootIntent | null,
	rules: RunRules
): { readonly run: Run; readonly intent: FootIntent | null } | null {
	const kit = rules.flowers;
	if (!kit) return null;
	const inVines = amongVines(run, kit);
	const hal = hallucinationMove(run.hallucination, kit.tuning);
	if (!inVines && !hal) return null;
	const { wade: baseShare, wadeFoot, wadeWheels, drag: baseDrag } = kit.tuning;
	const { drive, foot } = run;
	// Another's to drive (#2490): it is slowed in their step.
	if (drive?.drivenBy !== undefined) return null;
	const footCap =
		inVines && hal ? Math.min(wadeFoot, hal.maxFootSpeed) : hal ? hal.maxFootSpeed : wadeFoot;
	const wheelCap =
		inVines && hal ? Math.min(wadeWheels, hal.maxWheelSpeed) : hal ? hal.maxWheelSpeed : wadeWheels;
	const drag = inVines && hal ? Math.max(baseDrag, hal.drag) : hal ? hal.drag : baseDrag;
	const slowed = drive
		? { ...run, drive: dragged(drive, wheelCap, drag) }
		: { ...run, foot: foot && dragged(foot, footCap, drag) };
	// On its wheels the stick is the brake and the bars: those it keeps.
	if (!intent || (drive && !rules.drive?.code.standsArmoured(drive)))
		return { run: slowed, intent };
	const share = (inVines ? baseShare : 1) * (hal ? hal.strideShare : 1);
	const forward = clamp(intent.forward, -1, 1);
	const right = clamp(intent.right, -1, 1);
	// A diagonal is no faster than straight on, before the share is taken.
	const by = share / Math.max(1, Math.hypot(forward, right));
	return { run: slowed, intent: { ...intent, forward: forward * by, right: right * by } };
}

/**
 * Steps the Flowers of Life hallucination spell (#3713) once the pilot has moved:
 * grace onset, 172 s escalation to lethal peak, or depth-scaled recovery on escape.
 */
function hallucinate(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.flowers;
	if (!kit || run.death.mia || run.opening) return step;
	const at = run.drive ?? run.foot?.position ?? null;
	const next = stepHallucination(run.hallucination, kit.at, run.flowers, run.clock, at, kit.tuning);
	if (next.state === run.hallucination && !next.event && !next.kills) return step;
	let updated: Run;
	if (next.state) {
		updated = { ...run, hallucination: next.state };
	} else {
		const out: { -readonly [K in keyof Run]: Run[K] } = { ...run };
		delete out.hallucination;
		updated = out;
	}
	if (next.kills) {
		const killed = applyHit(
			updated,
			{ victim: { kind: 'pilot' }, damage: 1, through: true },
			rules
		).run;
		const miaNow = !!killed.death.mia && !run.death.mia;
		return {
			...step,
			run: killed,
			...(next.event ? { hallucination: next.event } : {}),
			...(miaNow ? { death: { hull: !!step.death?.hull, mia: true } } : {}),
			// Lost on their feet (#3461, #3945): nothing blew up.
			...(miaNow && killed.noMachine && !run.drive ? { pilotDown: { blast: false } } : {})
		};
	}
	return {
		...step,
		run: updated,
		...(next.event ? { hallucination: next.event } : {})
	};
}

/**
 * The foliage touched, once the step has moved the pilot (#3371): told as they
 * come in among it, and not again until they have been clear of it.
 */
function brushes(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.flowers;
	if (!kit) return step;
	const was = !!run.brushing;
	if (amongVines(run, kit, was ? kit.tuning.clear : 0) === was) return step;
	if (was) {
		const out: { -readonly [K in keyof Run]: Run[K] } = { ...run };
		delete out.brushing;
		return { ...step, run: out };
	}
	const { x, y, z } = run.drive ?? run.foot!.position;
	return { ...step, run: { ...run, brushing: true }, brushed: { x, y, z } };
}

/** What the plants hide from the Invid this step (#3586, #3733): undefined with `?flowershelter=off`, or every one bare. */
const shelterNow = (run: Run, { flowers: kit }: RunRules): Shelter | undefined =>
	kit?.shelter && shelterOf(kit.at, run.flowers, run.clock, kit.tuning, !run.hive?.alarm);

/** What `RunRules.flowers` brings with it, for `stepRun` and the page. */
export const FLOWER_CODE = {
	ripeFlowers,
	podsIn,
	pullOffer,
	pullHold,
	holdPull,
	tear,
	tornPulses,
	plantsNow,
	shelterNow,
	wade,
	brushes,
	hallucinate
} as const;
