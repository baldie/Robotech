/**
 * Relief on the towers and downtown (#1052, the city upgrade's slice 5; David's
 * A on #1041), the same rule as the low rise's (core/city/relief): our walls,
 * the glass table, the breaking glass, the rooms seen through the windows and
 * the enemies' sight through them stay exactly as they are, and these stand on
 * top, on the wall between the panes, never over one:
 *  - a **fin** up each solid strip between the panes (a curtain wall's
 *    mullion, a fin facade's pier, a ribbon's post), one piece a strip run up
 *    every storey at once (`Placement.tall`): a 40-storey face costs one
 *    instance a bay, not forty;
 *  - a **band** along each storey's solid strip between its rows of glass (a
 *    curtain wall's spandrel, a ribbon's apron), under the row above;
 *  - a **canopy** along a tower's street storey, over its doors and shop
 *    glass, under the first row of windows (the podium's front);
 *  - a **crown**: a screen round the top of the tower's highest part (a
 *    box's: a chamfer's cut corners would leave it open), standing
 *    just outside its walls, so it covers nothing on the roof (a headhouse, a
 *    helipad, a beacon, a billboard's legs): it rings them.
 * Every piece takes its building's trim shade, per instance (`trimOf`).
 *
 * Which buildings: no depot; every building the low rise's relief leaves out
 * (taller than 28 m, or downtown), and on any building the curtain and fin
 * walls, which the low rise does not dress. The canopy and the crown are the
 * towers' alone (over 28 m).
 *
 * Variety: each tower wears one seeded dress (`TOWER_DRESSES`), never its
 * neighbour's, and a crown of its own height. Its own stream
 * (`seed * k + issue`): no street, lot or pickup moves.
 *
 * Pieces cut from the packs' towers (the Mega Kit's fins, River City's crowns
 * and lobby canopy) wait in CutList.md: the packs' towers are single meshes
 * whose frames stand behind their glass, and our panes must stay clear.
 *
 * Engine-free. render/city/reliefView draws them with the low rise's: the
 * fins, bands and canopies within their reach (core/city/budget), walls
 * turned to the eye only; a crown out across the city, from every side, so
 * the skyline keeps it.
 */
import { seeded } from '../breach/random';
import type { Extent } from './acUnits';
import type { GlassRect } from './facade';
import type { ItemRef } from './kits';
import { MAX_TOP, type CityLayout, type Part } from './layout';
import {
	buildingTest,
	clearOfPanes,
	LOBBY_TOP,
	meets,
	panesOf,
	pieceExtent,
	RELIEF,
	RELIEF_BOXES,
	reliefKeepOuts,
	SHOP_GLASS_TOP,
	signedBuildings,
	touches,
	trimOf,
	wearsRelief,
	type ReliefKind,
	type ReliefPiece
} from './relief';
import { BEACON_LIFT } from './roofs';
import { facetsOf, wallTopAt } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** The tuning, one place. Silhouettes guesses, not yet seen by David (Taste.md). */
export const TOWER_RELIEF = {
	fin: 'relief/fin' as const satisfies ItemRef,
	band: 'relief/band' as const satisfies ItemRef,
	canopy: 'relief/canopy' as const satisfies ItemRef,
	crown: 'relief/crown' as const satisfies ItemRef,
	/** Over this height (m) a building is a tower: the low rise's line. */
	minHeight: RELIEF.maxHeight,
	/** A piece keeps this far (m) off every pane, each side. */
	margin: 0.03,
	/** A fin is at most this wide (m), on a strip of wall at least `minStrip` wide. */
	finWidth: 0.3,
	minStrip: 0.15,
	/** A band is at most this tall (m), and none in a gap under `minBand`. */
	bandHeight: 0.35,
	minBand: 0.12,
	/** The canopy: its underside this far over the street storey's floor (m), in bays this long at most. */
	canopyAt: 3.45,
	canopyBay: 6,
	/** A crown: this tall over the roof (m), the shortest and the tallest; it laps this far down the wall's top. */
	crownHeight: [1.6, 3.2] as const,
	crownLap: 0.55
} as const;

