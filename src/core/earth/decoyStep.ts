/**
 * The decoy's part of `stepRun` (#2900; the rules are ./decoy): the hold that
 * throws the cell in hand, its flight, and what the Invid feel of it. `stepRun`
 * calls these; the order is its own.
 */
import {
	besideBike,
	handNow,
	heldBy,
	lyingWorld,
	repairNow,
	windowed,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import { HAND, settled } from '../hand/hand';
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { STEP_MS } from '../loop';
import { CELLS, withCells, type Cells } from './cells';
import { calling, flyCell, throwSpeed, type DecoyTuning, type ThrownCell } from './decoy';
import { FEEL, type Pulse } from './feel';
import { grown } from './flowers';
import { scoutBodiesNear } from './scout';

/** The decoy's rules, on Earth alone. */
export interface DecoyRules {
	readonly tuning: DecoyTuning;
	/** Its own code, as the garages' is: only a run on Earth loads it. */
	readonly code: typeof DECOY_CODE;
}

/** As many spent ones are left lying, the latest. */
const LEFT = 6;

/**
 * Whether the hold throws now: a pod in hand, or a full canister on the belt
 * and the hand free (#3436); on their feet, and clear of whatever else takes a
 * hold. A throw is the last thing one does: not near the Cyclone, where a hold
 * is the tank's (`fillNow`) or came a step too early, nor a ripe flower. With a Use that never taps (`useAtOnce`) nothing tells a hold from a press: no throw.
 */
function throwNow(run: Run, rules: RunRules): boolean {
	const kit = rules.decoy;
	const pilot = run.foot;
	const { cells } = run;
	if (!kit || !cells || !pilot?.grounded || rules.useAtOnce) return false;
	if (!cells.pod && (cells.belt < CELLS.cell - 1e-6 || heldBy(run, rules))) return false;
	if (run.drive || run.tramRide || run.lift || run.death.mia) return false;
	// The opening (#2913) has one, and it is for the Cyclone.
	if (run.opening) return false;
	if (repairNow(run, rules) || (!cells.pod && byFlower(run, rules))) return false;
	return !besideBike(run, rules, kit.tuning.bike);
}

/** Whether a ripe Flower of Life is near enough that a hold is likely meant for it, faced or not. */
function byFlower(run: Run, rules: RunRules): boolean {
	const kit = rules.flowers;
	const p = run.foot?.position;
	if (!kit || !p) return false;
	const near = kit.tuning.near + (rules.decoy?.tuning.flower ?? 0);
	return kit.at.some(
		(f, k) =>
			f.kind !== 'hive' &&
			Math.hypot(f.x - p.x, f.z - p.z) <= near &&
			grown(run.flowers, k, run.clock, kit.tuning) >= 1
	);
}

/** What the Use says of it: the hold alone, or a tap for what lies at the pilot's feet as well. */
function throwOffer(run: Run, rules: RunRules): 'throw' | 'pickThrow' | null {
	if (!throwNow(run, rules)) return null;
	return handNow(run, rules) ? 'pickThrow' : 'throw';
}

/** The throw's hold (core/hold `throw`), while the press it runs from is down. */
const throwHold = (run: Run, rules: RunRules): Hold | null =>
	run.cells?.pressed && throwNow(run, rules) ? { action: 'throw', heldMs: 0 } : null;

/** The Use's press toward a throw, one step: armed by a press while there is one to throw, done by the hold from it. */
function holdThrow(
	run: Run,
	rules: RunRules,
	pressed: boolean,
	held: boolean,
	tapped: boolean
): {
	run: Run;
	/** The Use is the throw's to hold, so a press waits to see which it is. */ offered: boolean;
	throws: boolean;
	/** It was let go early: a tap, for what else there is. */ taps: boolean;
} {
	const was = run.cells;
	const offered = throwNow(run, rules);
	if (!was) return { run, offered, throws: false, taps: false };
	const holding = offered && !tapped && (pressed || !!was.pressed);
	const throws = holding && stepHold(fromPress({ action: 'throw', heldMs: 0 }), held, STEP_MS).done;
	// A chip's tap is pressed and let go in the one step.
	const taps = offered && tapped && (pressed || !!was.pressed);
	const keep = holding && !throws;
	if (keep === !!was.pressed) return { run, offered, throws, taps };
	const cells: { -readonly [K in keyof Cells]: Cells[K] } = { ...was, pressed: true };
	if (!keep) delete cells.pressed;
	return { run: { ...run, cells }, offered, throws, taps };
}

/** The pod in hand, or a canister off the belt, thrown where the pilot looks, from their shoulder: their own middle, always clear of a wall. */
function throwCell(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.decoy;
	const { cells, foot: pilot } = run;
	if (!kit || !rules.foot || !pilot || !cells) return step;
	const { head } = rules.foot.code.lookFrom(pilot, rules.foot.tuning);
	const at = { ...head, y: head.y - 0.15 };
	const thrown = cells.thrown ?? [];
	const cell: ThrownCell = {
		id: (thrown.at(-1)?.id ?? -1) + 1,
		at,
		before: at,
		yaw: pilot.yaw,
		v: throwSpeed(pilot.yaw, pilot.pitch, kit.tuning),
		thrownAt: run.clock,
		// Part poured, it calls for as much less.
		...(cells.pod && rules.flowers
			? { pod: (rules.flowers.tuning.thrown * cells.pod) / rules.flowers.tuning.pod }
			: {})
	};
	const less = cells.pod
		? { pod: undefined }
		: { belt: Math.max(0, cells.belt - CELLS.cell), whole: Math.max(0, cells.whole - CELLS.cell) };
	return {
		...step,
		run: {
			...run,
			cells: withCells(cells, { ...less, deaf: 'held', thrown: [...thrown, cell].slice(-LEFT) })
		},
		cells: { ...step.cells, thrown: true }
	};
}

/** Every one thrown, a step on: in the air, or resting on what is under it now, as a dropped thing does (#1681). */
function cellsFly(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.decoy;
	const was = run.cells?.thrown;
	if (!kit || !was?.length) return step;
	const world = lyingWorld(run, rules);
	const still = lyingWorld(run, rules, false);
	const open = windowed(world, run, rules);
	const thrown = was.flatMap((c): ThrownCell[] => {
		if (!c.v) {
			const at = settled(c.at, world, HAND, still);
			return [at === c.at && c.before === c.at ? c : { ...c, before: at, at }];
		}
		const bodies = scoutBodiesNear(run.scouts, c.at.x, c.at.z, 1);
		const next = flyCell(c, open, bodies, run.clock, STEP_MS, kit.tuning);
		return next ? [next] : [];
	});
	if (thrown.length === was.length && thrown.every((c, k) => c === was[k])) return step;
	const cracked = thrown.filter((c) => c.crackedAt === run.clock).map((c) => c.at);
	return {
		...step,
		run: { ...run, cells: { ...run.cells!, thrown } },
		...(cracked.length ? { cells: { ...step.cells, cracked } } : {})
	};
}

/** Those calling now, as the Invid feel them: an engine's own reach, and nobody riding it. */
const loosePulses = (run: Run, rules: RunRules): Pulse[] =>
	(run.cells?.thrown ?? [])
		.filter((c) => calling(c, run.clock, rules.decoy?.tuning))
		.map((c) => ({ at: c.at, reach: FEEL.engine, runs: true, loose: true }));

export const DECOY_CODE = {
	throwOffer,
	throwHold,
	holdThrow,
	throwCell,
	cellsFly,
	loosePulses
} as const;
