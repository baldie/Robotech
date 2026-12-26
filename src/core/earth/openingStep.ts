/**
 * The opening (#2913; who stands where and when is ./opening's) in `stepRun`:
 * how a run starts in it, a step of each part, and how it ends. `stepRun` calls
 * these; the order is its own.
 *
 * It ends where the town's play begins: riding, just outside the ruins, with
 * the one that landed behind (#2734, beat 8; ./invidWaves `begun`). The ride
 * there, through the mesa, is #2914's: until it is built this is a straight cut.
 */
import { drop } from '../hand/hand';
import { STEP_MS } from '../loop';
import { heldInCut, pressesOf, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Vec3 } from '../math';
import { emptied } from './cells';
import {
	OPENING,
	openingCell,
	openingStart,
	posesAt,
	touchesDown,
	type Opening,
	type OpeningPhase
} from './opening';
import { SCOUT, scoutAt, type Scout } from './scout';
import { cycloneSpot, townSpawn } from './town';

/** The opening's rules, for a run that starts with it. */
export interface OpeningRules {
	/** Its own code, as the mesa's is: only a run on Earth loads it. */
	readonly code: typeof OPENING_CODE;
}

/** What it did this step (`RunStep.opening`). */
export interface OpeningStep {
	/** The one that lands touched down, here. */
	readonly landed?: Vec3;
}

/** How long each part that holds the player lasts, ms. */
const LASTS: Readonly<Record<Exclude<OpeningPhase, 'yard'>, number>> = {
	land: OPENING.landMs,
	start: OPENING.startMs,
	turn: OPENING.turnMs
};

/** The Invid where the opening has them now; at a `cut` they were there a step ago too. */
function placed(was: readonly Scout[], o: Opening, cut = false): Scout[] {
	return posesAt(o).map((p, k): Scout => {
		const s = was[k]!;
		const position = { x: p.x, y: p.y, z: p.z };
		return {
			...s,
			position,
			heading: p.heading,
			before: cut ? { position, heading: p.heading } : { position: s.position, heading: s.heading },
			speed: p.speed,
			walked: p.walked,
			alert: { ...s.alert, sees: p.sees },
			mind: { ...s.mind, ms: s.mind.ms + STEP_MS }
		};
	});
}

/** Where a foot came down between two steps of theirs, and the lander's touchdown. */
function heard(was: readonly Scout[], now: readonly Scout[], landed: Vec3 | null) {
	const strides = (s: Scout) => Math.floor(s.walked / SCOUT.stride);
	const steps = now.flatMap((s, k) => (strides(s) > strides(was[k]!) ? [s.position] : []));
	return {
		...(steps.length ? { scouts: { steps } } : {}),
		...(landed ? { opening: { landed } } : {})
	};
}

/** `run` as it starts, in the opening: hidden, the Cyclone dry, and a cell for it in the yard. */
function begun(run: Run, rules: RunRules, seed: number): Run {
	const world = rules.scouts?.world;
	const { foot, tank, hand } = run;
	if (!world || !foot || !tank || !hand) return run;
	const opening: Opening = { phase: 'land', ms: 0, walkMs: 0, seed };
	const { x, z, heading } = openingStart();
	const pilot = {
		...foot,
		position: { x, y: foot.position.y, z },
		yaw: heading,
		facing: heading,
		crouch: 1
	};
	const scouts = posesAt(opening).map((p, k) => scoutAt(world, p, p.heading, k + 1));
	return {
		...run,
		opening,
		foot: pilot,
		footBefore: pilot,
		tank: { ...tank, level: 0 },
		hand: drop(hand, { kind: 'cell' }, openingCell(), 0.7, run.clock),
		scouts: placed(scouts, opening, true)
	};
}

/** The part after this one's end: the yard after the landing, the turn after the engine, and then it is over. */
function next(step: RunStep, o: Opening, rules: RunRules): RunStep {
	const { run } = step;
	if (o.phase === 'turn') return inTown(step, rules);
	const opening: Opening =
		o.phase === 'land'
			? // Skipped or watched, the patrol is as far on.
				{ ...o, phase: 'yard', ms: 0, walkMs: OPENING.landMs }
			: { ...o, phase: 'turn', ms: 0 };
	return { ...step, run: { ...run, opening, scouts: placed(run.scouts ?? [], opening, true) } };
}

