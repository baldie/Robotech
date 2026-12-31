// Furniture, boxes and vending machines inside Macross City's buildings
// (#318, on #217's interiors). Engine-free and seeded from the interior's own
// seed: the same building is furnished the same way every visit.
//
// Things stand against the walls, backs to them, facing into the room: the
// outer walls' inside faces and both faces of every partition. A spot is
// taken only if the whole footprint is on the floor, clear of every other
// wall, column, the stair core, the lobby's void, the doorways (with room to
// walk through) and whatever already stands there. What a floor gets depends
// on its plan: lobbies a sofa and the vending machines, shops their stock in
// cartons, offices cabinets and sideboards, open floors a living room.
import { seeded } from '../breach/random';
import { itemSize, type ItemRef } from './kits';
import {
	SKIN,
	wellFootprints,
	type Floor,
	type Interior,
	type Plan,
	type Rect,
	type XZ
} from './interior';
import { BOX_DENSITY, type Placement } from './dressing';

/** What each plan furnishes with, and how often: weights. */
const FURNISHINGS: Readonly<Record<Plan, readonly (readonly [ItemRef | 'boxes', number])[]>> = {
	lobby: [
		['vending/vending', 3],
		['furniture/plant', 3],
		['furniture/sofa', 2],
		['furniture/armchair', 2],
		['furniture/lamp', 1]
	],
	shops: [
		['boxes', 2],
		['vending/vending', 2],
		['furniture/cabinet', 2],
		['furniture/sideboard', 1],
		['furniture/plant', 1]
	],
	corridor: [
		['vending/vending', 2],
		['furniture/plant', 2],
		['street/bin', 1]
	],
	offices: [
		['furniture/cabinet', 3],
		['furniture/sideboard', 2],
		['furniture/plant', 2],
		['furniture/sofa', 1],
		['furniture/armchair', 1],
		['furniture/lamp', 1],
		['boxes', 2]
	],
	open: [
		['furniture/sofa', 2],
		['furniture/armchair', 2],
		['furniture/lamp', 1],
		['furniture/cabinet', 1],
		['furniture/sideboard', 2],
		['furniture/plant', 2],
		['boxes', 1]
	],
	hall: [
		['vending/vending', 2],
		['furniture/plant', 2],
		['street/bin', 1],
		['boxes', 1]
	],
	// A depot's bunker (#1074): bare, the rack its one fitting (render/city/depotView).
	bunker: []
};

/**
 * Box spots a floor may take, however big (David, 2026-12-09: halls read as
 * stockrooms with seven to seventeen boxes each). Each spot is one box,
 * sometimes with one on top.
 */
export const MAX_BOX_SPOTS = 2;

const CARTONS: readonly ItemRef[] = ['boxes/open', 'boxes/carton', 'boxes/crate', 'boxes/tote'];
/** Metres between tries along a wall, and the chance each one places something. */
const STEP = 1.6;
const CHANCE = 0.5;
/** Walking room kept round a doorway's middle, past half its width. */
const DOOR_CLEAR = 1.1;
/** Gap between a back and its wall. */
const BACK_GAP = 0.04;

interface Wall {
	readonly a: XZ;
	readonly b: XZ;
	readonly thickness: number;
}

/** What a wall's line covers on plan. */
export const planSpan = ({ a, b }: { readonly a: XZ; readonly b: XZ }) => ({
	x0: Math.min(a[0], b[0]),
	x1: Math.max(a[0], b[0]),
	z0: Math.min(a[1], b[1]),
	z1: Math.max(a[1], b[1])
});

/** Whether all of it is plainly further than `by` from `c`, a hair generous (#4032). */
export const beyond = (s: ReturnType<typeof planSpan>, c: XZ, by: number): boolean =>
	s.x0 > c[0] + by + 1e-6 ||
	s.x1 < c[0] - by - 1e-6 ||
	s.z0 > c[1] + by + 1e-6 ||
	s.z1 < c[1] - by - 1e-6;

