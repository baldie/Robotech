/**
 * How big a Flower of Life stands by how near the Invid hive it grew (#4520): the nearer, the
 * bigger, so that what you creep in through rises round you as you go.
 *
 * It is how one is drawn and no more: what it hides, slows and holds is ./flowers', the same for
 * all. The town's own all stand further off than `usual` and are as they were.
 *
 * Engine-free. Taste call (taste:silhouettes): every number is a guess, not yet seen by David.
 */
export const FLOWER_SIZE = {
	/** At this far from the hive's middle (m), by the foot of its dome, and any nearer, they are this many times as big. */
	full: 45.5,
	most: 1.9,
	/** From here out (m) they are their usual size. */
	usual: 90
} as const;

/** How many times its usual size a plant `far` m from the middle of the hive is. */
export function flowerSize(far: number): number {
	const { full, most, usual } = FLOWER_SIZE;
	const near = Math.min(1, Math.max(0, (usual - far) / (usual - full)));
	return 1 + (most - 1) * near;
}
