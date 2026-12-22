/** A direction or colour as a plain tuple, for the engine-free layout code in render. */
export type Vec3 = readonly [number, number, number];

export function normalize(v: Vec3): [number, number, number] {
	const l = Math.hypot(v[0], v[1], v[2]);
	return [v[0] / l, v[1] / l, v[2] / l];
}
