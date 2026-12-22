/**
 * What a foe's footfall or landing does to the world round it (#971 S4,
 * audit #963 gaps 4 and 5), by its model's weight and how fast it came down,
 * never by its kind: how loud it is, how hard it shakes the view (on foot and
 * in the cockpit), how much glass it breaks, whether it cracks the street.
 * The player's machine already did all of this for its own feet (main.ts);
 * a 16 m Glaug landing beside it now does too.
 *
 * Engine-free. Taste calls (pacing, audio): every number is a guess, not yet
 * seen by David (Taste.md).
 */
import type { Vec3 } from '../math';
import { footfallShake } from '../onfoot/footShake';
import type { LandEvent, StepEvent } from './events';

export type Stomp = StepEvent | LandEvent;

export const STOMP = {
	/** A landing this fast (m/s down) is this much more than a step... */
	landSpeed: 30,
	/** ...at most this much more: 1.5x a step's weight. */
	landBoost: 0.5,
	/** No footfall plays louder than this many times a Regult's step (about +4 dB). */
	loudest: 1.6,
	/** The cockpit feels a foe's landing at this share of what the pilot on foot feels. */
	cockpit: 0.15,
	/** A landing's glass: weight x speed above this breaks none... */
	glassFrom: 15,
	/** ...and this much more breaks it at full strength. */
	glassSpan: 30,
	/** A landing of weight x speed at least this cracks the street: a Glaug's hop, a Regult's drop. */
	crack: 30
} as const;

/** How much a step or landing weighs, a Regult's step 1: its weight, more for a landing by its speed. */
export function stompScale(e: Stomp): number {
	if (e.kind === 'step') return e.weight;
	return e.weight * (1 + STOMP.landBoost * Math.min(1, e.speed / STOMP.landSpeed));
}

/** Its footfall's loudness, a Regult's step 1 (core/audio/foes `loud`). */
export function stompLoud(e: Stomp): number {
	return Math.min(STOMP.loudest, stompScale(e));
}

/** The shake a pilot on foot at `ear` feels from it (core/onfoot/footShake), before reduced motion. */
export function stompShake(ear: Vec3, e: Stomp): number {
	return footfallShake(ear, e.at) * stompScale(e);
}

/** The cockpit's kick at `ear` from a foe's landing (a step does not reach it). */
export function cockpitShake(ear: Vec3, e: Stomp): number {
	return e.kind === 'land' ? stompShake(ear, e) * STOMP.cockpit : 0;
}

/** A landing's glass broken round its feet, 0-1 (main.ts `cityHit` 'landing'); 0 for a step. */
export function stompGlass(e: Stomp): number {
	if (e.kind !== 'land') return 0;
	return Math.max(0, Math.min(1, (e.weight * e.speed - STOMP.glassFrom) / STOMP.glassSpan));
}

/** Whether it cracks the street under its feet (render/city/crackKit). */
export function stompCracks(e: Stomp): boolean {
	return e.kind === 'land' && e.weight * e.speed >= STOMP.crack;
}
