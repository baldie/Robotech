// The flats' checks (#1290), shared by the seeded sample (rooms.test.ts) and
// every home on several seeds, every plan forced to every use
// (rooms.sweep.test.ts). Plain checks gathered into lists, one expect each at
// the end (#472).
import type { Placement } from './dressing';
import { type Interior, type XZ } from './interior';
import { itemSize, ROOM_PIECES, type ItemRef } from './kits';
import { drawnTriangles, floorArea, FLOOR_TRIANGLES, siteOf, type FloorSite } from './office';
import { roomItem, type HomeUse } from './rooms';
import { obstacle, walkable } from './walkable.checks';

export interface RoomTally {
	floors: number;
	/** Rooms by use, and of them those that got their key piece (a TV, a sink, a bed). */
	rooms: Map<HomeUse, number>;
	keyed: Map<HomeUse, number>;
	items: Map<string, number>;
}

export const newRoomTally = (): RoomTally => ({
	floors: 0,
	rooms: new Map(),
	keyed: new Map(),
	items: new Map()
});

/** The piece that makes each use's room what it is. */
export const KEY_PIECE: Readonly<Record<HomeUse, ItemRef>> = {
	living: roomItem('tv-unit'),
	kitchen: roomItem('sink'),
	bedroom: roomItem('bed')
};

/** Pieces that stand in a group off the walls: a dining set, a sofa and its table. */
const GROUPED: ReadonlySet<ItemRef> = new Set(
	(
		[
			'dining-table',
			'dining-chair',
			'coffee-table',
			'rug',
			'armchair',
			'floor-lamp',
			'sofa'
		] as const
	).map(roomItem)
);

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

function segDist(p: XZ, a: XZ, b: XZ): number {
	const d = sub(b, a);
	const l2 = dot(d, d);
	const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}

const frontOf = (p: Placement): XZ => [Math.sin(p.yaw), Math.cos(p.yaw)];

/** The wall a wall piece's back is against, if any: within `reach` of its face, square to it. */
function backWall(site: FloorSite, p: Placement, reach: number) {
	const [w, , d] = itemSize(p.item);
	const f = frontOf(p);
	const u: XZ = [f[1], -f[0]];
	const back: XZ = [p.x - f[0] * (d / 2), p.z - f[1] * (d / 2)];
	for (const wall of site.walls) {
		const dir = sub(wall.b, wall.a);
		const l = Math.hypot(dir[0], dir[1]);
		if (l < 0.2) continue;
		// Square to it: the wall runs along the piece's width.
		if (Math.abs(dot(dir, u)) / l < 0.999) continue;
		// Both back corners near the wall's face.
		const ok = [-1, 1].every((s) => {
			const c: XZ = [back[0] + u[0] * s * (w / 2) * 0.8, back[1] + u[1] * s * (w / 2) * 0.8];
			return segDist(c, wall.a, wall.b) - wall.thickness / 2 < reach;
		});
		if (ok) return wall;
	}
	return null;
}

