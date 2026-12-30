/**
 * Where the sandstorm at the edge of the Earth town's world is (./storm has the
 * design). On its own, since what a first visit downloads reads it (#1432): the
 * sky's and the ground's shaders.
 *
 * Engine-free, no state.
 */

export const STORM = {
	/** Along the main street a metre counts as this much of one (`stormOut`). */
	squash: 0.9,
	/** Where the dust begins (m, `stormOut`): the expanded town (#3815) is barely visible from here. */
	from: 840,
	/** Nothing at all is seen from here on. */
	blind: 938,
	/** Nobody gets further than this. */
	turn: 960,
	/** The sand runs on at least to here (m, land `outwards`), past anything anyone sees. */
	wall: 990,
	/** Facing within this of the town (radians) is facing it. */
	facing: Math.PI / 3,
	/** Someone backing out is set this much nearer the town (m). */
	back: 6,
	/** How far one sees where the dust begins, and where it is thickest (m). */
	sight: [500, 4],
	/** An Invid makes out what is this near however thick it is (m): what its claw can reach. */
	touch: 6,
	/** The wind is first heard this far out, and blows its hardest at the other (m). */
	wind: [540, 940]
} as const;

/**
 * How far out (x, z) is as the storm has it (m, #3445): a ring round the middle
 * of town, a ninth longer along the main street than across it, so there is no
 * straight side to it and no corner. A true circle would stand in the mesa's
 * mouth (./passage) or across the yard behind it.
 */
export const stormOut = (x: number, z: number): number => Math.hypot(x * STORM.squash, z);
