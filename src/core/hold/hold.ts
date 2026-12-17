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
 * The targeting beacon has no hold: it is planted by a press (core/run useBeacon), and
 * `BEACON.holdMs` is the Destroid's wait after a strike, not a player's.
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
	lift: PRESS_MS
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
