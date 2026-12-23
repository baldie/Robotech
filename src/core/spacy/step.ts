/**
 * The hangar's lift's part of `stepRun` (#1811, moved out of core/run as it
 * stood): parked in the hall (#1490), held on its deck, what the Use does by
 * it, and its tick each step (#1258). `stepRun` calls `spacyStep` where it
 * always has; the order list stays in core/run.
 */
import { STEP_MS } from '../loop';
import type { FlightState } from '../flight/model';
import { grounded } from '../guardian/mode';
import { inSpacyHangar, type SpacyHangar } from '../city/spacyHangar';
import { allFoes } from '../body/foes';
import { tellOf } from '../guide/lead';
import { engaged } from '../waves/waves';
import { playerModeOf } from '../playerMode';
import { untouched } from '../spare/spare';
import { TAKEOFF } from '../spare/takeoff';
import {
	createLift,
	deckTop,
	liftHangar,
	liftHold,
	parkedBelow,
	stepLifts,
	type SpacyLift
} from './lift';
import type { Vec3 } from '../math';
import { nearDoor, PASSAGE_DOOR, stepPassage } from './passage';
import { type Run, type RunInput, type RunRules, type RunStep, standHeight } from '../run';

/**
 * Parked on the hangar's lift in the hall (#1490): the machine, its pilot in
 * it, takes no stick, turn or transform until the deck rides it back up.
 */
export function spacyParked(run: Run, rules: RunRules): boolean {
	const h = rules.spacy && liftHangar(rules.spacy.hangars, run.spacy);
	return !!h && playerModeOf(run) !== 'foot' && parkedBelow(h, run.spacy, run.craft.position);
}

/** Riding the hangar's lift (#1258): held on its deck, where it stood on plan, still. */
export function onSpacyLift(run: Run, rules: RunRules): FlightState | null {
	const h = rules.spacy && liftHangar(rules.spacy.hangars, run.spacy);
	const y = h ? liftHold(h, run.spacy) : null;
	if (y === null) return null;
	return { ...run.craft, position: { ...run.craft.position, y }, speed: 0 };
}

/**
 * What the Use does by the hangar's lift (#1258): 'tap' green on its deck at
 * the street (a tap gets out, the hold rides); 'none' riding it (nobody gets
 * out); 'hall' down in the hall (#1490: a tap gets out, the hold rides up);
 * null anywhere else, as ever.
 */
export function spacyUse(run: Run, rules: RunRules): 'tap' | 'hall' | 'none' | null {
	const lift = run.spacy;
	const h = rules.spacy && liftHangar(rules.spacy.hangars, lift);
	if (!h || !lift || playerModeOf(run) === 'foot') return null;
	if (lift.ride) return 'none';
	if (inSpacyHangar(h, run.craft.position)) return 'hall';
	return lift.light === 'green' && lift.deck === 0 ? 'tap' : null;
}

/**
 * One tick of the player's lift among every depot's hangar (#1258, #1771,
 * core/spacy/lift) on the step's machine: where it stands, its form, the Use
 * held, the live Zentradi. Then its passage's door (#1773, core/spacy/passage)
 * on where the pilot on foot now stands.
 */
export function spacyStep(step: RunStep, input: RunInput, rules: RunRules): RunStep {
	const s = rules.spacy!;
	const run = step.run;
	const lift = spareDeck(run, run.spacy ?? createLift(), s.hangars);
	const mode = playerModeOf(run);
	const inside = mode !== 'foot' && !run.death.mia;
	const form = !!run.mode && (run.wheels ? true : mode === 'guardian' && grounded(run.mode));
	const next = stepLifts(
		s.hangars,
		lift,
		{
			craft: inside ? run.craft.position : null,
			soles: run.craft.position.y - standHeight(run, rules, true),
			speed: run.craft.speed,
			form,
			held: inside && (input.exitHeld?.() ?? false),
			foes: allFoes(run)
				.filter(engaged)
				.map((f) => f.position),
			// Red when spotted (#1774): any foe that has this player spotted, at any range.
			spotted: allFoes(run).some((f) => engaged(f) && tellOf(f)?.alert?.state === 'spotted')
		},
		STEP_MS,
		s.tuning
	);
	// The passage's door (#1773): its own pilot on foot opens it; past it they are in the instance.
	const pilot = mode === 'foot' && run.foot && !run.death.mia ? run.foot.position : null;
	const passed = stepPassage(
		s.hangars,
		next,
		pilot,
		STEP_MS,
		undefined,
		untouched(run.hangar) ? (run.hangar?.deck ?? null) : null
	);
	const ride = rideStart(lift, passed, s.hangars);
	return { ...step, run: { ...run, spacy: passed }, ...(ride ? { spacyRide: ride } : {}) };
}

/**
 * The deck left a stop this tick (#2419): down from the street, or up from the
 * hall once the door overhead is open. David's lift sound starts here and runs
 * with the travel (core/spacy/lift LIFT.rideMs is its length).
 */
export function rideStart(
	before: SpacyLift,
	after: SpacyLift,
	hangars: readonly SpacyHangar[]
): { readonly dir: 'down' | 'up'; readonly at: Vec3 } | null {
	if (!after.ride || before.hangar !== after.hangar) return null;
	const left =
		after.ride === 'down' ? before.deck <= 0 && after.deck > 0 : before.deck >= 1 && after.deck < 1;
	const h = hangars[after.hangar];
	if (!left || !h) return null;
	return { dir: after.ride, at: { x: h.at.x, y: deckTop(h, after.deck), z: h.at.z } };
}

/**
 * The spare waiting in a hangar (#1774, core/run spareInHangar): until it is
 * first boarded, the player's lift is that hangar's, its deck down and its
 * street door shut. The record is one hangar at a time (#1771), so while the
 * pilot is in another hangar's instance it waits for them to come out; in
 * the same hangar's, its deck comes down the shaft carrying the spare.
 */
function spareDeck(run: Run, lift: SpacyLift, hangars: readonly SpacyHangar[]): SpacyLift {
	const at = run.hangar?.deck;
	if (at === undefined || !untouched(run.hangar) || lift.ride) return lift;
	if (lift.hangar === at && lift.deck >= 1) return lift;
	if (lift.hangar === at && lift.inside)
		return { ...lift, ride: 'down', door: 1, rider: TAKEOFF.rideHeight, heldMs: 0, latched: false };
	if (lift.inside) return lift;
	// The pilot on foot at another depot's door (#2159): the record stays with them until they leave it.
	const h = hangars[lift.hangar];
	if (h && lift.hangar !== at && playerModeOf(run) === 'foot' && run.foot && !run.death.mia)
		if (nearDoor(h, run.foot.position, PASSAGE_DOOR)) return lift;
	return { ...lift, hangar: at, deck: 1, door: 0, heldMs: 0, latched: false, passage: 0 };
}
