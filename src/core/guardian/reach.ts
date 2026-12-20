/**
 * Battloid reaches in (#701, slice 2 of #689). David: "Battloid mode is the
 * full expression of having transformed ... reaching into a building". In
 * Battloid, facing a window, a doorway or a rubble pile with a pickup behind
 * it, the one context button (G, the pad's B, the on-screen button: David's
 * Use button on #689) reads **Reach in**. The press braces it (down on one
 * knee when the opening is low), the free left hand goes to the opening,
 * grips, and pulls the pickup out: protoculture from a building's floor or
 * off its rubble (#531), or Minmei's tape through the record store's door
 * (#450). Guardian and the fighter can't. Reaching in is from the street:
 * nobody goes inside (#689, no Zentradi inside buildings).
 *
 * Weight over speed: the reach takes a beat. Moving, firing, or no longer a
 * Battloid on its feet cancels it cleanly, and nothing is taken unless the
 * hand had closed on it first.
 *
 * Which pickups stand behind which openings is ./reachTargets; this is the
 * offer, the timing and the press. Ships standard; `?reach=off` is the kill
 * switch. Every number is a taste guess (pacing), logged in Taste.md.
 * Engine-free.
 */
import type { WindowSpot } from '../city/windowDolls';
import type { InputIntent } from '../input/intent';
import { smoothstep, type Vec3 } from '../math';
import { canKneel, moving } from './cover';
import type { ModeState } from './mode';

export interface ReachTuning {
	/**
	 * How far (m, level) from the pivot the hand's target may be. The graze
	 * keeps the pivot 7 m off a wall (collision/graze), so an opening 0.8 m in
	 * past the facade is at least 7.8 m off.
	 */
	readonly arm: number;
	/**
	 * The left arm, off the `battloid` asset (render/transform's reach): the
	 * shoulder this far ahead of the pivot (m) and this high over the soles
	 * stood and kneeling, and shoulder to knuckles this long.
	 */
	readonly shoulder: { readonly ahead: number; readonly stand: number; readonly kneel: number };
	readonly armLength: number;
	/** The most the body leans in after it (m along the nose), past what the arm reaches. */
	readonly lean: number;
	/** The hand's target this high over the soles at least, and at most (m): the street to the third floor's sill. */
	readonly low: number;
	readonly high: number;
	/** Under this (m over the soles), it goes down on one knee to reach (cover's kneel, #689). */
	readonly kneelBelow: number;
	/** Within this many degrees of the nose: the one in front is what Use takes (David). */
	readonly facing: number;
	/** Ms: the hand out to the opening, closed on the pickup, and back. */
	readonly extendMs: number;
	readonly gripMs: number;
	readonly pullMs: number;
}

export const defaultReachTuning: ReachTuning = {
	arm: 9.5,
	shoulder: { ahead: 0.8, stand: 10.6, kneel: 6.9 },
	armLength: 4.3,
	lean: 5.5,
	low: 0,
	high: 13,
	kneelBelow: 8.5,
	facing: 50,
	extendMs: 700,
	gripMs: 250,
	pullMs: 650
};

/*
 * Where the hand goes in (./reachTargets, and core/run for the tape). Taste
 * calls (pacing, silhouettes): guesses, not yet seen by David.
 */
export const REACH_AT = {
	/** The hand goes this high over an upper floor (m): a window's middle. */
	sill: 2,
	/**
	 * And over the ground floor (m): the head of a doorway or a shopfront. A
	 * kneeling Battloid's shoulder is near 7 m up and its arm 4.3 m long: lower
	 * than this it could only reach straight down, never in.
	 */
	head: 3,
	/** And this far in past the facade (m): into the opening, not against the glass. */
	inset: 0.8,
	/** A street door within this (m) of the nearest point of the ground floor is the way in. */
	door: 6
} as const;