/** What a tower wears: fins, bands, or both at every other bay and storey. */
export const TOWER_DRESSES = ['fins', 'bands', 'grid'] as const;
export type TowerDress = (typeof TOWER_DRESSES)[number];

/** The facades the low rise's relief does not dress, on any building: the towers' own. */
const TOWER_FACADES: ReadonlySet<Part['facade']> = new Set(['curtain', 'fins']);

/** The building's own stream (#1052): the city's seed and the building's, apart from every other draw. */
const towerSeed = (citySeed: number, id: number): number =>
	((citySeed * 6271 + id * 92821 + 1052) >>> 0) % 2147483647;

/** A building's height over its own street. */
const heightOf = (parts: readonly Part[]) =>
	Math.max(...parts.map((p) => p.y1)) - Math.min(...parts.map((p) => p.y0));

/** Whether a building is a tower: over the low rise's height, and no depot. */
export function isTower(layout: CityLayout, building: number): boolean {
	const b = layout.buildings[building]!;
	return !b.depot && !b.prefab && heightOf(b.parts) > TOWER_RELIEF.minHeight;
}

/** Whether a building's part wears the towers' relief on its walls. */
export function wearsTowerRelief(
	layout: CityLayout,
	building: number,
	part: number,
	low = wearsRelief(layout, building)
): boolean {
	const b = layout.buildings[building]!;
	if (b.depot || b.prefab) return false;
	const p = b.parts[part]!;
	if (p.shape === 'cylinder' || p.facade === 'plain') return false;
	return !low || TOWER_FACADES.has(p.facade);
}

/** Runs of along a wall no pane crosses, between `rows`' glass, none at the wall's ends. */
function solidStrips(panes: readonly GlassRect[]): [number, number][] {
	const spans = panes.map((r) => [r.u0, r.u1] as [number, number]).sort((a, b) => a[0] - b[0]);
	const merged: [number, number][] = [];
	for (const s of spans) {
		const last = merged[merged.length - 1];
		if (last && s[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], s[1]);
		else merged.push([s[0], s[1]]);
	}
	const out: [number, number][] = [];
	for (let i = 0; i + 1 < merged.length; i++) out.push([merged[i]![1], merged[i + 1]![0]]);
	return out;
}

/** The roof's post beacons (roofs.ts), which a crown would hide from the street: none there. */
function postBeaconOn(layout: CityLayout, top: Part): boolean {
	return layout.props.some(
		(p) =>
			p.kind === 'beacon' &&
			Math.abs(p.height - BEACON_LIFT) < 1e-6 &&
			Math.abs(p.y - top.y1) < 1e-6 &&
			p.x >= top.x0 - 1e-6 &&
			p.x <= top.x1 + 1e-6 &&
			p.z >= top.z0 - 1e-6 &&
			p.z <= top.z1 + 1e-6
	);
}

/**
 * The towers' relief of the whole city. Deterministic for a layout. `on`
 * false (`?towers=old`): none.
 */
