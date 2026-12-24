/**
 * The boulevard's planted median (#664, #671, #1715), level with the road
 * (#2840): the stretches its grass covers, laid in pieces, open where a way crosses and over the
 * tunnel's mouths. core/city/ground lays its slabs from these, and the median's
 * trees stand only on them, so the two cannot drift.
 */
import type { CityLayout, Street } from './layout';
import { mouthFootprints } from './tunnel';
import { wayCrossings } from './ways';

/** A median is laid in pieces this long, each 6 m in from its ends. */
export const MEDIAN_PIECE = 300;
/** A piece shorter than this is not laid. */
const SHORTEST = 4;
/** How far in from a planter's end a tree's trunk stands, at the least (m). */
const TREE_INSET = 1;

/** Where the median of `s` is open over a tunnel's mouth (#671): the trench, its head and an apron. */
function mouthGaps(layout: Pick<CityLayout, 'tunnel'>, s: Street): [number, number][] {
	const t = layout.tunnel;
	if (!t || s.axis !== 'x' || s.at - s.median / 2 > t.z1 || s.at + s.median / 2 < t.z0) return [];
	return mouthFootprints(t, 4).map((r) => [r.x0, r.x1]);
}

/** The stretches along `s` (from, to) its median planter covers, piece by piece. */
export function medianSpans(
	layout: Pick<CityLayout, 'ways' | 'tunnel'>,
	s: Street
): [number, number][] {
	if (s.median <= 0) return [];
	const ways = layout.ways ?? [];
	// Open where a way crosses it (#664): its road, 6 m each side. And over the tunnel's mouths.
	const gaps = [
		...ways.flatMap((w) => wayCrossings(w, s.axis, s.at, s.width / 2, 6)),
		...mouthGaps(layout, s)
	].sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	for (let x = s.from; x < s.to; x += MEDIAN_PIECE) {
		const end = Math.min(s.to, x + MEDIAN_PIECE);
		let a = x + 6;
		for (const [g0, g1] of [...gaps, [end - 6, Infinity] as [number, number]]) {
			const b = Math.min(g0, end - 6);
			if (b - a > SHORTEST) out.push([a, b]);
			a = Math.max(a, g1);
		}
	}
	return out;
}

/**
 * Whether a tree prop at (x, z) stands on a median's line but off its planter
 * (#1715): in a crossing, a piece's joint or a mouth's apron, on the bare road.
 * core/city/dressing plants none there; the prop stays in the layout, so every
 * seeded draw after it, and the room kept round it, stay as they were.
 */
export function offPlanter(layout: CityLayout): (x: number, z: number) => boolean {
	const medians = layout.streets
		.filter((s) => s.median > 0)
		.map((s) => ({ s, spans: medianSpans(layout, s) }));
	return (x, z) =>
		medians.some(({ s, spans }) => {
			const [across, along] = s.axis === 'x' ? [z, x] : [x, z];
			return (
				Math.abs(across - s.at) < 0.01 &&
				along >= s.from &&
				along <= s.to &&
				!spans.some(([a, b]) => along > a + TREE_INSET && along < b - TREE_INSET)
			);
		});
}

const MEDIANS = new WeakMap<object, readonly { s: Street; spans: [number, number][] }[]>();

/** Whether (x, z) is on the boulevard's grass median, edges included. Its spans are kept per layout. */
export function onMedian(layout: CityLayout, x: number, z: number): boolean {
	let medians = MEDIANS.get(layout);
	if (!medians)
		MEDIANS.set(
			layout,
			(medians = layout.streets
				.filter((s) => s.median > 0)
				.map((s) => ({ s, spans: medianSpans(layout, s) })))
		);
	return medians.some(
		({ s, spans }) =>
			Math.abs(z - s.at) <= s.median / 2 + 1e-6 &&
			spans.some(([a, b]) => x >= a - 1e-6 && x <= b + 1e-6)
	);
}
