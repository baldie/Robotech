/**
 * A player nothing came from this tick, held where they are (#3011; multiplayer
 * spec section 10, phase 4b item 4). Their page has stopped, or its records are
 * late: either way it goes on from the last step it made, so their body waits
 * there for it. They are stepped all the same, hands off: the world never waits
 * for them, their shield and their guns go on by the clock, and what hits them
 * hits them.
 *
 * The step is made on rules by which nothing moves them (`heldRules`), so it
 * meets no wall and lands on nothing, and then their body is put back as it was
 * (`heldAt`).
 */
import { cardHolds } from '../biomeCard/card';
import type { Graze } from '../collision/graze';
import { fireOf } from '../drive/fuse';
import { grounded } from '../guardian/mode';
import { windowCutOn } from '../guardian/windowCut';
import { noPresses, type Run, type RunRules } from '../run';

/**
 * Whether `run`'s player can be held: their body is theirs alone to move. Not
 * one something else carries (rails, a tram, a lift, another's car), one with a
 * foe or a car in its hands or a hand through a window, one falling on foot, or
 * one no step moves anyway (missing in action, a cut, the card).
 */
export function holdable(run: Run): boolean {
	const { mode, foot, drive } = run;
	if (run.death.mia || windowCutOn(run.windowCut, run.clock)) return false;
	if (run.card && cardHolds(run.card)) return false;
	if (run.intro && run.intro.phase !== 'flight') return false;
	if (run.arrival && run.arrival.phase !== 'flight') return false;
	if (run.autopilot || run.tramRide || run.lift || run.spacy?.ride) return false;
	if (mode?.grip || mode?.carry || mode?.reach || mode?.threw) return false;
	if (drive) return drive.seat === 'driver' && drive.drivenBy === undefined && !drive.dead;
	return !foot || foot.grounded;
}

const meetsNothing: Graze = (_, after) => ({ state: after, contact: null });

/** `rules` as they are for a held player: nothing of theirs flies, falls, walks or meets a wall. */
export function heldRules(rules: RunRules): RunRules {
	const out: { -readonly [K in keyof RunRules]: RunRules[K] } = {
		...rules,
		fly: (craft) => craft,
		hull: { sealed: meetsNothing, open: meetsNothing }
	};
	delete out.gravity;
	if (rules.guardian)
		out.guardian = {
			...rules.guardian,
			step: (mode, craft) => ({ mode, craft, footfall: false, landed: null })
		};
	return out;
}

/** `run` as a held player's step begins: at rest, and nothing pressed. */
export function atRest(run: Run): Run {
	const { foot, drive } = run;
	return {
		...noPresses(run),
		...(foot ? { foot: { ...foot, vx: 0, vz: 0, vy: 0 } } : {}),
		...(drive ? { drive: { ...drive, vx: 0, vz: 0, vy: 0, gas: 0 } } : {})
	};
}

/**
 * `now`, the held step from `was`, with the player's body as `was` has it, to
 * the last bit: their page has it so too. What was done to them stands, and
 * where it took their body from them (lost, their car wrecked, the floor gone
 * from under them) so does the whole step.
 */
export function heldAt(was: Run, now: Run): Run {
	if (!holdable(now) || !!was.foot !== !!now.foot || !!was.drive !== !!now.drive) return now;
	if (grounded(was.mode) !== grounded(now.mode)) return now;
	const { craft, roll, yaw, boost, mode, fall, foot, drive, presses } = was;
	return {
		...noPresses(now),
		...(presses ? { presses } : {}),
		craft,
		craftBefore: craft,
		roll,
		yaw,
		boost,
		mode,
		fall,
		foot,
		footBefore: foot,
		...('wheels' in was ? { wheels: was.wheels } : {}),
		...('climbOut' in was ? { climbOut: was.climbOut } : {}),
		...(drive && now.drive
			? {
					drive: {
						...drive,
						health: now.drive.health,
						...fireOf(now.drive)
					}
				}
			: {})
	};
}
