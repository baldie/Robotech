/**
 * The camera shake of a building coming down (#1869, David 2026-12-16: "while
 * a building is coming down the screen should shake violently if the player is
 * nearby - for the duration that it is falling").
 *
 * View only: a pure function of a building's place in its fall (core's
 * `Ruins` clock, the fixed step's seconds) and how far the eye is from its
 * walls. main.ts feeds it the buildings its `rumble` and `fall` events named
 * and kicks the camera with the strongest, every frame, through the graze
 * feedback's `kick` (the max rule, so two falling never add up) and `calmed`
 * (a quarter under reduced motion, #1435). It decides nothing about the game.
 *
 *   rumbling  a lighter build-up over RUIN.rumbleS, `rumble` of full rising;
 *   fallen    full for the whole RUIN.sinkS sink, then gone linearly over
 *             `fadeS` as the building settles into rubble.
 *
 * Strength by distance from the footprint's walls: full inside one building
 * height (at most half the far range), falling off as the square to none at
 * `far`, two city blocks.
 */
import { CITY_BLOCK_PITCH } from '../audio/intruder';
import type { Vec3 } from '../math';
import type { Building, Rect } from './layout';
import { RUIN } from './ruin';

/** The tuning, one place. A feel guess, not yet seen by David (Taste.md). */
export const COLLAPSE_SHAKE = {
	/**
	 * Metres of aim offset at full: the strongest shake in the game, past a
	 * near Destroid strike's 4.5, the shield-down hit's 3 and a boom's 2.4.
	 */
	max: 5,
	/** Metres from its walls past which there is none: two city blocks. */
	far: 2 * CITY_BLOCK_PITCH,
	/** Seconds it fades over once the sink is done. */
	fadeS: 0.5,
	/** Share of full through the rumble: from the first, rising to the second as it is about to fall. */
	rumble: [0.08, 0.35] as const
} as const;

/** Where a building is in its fall, seconds on the fixed step's clock: null for not in it. */
export interface CollapseClock {
	/** Seconds into its rumble, or null. */
	readonly rumbleT: number | null;
	/** Seconds since it started to sink (counting on past the settle), or null. */
	readonly fallT: number | null;
}

/** Share of full shake at this point of its fall, 0 to 1. */
export function collapseEnvelope(clock: CollapseClock, tuning = COLLAPSE_SHAKE): number {
	if (clock.fallT !== null) {
		const t = clock.fallT;
		if (t < 0) return 0;
		if (t <= RUIN.sinkS) return 1;
		const fade = (t - RUIN.sinkS) / tuning.fadeS;
		return fade >= 1 ? 0 : 1 - fade;
	}
	if (clock.rumbleT !== null) {
		const [from, to] = tuning.rumble;
		const k = Math.min(1, Math.max(0, clock.rumbleT / RUIN.rumbleS));
		return from + (to - from) * k;
	}
	return 0;
}

/** Share of full shake `distance` metres from the walls of a building `height` tall, 0 to 1. */
export function collapseReach(distance: number, height: number, tuning = COLLAPSE_SHAKE): number {
	const near = Math.min(Math.max(0, height), tuning.far / 2);
	if (distance <= near) return 1;
	if (distance >= tuning.far) return 0;
	const k = 1 - (distance - near) / (tuning.far - near);
	return k * k;
}

/** How hard a building coming down shakes the view, metres of aim offset, before reduced motion. */
export function collapseShake(
	clock: CollapseClock,
	distance: number,
	height: number,
	tuning = COLLAPSE_SHAKE
): number {
	const e = collapseEnvelope(clock, tuning);
	return e === 0 ? 0 : tuning.max * e * collapseReach(distance, height, tuning);
}

/** Metres from `eye` to a building's box: its footprint on plan, `height` tall (0 inside). */
export function wallDistance(f: Rect, height: number, eye: Vec3): number {
	const dx = Math.max(f.x0 - eye.x, 0, eye.x - f.x1);
	const dz = Math.max(f.z0 - eye.z, 0, eye.z - f.z1);
	const dy = Math.max(0, eye.y - height);
	return Math.hypot(dx, dy, dz);
}

/** What `collapseShakeAt` reads of the city. */
export interface CollapseSource {
	clockOf(id: number): CollapseClock;
	footprint(id: number): Rect;
	height(id: number): number;
}

/** The strongest collapse shake at `eye` from the buildings `ids`: the max, never the sum. */
export function collapseShakeAt(
	city: CollapseSource,
	ids: Iterable<number>,
	eye: Vec3,
	tuning = COLLAPSE_SHAKE
): number {
	let most = 0;
	for (const id of ids) {
		const clock = city.clockOf(id);
		if (clock.rumbleT === null && clock.fallT === null) continue;
		const h = city.height(id);
		most = Math.max(
			most,
			collapseShake(clock, wallDistance(city.footprint(id), h, eye), h, tuning)
		);
	}
	return most;
}

/** Whether a building is past its shake for good: sunk, settled and faded. */
export function collapseDone(clock: CollapseClock, tuning = COLLAPSE_SHAKE): boolean {
	return clock.fallT !== null && clock.fallT >= RUIN.sinkS + tuning.fadeS;
}

/** A building's height, m: its tallest part's top. */
export function buildingHeight(b: Building): number {
	let h = 0;
	for (const p of b.parts) h = Math.max(h, p.y1);
	return h;
}
