/** What the storm does to the air round an eye (#2899). Stub. */
export type Range = readonly [number, number, number];
export interface StormAir {
	/** 0-1: how far the air's own colour has gone to dust. */
	readonly dust: number;
	/** Haze near, far (m) and its most. */
	readonly range: Range;
	/** 0-1: the dust right in front of the eye: 1 hides everything. */
	readonly veil: number;
}
export const stormAir = (_x: number, _z: number, clear: Range): StormAir => ({
	dust: 0,
	range: clear,
	veil: 0
});
/** How tall it stands (m). */
export const STORM_TALL = 1;
