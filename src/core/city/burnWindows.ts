/**
 * The windows a hurt building burns from (#1632, #1710): real panes of its
 * facade (core/city/relief panesOf, the same table the city's shader paints
 * its windows from), so its flames lick out of openings and not out of the
 * wall between them or from behind an awning. Seeded by its city and id
 * alone, so the same building burns from the same windows every run, and the
 * heavy stage's few are the first of the last leg's many.
 *
 * - **Round the building.** Its walls in turn by the way they face, from a
 *   seeded one, so every side burns somewhere.
 * - **Every floor.** On each wall, a pane on the floor that burns least so far.
 * - **Above the street.** The street storey's panes (shopfronts under their
 *   awnings) only when the building has no others.
 * - **Open air.** A pane whose outside is inside another part, or another
 *   building, is none.
 *
 * - **A home of the Earth town** (#3418) burns from its own broken windows, which
 *   its model has and no facade of the city's does.
 *
 * Engine-free: render/city/ruinStageView lays the flames and, at the last
 * leg, the soot streaks over them (#1710).
 */
import { seeded } from '../breach/random';
import { homeWindows } from '../earth/homeInterior';
import { isHomeId } from '../earth/homePrefabs';
import type { Vec3 } from '../math';
import type { Building, CityLayout } from './layout';
import { panesOf } from './relief';
import { ruinSeed, topWindows, wallSpots } from './ruin';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** One burning window: where its flames show, and the pane and wall round it, world metres. */
export interface BurnWindow {
	/** The flames' spot: low in the opening, just outside it. */
	readonly at: Vec3;
	/** The pane's middle, on the wall's plane. */
	readonly x: number;
	readonly z: number;
	/** The wall's outward normal and its run (unit, on plan). */
	readonly out: readonly [number, number];
	readonly along: readonly [number, number];
	/** The pane's half-width, its sill and its head. */
	readonly half: number;
	readonly sill: number;
	readonly head: number;
	/** How far the wall runs either way of the pane's middle (negative, positive), and its top over it. */
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

export const BURN_WINDOWS = {
	/** Metres the flames stand out of the opening. */
	off: 0.5,
	/** How far up the pane the flames' spot sits, from its sill. */
	rise: 0.3,
	/** The street storey's height (m): panes wholly under it are the last pick. */
	street: 4,
	/** A storey, for spreading the fire round the floors. */
	storey: 4
} as const;

/** A home's broken windows on one of its walls (#3418), as `panesOf` has a facade's; null for any other building. */
function homePanesBy(b: Building) {
	const id = b.prefab?.id;
	if (!id || !isHomeId(id)) return null;
	const windows = homeWindows(b, id);
	return (f: Facet) =>
		windows
			.filter((w) => w.out[0] * f.out[0] + w.out[1] * f.out[1] > 0.9)
			.map((w) => {
				const along = ([x, z]: readonly [number, number]) => Math.hypot(x - f.a[0], z - f.a[1]);
				const [u0, u1] = [along(w.a), along(w.b)].sort((m, n) => m - n) as [number, number];
				return { u0, u1, y0: w.y0, y1: w.y1 };
			});
}

/** Every pane of building `id` that could burn, its walls in turn round it. */
function candidates(layout: CityLayout, id: number) {
	const b = layout.buildings[id]!;
	const ground = Math.min(...b.parts.map((p) => p.y0));
	const fx0 = Math.min(...b.parts.map((p) => p.x0)) - 2,
		fx1 = Math.max(...b.parts.map((p) => p.x1)) + 2,
		fz0 = Math.min(...b.parts.map((p) => p.z0)) - 2,
		fz1 = Math.max(...b.parts.map((p) => p.z1)) + 2;
	// Every part, this building's and its neighbours', that a pane's outside could be inside.
	const solids = layout.buildings.flatMap((o) =>
		o.parts.filter((p) => p.x1 > fx0 && p.x0 < fx1 && p.z1 > fz0 && p.z0 < fz1)
	);
	const inside = (x: number, y: number, z: number) =>
		solids.some((p) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 && y > p.y0 && y < p.y1);
	const walls: { angle: number; panes: BurnWindow[] }[] = [];
	const home = homePanesBy(b);
	b.parts.forEach((p, k) => {
		const lobby = k === 0 && hasTallLobby(b);
		if (home && k < b.parts.length - 1) return;
		for (const f of facetsOf(p, () => false)) {
			const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
			if (length < 1) continue;
			const along: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
			const panes: BurnWindow[] = [];
			for (const r of home ? home(f) : panesOf(p, f, ground, lobby)) {
				const mid = (r.u0 + r.u1) / 2;
				const x = f.a[0] + along[0] * mid,
					z = f.a[1] + along[1] * mid;
				const y = r.y0 + (r.y1 - r.y0) * BURN_WINDOWS.rise;
				const o = BURN_WINDOWS.off;
				const at = { x: x + f.out[0] * o, y, z: z + f.out[1] * o };
				if (inside(at.x, (r.y0 + r.y1) / 2, at.z)) continue;
				panes.push({
					at,
					x,
					z,
					out: f.out,
					along,
					half: (r.u1 - r.u0) / 2,
					sill: r.y0,
					head: r.y1,
					left: -mid,
					right: length - mid,
					top: wallTopAt(p, x, z)
				});
			}
			if (panes.length) walls.push({ angle: Math.atan2(f.out[1], f.out[0]), panes });
		}
	});
	walls.sort((a, b) => a.angle - b.angle);
	// Above the street wherever there is anything above it.
	const high = (w: BurnWindow) => w.head - ground > BURN_WINDOWS.street + 1e-6;
	if (walls.some((w) => w.panes.some(high))) for (const w of walls) w.panes = w.panes.filter(high);
	return { ground, walls: walls.filter((w) => w.panes.length) };
}

/**
 * The `n` windows building `id` burns from, in order: the first few of a
 * longer list are a shorter one. Fewer if it has fewer panes; none if it has
 * none.
 */
export function burnWindows(layout: CityLayout, id: number, n: number): BurnWindow[] {
	const { ground, walls } = candidates(layout, id);
	if (!walls.length) return [];
	const rnd = seeded(ruinSeed(layout.seed, id) + 1710);
	const first = Math.floor(rnd() * walls.length);
	const used = new Set<BurnWindow>();
	const floors = new Map<number, number>();
	const floorOf = (w: BurnWindow) => Math.floor((w.sill - ground) / BURN_WINDOWS.storey);
	const out: BurnWindow[] = [];
	for (let i = 0, tries = 0; out.length < n && tries < walls.length; i++) {
		const wall = walls[(first + i) % walls.length]!;
		const free = wall.panes.filter((w) => !used.has(w));
		if (!free.length) {
			tries++;
			continue;
		}
		tries = 0;
		// The floor that burns least so far, of this wall's.
		const least = Math.min(...free.map((w) => floors.get(floorOf(w)) ?? 0));
		const pick = free.filter((w) => (floors.get(floorOf(w)) ?? 0) === least);
		const w = pick[Math.floor(rnd() * pick.length)]!;
		used.add(w);
		floors.set(floorOf(w), least + 1);
		out.push(w);
	}
	return out;
}

/**
 * Where building `id`'s `n` flames show: its burning windows' spots, or for a
 * building with no panes (a plain wall all round), spots just off its walls.
 */
export function fireWindows(layout: CityLayout, id: number, n: number): Vec3[] {
	const panes = burnWindows(layout, id, n);
	if (panes.length) return panes.map((w) => w.at);
	return wallSpots(layout, id, n, 0.2, 0.95, BURN_WINDOWS.off, 1632);
}

/** Where building `id`'s smoke comes from (#1632): just off its top floor's windows, a home's its real ones (#3418). */
export function smokeWindows(layout: CityLayout, id: number, n: number): Vec3[] {
	if (!homePanesBy(layout.buildings[id]!)) return topWindows(layout, id, n);
	const panes = burnWindows(layout, id, n);
	return panes.length ? panes.map((w) => ({ ...w.at, y: w.head })) : topWindows(layout, id, n);
}
