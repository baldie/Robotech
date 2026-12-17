/**
 * The U.N. Spacy hangar's lift (#1258, core/city/spacyHangar): its door, its
 * four lights and its deck, stepped on the run's fixed tick.
 *
 * - The door, the roundel painted on it, slides open while the player's
 *   machine is near it on the street, and stays open while the deck is
 *   anywhere but up.
 * - The lights: red while a Zentradi is near (`alarm` metres of the lift), and
 *   the lift will not start; green while the machine stands still on the deck
 *   in Guardian (or a Fighter on its wheels, #674), the door open; yellow
 *   otherwise.
 * - Green, the Use button held for the transform's hold from the press
 *   (#1842, `holdMs` = `HOLDS.press`, core/hold) starts the deck down to the
 *   hall, or up from it. The input record's `held` turns true only once the
 *   press is past a tap (core/input/tapHold `HOLD_MS`, the same `HOLDS.press`),
 *   so the lift counts only what is left after that (`pastTap`): none today,
 *   the ride starting on the first held tick, 350 ms from the press, the
 *   moment Battloid to Fighter fires. The ring round the Use chip fills over
 *   the whole hold (`liftFill`): the press's own share from the device, as
 *   Transform's chip fills (#1480), then core's. Letting go early cancels it. A tap
 *   gets out, as ever: only at the top (core/run). The ride runs to its stop
 *   once started, the machine held on the deck (`liftHold`); a new ride needs
 *   the button let go first.
 *
 * - Down in the hall and stopped (#1490), the machine on the deck is parked:
 *   it does not walk, roll, turn or transform until the deck takes it back up
 *   (`parkedBelow`, core/run). A tap gets out there too; the hold rides up.
 *
 * Engine-free and pure: the sim clock only. Every number is a pacing guess
 * (Taste.md), not yet seen by David.
 */
import type { Vec3 } from '../math';
import { inSpacyHangar, type SpacyHangar } from '../city/spacyHangar';
import { HOLDS } from '../hold/hold';
import { HOLD_MS } from '../input/tapHold';

export const LIFT = {
	/** The door slides open or shut over this, ms. */
	doorMs: 1400,
	/**
	 * The Use held this long from the press starts a ride, ms: Battloid to
	 * Fighter's hold (#1842), tied to `HOLDS.press`. The first `HOLD_MS` of it
	 * is the press becoming a hold, before `held` is true (`pastTap`).
	 */
	holdMs: HOLDS.press,
	/** The deck's ride from the street to the hall's floor, ms. */
	rideMs: 7000,
	/** The door opens for a machine this close to the lift's middle on plan, m, on the street. */
	near: 45,
	/** A Zentradi this close to the lift's middle, m, turns the lights red. */
	alarm: 260,
	/** Standing still: slower than this, m/s. */
	still: 0.6,
	/** On the deck: within this of its edge inward, and its soles this close to the deck's top, m. */
	inset: 0.5,
	soles: 2
} as const;

export type LiftTuning = typeof LIFT;

export type LiftLight = 'yellow' | 'green' | 'red';

export interface SpacyLift {
	/** The door: 0 shut, 1 open. */
	readonly door: number;
	/** The deck: 0 up at the street, 1 down on the hall's floor. */
	readonly deck: number;
	/** The deck moving, or null at a stop. */
	readonly ride: 'down' | 'up' | null;
	readonly light: LiftLight;
	/** The machine's height over the deck when the ride started: held there to its stop. */
	readonly rider: number;
	/** The Use was held when the last ride started: no new ride until it is let go. */
	readonly latched: boolean;
	/** How long the Use has been held toward a ride, ms (#1730): 0 let go, or with the lift not ready. */
	readonly heldMs: number;
}

export function createLift(): SpacyLift {
	return { door: 0, deck: 0, ride: null, light: 'yellow', rider: 0, latched: false, heldMs: 0 };
}

const ease = (k: number) => k * k * (3 - 2 * k);

/** The deck's top at `deck` (0 up, 1 down). */
export function deckTop(h: SpacyHangar, deck: number): number {
	return h.ground + (h.floor - h.ground) * ease(Math.min(1, Math.max(0, deck)));
}

/** What the lift sees of the player this tick. */
export interface LiftSees {
	/** The machine's pivot, or null with nobody in it (the pilot on foot). */
	readonly craft: Vec3 | null;
	/** Its soles: the pivot less its stand height. */
	readonly soles: number;
	readonly speed: number;
	/** Standing in Guardian, or a Fighter on its wheels: the forms the lift takes. */
	readonly form: boolean;
	/** The Use held past a tap (a level). */
	readonly held: boolean;
	/** The live Zentradi, where they are. */
	readonly foes: readonly Vec3[];
}

