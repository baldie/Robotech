/**
 * The Miss Macross billboard (#271): one big painted board on a roof by the boulevard,
 * and a few posters of the same pageant pasted on blank walls at street level.
 * Standard since David kept it (2026-12-09); `?billboard=off` drops it.
 *
 * Miss Macross is the pageant held in Macross City in 2009 (Canon.md); the
 * game is set after it, so the board is one still up from it. Lettering and
 * an abstract sunburst only: no character, no likeness, nothing from the show
 * (render/city/billboardView.ts draws it).
 *
 * Engine-free and drawn from the layout alone, so the same city seed puts it
 * in the same place. Nothing here touches cityLayout: with the toggle off the
 * city is exactly as before.
 */
import {
	AIRSPACE,
	CITY,
	hitsSpan,
	SIDEWALK,
	type Building,
	type CityLayout,
	type Rect
} from './layout';
import { streetDoorsOf } from './interior';

/** A flat board: its foot's centre, facing out along `yaw` (0 = +z), like a Sign. */
export interface WallBoard {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly width: number;
	readonly height: number;
	/** The building it stands on or hangs on. */
	readonly building: number;
}

export interface MissMacross {
	readonly billboard: WallBoard | null;
	readonly posters: readonly WallBoard[];
}

/**
 * Where it goes, by hand (#439 writes the general placement rules). The fighter
 * comes in through the ceiling near the -x end and flies down the boulevard
 * toward the window wall (+x). The board stands on legs on a flat roof beside
 * the boulevard, at the roof's -x edge, facing the approach: the lowest such
 * roof a little way past `fromX` that nothing taller hides for `sight` metres in front.
 * On a roof rather than a wall because a wall facing -x is in the shadow of the
 * building across the cross street until the pilot is nearly at it.
 */
export const BILLBOARD = {
	/** The lowest roof between here and `stretch` metres on takes it: 400 m on from the ceiling hole. */
	fromX: CITY.x0 + 560,
	stretch: 500,
	/** Never behind this: the ceiling hole is at about CITY.x0 + 160. */
	minX: CITY.x0 + 300,
	width: 20,
	height: 10,
	/** Its legs: the board's bottom edge above the roof. */
	legs: 3,
	/** How far in from the roof's edge its face stands, as a roof sign's. */
	back: 1.5,
	/** Kept between its ends and the roof's sides. */
	inset: 1,
	/** How far back up the boulevard no roof stands above its bottom edge. */
	sight: 300,
	/** Clear air in front of it that the elevated highway may not cross. */
	clear: 60
} as const;

/** The highest anything on a roof may reach (layout.ts MAX_TOP). */
const MAX_TOP = CITY.ceiling - CITY.girderDepth - AIRSPACE;

/** The street-level posters: square, at a pedestrian's eye, on walls with no shopfront. */
export const POSTER = {
	size: 2.2,
	lift: 1.2,
	count: 3,
	/** Only walls within this far along the boulevard from the billboard. */
	reach: 260,
	/** Kept clear of a street door's side. */
	doorClear: 1
} as const;

export function missMacross(layout: CityLayout): MissMacross {
	const boulevard = layout.streets.find((s) => s.median > 0);
	if (!boulevard) return { billboard: null, posters: [] };
	const billboard = placeBillboard(layout, boulevard.at, boulevard.width);
	const posters = billboard ? placePosters(layout, boulevard.at, boulevard.width, billboard.x) : [];
	return { billboard, posters };
}

/** The z of the boulevard's two building lines, the sidewalks' far edges. */
function frontLines(at: number, width: number) {
	return { south: at - width / 2 - SIDEWALK, north: at + width / 2 + SIDEWALK };
}

function placeBillboard(layout: CityLayout, at: number, width: number): WallBoard | null {
	// Machinery 4 m behind its legs is too near; on a city with no roof that clear
	// (the headhouses grew with the open stairs, #533, and the props moved round them), 3 m.
	return placeBillboardClear(layout, at, width, 4) ?? placeBillboardClear(layout, at, width, 3);
}

function placeBillboardClear(
	layout: CityLayout,
	at: number,
	width: number,
	behind: number
): WallBoard | null {
	const { south, north } = frontLines(at, width);
	const { width: w, height: h, legs, back, inset } = BILLBOARD;
	const found: WallBoard[] = [];
	layout.buildings.forEach((b, i) => {
		const base = b.parts[0]!;
		const top = b.parts.at(-1)!;
		// Beside the boulevard, a flat roof with nothing landing on it.
		const onNorth = Math.abs(base.z0 - north) < 0.5;
		const onSouth = Math.abs(base.z1 - south) < 0.5;
		if (!onNorth && !onSouth) return;
		// A prefab's roof (#1295) is its model's: nothing stands on it.
		if (b.prefab) return;
		if (top.shape !== 'box' || b.roof === 'pad' || b.roof === 'glass' || b.roof === 'dome') return;
		if (top.z1 - top.z0 < w + inset * 2) return;
		const y = top.y1 + legs;
		if (y + h > MAX_TOP) return;
		// The end nearest the boulevard.
		const z = onNorth ? top.z0 + inset + w / 2 : top.z1 - inset - w / 2;
		const board: WallBoard = {
			x: top.x0 + back,
			y,
			z,
			yaw: -Math.PI / 2,
			width: w,
			height: h,
			building: i
		};
		if (board.x < BILLBOARD.minX) return;
		if (shade(layout, i, board) > y) return;
		if (cluttered(layout, top, board, behind)) return;
		if (blocked(layout, board)) return;
		found.push(board);
	});
	if (!found.length) return null;
	// The lowest roof in the stretch past fromX, nearest the street's life; else the nearest past it.
	const ahead = found.filter((f) => f.x >= BILLBOARD.fromX);
	const stretch = ahead.filter((f) => f.x <= BILLBOARD.fromX + BILLBOARD.stretch);
	if (stretch.length) return stretch.sort((a, b) => a.y - b.y || a.x - b.x)[0]!;
	if (ahead.length) return ahead.sort((a, b) => a.x - b.x)[0]!;
	return found.sort((a, b) => b.x - a.x)[0]!;
}

