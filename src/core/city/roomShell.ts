/**
 * The flats' finish (#1313, the city upgrade's slice 7, part 2): the rooms
 * #1290 furnished, finished from the same Mega Kit `interiors/` (the `rooms`
 * kit's `ROOM_SHELL`), so a flat reads as a room, not an office floor with a
 * sofa in it:
 * - **cladding**: each partition and spine wall run (office `cladRuns`, the
 *   runs the office panels take, #417) clad in the kit's `wall` panel,
 *   stretched to the run, its skirting on one face and a bare `skirting` on
 *   the other. The panel is the pack's 2.8 m wall run up above 2.2 m to our
 *   3.7 m storey at bake (`raiseAbove`), a shade thicker than the partition so
 *   their faces never fight;
 * - **floors**: each room tiled in the kit's tiles, drawn 4 m, wood in a living room
 *   or a bedroom, tiles in a kitchen, from wall to wall, round the stair core
 *   and the open wells. The corridor keeps the building's floor;
 * - **sills**: `wall_window`'s sill under every pane, inside, as wide as it.
 *
 * Only what is drawn: nothing here stops the pilot, falls in a wreck or moves
 * a piece of furniture (kits `isShell`). Planned with the flat's furniture
 * (office `officeFloorPlan`), so it is drawn on the eye's floor and through
 * the stair hole only, as every office piece is. Low power draws no floor
 * tiles (render/city/officeView).
 *
 * Left for later (#1313's PR): the kit's ceiling tiles with their lights
 * (#626), the doorways' frames (the pack draws `wall_door` shut), and the
 * shops' and lobbies' `venue` kit.
 */
import type { Placement } from './dressing';
import type { Interior } from './interior';
import { SKIN, type Rect, type XZ } from './stairFrame';
import { itemSize, type ItemRef, type RoomShellPiece } from './kits';
import { cladFits, cladRuns, drawnTriangles, floorArea, halvesOf, type FloorSite } from './office';
import { ROOMS, type HomeUse, type Room } from './rooms';

export const shellItem = (p: RoomShellPiece): ItemRef => `rooms/${p}`;

/** The finish's line per floor (#1313, the spec's slice 7 budget): its walls and its floors. */
export const SHELL_TRIANGLES = { walls: 6_000, floors: 20_000 } as const;

export const SHELL = {
	/** The partitions' panel thickness (m): the pack's 0.15 m wall a shade over our 0.15 m partition. */
	panel: 0.17,
	/** A floor tile's side as near as the room allows (m): the pack's 3 m tile drawn a third bigger. */
	tile: 4,
	/** A cell that meets the core or a well is halved this many times before it is left bare. */
	split: 2,
	/**
	 * The tiles' top over the floor (m): clear of the building's own floor up
	 * close. From across a room a few millimetres is under the depth buffer's
	 * grain, so the tiles are drawn with the coplanar rule's pull too
	 * (render/coplanar `kitFloor`, #1515): in front of the floor at any range.
	 */
	lift: 0.004,
	/** How far a side reaches out to find its wall (m): past it, the side is open (a corridor's end). */
	reach: 0.7,
	/** How far the sill stands into the room past the wall's inner face (m). */
	sillOut: 0.12,
	/** The sill's top over the pane's foot (m). */
	sillUp: 0.02,
	/** Panes whose foot is this near the floor are doors or full-height glass: no sill (m). */
	sillMin: 0.3
} as const;

/**
 * Where a floor tile's bounds are centred along its own x, in the pack (m):
 * the wood tile's last joint reaches 8 mm past its edge (x -1.5 to 1.508), so
 * laid by its middle it lapped 8 mm over the next tile, its joint 2 mm over
 * that tile's boards: they fought (#1515). Drawn with x negated (kitView), so
 * the shift is along the spine.
 */
const TILE_CENTRE: Partial<Record<ItemRef, number>> = { 'rooms/floor-wood': 0.004 };

