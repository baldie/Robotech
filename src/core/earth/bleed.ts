/**
 * The Invid bleed (#3236, David's C with a note: green, darker since #4097, and a heavily
 * damaged one limps and moves slower). A hit splashes; one badly hurt (combat/damage
 * `isSmoking`, half its health or less) drips as it walks, so it leaves a trail, and
 * goes at a limp; one that goes down lies in a pool, once: killed up in the air, where
 * it lands (#3545).
 *
 * What a Scout has bled is on its own record (./scout `Scout.bleed`), stepped on the
 * tick; `ScoutStep.bled` says what fell where, and render only draws it
 * (./bleedMarks). Nothing in the rules reads a splash or a drip.
 *
 * Engine-free, nothing random. Kept by David, standard on Earth (#3598).
 */
import { isDown, isSmoking, type Health } from '../combat/damage';
import type { Vec3 } from '../math';

export const BLEED = {
	/** Badly hurt, it goes at this share of its pace, whatever it is about: a jog leaves it behind (#3417). */
	limp: 0.6,
	/** ...and drips once every this many metres. */
	drip: 3.2,
	/** Hits closer together than this (ms) are one splash, so a burst does not paint over all the rest. */
	splashMs: 350
} as const;

/** Whether the Invid bleed, and limp: always on (kept, #3236, #3598); `?invidbleed=off` is only a debug kill switch. A `sim` switch: it changes how fast a hurt one goes. */
export function pickInvidBleed(search: string): boolean {
	return new URLSearchParams(search).get('invidbleed')?.trim().toLowerCase() !== 'off';
}

/** What it keeps of its bleeding. */
export interface Bleeding {
	/** Its health when it last splashed: what it has lost since is still to fall. */
	readonly left: number;
	/** Ms until it can splash again. */
	readonly restMs: number;
	/** It lies in its pool: there is never another. */
	readonly pooled?: true;
}

/** Something it bled, and the ground it was over. */
export interface Bled {
	readonly kind: 'splash' | 'drip' | 'pool';
	readonly at: Vec3;
	/** The health a splash is for. */
	readonly lost?: number;
}

/** A body that bleeds: a Scout. */
interface Body {
	readonly health: Health;
	readonly walked: number;
	readonly bleed?: Bleeding;
	/** It is flying (./scoutFly)... */
	readonly flight?: { readonly phase: string };
	/** ...or was killed doing it, and falls: m/s down, 0 as it lands. */
	readonly drop?: number;
}

/** One step of `body`'s bleeding, `now` a step on and over `at`: what it keeps, and what fell. */
export function stepBleed(
	body: Body,
	at: Vec3,
	now: Omit<Body, 'health'>,
	dtMs: number
): { bleed: Bleeding; bled: readonly Bled[] } {
	const { health } = body;
	const was = body.bleed ?? { left: health.max, restMs: 0 };
	const down = isDown(health);
	// By where this step has left it: whoever has just landed may never be stepped again.
	const falls = now.flight?.phase === 'air' || !!now.drop;
	const pools = down && !falls && !was.pooled;
	const restMs = Math.max(0, was.restMs - dtMs);
	const lost = was.left - health.left;
	const splashes = lost > 0 && (down || restMs === 0);
	const drips = (m: number) => Math.floor(m / BLEED.drip);
	const bled: Bled[] = [];
	if (splashes) bled.push({ kind: 'splash', at, lost });
	if (pools) bled.push({ kind: 'pool', at });
	if (!down && isSmoking(health) && drips(now.walked) > drips(body.walked))
		bled.push({ kind: 'drip', at });
	return {
		bleed: {
			...was,
			...(splashes ? { left: health.left, restMs: BLEED.splashMs } : { restMs }),
			...(pools ? { pooled: true as const } : {})
		},
		bled
	};
}