type Corners = readonly XZ[];

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

function segmentDistance(p: XZ, a: XZ, b: XZ): number {
	const d = sub(b, a);
	const l2 = dot(d, d);
	const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}

function insidePolygon(poly: readonly XZ[], p: XZ): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, zi] = poly[i]!;
		const [xj, zj] = poly[j]!;
		if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi)
			inside = !inside;
	}
	return inside;
}

const inRect = (r: Rect, p: XZ, m: number) =>
	p[0] > r.x0 - m && p[0] < r.x1 + m && p[1] > r.z0 - m && p[1] < r.z1 + m;

/** A column's half width on plan (interior.ts columnBoxes) and the gap kept from it (m). */
const COLUMN = 0.3 + 0.05;

/** Whether a footprint (centre c, half `hw` along u, half `hd` along n) meets the column at `col` (separating axes). */
function onColumn(c: XZ, u: XZ, n: XZ, hw: number, hd: number, col: XZ): boolean {
	const dx = col[0] - c[0],
		dz = col[1] - c[1];
	// The column's axes: x and z.
	if (Math.abs(dx) >= COLUMN + hw * Math.abs(u[0]) + hd * Math.abs(n[0])) return false;
	if (Math.abs(dz) >= COLUMN + hw * Math.abs(u[1]) + hd * Math.abs(n[1])) return false;
	// The footprint's: u and n.
	const reach = (a: XZ) => COLUMN * (Math.abs(a[0]) + Math.abs(a[1]));
	if (Math.abs(dx * u[0] + dz * u[1]) >= hw + reach(u)) return false;
	if (Math.abs(dx * n[0] + dz * n[1]) >= hd + reach(n)) return false;
	return true;
}

/** The footprint's corners and edge midpoints: an item `w` wide along `u`, `d` deep along `n`. */
function footprintPoints(c: XZ, u: XZ, n: XZ, w: number, d: number): Corners {
	const out: XZ[] = [c];
	for (const su of [-1, 0, 1])
		for (const sn of [-1, 0, 1]) {
			if (su === 0 && sn === 0) continue;
			out.push([
				c[0] + u[0] * su * (w / 2) + n[0] * sn * (d / 2),
				c[1] + u[1] * su * (w / 2) + n[1] * sn * (d / 2)
			]);
		}
	return out;
}

/** True if segment a-b passes through the rectangle round c (half sizes hw along u, hd along n). */
function crosses(a: XZ, b: XZ, c: XZ, u: XZ, n: XZ, hw: number, hd: number): boolean {
	const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const steps = Math.max(1, Math.ceil(len / 0.2));
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const p = sub([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], c);
		if (Math.abs(dot(p, u)) < hw && Math.abs(dot(p, n)) < hd) return true;
	}
	return false;
}