/** Whether the machine at `craft`, soles at `soles`, stands on the deck where it is now. */
export function onDeck(
	h: SpacyHangar,
	lift: SpacyLift,
	craft: Vec3 | null,
	soles: number,
	t: LiftTuning = LIFT
): boolean {
	if (!craft) return false;
	const p = h.pad,
		i = t.inset;
	if (craft.x < p.x0 + i || craft.x > p.x1 - i || craft.z < p.z0 + i || craft.z > p.z1 - i)
		return false;
	return Math.abs(soles - deckTop(h, lift.deck)) < t.soles;
}

/** A Zentradi near enough the lift to stop it. */
export function intrudersNear(
	h: SpacyHangar,
	foes: readonly Vec3[],
	t: LiftTuning = LIFT
): boolean {
	return foes.some((f) => Math.hypot(f.x - h.at.x, f.z - h.at.z) < t.alarm);
}

/** One fixed tick of the lift. */
export function stepLift(
	h: SpacyHangar,
	lift: SpacyLift,
	sees: LiftSees,
	dtMs: number,
	t: LiftTuning = LIFT
): SpacyLift {
	const red = intrudersNear(h, sees.foes, t);
	const standing = onDeck(h, lift, sees.craft, sees.soles, t);
	const near =
		!!sees.craft &&
		sees.craft.y > h.ground - 3 &&
		Math.hypot(sees.craft.x - h.at.x, sees.craft.z - h.at.z) < t.near;
	const wantOpen = near || lift.ride !== null || lift.deck > 0;
	const door = Math.min(1, Math.max(0, lift.door + ((wantOpen ? 1 : -1) * dtMs) / t.doorMs));
	let { deck, ride, rider, latched } = lift;
	let heldMs = 0;
	if (!sees.held) latched = false;
	if (ride) {
		deck = Math.min(1, Math.max(0, deck + ((ride === 'down' ? 1 : -1) * dtMs) / t.rideMs));
		if ((ride === 'down' && deck >= 1) || (ride === 'up' && deck <= 0)) ride = null;
	}
	const ready =
		!red && !ride && standing && sees.form && sees.speed < t.still && door >= 1 && !!sees.craft;
	// The hold fills while held and ready; let go, or no longer ready, it empties.
	// `held` is already past the tap, so only `pastTap` is left: none, the first held tick rides.
	const holding = ready && sees.held && !latched;
	if (holding) heldMs = lift.heldMs + dtMs;
	if (holding && heldMs >= pastTap(t)) {
		ride = deck < 0.5 ? 'down' : 'up';
		rider = sees.craft!.y - deckTop(h, deck);
		latched = true;
		heldMs = 0;
	}
	const light: LiftLight = red ? 'red' : ready || ride ? 'green' : 'yellow';
	return { door, deck, ride, light, rider, latched, heldMs };
}

/** Where the deck holds a riding machine this tick: its pivot's height, or null with no ride. */
export function liftHold(h: SpacyHangar, lift: SpacyLift | null | undefined): number | null {
	if (!lift?.ride) return null;
	return deckTop(h, lift.deck) + lift.rider;
}

/**
 * How much of the lift's hold core counts, ms (#1842): the part after the
 * press is a hold, since the input record's `held` is true only past `HOLD_MS`.
 * 0 with today's tuning: the hold is the press itself.
 */
export function pastTap(t: LiftTuning = LIFT): number {
	return Math.max(0, t.holdMs - HOLD_MS);
}

/**
 * How far round the Use chip's ring is toward a ride, 0 to 1 (#1730, #1842):
 * the HUD reads it. `press` is the device's fill of the press toward a hold, 0
 * to 1 (as Transform's chip, #1480): the share core cannot see. Core's own
 * `heldMs` fills the rest.
 */
export function liftFill(
	lift: SpacyLift | null | undefined,
	press = 0,
	t: LiftTuning = LIFT
): number {
	if (!lift || lift.ride) return 0;
	const tap = Math.min(HOLD_MS, t.holdMs);
	const ms = Math.min(1, Math.max(0, press)) * tap + (lift.heldMs ?? 0);
	return Math.min(1, ms / t.holdMs);
}

/** What the Use button offers on the deck (the HUD's prompt): get out or ride, ride only, or nothing. */
export type LiftOffer = 'lower' | 'raise' | null;

/** Green and stopped: the hold rides the deck down from the street, or up from the hall. */
export function liftOffer(lift: SpacyLift | null | undefined): LiftOffer {
	if (!lift || lift.ride || lift.light !== 'green') return null;
	return lift.deck < 0.5 ? 'lower' : 'raise';
}

/**
 * Parked on the deck in the hall (#1490, David: "don't allow the veritech to
 * move around in the bunker"): the deck down and stopped, the machine at `craft`
 * in the hangar. It stays there until a hold rides it back up.
 */
export function parkedBelow(
	h: SpacyHangar,
	lift: SpacyLift | null | undefined,
	craft: Vec3
): boolean {
	return !!lift && !lift.ride && lift.deck >= 1 && inSpacyHangar(h, craft);
}
