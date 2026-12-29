/**
 * Grouped, distance-attenuated alerts when Invid spot the player (#3692).
 * Engine-free; main.ts (default alert clip / sting) and core/audio/invid
 * (Experimental Invid voices) both pace and scale alerts through here.
 *
 * - **One alert per group.** Invid spotting the player together or within
 *   `groupMs` coalesce into a single shared alert using the nearest alerting
 *   Invid's distance and side, with no volume boost for group size.
 * - **Shared cooldown, no distant masking.** Once an alert sounds, staggered
 *   alerts inside `cooldownMs` do not pile up. If a much closer threat alerts
 *   during cooldown (`scale >= lastScale + escalateBy`), it still cuts in so a
 *   distant trigger cannot mask a nearby threat.
 * - **Fade with distance.** Nearby alerts are loud and distant ones grow
 *   progressively quieter (`invidAlertFalloff`), fading smoothly to silence at
 *   `farthest`.
 *
 * Taste call (taste:audio): the grouping window, cooldown, distance falloff
 * and escalation threshold are guesses, not yet heard by David.
 */
import type { InvidAct } from '../earth/invidActs';
import { length, sub, type Vec3 } from '../math';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

export const INVID_ALERT = {
	/** Alerts within this window (ms) coalesce before playing, using the nearest Invid. */
	groupMs: 100,
	/** Shared cooldown (ms) after an alert sounds before a later encounter alerts again. */
	cooldownMs: 1200,
	/** Distance (m) at which the alert is at half its close-up level... */
	halfAt: 35,
	/** ...and gone by this far (m), fading smoothly across the final third. */
	farthest: 280,
	/** A threat during cooldown this much louder than the last alert still cuts in. */
	escalateBy: 0.2
} as const;

export type InvidAlertSpec = {
	readonly groupMs: number;
	readonly cooldownMs: number;
	readonly halfAt: number;
	readonly farthest: number;
	readonly escalateBy: number;
};

export interface PendingInvidAlert {
	/** Sim time (ms) when the first alerting Invid in this group triggered. */
	readonly atMs: number;
	/** Position of the nearest alerting Invid seen in this group so far. */
	readonly at: Vec3;
	/** Distance (m) from the player to `at`. */
	readonly distance: number;
	/** Distance-attenuated gain scale (0..1) for `distance`. */
	readonly scale: number;
}

export interface InvidAlertState {
	/** Sim time (ms) when the last shared alert sounded, or -Infinity. */
	readonly lastPlayedMs: number;
	/** Gain scale (0..1) of the last played alert. */
	readonly lastScale: number;
	/** Alert group currently collecting within `groupMs`; null if none. */
	readonly pending: PendingInvidAlert | null;
}

export const INVID_ALERT_IDLE: InvidAlertState = {
	lastPlayedMs: -Infinity,
	lastScale: 0,
	pending: null
};

export interface InvidAlertPlay {
	/** Position of the nearest alerting Invid in the group. */
	readonly at: Vec3;
	/** Distance (m) from the player to that nearest Invid. */
	readonly distance: number;
	/** Volume scale (0..1) from distance falloff; independent of group size. */
	readonly scale: number;
	/** Stereo pan (-1..1) toward that nearest Invid. */
	readonly pan: number;
}

/** 0..1: how loud an Invid alert is at `distance` metres from the player. */
export function invidAlertFalloff(
	distance: number,
	{ halfAt, farthest }: Pick<InvidAlertSpec, 'halfAt' | 'farthest'> = INVID_ALERT
): number {
	if (!(distance >= 0) || !Number.isFinite(distance) || distance >= farthest) return 0;
	const base = halfAt / (halfAt + distance);
	// Smooth taper over the last third so alerts never stop abruptly at the edge.
	const tail = Math.min(1, (3 * (farthest - distance)) / farthest);
	return base * tail;
}

/**
 * Advances Invid alert grouping and cooldown at sim time `nowMs` for any Invid
 * that just spotted the player at `spotted`, measured from player position `from`
 * and panned for `ear`. Must be called on ticks while `state.pending` is non-null
 * so a grouped alert flushes once `groupMs` elapses.
 */
export function stepInvidAlert(
	state: InvidAlertState,
	nowMs: number,
	spotted: readonly Vec3[],
	from: Vec3,
	ear: Ear | null,
	spec: InvidAlertSpec = INVID_ALERT
): { readonly state: InvidAlertState; readonly play: InvidAlertPlay | null } {
	// A sim clock that went backwards belongs to a new run.
	const current =
		nowMs < state.lastPlayedMs || (state.pending && nowMs < state.pending.atMs)
			? INVID_ALERT_IDLE
			: state;

	let best: { readonly at: Vec3; readonly distance: number; readonly scale: number } | null = null;
	for (const at of spotted) {
		const distance = length(sub(at, from));
		const scale = invidAlertFalloff(distance, spec);
		if (scale <= 0) continue;
		if (!best || distance < best.distance) best = { at, distance, scale };
	}

	let pending = current.pending;
	if (pending) {
		if (best && best.distance < pending.distance)
			pending = { ...pending, at: best.at, distance: best.distance, scale: best.scale };
		if (nowMs - pending.atMs >= spec.groupMs) {
			return {
				state: { lastPlayedMs: nowMs, lastScale: pending.scale, pending: null },
				play: {
					at: pending.at,
					distance: pending.distance,
					scale: pending.scale,
					pan: alarmVoice(pending.at, ear).pan
				}
			};
		}
		return { state: { ...current, pending }, play: null };
	}

	if (!best) return { state: current, play: null };

	const cooling = nowMs - current.lastPlayedMs < spec.cooldownMs;
	if (cooling && best.scale < current.lastScale + spec.escalateBy)
		return { state: current, play: null };

	if (spec.groupMs <= 0) {
		return {
			state: { lastPlayedMs: nowMs, lastScale: best.scale, pending: null },
			play: {
				at: best.at,
				distance: best.distance,
				scale: best.scale,
				pan: alarmVoice(best.at, ear).pan
			}
		};
	}

	return {
		state: {
			...current,
			pending: { atMs: nowMs, at: best.at, distance: best.distance, scale: best.scale }
		},
		play: null
	};
}

/**
 * Positions in `spotted` that were not already handled by Experimental Scout
 * `notice` acts (`voiced`), matching 1-to-1 so bigger Invid still alert.
 */
export function unvoicedSpotted(
	spotted: readonly Vec3[],
	voiced: readonly InvidAct[] | null
): readonly Vec3[] {
	if (!voiced || !spotted.length) return spotted;
	const notices = voiced.filter((a) => a.what === 'notice').map((a) => a.at);
	if (!notices.length) return spotted;
	const used = new Array<boolean>(notices.length).fill(false);
	const left: Vec3[] = [];
	for (const at of spotted) {
		const idx = notices.findIndex((n, i) => !used[i] && length(sub(n, at)) < 0.01);
		if (idx >= 0) used[idx] = true;
		else left.push(at);
	}
	return left;
}
