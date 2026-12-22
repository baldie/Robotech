/**
 * The heat shimmer's mask (#78): which plumes the screen-space distortion
 * covers this frame, packed for the post-process's uniforms. Engine-free; the
 * renderer projects the plumes, this decides what survives.
 *
 * The mask is analytic, a capsule per plume in screen space, so the shimmer
 * costs one full-screen pass and no extra geometry pass to draw a mask into.
 */
export const MAX_SHIMMER_SEGMENTS = 8;

/** A plume projected to screen UV (0-1, origin bottom left). */
export interface ProjectedPlume {
	/** Where the shimmer starts: a little behind the nozzle, not on the airframe. */
	readonly start: { x: number; y: number };
	readonly end: { x: number; y: number };
	/** Either end behind the camera. */
	readonly behind: boolean;
	/** Capsule radius as a fraction of the screen height. */
	readonly radius: number;
	/** 0-1, from the plume's brightness. */
	readonly strength: number;
}

export interface PackedShimmer {
	count: number;
	/** start.xy, end.xy per segment. */
	readonly segments: Float32Array;
	/** radius, strength per segment. */
	readonly shape: Float32Array;
}

/** Below this radius (fraction of screen height, about 1 px at 720p) a plume is not worth a lookup. */
const MIN_RADIUS = 0.0015;

function onScreen(p: ProjectedPlume): boolean {
	const r = p.radius;
	const minX = Math.min(p.start.x, p.end.x) - r,
		maxX = Math.max(p.start.x, p.end.x) + r;
	const minY = Math.min(p.start.y, p.end.y) - r,
		maxY = Math.max(p.start.y, p.end.y) + r;
	return maxX >= 0 && minX <= 1 && maxY >= 0 && minY <= 1;
}

/** Packs the visible plumes, biggest first, into `into` (reused) or new arrays. */
export function packShimmer(
	plumes: readonly ProjectedPlume[],
	into: PackedShimmer = {
		count: 0,
		segments: new Float32Array(MAX_SHIMMER_SEGMENTS * 4),
		shape: new Float32Array(MAX_SHIMMER_SEGMENTS * 2)
	}
): PackedShimmer {
	const kept = plumes
		.filter((p) => !p.behind && p.strength > 0 && p.radius >= MIN_RADIUS && onScreen(p))
		.sort((a, b) => b.radius - a.radius)
		.slice(0, MAX_SHIMMER_SEGMENTS);
	into.segments.fill(0);
	into.shape.fill(0);
	kept.forEach((p, i) => {
		into.segments.set([p.start.x, p.start.y, p.end.x, p.end.y], i * 4);
		into.shape.set([p.radius, p.strength], i * 2);
	});
	into.count = kept.length;
	return into;
}

/**
 * Whether to run the shimmer pass. Off on low-power devices: a full-screen pass that also
 * turns on an offscreen render target is the cost the issue asked to keep off
 * them. The fallback there is no shimmer; the plumes and diamonds still draw.
 * `?shimmer=0|1` overrides the guess. Never without `burners` (`?burner=off`).
 */
export function shimmerAllowed(options: {
	lowPower: boolean;
	burners: boolean;
	search?: string;
}): boolean {
	if (!options.burners) return false;
	const forced = new URLSearchParams(options.search ?? '').get('shimmer');
	if (forced === '0') return false;
	if (forced === '1') return true;
	return !options.lowPower;
}