/** Every check on one flat floor's pieces; problems pushed onto `bad`. */
export function checkHomeFloor(
	inside: Interior,
	k: number,
	plan: { placements: readonly Placement[]; uses: ReadonlyMap<string, string> },
	bad: string[],
	tally: RoomTally,
	what = ''
): void {
	const floor = inside.floors[k]!;
	const site = siteOf(inside, floor);
	const at = `building ${inside.id} floor ${k}${what}`;
	const known = new Set(ROOM_PIECES.map(roomItem));
	const placements = plan.placements;
	tally.floors++;
	for (const p of placements) {
		tally.items.set(p.item, (tally.items.get(p.item) ?? 0) + 1);
		if (!known.has(p.item)) bad.push(`${at}: ${p.item} is not a flat's piece`);
	}
	// Each use's room has its key piece, as often as the walls allow (tallied, held by the tests).
	for (const [room, use] of plan.uses) {
		const u = use as HomeUse;
		tally.rooms.set(u, (tally.rooms.get(u) ?? 0) + 1);
		const key = placements.some(
			(p) => p.item === KEY_PIECE[u] && site.roomOf([p.x, p.z]) === room.split(':')[0]
		);
		if (key) tally.keyed.set(u, (tally.keyed.get(u) ?? 0) + 1);
	}
	// The floor's triangles under its line.
	const area = floorArea(floor.outline);
	const t = placements.reduce((n, p) => n + drawnTriangles(p.item, area), 0);
	if (t > FLOOR_TRIANGLES) bad.push(`${at}: ${t} triangles`);
	for (const p of placements) {
		const solid = obstacle(p, floor);
		// Nothing standing in a doorway's, the core door's or a street door's keep-clear disc.
		if (solid)
			for (const d of site.discs) {
				const off = Math.hypot(p.x - d.c[0], p.z - d.c[1]);
				if (off < d.r - 0.05) bad.push(`${at}: ${p.item} ${off.toFixed(2)} m in a ${d.r} m disc`);
			}
		const [, h] = itemSize(p.item);
		const top = p.y + h;
		// Nothing taller than a sill stands before its window.
		for (const w of site.walls) {
			if (w.kind !== 'outer' || !w.holes.length) continue;
			const dir = sub(w.b, w.a);
			const l = Math.hypot(dir[0], dir[1]) || 1;
			const tt: XZ = [dir[0] / l, dir[1] / l];
			const [pw, , pd] = itemSize(p.item);
			const r = Math.max(pw, pd) / 2;
			const dist = Math.abs(dot(sub([p.x, p.z], w.a), [-tt[1], tt[0]]));
			if (dist > Math.min(pw, pd) / 2 + 0.3) continue;
			const s = dot(sub([p.x, p.z], w.a), tt);
			for (const hole of w.holes)
				if (hole.u0 < s + r - 0.3 && hole.u1 > s - r + 0.3 && hole.y0 < top - 0.1)
					bad.push(
						`${at}: ${p.item} (top ${top.toFixed(2)}) before a window from ${hole.y0.toFixed(2)}`
					);
		}
		// Not scattered: a piece not in a group stands with its back to a wall, square to it.
		if (!GROUPED.has(p.item) && !backWall(site, p, 0.25))
			bad.push(`${at}: ${p.item} at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) stands off every wall`);
	}
	// A dining chair faces its table, beside it.
	const tables = placements.filter((p) => p.item === roomItem('dining-table'));
	for (const c of placements.filter((p) => p.item === roomItem('dining-chair'))) {
		const near = tables.find((t) => Math.hypot(t.x - c.x, t.z - c.z) < 1.2);
		if (!near) {
			bad.push(`${at}: a dining chair with no table`);
			continue;
		}
		const to: XZ = [near.x - c.x, near.z - c.z];
		const l = Math.hypot(to[0], to[1]) || 1;
		if (dot(frontOf(c), [to[0] / l, to[1] / l]) < 0.6)
			bad.push(`${at}: a dining chair facing away`);
	}
	// A sofa faces a TV in its room, when its room has one.
	for (const s of placements.filter((p) => p.item === roomItem('sofa'))) {
		const room = site.roomOf([s.x, s.z]);
		// Its TV: the nearest in its room (an open floor's side holds several zones).
		const tv = placements
			.filter((p) => p.item === roomItem('tv-unit') && site.roomOf([p.x, p.z]) === room)
			.sort((p, q) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q.x - s.x, q.z - s.z))[0];
		if (!tv) continue;
		const to: XZ = [tv.x - s.x, tv.z - s.z];
		const l = Math.hypot(to[0], to[1]) || 1;
		if (dot(frontOf(s), [to[0] / l, to[1] / l]) < 0.95) bad.push(`${at}: a sofa not facing its TV`);
		if (l < 2) bad.push(`${at}: a sofa ${l.toFixed(2)} m from its TV`);
	}
	// A kitchen run is unbroken: each of its pieces touches another, square, along one wall.
	const run = new Set((['counter', 'sink', 'stove', 'fridge'] as const).map(roomItem));
	const runs = placements.filter((p) => run.has(p.item));
	for (const p of runs) {
		const room = site.roomOf([p.x, p.z]);
		const mates = runs.filter((q) => q !== p && site.roomOf([q.x, q.z]) === room);
		if (!mates.length) continue;
		const touches = mates.some((q) => {
			const gap =
				Math.hypot(q.x - p.x, q.z - p.z) - (itemSize(q.item)[0] + itemSize(p.item)[0]) / 2;
			return Math.abs(gap) < 0.05 && Math.abs(Math.sin(q.yaw - p.yaw)) < 1e-6;
		});
		if (!touches) bad.push(`${at}: ${p.item} stands apart from its kitchen run`);
	}
}

/** Every doorway on a floor still reached from the stair through the flats (as the bare floor reaches it). */
export function checkDoorsReach(
	inside: Interior,
	k: number,
	placements: readonly Placement[],
	bad: string[],
	what = ''
): number {
	const floor = inside.floors[k]!;
	const site = siteOf(inside, floor);
	const bare = walkable(inside, k, []);
	const full = walkable(inside, k, placements);
	const start = inside.stair.door;
	const bareSeen = bare.reach(bare.near(start));
	const fullSeen = full.reach(full.near(start));
	let checked = 0;
	for (const w of site.walls) {
		if (w.kind === 'outer') continue;
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const u: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		const n: XZ = [-u[1], u[0]];
		for (const g of w.gaps) {
			const m = (g.from + g.to) / 2;
			const c: XZ = [w.a[0] + u[0] * m, w.a[1] + u[1] * m];
			for (const s of [1, -1]) {
				const off = w.thickness / 2 + 0.45;
				const d: XZ = [c[0] + n[0] * off * s, c[1] + n[1] * off * s];
				const b = bare.near(d);
				if (b < 0 || !bareSeen[b]) continue;
				const f = full.near(d);
				if (!(f >= 0 && fullSeen[f] === 1))
					bad.push(
						`building ${inside.id} floor ${k}${what}: door at (${d[0].toFixed(1)}, ${d[1].toFixed(1)}) cut off`
					);
				checked++;
			}
		}
	}
	return checked;
}