/**
 * A step while it holds the player, or null while it does not. Any press skips
 * the landing. None skips the engine and the turn: a thumb already on its way
 * to the throttle would lose the one moment the rest is for. The menu's Skip
 * opening (core/net/acts) ends either.
 */
function cutStep(run: Run, input: RunInput, rules: RunRules): RunStep | null {
	const o = run.opening;
	if (!o || o.phase === 'yard') return null;
	const seen = pressesOf(input);
	const still = heldInCut(run, seen.input, rules);
	const ms = o.ms + STEP_MS;
	const walkMs = o.walkMs + STEP_MS;
	const was = run.scouts ?? [];
	const now: Opening = { ...o, ms, walkMs };
	const scouts = placed(was, now);
	const landed = o.phase === 'land' && touchesDown(o.ms, ms) ? scouts[0]!.position : null;
	const step: RunStep = {
		run: { ...still, opening: now, scouts },
		contact: null,
		hit: null,
		...heard(was, scouts, landed)
	};
	const skipped = o.phase === 'land' && o.ms >= OPENING.deafMs && seen.any();
	return skipped || ms >= LASTS[o.phase] ? next(step, now, rules) : step;
}

/** The yard's own part of a step the player has: the patrol walks on, till an engine runs. */
function yardStep(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const o = run.opening;
	if (!o) return step;
	const was = run.scouts ?? [];
	const d = run.drive;
	const runs = !!d && !!rules.drive?.code.engineOn(d);
	const now: Opening = {
		...o,
		walkMs: o.walkMs + STEP_MS,
		...(runs ? { phase: 'start', ms: 0 } : { ms: o.ms + STEP_MS })
	};
	const scouts = placed(was, now);
	return { ...step, run: { ...run, opening: now, scouts }, ...heard(was, scouts, null) };
}

/** `step` with the opening over: in town, whatever they were at in the yard, as a run that starts with the chase. */
function inTown(step: RunStep, rules: RunRules): RunStep {
	const { opening, ...rest } = step.run;
	const kit = rules.drive;
	const bike = kit?.cars.find((c) => c.id === kit.standing?.[0]?.id);
	if (!opening || !kit || !bike || !rules.invid) return step;
	const at = cycloneSpot(townSpawn('?at=chase'));
	const start = rules.cells?.tuning.start ?? 0;
	const run: Run = {
		...rest,
		drive: null,
		cars: [
			...(rest.cars ?? []).filter((c) => c.id !== bike.id),
			kit.code.standing({ ...bike, ...at })
		],
		...(rest.cells ? { cells: emptied(rest.cells) } : {}),
		// No less in it than a run in town starts with.
		...(rest.tank ? { tank: { ...rest.tank, level: Math.max(rest.tank.level, start) } } : {}),
		...(rules.mesa ? { mesa: rules.mesa.code.mesaShut() } : {}),
		scouts: rules.scouts?.start ?? []
	};
	const town = rules.invid.code.begun(run, rules, opening.seed, true);
	const { kills, worth, ms } = opening.carried ?? { kills: 0, worth: 0, ms: 0 };
	return {
		...step,
		// The page draws it as the storm's turn is drawn: they were there a step ago too.
		storm: { x: at.x, z: at.z, yaw: at.heading - (step.run.foot?.yaw ?? 0) },
		run: town.waves
			? // The time in the yard is not the score's: it took as long as they liked.
				{ ...town, waves: { ...town.waves, kills, worth, beforeMs: ms - run.clock } }
			: town
	};
}

/** `run` with its opening over at once; the same run where there is none. */
const skipped = (run: Run, rules: RunRules): Run =>
	run.opening ? inTown({ run, contact: null, hit: null }, rules).run : run;

/** What `RunRules.opening` brings with it. */
export const OPENING_CODE = { begun, cutStep, yardStep, skipped } as const;
