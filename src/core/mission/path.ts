import { add, length, scale, sub, type Vec3 } from '../math';

/**
 * A route through space, sampled once and then walked by arc length.
 *
 * Centripetal Catmull-Rom through the waypoints: it passes through every one
 * of them and, unlike the uniform form, does not loop or overshoot when the
 * waypoints are unevenly spaced, which the intruder's route always is.
 */
export interface Path {
	readonly samples: readonly Vec3[];
	/** Arc length from the start to each sample. */
	readonly lengths: readonly number[];
	/** Arc length from the start to each waypoint. */
	readonly knots: readonly number[];
	readonly total: number;
}

const mix = (a: Vec3, b: Vec3, wa: number, wb: number) => add(scale(a, wa), scale(b, wb));

function segment(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
	const knot = (a: Vec3, b: Vec3) => Math.max(1e-4, Math.sqrt(length(sub(b, a))));
	const t0 = 0;
	const t1 = t0 + knot(p0, p1);
	const t2 = t1 + knot(p1, p2);
	const t3 = t2 + knot(p2, p3);
	const t = t1 + (t2 - t1) * u;
	const a1 = mix(p0, p1, (t1 - t) / (t1 - t0), (t - t0) / (t1 - t0));
	const a2 = mix(p1, p2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1));
	const a3 = mix(p2, p3, (t3 - t) / (t3 - t2), (t - t2) / (t3 - t2));
	const b1 = mix(a1, a2, (t2 - t) / (t2 - t0), (t - t0) / (t2 - t0));
	const b2 = mix(a2, a3, (t3 - t) / (t3 - t1), (t - t1) / (t3 - t1));
	return mix(b1, b2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1));
}

export function buildPath(points: readonly Vec3[], samplesPerSegment = 48): Path {
	if (points.length < 2) throw new Error('A path needs at least two waypoints');
	const samples: Vec3[] = [];
	const knots: number[] = [];
	for (let i = 0; i < points.length - 1; i++) {
		const p1 = points[i]!;
		const p2 = points[i + 1]!;
		const p0 = points[i - 1] ?? sub(scale(p1, 2), p2);
		const p3 = points[i + 2] ?? sub(scale(p2, 2), p1);
		knots.push(samples.length);
		samples.push(p1);
		for (let k = 1; k < samplesPerSegment; k++) {
			samples.push(segment(p0, p1, p2, p3, k / samplesPerSegment));
		}
	}
	knots.push(samples.length);
	samples.push(points[points.length - 1]!);
	return sampledPath(samples, knots);
}

/**
 * A path through points already sampled finely enough to walk as straight
 * spans. `knots` are sample indices to report arc lengths for; the first and
 * last sample by default.
 */
export function sampledPath(
	samples: readonly Vec3[],
	knots: readonly number[] = [0, samples.length - 1]
): Path {
	if (samples.length < 2) throw new Error('A path needs at least two samples');
	const lengths = [0];
	for (let i = 1; i < samples.length; i++) {
		lengths.push(lengths[i - 1]! + length(sub(samples[i]!, samples[i - 1]!)));
	}
	return {
		samples,
		lengths,
		knots: knots.map((index) => lengths[index]!),
		total: lengths[lengths.length - 1]!
	};
}

/** Index of the sample that starts the span containing arc length s. */
function span(path: Path, s: number): number {
	let lo = 0;
	let hi = path.lengths.length - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (path.lengths[mid]! <= s) lo = mid;
		else hi = mid;
	}
	return lo;
}

export function pointAt(path: Path, s: number): Vec3 {
	if (s <= 0) return path.samples[0]!;
	if (s >= path.total) return path.samples[path.samples.length - 1]!;
	const i = span(path, s);
	const a = path.samples[i]!;
	const b = path.samples[i + 1]!;
	const l0 = path.lengths[i]!;
	const l1 = path.lengths[i + 1]!;
	return l1 > l0 ? mix(a, b, 1 - (s - l0) / (l1 - l0), (s - l0) / (l1 - l0)) : a;
}

/** Unit direction of travel at arc length s. */
export function tangentAt(path: Path, s: number): Vec3 {
	const last = path.samples.length - 1;
	const i = Math.min(span(path, Math.max(0, Math.min(s, path.total))), last - 1);
	const d = sub(path.samples[i + 1]!, path.samples[i]!);
	const l = length(d);
	return l > 0 ? scale(d, 1 / l) : { x: 0, y: 0, z: 1 };
}
