/**
 * The painted stop word, 止まれ ("stop"), as the Japanese Street kit paints it
 * at a crossing (#1046): our own strokes, not the kit's mesh (its letters are
 * hundreds of triangles). The cel shader draws them on one quad
 * (shader.ts, P.word in geometry.ts) as round-capped lines, so a word is two
 * triangles at any size and never two faces in one plane (#486).
 *
 * Each character is a list of line segments in its own unit square: u to the
 * reader's right, v away from the reader (up the road), [u0, v0, u1, v1].
 * On the road the square is stretched long, as road lettering is, so a driver
 * reads it foreshortened. The first character stands nearest the stop line.
 */
export type Stroke = readonly [number, number, number, number];

export const STOP_WORD: readonly (readonly Stroke[])[] = [
	// 止
	[
		[0.5, 0.06, 0.5, 0.95],
		[0.5, 0.55, 0.85, 0.55],
		[0.2, 0.06, 0.2, 0.45],
		[0.05, 0.06, 0.95, 0.06]
	],
	// ま
	[
		[0.15, 0.84, 0.85, 0.84],
		[0.2, 0.62, 0.8, 0.62],
		[0.5, 0.97, 0.5, 0.18],
		[0.5, 0.18, 0.36, 0.06],
		[0.36, 0.06, 0.2, 0.12],
		[0.2, 0.12, 0.3, 0.26],
		[0.3, 0.26, 0.55, 0.2],
		[0.55, 0.2, 0.9, 0.06]
	],
	// れ
	[
		[0.22, 0.95, 0.22, 0.02],
		[0.05, 0.7, 0.42, 0.72],
		[0.42, 0.72, 0.1, 0.3],
		[0.25, 0.45, 0.58, 0.75],
		[0.58, 0.75, 0.66, 0.62],
		[0.66, 0.62, 0.64, 0.15],
		[0.64, 0.15, 0.95, 0.22]
	]
];

/** A stroke's half width, as a share of a character's width. */
export const STROKE_HALF = 0.065;
