// Relief on the towers and downtown (#1052): the checks behind
// towerRelief.test.ts (a seeded sample) and towerRelief.sweep.test.ts (every
// seed of the sweep). Every piece, on every facade it stands on (with and
// without shops, with and without a tall lobby, in every dress): no pane of
// its wall covered; within its wall's ends and under its top, but a crown,
// which rings the roof from just outside its walls and never over anything on
// it; clear of every street door, door up a storey, poster, sign, old awning,
// building and tram stair; nothing low over the sidewalk; no crown past the
// airspace under the girders; neighbours dressed apart; the same relief for
// the same city; and none with the switch off.
import { expect } from 'vitest';
import { keepOuts, type Extent } from './acUnits';
import { GATHER_SLACK, reachOf } from './budget';
import { windowRects } from './facade';
import { itemSize, itemTriangles } from './kits';
import { CITY, MAX_TOP, SIDEWALK, type CityLayout } from './layout';
import { levelsOf, macrossCity, tramStairRects } from './levels';
import { streetDoorsOf } from './interior';
import { facesEye, pieceExtent, RELIEF, signedBuildings, type ReliefPiece } from './relief';
import { facetsOf, wallTopAt } from './stairFrame';
import { hasTallLobby } from './tallLobby';
import {
	cityTowers,
	outsideFootprint,
	TOWER_DRESSES,
	TOWER_RELIEF,
	towerLooks,
	type TowerLook
} from './towerRelief';

export interface TowerCity {
	readonly layout: CityLayout;
	readonly pieces: readonly ReliefPiece[];
	readonly looks: ReadonlyMap<number, TowerLook>;
}

export function towerCity(seed: number): TowerCity {
	const layout = macrossCity(seed);
	return { layout, pieces: cityTowers(layout), looks: towerLooks(layout) };
}

const E = 0.02;
const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - E && a1 > b0 + E;
const meets = (a: Extent, b: Extent) =>
	a.x0 < b.x1 - 1e-6 &&
	a.x1 > b.x0 + 1e-6 &&
	a.y0 < b.y1 - 1e-6 &&
	a.y1 > b.y0 + 1e-6 &&
	a.z0 < b.z1 - 1e-6 &&
	a.z1 > b.z0 + 1e-6;

/** A piece's kind of wall: its shape and facade, whether it has shops and a tall lobby. */
export function towerWallKind(layout: CityLayout, p: ReliefPiece): string {
	const b = layout.buildings[p.building]!;
	const part = b.parts[p.part]!;
	const lobby = p.part === 0 && hasTallLobby(b);
	return `${part.shape}/${part.facade}${part.shops ? '/shops' : ''}${lobby ? '/lobby' : ''}`;
}

/** Every pane of a wall (world y), from the glass table itself. */
function panesOf(layout: CityLayout, p: ReliefPiece) {
	const b = layout.buildings[p.building]!;
	const part = b.parts[p.part]!;
	const f = facetsOf(part, () => false)[p.face]!;
	const ground = Math.min(...b.parts.map((q) => q.y0));
	const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	const top = f.faceTop - ground;
	const lobby = p.part === 0 && hasTallLobby(b);
	return {
		f,
		length,
		ground,
		panes: windowRects(
			part.facade,
			part.shops,
			f.u0,
			f.u0 + length * f.uScale,
			0,
			top,
			top,
			lobby,
			f.uEnd
		).map((r) => ({
			u0: (r.u0 - f.u0) / f.uScale,
			u1: (r.u1 - f.u0) / f.uScale,
			y0: ground + r.y0,
			y1: ground + r.y1
		}))
	};
}

/**
 * Every piece where it should stand. `doors`: also against the street doors
 * of these buildings (interior plans: slow, so the sample passes a few).
 */