/** `?reach=off` (#701): the kill switch. Reaching in is on unless it says off. */
export function pickReach(search: string): boolean {
	const raw = new URLSearchParams(search).get('reach')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** What a reach pulls out: the run's protoculture (#361) or Minmei's tape (#450). */
export type ReachKind = 'protoculture' | 'tape';

/** One pickup a Battloid could reach in for. */
export interface ReachTarget {
	/** The pickup's id (core/city/protoculture `<building>.<floor>`), or `tape`. */
	readonly id: string;
	readonly kind: ReachKind;
	/** What the hand goes through. */
	readonly through: 'window' | 'door' | 'rubble';
	/** Where the hand goes: the opening on the facade, or the pickup on its pile. */
	readonly hand: Vec3;
	/** The building it is in, or whose rubble it lies on; -1 for none. */
	readonly building: number;
	/**
	 * A window doll's pane (#1483, city/windowDolls): the fist punches
	 * through it on the way in (`punched`), and the reach plays its cut.
	 * Absent: an opening, as ever.
	 */
	readonly window?: WindowSpot;
}

/** A reach under way: what for, how long since the press, and whether the hand has closed on it. */
export interface ReachState {
	readonly target: ReachTarget;
	readonly ms: number;
	/** The pickup is in the hand: taken, and it stays taken if the reach is cut short now. */
	readonly got: boolean;
	/** Down on one knee for it (the opening is low). */
	readonly low: boolean;
	/** The street under it when it began (m): how far down the opening is. Absent reads as the opening's own height less `kneelBelow`. */
	readonly soles?: number;
	/** A window doll's glass is broken: the fist went through it (#1483). Absent: not yet, or no glass. */
	readonly punched?: boolean;
}

/**
 * How far into the reach (ms) the fist meets a window doll's glass (#1483):
 * most of the way out, before it closes on the doll. A pacing guess.
 */
export const punchAt = (tuning: ReachTuning): number => tuning.extendMs * 0.8;

/** The hand's target `hand` is low enough that it kneels to reach it. */
export const reachesLow = (handY: number, soles: number, tuning: ReachTuning): boolean =>
	handY - soles < tuning.kneelBelow;

/**
 * Where on plan a target's offer is measured to (#2272): a window doll's
 * opening, `inset` in past its pane, as before the hand went on in to the doll
 * itself (the lean takes it the rest of the way); anything else, the hand's.
 */
function offeredAt(t: ReachTarget): { readonly x: number; readonly z: number } {
	const w = t.window;
	if (!w) return t.hand;
	return { x: w.x - w.out[0] * REACH_AT.inset, z: w.z - w.out[1] * REACH_AT.inset };
}

/**
 * The context button's reach offer (#701) for a machine whose pivot is at
 * `at`, soles at `soles`, facing `forward`: of `targets`, the one most nearly
 * in front (facing wins over distance, David; the nearer of two as nearly in
 * front), within the arm, the height range and the facing cone. Null when it
 * is not a Battloid on its feet, is in cover, or is already reaching.
 */
export function reachOffer(
	mode: ModeState | null,
	at: Vec3,
	soles: number,
	forward: Vec3,
	targets: readonly ReachTarget[],
	tuning: ReachTuning | null | undefined
): ReachTarget | null {
	if (!tuning || !canKneel(mode) || mode!.cover || mode!.reach) return null;
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6) return null;
	const fx = forward.x / flat;
	const fz = forward.z / flat;
	const cos = Math.cos((tuning.facing * Math.PI) / 180);
	let best: ReachTarget | null = null;
	let bestCos = -Infinity;
	let bestD = Infinity;
	for (const t of targets) {
		const h = t.hand.y - soles;
		if (h < tuning.low || h > tuning.high) continue;
		const o = offeredAt(t);
		const dx = o.x - at.x;
		const dz = o.z - at.z;
		const d = Math.hypot(dx, dz);
		if (d > tuning.arm) continue;
		const c = d < 1e-6 ? 1 : (dx * fx + dz * fz) / d;
		if (c < cos) continue;
		// Facing wins: a clearly straighter one, else the nearer.
		if (c > bestCos + 0.02 || (Math.abs(c - bestCos) <= 0.02 && d < bestD)) {
			best = t;
			bestCos = c;
			bestD = d;
		}
	}
	return best;
}

/** The mode with no reach under way. */
function withoutReach(mode: ModeState): ModeState {
	const out: { -readonly [K in keyof ModeState]: ModeState[K] } = { ...mode };
	delete out.reach;
	return out;
}

/** The reach's whole length, ms. */
export const reachMs = (tuning: ReachTuning): number =>
	tuning.extendMs + tuning.gripMs + tuning.pullMs;

/**
 * The reach after a step's input (#701): a press with a target starts it;
 * moving, firing, or no longer a Battloid on its feet cuts it short; the hand
 * closes on the pickup `extendMs + gripMs` in, which is when it is taken
 * (`grabbed`), and the reach is over `pullMs` later. `soles` is the street
 * under it, for whether it kneels.
 */
export function stepReach(
	mode: ModeState,
	input: {
		readonly press: ReachTarget | null;
		readonly firing: boolean;
		readonly intent: InputIntent;
		readonly soles: number;
	},
	dtMs: number,
	tuning: ReachTuning
): { mode: ModeState; grabbed: ReachTarget | null; punched: ReachTarget | null } {
	let reach = mode.reach ?? null;
	if (!reach && input.press && canKneel(mode) && !mode.cover)
		reach = {
			target: input.press,
			ms: 0,
			got: false,
			low: reachesLow(input.press.hand.y, input.soles, tuning),
			soles: input.soles
		};
	if (!reach) return { mode, grabbed: null, punched: null };
	if (moving(input.intent) || input.firing || !canKneel(mode) || mode.cover) {
		return { mode: withoutReach(mode), grabbed: null, punched: null };
	}
	const ms = reach.ms + dtMs;
	const grip = tuning.extendMs + tuning.gripMs;
	const grabbed = !reach.got && ms >= grip ? reach.target : null;
	// A window doll's glass (#1483): the fist goes through it once, on the way in.
	const punched =
		reach.target.window && !reach.punched && ms >= punchAt(tuning) ? reach.target : null;
	if (ms >= reachMs(tuning)) {
		return { mode: withoutReach(mode), grabbed, punched };
	}
	const next: ReachState = {
		...reach,
		ms,
		got: reach.got || !!grabbed,
		...(punched || reach.punched ? { punched: true } : {})
	};
	return { mode: { ...mode, reach: next }, grabbed, punched };
}

/** Whether it wants to be down on one knee for the reach: a low one, under way. */
export const reachKneels = (mode: ModeState): boolean => !!mode.reach?.low;

/**
 * How far the body leans in after the hand (#701), metres along the nose: what
 * the arm alone falls short of the opening by, up to `lean`, eased with the
 * arm. A machine whose pivot is at `at`, facing `forward`.
 */
export function reachLean(
	reach: ReachState | null | undefined,
	at: Vec3,
	forward: Vec3,
	tuning: ReachTuning
): number {
	if (!reach) return 0;
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6) return 0;
	const { hand } = reach.target;
	const ahead = ((hand.x - at.x) * forward.x + (hand.z - at.z) * forward.z) / flat;
	// How far ahead the fist gets at the opening's height with the body still.
	const soles = reach.soles ?? hand.y - tuning.kneelBelow;
	const s = tuning.shoulder;
	const drop = soles + (reach.low ? s.kneel : s.stand) - hand.y;
	const out = s.ahead + Math.sqrt(Math.max(0, tuning.armLength ** 2 - drop ** 2));
	const short = Math.min(Math.max(ahead - out, 0), tuning.lean);
	return short * reachArm(reach, tuning);
}

/**
 * How far out the arm is (#701), 0 at its side .. 1 at the opening: eased
 * out, held through the grip, eased back.
 */
export function reachArm(reach: ReachState | null | undefined, tuning: ReachTuning): number {
	if (!reach) return 0;
	const { ms } = reach;
	if (ms <= tuning.extendMs) return smoothstep(0, tuning.extendMs, ms);
	const back = ms - tuning.extendMs - tuning.gripMs;
	if (back <= 0) return 1;
	return 1 - smoothstep(0, tuning.pullMs, back);
}
