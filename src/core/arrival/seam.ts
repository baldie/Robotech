/**
 * The interlocking seam of the hold's blast doors (#2776): the end wall's
 * (#594) and every raid hole's (#834). The two leaves no longer meet on a flat
 * edge: at mid-height one carries an angular tooth, the other a recess cut to
 * the same line, so shut they lock together. One line for both leaves, so
 * they can neither clip nor leave a gap.
 *
 * In an opening's own frame, metres: `y` up from its middle, across from its
 * middle; `u` and `v` are half the opening across and up. Engine-free:
 * render/arrival/wall cuts the leaves along it, and the last smoke squeezes
 * out between them (core/waves/airRush).
 *
 * Taste call (taste:silhouettes): the tooth's size is a guess, not yet seen by David.
 */

/** The tooth, as shares of the opening's half height: half its root, half its tip, and how far it stands out. */
export const SEAM = { root: 0.42, tip: 0.2, tooth: 0.36 } as const;

/** How far across the tooth reaches, metres. */
export const toothReach = (v: number): number => SEAM.tooth * v;

/** Where the shut leaves meet at height `y`: 0, but round the tooth. */
export function seamAt(y: number, v: number): number {
	const k = (SEAM.root - Math.abs(y) / v) / (SEAM.root - SEAM.tip);
	return toothReach(v) * Math.min(1, Math.max(0, k));
}

/** The seam's corners, foot to top: straight lines between them. */
export function seamLine(v: number): { y: number; across: number }[] {
	return [-1, -SEAM.root, -SEAM.tip, SEAM.tip, SEAM.root, 1].map((k) => ({
		y: k * v,
		across: seamAt(k * v, v)
	}));
}

/** How far each leaf stands back from the seam, `shut` 0 (open) to 1: open, the tooth too is clear of the opening. */
export function leafBack(shut: number, u: number, v: number): number {
	return (1 - Math.min(1, Math.max(0, shut))) * (u + toothReach(v));
}

/** The gap left between the leaves at height `y`: its middle, and half its width. */
export function seamGap(shut: number, y: number, u: number, v: number) {
	const back = leafBack(shut, u, v);
	const at = seamAt(y, v);
	const from = Math.max(-u, at - back);
	const to = Math.min(u, at + back);
	return { middle: (from + to) / 2, half: Math.max(0, (to - from) / 2) };
}
