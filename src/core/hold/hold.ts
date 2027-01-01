/**
 * One shared hold (#1764): every player action done by holding a button gets
 * its time from `HOLDS` and its progress from one record, so a held action
 * cannot lose its ring or get the wrong time again (#1730: the hangar's lift
 * took its own path and lost both).
 *
 * - `HOLDS` is the one table of named holds and how long each takes (ms). The
 *   values are today's, moved here unchanged (no new tuning): `press` is the
 *   threshold where any press becomes a hold (core/input/tapHold `HOLD_MS`,
 *   taste:ui, a guess); `repair` is the toolkit's hold beside the Veritech
 *   (core/depot/repair, #446), a pacing guess not yet seen by David; `lift`
 *   the hangar lift's ride (core/spacy/lift), timed from the press and tied to
 *   `press` (#1842, David: the same hold as Battloid to Fighter).
 * - A `Hold` is the record: which action, and how long it has been held. It
 *   lives in core and is stepped on the fixed tick from the input record's
 *   held level (`exitHeld`), never on frame time.
 * - `holdProgress` is the ring's fill, 0 to 1: the HUD draws the ring from it
 *   and from nothing else.
 *
 * - `beacon` the targeting beacon's plant on a roof (#1868, David: "placing
 *   the beacon should require a short hold"), timed from the press and tied
 *   to `press`, as the lift is. `BEACON.holdMs` is the Destroid's wait after a
 *   strike, not a player's.
 * Enemy and camera timers (ai/brain, foes/bossMoves, camera lookAround) are
 * not player holds and stay out. `hold.test` checks the table is the only
 * place a player hold's time is written.
 */

/** Any press kept down this long is a hold, not a tap (#315). Taste call (taste:ui): a guess. */
const PRESS_MS = 350;

export const HOLDS = {
	/** Any press kept down this long is a hold, not a tap (#315). */
	press: PRESS_MS,
	/** The toolkit's hold beside the Veritech (#446): long enough to be tense, never a wait. A guess. */
	repair: 5000,
	/**
	 * The hangar's lift: the Use held this long **from the press** starts a ride
	 * (#1842): Battloid to Fighter's hold, tied to `press`. Its first `press` ms
	 * are the press becoming a hold, before the input record's `held` is true.
	 */
	lift: PRESS_MS,
	/**
	 * The targeting beacon's plant on a roof (#1868): the Use held this long
	 * **from the press**, Battloid to Fighter's hold, tied to `press` as the lift is.
	 */
	beacon: PRESS_MS,
	/** A mine's plant (#2901), the beacon's: held this long **from the press**. */
	mine: PRESS_MS,
	/** A cell's throw (#2900), the beacon's too. */
	throw: PRESS_MS,
	/**
	 * A pod pulled off a Flower of Life (#3227), **from the press** too: long enough
	 * to think better of it. Scout's pick (taste:pacing), a guess.
	 */
	pull: 2000,
	/**
	 * A canister poured into the Cyclone's tank (#3436), and the next after it
	 * while the Use stays down. A tap gets on, as beside the Veritech (#920).
	 * Scout's pick (taste:pacing), a guess.
	 */
	fill: 500,
	/**
	 * A part salvaged for its scrap (#3438), **from the press**: long enough to think
	 * about the street behind you. Let go, it starts again from nothing (#4332). Scout's pick (taste:pacing), a guess.
	 */
	salvage: 2500,
	/**
	 * The cloth pulled off the Alpha Fighter (#4362), **from the press**: a good tug.
	 * A guess (taste:pacing).
	 */
	uncover: 1200,
	/** Scrap put into it (#4362), **from the press**: a salvage's time. A guess (taste:pacing). */
	mend: 2500,
	/** A canister taken off the pile in its hangar (#4368), **from the press**, and the next after it while the Use stays down. A guess (taste:pacing). */
	take: 700
} as const;

/** A held action's name: one row of `HOLDS`. */
export type HoldAction = keyof typeof HOLDS;

/** One hold in progress: what is being held and for how long so far. */
export interface Hold {
	readonly action: HoldAction;
	/** Ms held so far. An action that keeps its fill when let go (the repair) keeps this. */
	readonly heldMs: number;
}

/** How long `action`'s hold takes, ms. */
export function holdMs(action: HoldAction): number {
	return HOLDS[action];
}

/**
 * One tick of a hold, `dtMs` long: filling while `holding`, else where it was.
 * `done` on the tick it fills, its time back to 0 for the next.
 */
export function stepHold(h: Hold, holding: boolean, dtMs: number): { hold: Hold; done: boolean } {
	if (!holding) return { hold: h, done: false };
	const heldMs = h.heldMs + dtMs;
	if (heldMs >= holdMs(h.action)) return { hold: { ...h, heldMs: 0 }, done: true };
	return { hold: { ...h, heldMs }, done: false };
}

/** How full the hold's ring is, 0 to 1; 0 with no hold. */
export function holdProgress(h: Hold | null | undefined): number {
	return h ? Math.min(1, h.heldMs / holdMs(h.action)) : 0;
}

/**
 * The holds timed from the press (#1842, #1868, #2901, #2900, #3227, #3438): their first `press` ms are
 * the press becoming a hold, before the input record's `held` is true.
 */
const FROM_PRESS: readonly HoldAction[] = [
	'lift',
	'beacon',
	'mine',
	'throw',
	'pull',
	'salvage',
	'uncover',
	'mend',
	'take'
];

/**
 * A hold timed from the press, with the press's share counted (#1842): the
 * input record's `held` is true only once the press is past `HOLDS.press`, so
 * by the first held tick that much of the hold has gone. Counted once.
 */
export function fromPress(h: Hold): Hold {
	return { ...h, heldMs: Math.max(h.heldMs, HOLDS.press) };
}

/**
 * The hold a Use chip's ring draws (#1730, #1842, #1868), given the device's
 * fill of the press toward a hold, 0 to 1 (as Transform's chip, #1480): the
 * share of a hold timed from the press that core cannot see yet, before
 * `held`. Any other hold, or null, as is.
 */
export function pressHold(h: Hold | null, press: number): Hold | null {
	if (!h || !FROM_PRESS.includes(h.action)) return h;
	const tap = Math.min(1, Math.max(0, press)) * HOLDS.press;
	return { ...h, heldMs: Math.max(h.heldMs, tap) };
}