export function cityTowers(layout: CityLayout, on = true): ReliefPiece[] {
	if (!on) return [];
	const steps = towerSteps(layout);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/** What a building wearing the towers' relief wears: its dress, its crown's height, and which parts' walls. */
export interface TowerLook {
	readonly dress: TowerDress;
	readonly crownHeight: number;
	readonly tower: boolean;
	readonly low: boolean;
	readonly parts: readonly boolean[];
}

/**
 * Every building that wears the towers' relief, and what: its dress, never
 * one an already dressed neighbour wears while another is free (the trick of
 * core/city/roofs' RoofMemory). Deterministic for a layout.
 */
export function towerLooks(layout: CityLayout): Map<number, TowerLook> {
	const out = new Map<number, TowerLook>();
	const worn: { lot: CityLayout['buildings'][number]['lot']; dress: TowerDress }[] = [];
	layout.buildings.forEach((b, building) => {
		if (b.depot || b.prefab) return;
		const low = wearsRelief(layout, building);
		const tower = isTower(layout, building);
		const parts = b.parts.map((_, i) => wearsTowerRelief(layout, building, i, low));
		if (!tower && !parts.some(Boolean)) return;
		const rnd = seeded(towerSeed(layout.seed, building));
		// Its draws first, all of them, so what it skips never shifts another's.
		const dressDraw = rnd();
		const crownDraw = rnd();
		const near = worn.filter((w) => touches(w.lot, b.lot));
		const free = TOWER_DRESSES.filter((d) => !near.some((w) => w.dress === d));
		const pool = free.length ? free : TOWER_DRESSES;
		const dress = pool[Math.floor(dressDraw * pool.length)]!;
		worn.push({ lot: b.lot, dress });
		const [short, tall] = TOWER_RELIEF.crownHeight;
		out.set(building, {
			dress,
			crownHeight: short + (tall - short) * crownDraw,
			tower,
			low,
			parts
		});
	});
	return out;
}

/** The same, a building at a time, for the view to take a slice a frame (as `reliefSteps`). */
export function* towerSteps(layout: CityLayout): Generator<void, ReliefPiece[]> {
	const avoid = reliefKeepOuts(layout);
	const signed = signedBuildings(layout);
	const inABuilding = buildingTest(layout);
	const looks = towerLooks(layout);
	const pieces: ReliefPiece[] = [];
	const { margin } = TOWER_RELIEF;
	for (let building = 0; building < layout.buildings.length; building++) {
		yield;
		const b = layout.buildings[building]!;
		const look = looks.get(building);
		if (!look) continue;
		const { dress, crownHeight, tower, parts } = look;
		const ground = Math.min(...b.parts.map((q) => q.y0));
		const bx0 = Math.min(...b.parts.map((q) => q.x0)) - 4,
			bx1 = Math.max(...b.parts.map((q) => q.x1)) + 4,
			bz0 = Math.min(...b.parts.map((q) => q.z0)) - 4,
			bz1 = Math.max(...b.parts.map((q) => q.z1)) + 4;
		const nearAvoid = avoid.filter((e) => e.x1 > bx0 && e.x0 < bx1 && e.z1 > bz0 && e.z0 < bz1);
		const topIndex = b.parts.reduce((t, q, i) => (q.y1 > b.parts[t]!.y1 ? i : t), 0);
		b.parts.forEach((p, part) => {
			if (p.shape === 'cylinder') return;
			const lobby = part === 0 && hasTallLobby(b);
			const tint = trimOf(p.color);
			const walls = parts[part]!;
			const crowned =
				tower &&
				part === topIndex &&
				p.shape === 'box' &&
				!signed.has(building) &&
				!postBeaconOn(layout, p);
			facetsOf(p, () => false).forEach((f, face) => {
				const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
				if (length < 2) return;
				const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
				const yaw = Math.atan2(f.out[0], f.out[1]);
				const panes = panesOf(p, f, ground, lobby);
				const end = (s: number) => wallTopAt(p, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
				const add = (
					kind: ReliefKind,
					item: keyof typeof RELIEF_BOXES,
					along: readonly [number, number],
					up: readonly [number, number],
					/** A crown stands past the wall's ends and over its top. */
					over = false
				) => {
					if (along[1] - along[0] < 0.05 || up[1] - up[0] < 0.05) return;
					if (!over) {
						if (along[0] < -1e-6 || along[1] > length + 1e-6) return;
						if (up[1] > Math.min(end(along[0]), end(along[1])) + 1e-6) return;
					}
					if (up[0] < p.y0 - 1e-6) return;
					if (!clearOfPanes(panes, along, up)) return;
					const { height, depth } = RELIEF_BOXES[item];
					const box = pieceExtent(f, dir, along, up, depth);
					if (nearAvoid.some((e) => meets(box, e))) return;
					if (inABuilding(box)) return;
					const mid = (along[0] + along[1]) / 2;
					const width = along[1] - along[0];
					const tall = (up[1] - up[0]) / height;
					pieces.push({
						placement: {
							item,
							x: f.a[0] + dir[0] * mid + f.out[0] * RELIEF.off,
							y: up[0],
							z: f.a[1] + dir[1] * mid + f.out[1] * RELIEF.off,
							yaw,
							scale: 1,
							stretch: width,
							...(Math.abs(tall - 1) > 1e-9 ? { tall } : {}),
							prop: -1
						},
						kind,
						building,
						part,
						face,
						out: f.out,
						wall: f.a,
						along,
						up,
						depth,
						tint
					});
				};
				if (walls) {
					// The storeys over the street storey and a tall lobby: their glass is the fins' and bands'.
					const upper = panes.filter(
						(r) =>
							!(p.shops && p.y0 <= ground + 1e-6 && r.y1 <= ground + SHOP_GLASS_TOP + 1e-6) &&
							!(lobby && r.y0 < ground + LOBBY_TOP - 1e-6)
					);
					if (upper.length) {
						const lo = Math.min(...upper.map((r) => r.y0));
						const hi = Math.max(...upper.map((r) => r.y1));
						// Fins: up each strip between the panes, every one or every other.
						if (dress !== 'bands') {
							const strips = solidStrips(upper).filter((s) => s[1] - s[0] >= TOWER_RELIEF.minStrip);
							strips.forEach((s, i) => {
								if (dress === 'grid' && i % 2 === 1) return;
								const w = Math.min(TOWER_RELIEF.finWidth, s[1] - s[0] - 2 * margin);
								const mid = (s[0] + s[1]) / 2;
								const along: [number, number] = [mid - w / 2, mid + w / 2];
								const top = Math.min(hi, end(along[0]), end(along[1]));
								add('fin', TOWER_RELIEF.fin, along, [lo, top]);
							});
						}
						// Bands: under each row of glass but the lowest, along the whole wall.
						if (dress !== 'fins') {
							const rows = [...new Set(upper.map((r) => Math.round(r.y0 * 1000)))].sort(
								(a, c) => a - c
							);
							rows.forEach((key, i) => {
								if (i === 0) return;
								if (dress === 'grid' && i % 2 === 1) return;
								const y0 = key / 1000;
								const below = Math.max(
									...upper.filter((r) => r.y1 <= y0 + 1e-6).map((r) => r.y1),
									-Infinity
								);
								if (!Number.isFinite(below)) return;
								const h = Math.min(TOWER_RELIEF.bandHeight, y0 - below - 2 * margin);
								if (h < TOWER_RELIEF.minBand) return;
								add('band', TOWER_RELIEF.band, [0, length], [y0 - margin - h, y0 - margin]);
							});
						}
					}
				}
				if (!tower) return;
				// The podium's canopy, along the street storey of the tower's ground part.
				if (p.y0 <= ground + 1e-6 && !lobby) {
					const { height } = RELIEF_BOXES[TOWER_RELIEF.canopy];
					const y0 = ground + TOWER_RELIEF.canopyAt;
					const bays = Math.max(1, Math.round((length - 1) / TOWER_RELIEF.canopyBay));
					const bay = (length - 1) / bays;
					for (let i = 0; i < bays; i++)
						add(
							'canopy',
							TOWER_RELIEF.canopy,
							[0.5 + i * bay + 0.05, 0.5 + (i + 1) * bay - 0.05],
							[y0, y0 + height]
						);
				}
				// The crown: round the top of the highest part, past the corners so they close.
				if (crowned && p.y1 + crownHeight <= MAX_TOP) {
					const d = RELIEF_BOXES[TOWER_RELIEF.crown].depth + RELIEF.off;
					add(
						'crown',
						TOWER_RELIEF.crown,
						[-d, length + d],
						[p.y1 - TOWER_RELIEF.crownLap, p.y1 + crownHeight],
						true
					);
				}
			});
		});
	}
	return pieces;
}

/** Whether a box lies wholly outside a part's footprint: past the plane of one of its walls. */
export function outsideFootprint(p: Part, box: Extent): boolean {
	return facetsOf(p, () => false).some((f) => {
		const corners: [number, number][] = [
			[box.x0, box.z0],
			[box.x0, box.z1],
			[box.x1, box.z0],
			[box.x1, box.z1]
		];
		return corners.every(([x, z]) => (x - f.a[0]) * f.out[0] + (z - f.a[1]) * f.out[1] >= -1e-6);
	});
}
