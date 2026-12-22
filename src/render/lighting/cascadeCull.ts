/**
 * Which sun-shadow cascades anything can sample this frame (#795). A cascade
 * covers view depths from the previous one's far split to its own; a receiver
 * pixel samples the cascade its depth falls in, and, within the blend band at
 * the far end of a cascade, the next one too (Babylon's lightFragment). So a
 * cascade whose near edge, less the blend band, lies past the farthest
 * receiver is read by no pixel: drawing its casters is wasted. In the city the
 * only receiver is the player's craft, a few metres from the chase camera,
 * while the cascades are laid out for space (looks.ts shadowSplits): cascades
 * 1 and 2 drew every caster every frame for nothing.
 *
 * `far` is each cascade's far split in view depth, `lengths` its depth span,
 * `blend` the cascade blend fraction, `farthest` the deepest view depth of any
 * receiver in view (-Infinity for none). Cascade 0 is always drawn, so the
 * answer is at least 1. Engine-free.
 */
export function cascadesSampled(
	far: ArrayLike<number>,
	lengths: ArrayLike<number>,
	blend: number,
	farthest: number
): number {
	let n = 1;
	for (let k = 1; k < far.length; k++) {
		const near = far[k - 1]! - lengths[k - 1]! * blend;
		if (farthest > near) n = k + 1;
		else break;
	}
	return n;
}
