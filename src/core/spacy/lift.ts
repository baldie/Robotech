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
 * - Green, the Use button held for Battloid to Fighter's hold from the press
 *   (#1842, `HOLDS.lift` = `HOLDS.press`, core/hold) starts the deck down to
 *   the hall, or up from it. The input record's `held` turns true only once
 *   the press is past a tap (core/input/tapHold `HOLD_MS`), so the shared hold
 *   (`liftUseHold`, #1764) starts from that share on its first held tick
 *   (`fromPress`): counted once, the ride starts on that tick today, 350 ms
 *   from the press, the moment Battloid to Fighter fires. The ring round the
 *   Use chip fills over the whole hold (`liftPressHold`): the press's share
 *   from the device, as Transform's chip fills (#1480), then core's. Letting
 *   go early cancels it. A tap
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
import { stepHold, type Hold } from '../hold/hold';
import { HOLD_MS } from '../input/tapHold';

export const LIFT = {
	/** The door slides open or shut over this, ms. */
	doorMs: 1400,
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
	/**
	 * Which hangar's lift this is (#1771): its index in the city's hangars
	 * (`RunRules.spacy.hangars`). Every depot has one, each player their own;
	 * the record is the lift of the one they are at, and moves to the nearest
	 * only while it stands idle at the street (`stepLifts`).
	 */
	readonly hangar: number;
	/**
	 * In that hangar's instance (#1771, Scout's review item 1): set on the tick
	 * a ride down starts, cleared on the tick a ride up stops at the street. A
	 * field, not a position test; #1773's door sets and clears it too.
	 */
	readonly inside: boolean;
	/** Every hangar's lamps as this player sees them (#1771), by index: red is the shared world's. */
	readonly lights: readonly LiftLight[];
}

export function createLift(hangar = 0): SpacyLift {
	return {
		door: 0,
		deck: 0,
		ride: null,
		light: 'yellow',
		rider: 0,
		latched: false,
		heldMs: 0,
		hangar,
		inside: false,
		lights: []
	};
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
	// The shared hold (#1764, `HOLDS.lift`, from the press) fills while held and
	// ready; let go, or no longer ready, it empties. `held` is already past the
	// tap, so the hold starts from that share (#1842).
	const step =
		ready && sees.held && !latched ? stepHold(fromPress(liftUseHold(lift)), true, dtMs) : null;
	if (step) heldMs = step.hold.heldMs;
	let inside = lift.inside;
	// The ride up stopped at the street: back on the shared side (#1771).
	if (lift.ride === 'up' && !ride && deck <= 0) inside = false;
	if (step?.done) {
		ride = deck < 0.5 ? 'down' : 'up';
		rider = sees.craft!.y - deckTop(h, deck);
		latched = true;
		// The ride down starts: from this tick the player is in this hangar's instance (#1771).
		if (ride === 'down') inside = true;
	}
	const light: LiftLight = red ? 'red' : ready || ride ? 'green' : 'yellow';
	return { ...lift, door, deck, ride, light, rider, latched, heldMs, inside };
}

/** Idle at the street: no ride, the deck up, the door shut, nobody inside. */
const idle = (l: SpacyLift) => !l.inside && !l.ride && l.deck <= 0 && l.door <= 0;

/**
 * Which hangar the player's lift is this tick (#1771): the one it was, unless
 * it stands idle at the street and the machine is nearer another's lift.
 * Depots stand hundreds of metres apart and a door opens only within
 * `LIFT.near`, so the lift moves on long after its door has shut.
 */
function liftAt(hangars: readonly SpacyHangar[], lift: SpacyLift, craft: Vec3 | null): number {
	const was = Math.min(Math.max(0, lift.hangar | 0), hangars.length - 1);
	if (!craft || !idle(lift)) return was;
	let best = was;
	let near = Infinity;
	hangars.forEach((h, i) => {
		const d = Math.hypot(craft.x - h.at.x, craft.z - h.at.z);
		if (d < near) {
			near = d;
			best = i;
		}
	});
	return best;
}

const sameLights = (a: readonly LiftLight[], b: readonly LiftLight[]) =>
	a.length === b.length && a.every((l, i) => l === b[i]);

/**
 * One fixed tick of the player's lift among every depot's hangar (#1771): the
 * lift of the hangar they are at steps (`stepLift`); every other hangar's
 * lamps are red with a Zentradi near it, else yellow, the door shut and the
 * deck up, as nothing of theirs is there.
 */
export function stepLifts(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift,
	sees: LiftSees,
	dtMs: number,
	t: LiftTuning = LIFT
): SpacyLift {
	if (!hangars.length) return lift;
	const i = liftAt(hangars, lift, sees.craft);
	const at = i === lift.hangar ? lift : { ...lift, hangar: i, heldMs: 0 };
	const next = stepLift(hangars[i]!, at, sees, dtMs, t);
	const lights = hangars.map((h, k): LiftLight =>
		k === i ? next.light : intrudersNear(h, sees.foes, t) ? 'red' : 'yellow'
	);
	return { ...next, lights: sameLights(lights, lift.lights ?? []) ? lift.lights : lights };
}

/** The hangar whose instance the player is in (#1771), by its index in the city's hangars, or null on the shared side. */
export function spacyInstance(lift: SpacyLift | null | undefined): number | null {
	return lift?.inside ? lift.hangar : null;
}

/** The hangar a lift record is (#1771); the first with no record yet. */
export function liftHangar(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift | null | undefined
): SpacyHangar | undefined {
	return hangars[Math.min(Math.max(0, lift?.hangar ?? 0), hangars.length - 1)];
}

/**
 * What of the place lookup moves (#1731, #1771): the player's own deck away
 * from the street opens that hangar's shaft, and only that one.
 */
export function liftLive(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift | null | undefined
): { readonly deckDown: boolean; readonly deckAt?: number } {
	const deckDown = !!lift && (lift.deck > 0 || lift.ride !== null);
	const h = liftHangar(hangars, lift);
	return h ? { deckDown, deckAt: h.building } : { deckDown };
}

/** Where the deck holds a riding machine this tick: its pivot's height, or null with no ride. */
export function liftHold(h: SpacyHangar, lift: SpacyLift | null | undefined): number | null {
	if (!lift?.ride) return null;
	return deckTop(h, lift.deck) + lift.rider;
}

/** The lift's hold record (#1764): the shared hold toward a ride, its time kept on the lift. */
export function liftUseHold(lift: SpacyLift): Hold {
	return { action: 'lift', heldMs: lift.heldMs ?? 0 };
}

/**
 * The lift's hold with the press's share counted (#1842): the input record's
 * `held` is true only once the press is past `HOLD_MS`, so by the first held
 * tick that much of the hold, timed from the press, has gone. Counted once.
 */
function fromPress(h: Hold): Hold {
	return { ...h, heldMs: Math.max(h.heldMs, HOLD_MS) };
}

/**
 * The hold the Use chip's ring draws (#1730, #1842), given the device's fill
 * of the press toward a hold, 0 to 1 (as Transform's chip, #1480): the lift's
 * share core cannot see yet, before `held`. Any other hold, or null, as is.
 */
export function liftPressHold(h: Hold | null, press: number): Hold | null {
	if (h?.action !== 'lift') return h;
	const tap = Math.min(1, Math.max(0, press)) * HOLD_MS;
	return { ...h, heldMs: Math.max(h.heldMs, tap) };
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