export function furnishFloor(inside: Interior, floor: Floor, rnd: () => number): Placement[] {
	const out: Placement[] = [];
	if (!FURNISHINGS[floor.plan].length) return out;
	const taken: { c: XZ; r: number }[] = [];
	let boxSpots = 0;
	// Every wall as a thick centre line: the outer walls' line is their outside face.
	const walls: Wall[] = [
		...floor.perimeter.map((w) => {
			const off: XZ = [(-w.out[0] * SKIN) / 2, (-w.out[1] * SKIN) / 2];
			return {
				a: [w.a[0] + off[0], w.a[1] + off[1]] as XZ,
				b: [w.b[0] + off[0], w.b[1] + off[1]] as XZ,
				thickness: SKIN
			};
		}),
		...floor.walls.map((w) => ({ a: w.a, b: w.b, thickness: w.thickness }))
	];
	// Doorways' middles, with their half widths.
	const doors: { c: XZ; r: number }[] = [];
	const along = (a: XZ, b: XZ, m: number): XZ => {
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		return [a[0] + ((b[0] - a[0]) * m) / l, a[1] + ((b[1] - a[1]) * m) / l];
	};
	for (const w of floor.perimeter)
		for (const d of w.doors)
			doors.push({ c: along(w.a, w.b, (d.u0 + d.u1) / 2), r: (d.u1 - d.u0) / 2 });
	for (const w of floor.walls)
		for (const g of w.gaps)
			doors.push({ c: along(w.a, w.b, (g.from + g.to) / 2), r: (g.to - g.from) / 2 });
	const core = inside.stair.core;
	// Open wells (#409): their flights, the holes and the rails round them.
	const wells = wellFootprints(inside, inside.floors.indexOf(floor));

	const spans = walls.map(planSpan);
	const fits = (c: XZ, u: XZ, n: XZ, w: number, d: number, own: Wall | null): boolean => {
		const pts = footprintPoints(c, u, n, w, d);
		if (wells.some((r) => inRect(r, c, 0.2))) return false;
		for (const p of pts) {
			if (wells.some((r) => inRect(r, p, 0.2))) return false;
			if (!insidePolygon(floor.outline, p)) return false;
			if (inRect(core, p, 0.6)) return false;
			if (floor.floorHole && inRect(floor.floorHole, p, 0.3)) return false;
		}
		// The footprint against each column's square (0.3 m each way) and a hair,
		// as shapes (#971 S6): its corners and edges' middles alone let a column
		// stand between two of them, a turned plant 7 cm into one.
		for (const col of floor.columns) if (onColumn(c, u, n, w / 2, d / 2, col)) return false;
		const r = Math.hypot(w, d) / 2;
		for (const [i, wall] of walls.entries()) {
			if (wall === own || beyond(spans[i]!, c, r + wall.thickness / 2 + 0.03)) continue;
			if (pts.some((p) => segmentDistance(p, wall.a, wall.b) < wall.thickness / 2 + 0.03))
				return false;
			if (crosses(wall.a, wall.b, c, u, n, w / 2, d / 2)) return false;
		}
		for (const door of doors)
			if (Math.hypot(c[0] - door.c[0], c[1] - door.c[1]) < door.r + DOOR_CLEAR + r * 0.6)
				return false;
		for (const t of taken)
			if (Math.hypot(c[0] - t.c[0], c[1] - t.c[1]) < t.r + r * 0.8) return false;
		return true;
	};
	const place = (item: ItemRef, c: XZ, n: XZ, y: number, w: number, d: number) => {
		out.push({ item, x: c[0], y, z: c[1], yaw: Math.atan2(n[0], n[1]), scale: 1, prop: -1 });
		taken.push({ c, r: Math.hypot(w, d) / 2 });
	};

	const menu = FURNISHINGS[floor.plan];
	const total = menu.reduce((s, [, w]) => s + w, 0);
	const choose = (): ItemRef | 'boxes' => {
		let r = rnd() * total;
		for (const [item, w] of menu) if ((r -= w) < 0) return item;
		return menu[0]![0];
	};

	// Faces to stand against: each wall's room side(s).
	const faces: { wall: Wall; a: XZ; b: XZ; n: XZ }[] = [];
	for (const wall of walls) {
		const d = sub(wall.b, wall.a);
		const l = Math.hypot(d[0], d[1]);
		if (l < 1.5) continue;
		const left: XZ = [-d[1] / l, d[0] / l];
		for (const n of [left, [-left[0], -left[1]] as XZ]) {
			// Only the side that faces into the floor.
			const mid: XZ = [
				(wall.a[0] + wall.b[0]) / 2 + n[0] * 0.6,
				(wall.a[1] + wall.b[1]) / 2 + n[1] * 0.6
			];
			if (insidePolygon(floor.outline, mid)) faces.push({ wall, a: wall.a, b: wall.b, n });
		}
	}

	for (const f of faces) {
		const d = sub(f.b, f.a);
		const l = Math.hypot(d[0], d[1]);
		const u: XZ = [d[0] / l, d[1] / l];
		for (let s = 0.8 + rnd() * STEP; s < l - 0.8; s += STEP) {
			if (rnd() > CHANCE) continue;
			const choice = choose();
			// The occasional box, not a stockroom (#331): most spots that would take one stay bare.
			if (choice === 'boxes' && rnd() >= BOX_DENSITY) continue;
			if (choice === 'boxes' && boxSpots >= MAX_BOX_SPOTS) continue;
			const item = choice === 'boxes' ? CARTONS[Math.floor(rnd() * CARTONS.length)]! : choice;
			const [w, h, dep] = itemSize(item);
			const off = f.wall.thickness / 2 + BACK_GAP + dep / 2;
			const c: XZ = [f.a[0] + u[0] * s + f.n[0] * off, f.a[1] + u[1] * s + f.n[1] * off];
			if (!fits(c, u, f.n, w, dep, f.wall)) continue;
			place(item, c, f.n, floor.y, w, dep);
			if (choice === 'boxes') boxSpots++;
			if (choice === 'boxes' && rnd() < 0.3) {
				// A carton on top, turned a little.
				const top = rnd() < 0.5 ? 'boxes/cube' : 'boxes/tote';
				const turn = (rnd() - 0.5) * 0.5;
				// Turned, its corners reach back further: out from the wall by as
				// much, so none goes into it (#971 S6: a tote stood 3 cm in).
				const [tw, , td] = itemSize(top);
				const reach = (tw / 2) * Math.abs(Math.sin(turn)) + (td / 2) * Math.abs(Math.cos(turn));
				const shift = Math.max(0, f.wall.thickness / 2 + BACK_GAP + reach - off);
				const under = out.at(-1)!;
				out.push({
					...under,
					item: top,
					x: under.x + f.n[0] * shift,
					y: floor.y + h,
					z: under.z + f.n[1] * shift,
					yaw: under.yaw + turn
				});
			}
			if (item === 'furniture/sideboard' && rnd() < 0.6) {
				// A television on it, against the wall.
				const tv = 'furniture/tv';
				const back = f.wall.thickness / 2 + BACK_GAP + itemSize(tv)[2] / 2;
				out.push({
					item: tv,
					x: f.a[0] + u[0] * s + f.n[0] * back,
					y: floor.y + h,
					z: f.a[1] + u[1] * s + f.n[1] * back,
					yaw: Math.atan2(f.n[0], f.n[1]),
					scale: 1,
					prop: -1
				});
			}
			if (item === 'furniture/sofa' && rnd() < 0.7) {
				// A low table in front of it.
				const [tw, , td] = itemSize('furniture/table');
				const t = off + dep / 2 + 0.45 + td / 2;
				const tc: XZ = [f.a[0] + u[0] * s + f.n[0] * t, f.a[1] + u[1] * s + f.n[1] * t];
				if (fits(tc, u, f.n, tw, td, null)) place('furniture/table', tc, f.n, floor.y, tw, td);
			}
		}
	}
	return out;
}

/**
 * Every floor of a building, furnished. The view, the pickups (#361) and the
 * checks all ask for the same building's: it is furnished once a building
 * (#675), and the list is shared, so treat it as read-only.
 */
export function furnishInterior(inside: Interior): Placement[] {
	const steps = furnishInteriorSteps(inside);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/** `furnishInterior` a floor a `next()` (#675), for work spread over frames. The same list. */
export function* furnishInteriorSteps(inside: Interior): Generator<void, Placement[], void> {
	const done = furnished.get(inside);
	if (done) return done;
	const rnd = seeded(inside.seed * 31 + 318);
	const out: Placement[] = [];
	for (const floor of inside.floors) {
		out.push(...furnishFloor(inside, floor, rnd));
		yield;
	}
	// Another caller may have finished it meanwhile: theirs is the one kept, the same.
	const kept = furnished.get(inside);
	if (kept) return kept;
	furnished.set(inside, out);
	return out;
}
const furnished = new WeakMap<Interior, Placement[]>();
