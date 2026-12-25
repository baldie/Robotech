/**
 * What the sandstorm (#2899, core/earth/storm) does to the air round an eye,
 * by how far out it is: the town's own haze closes in from hundreds of metres
 * to an arm's length and goes the colour of dust, so far things are lost first;
 * then dust right in front of the eye hides what is left, the player's own
 * hands included, well before anyone is turned round.
 *
 * Engine-free. Taste call (colour-lighting): every number and colour a guess,
 * not yet seen by David (Taste.md).
 */
import { stormDepth } from '../../core/earth/storm';

export type V3 = readonly [number, number, number];

/** How tall it stands (m), its ragged crest and all. */
export const STORM_TALL = 200;

export const DUST = {
	/** What everything fades to in the thick of it, and what the storm's foot is. */
	thick: [0.79, 0.63, 0.44],
	/** Its billows where the low sun lands on them, and where it does not. */
	lit: [0.94, 0.79, 0.58],
	shade: [0.64, 0.5, 0.38]
} as const satisfies Record<string, V3>;

const AIR = {
	/** The haze's near and far where the dust is thickest (m). */
	thickest: [0.5, 8],
	/** By this share of the way in, the air is all dust. */
	dusty: 0.4,
	/** The dust in front of the eye, from nothing to hiding everything, by share of the way in. */
	veil: [0.5, 0.97]
} as const;

export interface StormAir {
	/** 0-1: how far the air's own colour has gone to dust. */
	readonly dust: number;
	/** Haze near, far (m) and its most. */
	readonly range: V3;
	/** 0-1: the dust right in front of the eye: 1 hides everything. */
	readonly veil: number;
}

const ease = (v: number, a: number, b: number) => {
	const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
	return t * t * (3 - 2 * t);
};

/** The air at (x, z), where `clear` is the town's own haze. */
export function stormAir(x: number, z: number, clear: V3): StormAir {
	const depth = stormDepth(x, z);
	if (depth <= 0) return { dust: 0, range: clear, veil: 0 };
	const [near, far, most] = clear;
	const dust = ease(depth, 0, AIR.dusty);
	return {
		dust,
		range: [
			near * (AIR.thickest[0] / near) ** depth,
			far * (AIR.thickest[1] / far) ** depth,
			most + (1 - most) * dust
		],
		veil: ease(depth, ...AIR.veil)
	};
}