/** The pack's wall as baked: 0.15 m body (the panel's z, its skirting past it), 3 m long. */
const WALL_BODY = 0.15;

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

/** Is `p` inside rect `r`, grown by `m`? */
const inRect = (r: Rect, p: XZ, m = 0) =>
	p[0] > r.x0 - m && p[0] < r.x1 + m && p[1] > r.z0 - m && p[1] < r.z1 + m;

/** A flat floor's finish: its cladding, its rooms' floors and its sills. */
export function homeShell(
	inside: Interior,
	k: number,
	site: FloorSite,
	home: { readonly uses: ReadonlyMap<string, HomeUse>; readonly rooms: readonly Room[] }
): Placement[] {
	return [...shellWalls(site), ...shellFloors(inside, k, site, home), ...shellSills(site)];
}

/** The partitions and spine clad in the kit's wall, a skirting on each face. */
export function shellWalls(site: FloorSite): Placement[] {
	const floor = site.floor;
	if (!cladFits(floor)) return [];
	const out: Placement[] = [];
	// Scaled up to the panel's thickness; `tall` and `stretch` take the scale back off its height and length.
	const s = SHELL.panel / WALL_BODY;
	const length = itemSize(shellItem('wall'))[0];
	for (const run of cladRuns(site, SHELL.panel)) {
		const m = (run.from + run.to) / 2;
		const at = {
			x: run.wall.a[0] + run.u[0] * m,
			y: floor.y,
			z: run.wall.a[1] + run.u[1] * m,
			scale: s,
			stretch: (run.to - run.from) / length / s,
			tall: 1 / s,
			prop: -1
		};
		out.push({ ...at, item: shellItem('wall'), yaw: run.yaw });
		// The other face's skirting: the same panel turned round.
		out.push({ ...at, item: shellItem('skirting'), yaw: run.yaw + Math.PI });
	}
	return out;
}

/** The floor tile a room of this use is laid in. */
export const floorFor = (use: HomeUse): ItemRef =>
	shellItem(use === 'kitchen' ? 'floor-tiles' : 'floor-wood');

/**
 * Each room's floor in the kit's tiles, about 4 m, each stretched to share the room evenly,
 * from wall to wall: a side reaches out to its wall's middle, under the
 * skirting. A tile over the stair core, its hole or an open well is cut in
 * quarters, and a quarter still over one is left out.
 */
