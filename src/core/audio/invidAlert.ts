/**
 * Grouped, distance-attenuated alerts when Invid spot the player (#3692).
 * Engine-free; main.ts (default alert clip / sting) and core/audio/invid
 * (Experimental Invid voices) both pace and scale alerts through here.
 *
 * Taste call (taste:audio): the grouping window, cooldown, distance falloff
 * and escalation threshold are guesses, not yet heard by David.
 */
import type { InvidAct } from '../earth/invidActs';
import type { Vec3 } from '../math';
import type { Ear } from './intruder';

export const INVID_ALERT = {
	groupMs: 100,
	cooldownMs: 1200,
	halfAt: 35,
	farthest: 280,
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
	readonly atMs: number;
	readonly at: Vec3;
	readonly distance: number;
	readonly scale: number;
}

export interface InvidAlertState {
	readonly lastPlayedMs: number;
	readonly lastScale: number;
	readonly pending: PendingInvidAlert | null;
}

export const INVID_ALERT_IDLE: InvidAlertState = {
	lastPlayedMs: -Infinity,
	lastScale: 0,
	pending: null
};

export interface InvidAlertPlay {
	readonly at: Vec3;
	readonly distance: number;
	readonly scale: number;
	readonly pan: number;
}

export function invidAlertFalloff(
	_distance: number,
	spec: Pick<InvidAlertSpec, 'halfAt' | 'farthest'> = INVID_ALERT
): number {
	void spec;
	return 1;
}

export function stepInvidAlert(
	state: InvidAlertState,
	_nowMs: number,
	spotted: readonly Vec3[],
	_from: Vec3,
	_ear: Ear | null,
	spec: InvidAlertSpec = INVID_ALERT
): { readonly state: InvidAlertState; readonly play: InvidAlertPlay | null } {
	void spec;
	// Stub matching pre-fix behaviour: every spotted Invid fires at full volume with no grouping or cooldown.
	if (!spotted.length) return { state, play: null };
	return { state, play: { at: spotted[0]!, distance: 0, scale: 1, pan: 0 } };
}

export function unvoicedSpotted(
	spotted: readonly Vec3[],
	voiced: readonly InvidAct[] | null
): readonly Vec3[] {
	void voiced;
	return spotted;
}