/**
 * The tallest roof in the board's line of sight back up the boulevard: every
 * other building standing in the strip `sight` metres in front of its face.
 */
function shade(layout: CityLayout, self: number, b: WallBoard): number {
	let top = 0;
	layout.buildings.forEach((other, i) => {
		if (i === self) return;
		for (const p of other.parts) {
			if (p.x1 < b.x - BILLBOARD.sight || p.x0 > b.x) continue;
			if (p.z1 < b.z - b.width / 2 || p.z0 > b.z + b.width / 2) continue;
			top = Math.max(top, p.y1);
		}
	});
	return top;
}

/** Its roof already has a sign, or machinery where its legs stand. */
function cluttered(
	layout: CityLayout,
	top: Rect & { y1: number },
	b: WallBoard,
	behind: number
): boolean {
	const z0 = b.z - b.width / 2 - 1,
		z1 = b.z + b.width / 2 + 1;
	const onRoof = (x: number, z: number) => x >= top.x0 && x <= top.x1 && z >= top.z0 && z <= top.z1;
	if (layout.signs.some((s) => s.roof && onRoof(s.x, s.z))) return true;
	return layout.props.some(
		(p) =>
			Math.abs(p.y - top.y1) < 0.01 &&
			p.kind !== 'rail' &&
			p.x < b.x + behind &&
			p.x > top.x0 - 1 &&
			p.z > z0 - 2 &&
			p.z < z1 + 2
	);
}

/** The elevated highway's deck or a walkway stands in front of it. */
function blocked(layout: CityLayout, b: WallBoard): boolean {
	const before: Rect = {
		x0: b.x - BILLBOARD.clear,
		x1: b.x,
		z0: b.z - b.width / 2,
		z1: b.z + b.width / 2
	};
	const road = layout.highway;
	if (road?.spans.some((s) => hitsSpan(s, road.width + 6, before))) return true;
	return layout.bridges.some(
		(r) =>
			r.y > b.y - 6 && r.x1 >= before.x0 && r.x0 <= b.x && r.z1 >= before.z0 && r.z0 <= before.z1
	);
}

function placePosters(layout: CityLayout, at: number, width: number, nearX: number): WallBoard[] {
	const { south, north } = frontLines(at, width);
	const { size, lift, reach, count } = POSTER;
	const walls: { b: Building; i: number; yaw: number; z: number }[] = [];
	layout.buildings.forEach((b, i) => {
		const base = b.parts[0]!;
		if (base.shape !== 'box' || base.shops) return;
		if (Math.abs((base.x0 + base.x1) / 2 - nearX) > reach) return;
		if (base.x1 - base.x0 < size * 3) return;
		if (Math.abs(base.z1 - south) < 0.5) walls.push({ b, i, yaw: 0, z: base.z1 });
		else if (Math.abs(base.z0 - north) < 0.5) walls.push({ b, i, yaw: Math.PI, z: base.z0 });
	});
	walls.sort(
		(a, b) =>
			Math.abs((a.b.parts[0]!.x0 + a.b.parts[0]!.x1) / 2 - nearX) -
			Math.abs((b.b.parts[0]!.x0 + b.b.parts[0]!.x1) / 2 - nearX)
	);
	const posters: WallBoard[] = [];
	for (const wall of walls) {
		if (posters.length >= count) break;
		const base = wall.b.parts[0]!;
		const doors = streetDoorsOf(layout, wall.i).filter((d) => Math.abs(d.a[1] - wall.z) < 0.5);
		const half = size / 2 + POSTER.doorClear;
		const free = (x: number) =>
			doors.every((d) => {
				const lo = Math.min(d.a[0], d.b[0]),
					hi = Math.max(d.a[0], d.b[0]);
				return x + half < lo || x - half > hi;
			});
		// Its middle, or a third along either way, whichever misses the doors.
		const span = base.x1 - base.x0;
		const mid = (base.x0 + base.x1) / 2;
		const x = [mid, mid - span / 3, mid + span / 3].find(free);
		if (x === undefined) continue;
		posters.push({
			x,
			y: base.y0 + lift,
			z: wall.z,
			yaw: wall.yaw,
			width: size,
			height: size,
			building: wall.i
		});
	}
	return posters;
}