export function shellFloors(
	inside: Interior,
	k: number,
	site: FloorSite,
	{ uses, rooms }: { readonly uses: ReadonlyMap<string, HomeUse>; readonly rooms: readonly Room[] }
): Placement[] {
	const floor = site.floor;
	const { along, out } = site;
	const at = (a: number, b: number): XZ => [along[0] * a + out[0] * b, along[1] * a + out[1] * b];
	const keepOff: Rect[] = [
		// Under a stair only: a house of one storey with a slanted roof (#2892) has none.
		...(inside.stair.flights.length || !inside.abandoned ? [inside.stair.core] : []),
		...(floor.floorHole ? [floor.floorHole] : []),
		...inside.wells.filter((w) => w.lower === k || w.upper === k).map((w) => w.footprint)
	];
	const halves = halvesOf(floor.outline);
	const onFloor = (p: XZ) =>
		halves.every((h) => dot(h.n, p) - h.c > 0.02) && !keepOff.some((r) => inRect(r, p, 0.02));
	// The tile's x runs along the spine.
	const yaw = Math.atan2(-along[1], along[0]);
	// Each room's box, from wall to wall, and its tile.
	const boxes = rooms.flatMap((room) => {
		const use = uses.get(room.id);
		if (!use) return [];
		const pad = ROOMS.sample / 2;
		return [
			{
				item: floorFor(use),
				a0: room.a0 - pad - reachOut(site, at, room, 'a0'),
				a1: room.a1 + pad + reachOut(site, at, room, 'a1'),
				b0: room.b0 - pad - reachOut(site, at, room, 'b0'),
				b1: room.b1 + pad + reachOut(site, at, room, 'b1')
			}
		];
	});
	// No two rooms' tiles over the same ground (#1515): a room's box is the box
	// round its cells, so an L-shaped room's reaches into its neighbour's, and two
	// tiles in one plane fight. Each box less those laid before it.
	const pieces = disjoint(boxes);
	const area = floorArea(floor.outline);
	const layAll = (tile: number): Placement[] => {
		const placed: Placement[] = [];
		for (const box of pieces) {
			const item = box.item;
			const [tw, , td] = itemSize(item);
			const na = Math.max(1, Math.round((box.a1 - box.a0) / tile));
			const nb = Math.max(1, Math.round((box.b1 - box.b0) / tile));
			const ca = (box.a1 - box.a0) / na,
				cb = (box.b1 - box.b0) / nb;
			const lay = (a0: number, b0: number, la: number, lb: number, depth: number) => {
				const corners = [0.02, 0.5, 0.98].flatMap((i) =>
					[0.02, 0.5, 0.98].map((j) => at(a0 + la * i, b0 + lb * j))
				);
				if (corners.every(onFloor)) {
					const c = at(a0 + la / 2, b0 + lb / 2);
					const scale = lb / td;
					const stretch = la / tw / scale;
					// Centred on its bounds, so it covers its cell and not its neighbour's (#1515).
					const shift = (TILE_CENTRE[item] ?? 0) * scale * stretch;
					placed.push({
						item,
						x: c[0] + along[0] * shift,
						y: floor.y + SHELL.lift,
						z: c[1] + along[1] * shift,
						yaw,
						scale,
						stretch,
						tall: 1 / scale,
						prop: -1
					});
					return;
				}
				if (depth >= SHELL.split || !corners.some(onFloor)) return;
				for (const [i, j] of [
					[0, 0],
					[1, 0],
					[0, 1],
					[1, 1]
				] as const)
					lay(a0 + (la / 2) * i, b0 + (lb / 2) * j, la / 2, lb / 2, depth + 1);
			};
			for (let i = 0; i < na; i++)
				for (let j = 0; j < nb; j++) lay(box.a0 + ca * i, box.b0 + cb * j, ca, cb, 0);
		}
		return placed;
	};
	// A floor too big for its line in 4 m tiles (a lobby forced to flats, in the tests) takes bigger ones.
	for (let tile = SHELL.tile; ; tile *= 1.25) {
		const placed = layAll(tile);
		const cost = placed.reduce((n, p) => n + drawnTriangles(p.item, area), 0);
		if (cost <= SHELL_TRIANGLES.floors || tile > 40) return placed;
	}
}

/** A box on the floor's spine frame: from `a0` to `a1` along it, `b0` to `b1` out. */
interface SpineBox {
	readonly a0: number;
	readonly a1: number;
	readonly b0: number;
	readonly b1: number;
}

/** A piece narrower than this (m) is left out: under a wall, or a sliver. */
const MIN_PIECE = 0.05;

/**
 * The boxes made disjoint, in order (#1515): each less every box before it,
 * as up to four boxes round the overlap, so the first box laid keeps the
 * ground both covered. Pieces narrower than `MIN_PIECE` are dropped.
 */
export function disjoint<T extends SpineBox>(boxes: readonly T[]): T[] {
	const out: T[] = [];
	for (const box of boxes) {
		let rest: T[] = [box];
		for (const prior of out) rest = rest.flatMap((r) => less(r, prior));
		out.push(...rest.filter((r) => r.a1 - r.a0 >= MIN_PIECE && r.b1 - r.b0 >= MIN_PIECE));
	}
	return out;
}

