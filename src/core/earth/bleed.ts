/**
 * The Invid bleed (#3236, David's C with a note: bright neon green, and a heavily
 * damaged one limps and moves slower). A hit splashes; one badly hurt (combat/damage
 * `isSmoking`, half its health or less) drips as it walks, so it leaves a trail, and
 * goes at a limp; one that goes down lies in a pool.
 *
 * What a Scout has bled is on its own record (./scout `Scout.bleed`), stepped on the
 * tick; `ScoutStep.bled` says what fell where, and render only draws it
 * (./bleedMarks). Nothing in the rules reads a splash or a drip.
 *
 * Engine-free, nothing random. Taste call (taste:pacing): every number in BLEED is a
 * guess, not yet seen by David.
 */
import { isDown, isSmoking, type Health } from '../combat/damage';
import type { Vec3 } from '../math';

export const BLEED = {
	/** Badly hurt, it goes at this share of its pace, whatever it is about: a chase is still quicker than a sprint. */
	limp: 0.6,
	/** ...and drips once every this many metres. */
	drip: 3.2,
	/** Hits closer together than this (ms) are one splash, so a burst does not paint over all the rest. */
	splashMs: 350
} as const;

/** Whether the Invid bleed, and limp: `?invidbleed=on`. A `sim` switch: it changes how fast a hurt one goes. */
export function pickInvidBleed(search: string): boolean {
	return new URLSearchParams(search).get('invidbleed')?.trim().toLowerCase() === 'on';
}

/** What it keeps of its bleeding. */
export interface Bleeding {
	/** Its health when it last splashed: what it has lost since is still to fall. */
	readonly left: number;
	/** Ms until it can splash again. */
	readonly restMs: number;
}

/** Something it bled, and the ground it was over. */
export interface Bled {
	readonly kind: 'splash' | 'drip' | 'pool';
	readonly at: Vec3;
	/** The health a splash is for. */
	readonly lost?: number;
}

/** A body that bleeds: a Scout, as it was a step ago. */
interface Body {
	readonly health: Health;
	readonly walked: number;
	readonly bleed?: Bleeding;
}

/** One step of `body`'s bleeding, now at `at` having walked `walked`: what it keeps, and what fell. */
export function stepBleed(
	body: Body,
	at: Vec3,
	walked: number,
	dtMs: number
): { bleed: Bleeding; bled: readonly Bled[] } {
	const { health } = body;
	const was = body.bleed ?? { left: health.max, restMs: 0 };
	const down = isDown(health);
	const restMs = Math.max(0, was.restMs - dtMs);
	const lost = was.left - health.left;
	const splashes = lost > 0 && (down || restMs === 0);
	const drips = (m: number) => Math.floor(m / BLEED.drip);
	const bled: Bled[] = [];
	if (splashes) bled.push({ kind: 'splash', at, lost });
	if (down) bled.push({ kind: 'pool', at });
	else if (isSmoking(health) && drips(walked) > drips(body.walked)) bled.push({ kind: 'drip', at });
	return {
		bleed: splashes ? { left: health.left, restMs: BLEED.splashMs } : { ...was, restMs },
		bled
	};
}