export function expectTowers(city: TowerCity, doors: 'all' | readonly number[] = []): void {
	const { layout, pieces, looks } = city;
	const avoid = keepOuts(layout);
	const stairs = tramStairRects(levelsOf(layout).tram, 0.5);
	const signed = signedBuildings(layout);
	const doorsOf = new Map<number, ReturnType<typeof streetDoorsOf>>();
	for (const p of pieces) {
		const b = layout.buildings[p.building]!;
		const part = b.parts[p.part]!;
		const look = looks.get(p.building);
		const at = `${p.placement.item} on ${towerWallKind(layout, p)} building ${p.building} part ${p.part} wall ${p.face}`;
		expect(look, `${at}: wears no tower relief`).toBeDefined();
		expect(b.depot, at).toBeFalsy();
		expect(part.shape, at).not.toBe('cylinder');
		// Fins and bands on the walls that wear them, in the building's dress.
		if (p.kind === 'fin' || p.kind === 'band') {
			expect(look!.parts[p.part], at).toBe(true);
			expect(look!.dress, at).not.toBe(p.kind === 'fin' ? 'bands' : 'fins');
		} else {
			expect(['canopy', 'crown'], at).toContain(p.kind);
			expect(look!.tower, `${at}: a canopy or crown off a tower`).toBe(true);
		}
		const { f, length, ground, panes } = panesOf(layout, p);
		expect(p.out[0], at).toBeCloseTo(f.out[0], 9);
		expect(p.out[1], at).toBeCloseTo(f.out[1], 9);
		expect(Math.sin(p.placement.yaw), at).toBeCloseTo(f.out[0], 6);
		expect(Math.cos(p.placement.yaw), at).toBeCloseTo(f.out[1], 6);
		const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
		const end = (s: number) => wallTopAt(part, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
		if (p.kind === 'crown') {
			// On the highest part, a box's, all round its top; never over the roof, nor past the airspace.
			const top = b.parts.reduce((t, q) => (q.y1 > t.y1 ? q : t), b.parts[0]!);
			expect(part, at).toBe(top);
			expect(part.shape, at).toBe('box');
			expect(signed.has(p.building), `${at}: on a signed shop`).toBe(false);
			expect(p.up[1], at).toBeCloseTo(part.y1 + look!.crownHeight, 6);
			expect(p.up[1], `${at}: into the girders' airspace`).toBeLessThanOrEqual(MAX_TOP);
			expect(p.up[0], at).toBeCloseTo(part.y1 - TOWER_RELIEF.crownLap, 6);
			expect(p.along[0], at).toBeLessThan(0);
			expect(p.along[1], at).toBeGreaterThan(length);
			const box = pieceExtent(f, dir, p.along, p.up, p.depth);
			expect(outsideFootprint(part, box), `${at}: over its roof`).toBe(true);
			// Nothing on the roof under it: the headhouse, the helipad's props, a beacon, a mast.
			const onRoof = layout.props.find(
				(q) =>
					Math.abs(q.y - part.y1) < 1e-6 &&
					q.x > box.x0 &&
					q.x < box.x1 &&
					q.z > box.z0 &&
					q.z < box.z1
			);
			expect(onRoof, `${at}: over a roof's ${onRoof?.kind}`).toBeUndefined();
		} else {
			expect(p.along[0], at).toBeGreaterThanOrEqual(-1e-6);
			expect(p.along[1], at).toBeLessThanOrEqual(length + 1e-6);
			expect(p.up[1], at).toBeLessThanOrEqual(Math.min(end(p.along[0]), end(p.along[1])) + 1e-6);
		}
		expect(p.up[0], at).toBeGreaterThanOrEqual(part.y0 - 1e-6);
		// Its placement is its box: the item's size at its stretch and tall.
		const [w, h, d] = itemSize(p.placement.item);
		expect(p.placement.scale, at).toBe(1);
		expect(w * (p.placement.stretch ?? 1), at).toBeCloseTo(p.along[1] - p.along[0], 6);
		expect(h * (p.placement.tall ?? 1), at).toBeCloseTo(p.up[1] - p.up[0], 6);
		expect(d, at).toBeCloseTo(p.depth, 6);
		expect(p.placement.y, at).toBeCloseTo(p.up[0], 9);
		const mid = (p.along[0] + p.along[1]) / 2;
		expect(p.placement.x, at).toBeCloseTo(f.a[0] + dir[0] * mid + f.out[0] * RELIEF.off, 6);
		expect(p.placement.z, at).toBeCloseTo(f.a[1] + dir[1] * mid + f.out[1] * RELIEF.off, 6);
		// No pane of its wall covered, by a hair or more.
		const covered = panes.find(
			(r) => overlap(p.along[0], p.along[1], r.u0, r.u1) && overlap(p.up[0], p.up[1], r.y0, r.y1)
		);
		expect(covered, `${at}: covers a pane`).toBeUndefined();
		// A canopy over the street storey, under the first row of windows; nothing lower.
		if (p.kind === 'canopy') expect(p.up[0], at).toBeCloseTo(ground + TOWER_RELIEF.canopyAt, 6);
		expect(p.up[0], `${at}: low over the sidewalk`).toBeGreaterThanOrEqual(ground + 3.3);
		expect(p.depth, at).toBeLessThan(SIDEWALK / 2);
		const box = pieceExtent(f, dir, p.along, p.up, p.depth);
		const story = avoid.find((e) => meets(box, e));
		expect(story, `${at}: in front of a story place`).toBeUndefined();
		for (const a of layout.awnings) {
			const near = Math.hypot(a.x - (box.x0 + box.x1) / 2, a.z - (box.z0 + box.z1) / 2);
			if (near > a.width / 2 + Math.max(8, length)) continue;
			const c = Math.cos(a.yaw),
				sn = Math.sin(a.yaw);
			const hx = Math.abs(c) * (a.width / 2) + Math.abs(sn) * a.depth;
			const hz = Math.abs(sn) * (a.width / 2) + Math.abs(c) * a.depth;
			expect(
				meets(box, {
					x0: a.x - hx,
					x1: a.x + hx,
					y0: a.y - a.drop,
					y1: a.y,
					z0: a.z - hz,
					z1: a.z + hz
				}),
				`${at}: through an awning`
			).toBe(false);
		}
		for (const r of stairs)
			expect(
				box.x0 < r.x1 && box.x1 > r.x0 && box.z0 < r.z1 && box.z1 > r.z0,
				`${at}: over a tram stair`
			).toBe(false);
		if (doors === 'all' || doors.includes(p.building)) {
			let list = doorsOf.get(p.building);
			if (!list) doorsOf.set(p.building, (list = streetDoorsOf(layout, p.building)));
			for (const door of list) {
				const dx0 = Math.min(door.a[0], door.b[0]),
					dx1 = Math.max(door.a[0], door.b[0]),
					dz0 = Math.min(door.a[1], door.b[1]),
					dz1 = Math.max(door.a[1], door.b[1]);
				const doorBox: Extent = {
					x0: dx0 - 0.05 + Math.min(0, door.out[0]) * 1.5,
					x1: dx1 + 0.05 + Math.max(0, door.out[0]) * 1.5,
					y0: door.y0,
					y1: door.y1,
					z0: dz0 - 0.05 + Math.min(0, door.out[1]) * 1.5,
					z1: dz1 + 0.05 + Math.max(0, door.out[1]) * 1.5
				};
				expect(meets(box, doorBox), `${at}: across a door`).toBe(false);
			}
		}
	}
}

/** Neighbours never wear the same dress while another was free. */
export function expectTowerVariety(city: TowerCity): void {
	const { layout, looks } = city;
	const touches = (a: number, b: number) => {
		const p = layout.buildings[a]!.lot,
			q = layout.buildings[b]!.lot;
		return p.x0 <= q.x1 + 1 && q.x0 <= p.x1 + 1 && p.z0 <= q.z1 + 1 && q.z0 <= p.z1 + 1;
	};
	const ids = [...looks.keys()].sort((a, b) => a - b);
	for (const id of ids) {
		const before = new Set(
			ids.filter((o) => o < id && touches(o, id)).map((o) => looks.get(o)!.dress)
		);
		if (before.size < TOWER_DRESSES.length)
			expect(before.has(looks.get(id)!.dress), `building ${id}: dressed as a neighbour`).toBe(
				false
			);
	}
}

/** The same city, the same relief. */
export function expectTowersSteady(seed: number, pieces: readonly ReliefPiece[]): void {
	const again = cityTowers(macrossCity(seed));
	expect(again.length).toBe(pieces.length);
	for (let i = 0; i < pieces.length; i += Math.max(1, Math.floor(pieces.length / 200)))
		expect(again[i]!.placement).toEqual(pieces[i]!.placement);
}

/** Coverage over one city or many: what kinds of wall, dress and piece wore the towers' relief. */
export function towerCoverage(
	city: TowerCity,
	into: { walls: Set<string>; kinds: Set<string>; dresses: Set<string> }
): void {
	const dressed = new Set<number>();
	for (const p of city.pieces) {
		into.kinds.add(p.kind);
		if (p.kind === 'fin' || p.kind === 'band') {
			into.walls.add(towerWallKind(city.layout, p));
			dressed.add(p.building);
		}
	}
	for (const id of dressed) into.dresses.add(city.looks.get(id)!.dress);
}

/** The towers' caps in the worst street frame (the spec's D): on top of the low rise's 35,000 and 15,000. */
export const TOWER_CAP = {
	desktop: { triangles: 25_000, items: 15 },
	lowPower: { triangles: 10_000, items: 8 }
} as const;

/** Both together (the spec's D: 60,000 and 25,000). */
export const ALL_RELIEF_CAP = {
	desktop: { triangles: 60_000 },
	lowPower: { triangles: 25_000 }
} as const;

/**
 * What the view uploads from an eye: every piece within its reach and the
 * gather's slack, a wall's only if it faces the eye, a crown's from any side
 * (render/city/reliefView): their triangles and how many items (draw calls).
 */
export function towerFrame(
	pieces: readonly ReliefPiece[],
	eye: readonly [number, number, number],
	lowPower: boolean
): { triangles: number; items: number } {
	let triangles = 0;
	const items = new Set<string>();
	for (const p of pieces) {
		const r = reachOf(p.placement.item, lowPower) + GATHER_SLACK;
		const dx = p.placement.x - eye[0],
			dy = p.placement.y - eye[1],
			dz = p.placement.z - eye[2];
		if (dx * dx + dy * dy + dz * dz > r * r) continue;
		if (p.kind !== 'crown' && !facesEye(p, { x: eye[0], z: eye[2] }, GATHER_SLACK)) continue;
		triangles += itemTriangles(p.placement.item);
		items.add(p.placement.item);
	}
	return { triangles, items: items.size };
}

/** The worst frame of a city's pieces over eyes `step` metres apart, at street height and a fighter's. */
export function worstTowers(
	pieces: readonly ReliefPiece[],
	lowPower: boolean,
	step = 40,
	heights: readonly number[] = [2]
): { triangles: number; items: number; at: [number, number, number] } {
	let worst = { triangles: 0, items: 0, at: [0, 0, 0] as [number, number, number] };
	// What `towerFrame` asks of every piece from every eye, worked out once for them all (#4032).
	const kinds = [...new Set(pieces.map((p) => p.placement.item))];
	const costs = kinds.map(itemTriangles);
	const reaches = kinds.map((item) => reachOf(item, lowPower) + GATHER_SLACK);
	const drawn = pieces.map((p) => {
		const kind = kinds.indexOf(p.placement.item);
		const { x, y, z } = p.placement;
		const reach = reaches[kind]!;
		return { p, x, y, z, kind, reach, far: reach * reach };
	});
	const frame = (ex: number, ey: number, ez: number) => {
		let triangles = 0;
		const items = new Set<number>();
		for (const { p, x, y, z, kind, reach, far } of drawn) {
			const dx = x - ex;
			if (dx > reach || dx < -reach) continue;
			const dy = y - ey,
				dz = z - ez;
			if (dx * dx + dy * dy + dz * dz > far) continue;
			if (p.kind !== 'crown' && !facesEye(p, { x: ex, z: ez }, GATHER_SLACK)) continue;
			triangles += costs[kind]!;
			items.add(kind);
		}
		return { triangles, items: items.size };
	};
	for (const y of heights)
		for (let x = CITY.x0; x <= CITY.x1; x += step)
			for (let z = CITY.z0; z <= CITY.z1; z += step) {
				const f = frame(x, y, z);
				if (f.triangles > worst.triangles) worst = { ...f, at: [x, y, z] };
				else if (f.items > worst.items) worst = { ...worst, items: f.items };
			}
	return worst;
}

/** Every relief item the towers use, for the box and kit checks. */
export const TOWER_ITEMS = [
	TOWER_RELIEF.fin,
	TOWER_RELIEF.band,
	TOWER_RELIEF.canopy,
	TOWER_RELIEF.crown
] as const;