/** `r` less `cut`: the parts of `r` outside it, as boxes. */
function less<T extends SpineBox>(r: T, cut: SpineBox): T[] {
	if (cut.a0 >= r.a1 || cut.a1 <= r.a0 || cut.b0 >= r.b1 || cut.b1 <= r.b0) return [r];
	const out: T[] = [];
	// Below and above `cut` along a, full width in b; then either side of it in b, within it in a.
	if (cut.a0 > r.a0) out.push({ ...r, a1: cut.a0 });
	if (cut.a1 < r.a1) out.push({ ...r, a0: cut.a1 });
	const a0 = Math.max(r.a0, cut.a0),
		a1 = Math.min(r.a1, cut.a1);
	if (cut.b0 > r.b0) out.push({ ...r, a0, a1, b1: cut.b0 });
	if (cut.b1 < r.b1) out.push({ ...r, a0, a1, b0: cut.b1 });
	return out;
}

/**
 * How far past a room's furthest sampled edge its wall's middle is, on side
 * `side`: probed at a few points along it, the median, so a doorway in the
 * wall does not count. Nothing within `SHELL.reach`: an open side, 0.
 */
function reachOut(
	site: FloorSite,
	at: (a: number, b: number) => XZ,
	room: { a0: number; a1: number; b0: number; b1: number },
	side: 'a0' | 'a1' | 'b0' | 'b1'
): number {
	const pad = ROOMS.sample / 2;
	const alongA = side === 'b0' || side === 'b1';
	const lo = alongA ? room.a0 : room.b0,
		hi = alongA ? room.a1 : room.b1;
	const edge = room[side] + (side.endsWith('0') ? -pad : pad);
	const sign = side.endsWith('0') ? -1 : 1;
	const found: number[] = [];
	for (const f of [0.2, 0.4, 0.6, 0.8]) {
		const t = lo + (hi - lo) * f;
		let hit = 0;
		for (let d = 0; d <= SHELL.reach; d += 0.05) {
			const v = edge + sign * d;
			const p = alongA ? at(t, v) : at(v, t);
			const wall = site.walls.find((w) => segDist(p, w.a, w.b) < w.thickness / 2);
			if (wall) {
				hit = d + wall.thickness / 2;
				break;
			}
		}
		found.push(hit);
	}
	found.sort((x, y) => x - y);
	return (found[1]! + found[2]!) / 2;
}

/** `wall_window`'s sill under each pane of the floor's outer walls, inside, as wide as the pane. */
export function shellSills(site: FloorSite): Placement[] {
	const floor = site.floor;
	// A measured house's (#2912) windows are its model's, sills and all.
	if (floor.rooms) return [];
	const [sw, sh, sd] = itemSize(shellItem('sill'));
	const out: Placement[] = [];
	for (const w of floor.perimeter) {
		const d = sub(w.b, w.a);
		const l = Math.hypot(d[0], d[1]);
		if (l < 0.5) continue;
		const u: XZ = [d[0] / l, d[1] / l];
		// From the facade's line in: the wall's inner face, then the sill's middle.
		const inward = SKIN + SHELL.sillOut - sd / 2;
		const yaw = Math.atan2(-u[1], u[0]);
		for (const g of w.glass) {
			if (g.y0 < floor.y + SHELL.sillMin || g.y0 > floor.ceiling - 0.5) continue;
			if (g.u1 - g.u0 < 0.3) continue;
			const m = (g.u0 + g.u1) / 2;
			out.push({
				item: shellItem('sill'),
				x: w.a[0] + u[0] * m - w.out[0] * inward,
				y: g.y0 + SHELL.sillUp - sh,
				z: w.a[1] + u[1] * m - w.out[1] * inward,
				yaw,
				scale: 1,
				// A hand's width past the pane each side, into the reveal's jambs.
				stretch: (g.u1 - g.u0 + 0.1) / sw,
				prop: -1
			});
		}
	}
	return out;
}

function segDist(p: XZ, a: XZ, b: XZ): number {
	const d = sub(b, a);
	const l2 = dot(d, d);
	const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}
