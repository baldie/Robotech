import { expect } from 'vitest';
import { interiorFor } from './interior';
import { overhangs, type CityLayout } from './layout';
import {
	chooseFrame,
	insideConvex,
	interiorSeed,
	partOutline,
	roofHoles,
	type Rect,
	type XZ
} from './stairFrame';
import { seeded } from '../breach/random';

/**
 * The stair through a stacked part's roof (#1249). David: where a unit sits
 * on a lower section and the stair climbs between them, the lower section's
 * ceiling was cut but its roof still showed over the stair. The city's shell
 * draws every part's roof; `roofHoles` says where it is left open. These hold
 * it to the interior: wherever the stair climbs from a floor in one part to a
 * floor in another, every roof it passes through is open over the interior's
 * own ceiling hole, and the opening stays inside both parts (never to the
 * sky). No other roof but the top's is cut. Shared by stackStair.test.ts (a
 * sample) and stackStair.sweep.test.ts (every seed).
 */

/** The buildings whose stair climbs from one part into another: the cheap pick, no interior built. */
export function stackedIds(layout: CityLayout): number[] {
	return layout.buildings.flatMap((b, id) => {
		if (b.depot) return [];
		const { parts } = chooseFrame(b, seeded(interiorSeed(layout.seed, id)));
		return parts.length > 1 ? [id] : [];
	});
}

/** What kind of stack it is, for picking a sample: the lower part's shape, the upper's, and whether it overhangs. */
export function stackKinds(layout: CityLayout, id: number): string[] {
	const b = layout.buildings[id]!;
	const { parts } = chooseFrame(b, seeded(interiorSeed(layout.seed, id)));
	return parts.slice(1).map((i, k) => {
		const lo = b.parts[parts[k]!]!,
			hi = b.parts[i]!;
		return `${lo.shape}->${hi.shape}${overhangs(b.parts, i) ? ' overhung' : ''}`;
	});
}

const within = (inner: Rect, outer: Rect) =>
	inner.x0 >= outer.x0 - 1e-6 &&
	inner.x1 <= outer.x1 + 1e-6 &&
	inner.z0 >= outer.z0 - 1e-6 &&
	inner.z1 <= outer.z1 + 1e-6;

const corners = (r: Rect): XZ[] => [
	[r.x0, r.z0],
	[r.x1, r.z0],
	[r.x1, r.z1],
	[r.x0, r.z1]
];

/** Every check on one building; returns how many part-to-part climbs it held. */
export function checkStackStair(layout: CityLayout, id: number): number {
	const b = layout.buildings[id]!;
	const holes = roofHoles(layout.seed, id, b);
	const inside = interiorFor(layout, id);
	const crossed = new Set<number>();
	let climbs = 0;
	const at = `seed ${layout.seed} building ${id}`;
	for (let k = 0; k + 1 < inside.floors.length; k++) {
		const lo = inside.floors[k]!,
			hi = inside.floors[k + 1]!;
		if (lo.part === hi.part) continue;
		climbs++;
		// The interior cuts the lower floor's ceiling over the flight coming up.
		const ceiling = lo.ceilingHole;
		expect(ceiling, `${at}: floor ${k}'s ceiling hole`).not.toBeNull();
		// Every roof between them, the lower part's and any with no storey of its own.
		for (let i = lo.part; i < hi.part; i++) {
			crossed.add(i);
			const hole = holes[i];
			expect(hole, `${at}: part ${i}'s roof is open where the stair climbs through`).toBeTruthy();
			expect(within(ceiling!, hole!), `${at}: part ${i}'s roof hole covers the ceiling hole`).toBe(
				true
			);
			// Inside both parts' walls: the cut never opens onto the sky or the street.
			for (const j of [i, hi.part])
				for (const p of corners(hole!))
					expect(
						insideConvex(partOutline(b.parts[j]!), p),
						`${at}: part ${i}'s roof hole inside part ${j}`
					).toBe(true);
			// The shell can cut it: a box, chamfer or drum roof, and a box's soffit over it.
			expect(['box', 'chamfer', 'cylinder'], `${at}: part ${i}'s shape`).toContain(
				b.parts[i]!.shape
			);
			if (overhangs(b.parts, i + 1))
				expect(b.parts[i + 1]!.shape, `${at}: the overhanging part ${i + 1}`).toBe('box');
		}
	}
	// No stray hole: below the top, a roof is open only where the stair climbs through it.
	holes.forEach((h, i) => {
		if (i < b.parts.length - 1)
			expect(!!h, `${at}: part ${i}'s roof open only where the stair climbs through`).toBe(
				crossed.has(i)
			);
	});
	return climbs;
}
