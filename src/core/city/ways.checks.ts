/**
 * The avenue city's street shapes (#664), as checks shared by `layout.test.ts` (a few seeds) and
 * `ways.sweep.test.ts` (many). Each returns what is wrong with one seed's city, empty when nothing is.
 */
import { AVENUE_WAY, CITY, avenueClear, cityLayout, type CityLayout, type Rect } from './layout';
import { closedAt, hitsWay, inMedian, locate, onWay, segments, wayLength } from './ways';

const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;

/** Everything a seed's avenue city gets wrong about its avenue, square and superblocks. */
export function avenueFaults(seed: number, layout: CityLayout = cityLayout(seed)): string[] {
	const out: string[] = [];
	const bad = (what: string) => out.push(`seed ${seed}: ${what}`);
	// The avenue's own: the hull's bent perimeter street (#672) has its checks in hull.checks.ts.
	const ways = (layout.ways ?? []).filter((w) => w.kind === 'avenue');
	if (ways.length !== 1) return [`seed ${seed}: ${ways.length} avenues`];
	const w = ways[0]!;
	const boulevard = layout.streets.find((s) => s.median > 0);
	if (!boulevard) return [`seed ${seed}: no boulevard`];

	// The widest street, at its angle, the length of the hold, ending on the esplanade.
	if (layout.streets.some((s) => s.width > w.width)) bad('a grid street is wider than the avenue');
	for (const s of segments(w)) {
		const angle = (Math.atan2(Math.abs(s.uz), Math.abs(s.ux)) * 180) / Math.PI;
		if (angle < AVENUE_WAY.angle[0] - 1e-6 || angle > AVENUE_WAY.angle[1] + 1e-6)
			bad(`a segment runs ${angle.toFixed(1)} degrees off the long axis`);
	}
	if (wayLength(w) < 1500) bad(`the avenue is only ${wayLength(w).toFixed(0)} m long`);
	if (w.path.at(-1)!.x < CITY.x1 - CITY.esplanade - 40)
		bad('the avenue stops short of the esplanade');
	for (const [a, b] of w.medianRuns)
		for (const [c0, c1] of w.crossings)
			if (a < c1 && b > c0) bad(`the median runs across the crossing at ${c0.toFixed(0)} m`);

	// The square: on the boulevard and the avenue, in the middle third, empty of lots.
	const sq = layout.square;
	if (!sq) bad('no square');
	else {
		if (Math.abs(sq.z - boulevard.at) > 1e-6) bad('the square is off the boulevard');
		if (Math.abs(locate(w, sq.x, sq.z)!.across) > 1e-6) bad('the square is off the avenue');
		if (Math.abs(sq.x) > 400) bad(`the square is at x ${sq.x.toFixed(0)}, out of the middle third`);
		for (const b of layout.buildings) {
			const l = b.lot;
			const dx = Math.max(l.x0 - sq.x, 0, sq.x - l.x1),
				dz = Math.max(l.z0 - sq.z, 0, sq.z - l.z1);
			if (Math.hypot(dx, dz) < sq.radius - 1e-6) bad('a lot stands in the square');
		}
	}

	// Buildings: off the avenue's road and sidewalks, never inside each other.
	for (const [i, b] of layout.buildings.entries())
		for (const p of b.parts)
			if (hitsWay(w, p, avenueClear(w) - 0.01)) bad(`building ${i} stands on the avenue`);
	const lots = layout.buildings.map((b) => b.lot);
	for (let i = 0; i < lots.length; i++)
		for (let j = i + 1; j < lots.length; j++)
			if (overlaps(lots[i]!, lots[j]!, 0.01)) bad(`buildings ${i} and ${j} overlap`);

	// Superblocks: two or three, off the boulevard, the avenue and each other, each closing a street.
	const supers = layout.superblocks ?? [];
	if (supers.length < AVENUE_WAY.superblocks[0] || supers.length > AVENUE_WAY.superblocks[1])
		bad(`${supers.length} superblocks`);
	for (const [i, m] of supers.entries()) {
		if (m.closed.length === 0) bad(`superblock ${i} closes no street`);
		if (!(m.z1 < boulevard.at - boulevard.width / 2 || m.z0 > boulevard.at + boulevard.width / 2))
			bad(`superblock ${i} is on the boulevard`);
		if (hitsWay(w, m, avenueClear(w))) bad(`superblock ${i} is on the avenue`);
		for (const n of supers.slice(i + 1))
			if (overlaps(m, n)) bad(`superblock ${i} overlaps another`);
	}

	// No street furniture of the grid's left in a closed street, and no car or lamp in the avenue's
	// median or across its lanes where it would stand in the traffic.
	const street = new Set(['car', 'sedan', 'van', 'lamp', 'hydrant', 'signal']);
	for (const p of layout.props) {
		if (p.y !== 0) continue;
		if (street.has(p.kind) && closedAt(layout, p.x, p.z, -2))
			bad(`a ${p.kind} stands in a closed street at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
		if ((p.kind === 'car' || p.kind === 'sedan' || p.kind === 'van') && inMedian(w, p.x, p.z, 0))
			bad(`a ${p.kind} is parked in the avenue's median`);
		if (p.kind === 'lamp' && onWay(w, p.x, p.z, 0) && !inMedian(w, p.x, p.z, 0))
			bad(`a lamp stands in the avenue's lanes at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
	}
	return out;
}

/** With the avenue off, the same seed's grid city: no ways, no superblocks, the same streets. */
export function gridFaults(seed: number, on: CityLayout = cityLayout(seed)): string[] {
	const off = cityLayout(seed, { avenue: false });
	const out: string[] = [];
	if ((off.ways ?? []).some((w) => w.kind === 'avenue'))
		out.push(`seed ${seed}: the grid city has an avenue`);
	if ((off.superblocks ?? []).length) out.push(`seed ${seed}: the grid city has superblocks`);
	if (JSON.stringify(off.streets) !== JSON.stringify(on.streets))
		out.push(`seed ${seed}: the avenue moved the grid's streets`);
	return out;
}
