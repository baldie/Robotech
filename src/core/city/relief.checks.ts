// Kit relief on the low-rise walls (#1051): the checks behind relief.test.ts
// (a seeded sample) and relief.sweep.test.ts (every seed of the sweep). Every
// piece, on every facade it stands on (with and without shops, with and
// without a tall lobby, at either end of its wall, in every dress): its pane
// whole and uncovered, its opening round that pane within 2 cm; clear of
// every street door, door up a storey, poster, sign and the old awnings, of
// every building and of the tram's stairs; nothing over the sidewalk under a
// shopfront's height; only on the low-rise walls off downtown; the same
// relief for the same city; and none with the switch off.
import { expect } from 'vitest';
import { keepOuts, type Extent } from './acUnits';
import { GATHER_SLACK, reachOf } from './budget';
import { windowRects } from './facade';
import {
	itemSize,
	itemTriangles,
	JS_PLAIN_SHOPFRONTS,
	JS_SHOPFRONTS,
	PROCEDURAL_ITEMS
} from './kits';
import {
	CITY,
	SIDEWALK,
	SIGN_PARTNERS,
	WHITE_DRAGON,
	withOldSigns,
	type CityLayout,
	type SignLabel
} from './layout';
import { levelsOf, tramStairRects } from './levels';
import { macrossCity } from './levels';
import { streetDoorsOf } from './interior';
import {
	cityRelief,
	DRESSES,
	facesEye,
	pieceExtent,
	RELIEF,
	shopLabels,
	signedBuildings,
	boxTriangles,
	RELIEF_BOXES,
	reliefGeometry,
	wearsRelief,
	type ReliefPiece
} from './relief';
import { facetsOf, wallTopAt } from './stairFrame';
import { hasTallLobby } from './tallLobby';

export interface ReliefCity {
	readonly layout: CityLayout;
	readonly pieces: readonly ReliefPiece[];
}

export function reliefCity(seed: number): ReliefCity {
	const layout = macrossCity(seed);
	return { layout, pieces: cityRelief(layout) };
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

/** A piece's kind of wall: its facade, whether it has shops and a tall lobby. */
export function wallKind(layout: CityLayout, p: ReliefPiece): string {
	const b = layout.buildings[p.building]!;
	const part = b.parts[p.part]!;
	const lobby = p.part === 0 && hasTallLobby(b);
	return `${part.shape}/${part.facade}${part.shops ? '/shops' : ''}${lobby ? '/lobby' : ''}`;
}

/** Every pane of a wall (world y), as the glass reads them, from the table itself. */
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
 * Every piece where it should stand, the whole city's list. `doors`: also
 * against the street doors of these buildings (interior plans: slow, so the
 * sample passes a few and the sweep all).
 */
export function expectRelief(city: ReliefCity, doors: 'all' | readonly number[] = []): void {
	const { layout, pieces } = city;
	const avoid = keepOuts(layout);
	const stairs = tramStairRects(levelsOf(layout).tram, 0.5);
	const wears = new Map<number, boolean>();
	const wearing = (id: number) => {
		let w = wears.get(id);
		if (w === undefined) wears.set(id, (w = wearsRelief(layout, id)));
		return w;
	};
	const doorsOf = new Map<number, ReturnType<typeof streetDoorsOf>>();
	for (const p of pieces) {
		const b = layout.buildings[p.building]!;
		const part = b.parts[p.part]!;
		const at = `${p.placement.item} on ${wallKind(layout, p)} building ${p.building} part ${p.part} wall ${p.face}`;
		// Only on the low rise, off downtown; a drum none, a chamfer its shopfronts only.
		expect(wearing(p.building), at).toBe(true);
		expect(b.depot, at).toBeFalsy();
		expect(
			Math.max(...b.parts.map((q) => q.y1)) - Math.min(...b.parts.map((q) => q.y0)),
			at
		).toBeLessThanOrEqual(RELIEF.maxHeight + 1e-6);
		expect(part.shape, at).not.toBe('cylinder');
		if (part.shape === 'chamfer') expect(p.kind, at).toBe('shop');
		const { f, length, panes } = panesOf(layout, p);
		// On its wall, facing out of it, within its ends and under its real top.
		expect(p.out[0], at).toBeCloseTo(f.out[0], 9);
		expect(p.out[1], at).toBeCloseTo(f.out[1], 9);
		expect(Math.sin(p.placement.yaw), at).toBeCloseTo(f.out[0], 6);
		expect(Math.cos(p.placement.yaw), at).toBeCloseTo(f.out[1], 6);
		expect(p.along[0], at).toBeGreaterThanOrEqual(-1e-6);
		expect(p.along[1], at).toBeLessThanOrEqual(length + 1e-6);
		const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
		const end = (s: number) => wallTopAt(part, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
		expect(p.up[1], at).toBeLessThanOrEqual(Math.min(end(p.along[0]), end(p.along[1])) + 1e-6);
		expect(p.up[0], at).toBeGreaterThanOrEqual(part.y0 - 1e-6);
		// Its placement is its box: the item's size at its scale and stretch.
		const [w, h, d] = itemSize(p.placement.item);
		const s = p.placement.scale;
		expect(w * s * (p.placement.stretch ?? 1), at).toBeCloseTo(p.along[1] - p.along[0], 6);
		expect(h * s, at).toBeCloseTo(p.up[1] - p.up[0], 6);
		expect(d * s, at).toBeCloseTo(p.depth, 6);
		expect(p.placement.y, at).toBeCloseTo(p.up[0], 9);
		const mid = (p.along[0] + p.along[1]) / 2;
		const centred = p.kind === 'shop' || p.kind === 'balcony';
		const off = RELIEF.off + (centred ? p.depth / 2 : 0);
		expect(p.placement.x, at).toBeCloseTo(f.a[0] + dir[0] * mid + f.out[0] * off, 6);
		expect(p.placement.z, at).toBeCloseTo(f.a[1] + dir[1] * mid + f.out[1] * off, 6);
		// No pane of its wall covered, by a hair or more.
		const covered = panes.find(
			(r) => overlap(p.along[0], p.along[1], r.u0, r.u1) && overlap(p.up[0], p.up[1], r.y0, r.y1)
		);
		expect(covered, `${at}: covers a pane`).toBeUndefined();
		// Its pane: whole, a real pane of the table, and its opening round it within 2 cm.
		if (p.kind !== 'ledge') {
			expect(p.pane, at).toBeDefined();
			const pane = p.pane!;
			const real = panes.find(
				(r) =>
					Math.abs(r.u0 - pane.along[0]) < 1e-6 &&
					Math.abs(r.u1 - pane.along[1]) < 1e-6 &&
					Math.abs(r.y0 - pane.up[0]) < 1e-6 &&
					Math.abs(r.y1 - pane.up[1]) < 1e-6
			);
			expect(real, `${at}: its pane is not one of its wall's`).toBeDefined();
			const spans = p.along[0] <= pane.along[0] + E && p.along[1] >= pane.along[1] - E;
			const clipped = p.along[0] <= 1e-6 || p.along[1] >= length - 1e-6;
			if (p.kind === 'head') {
				expect(Math.abs(p.up[0] - pane.up[1]), at).toBeLessThan(E);
				expect(spans || clipped, `${at}: its head is narrower than its pane`).toBe(true);
			} else if (p.kind === 'sill') {
				expect(Math.abs(p.up[1] - pane.up[0]), at).toBeLessThan(E);
				expect(spans || clipped, `${at}: its sill is narrower than its pane`).toBe(true);
			} else if (p.kind === 'balcony') {
				// Its rail up to just under the sill, its slab's top on the storey's floor.
				expect(p.up[1], at).toBeLessThanOrEqual(pane.up[0] + 1e-6);
				expect(pane.up[0] - p.up[1], at).toBeLessThan(E + 1e-6);
				const slab = p.up[0] + RELIEF.slabTop * p.placement.scale;
				const storeys = (slab - Math.min(...b.parts.map((q) => q.y0))) / CITY.floor;
				expect(
					Math.abs(storeys - Math.round(storeys)),
					`${at}: its slab off its floor`
				).toBeLessThan(1e-6);
				expect(pane.up[0] - slab, at).toBeLessThanOrEqual(RELIEF.nearFloor + 1e-6);
				expect(spans || clipped, at).toBe(true);
			} else if (p.kind === 'shop') {
				expect(p.up[0], at).toBeGreaterThanOrEqual(pane.up[1]);
				expect(p.up[0] - pane.up[1], at).toBeLessThan(E + 1e-6);
			}
		}
		// Nothing a pilot walks under below a shopfront's height, and nothing far over the sidewalk.
		expect(p.up[0], `${at}: low over the sidewalk`).toBeGreaterThanOrEqual(3.3);
		expect(p.depth, at).toBeLessThan(SIDEWALK / 2);
		// Clear of every story place, door up a storey, and the tram's stairs.
		const box = pieceExtent(f, dir, p.along, p.up, p.depth);
		const story = avoid.find((e) => meets(box, e));
		expect(story, `${at}: in front of a story place`).toBeUndefined();
		for (const a of layout.awnings) {
			const near = Math.hypot(a.x - (box.x0 + box.x1) / 2, a.z - (box.z0 + box.z1) / 2);
			if (near > a.width / 2 + 8) continue;
			if (p.kind !== 'shop') continue;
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
				`${at}: under an awning`
			).toBe(false);
		}
		for (const r of stairs)
			expect(
				box.x0 < r.x1 && box.x1 > r.x0 && box.z0 < r.z1 && box.z1 > r.z0,
				`${at}: over a tram stair`
			).toBe(false);
		// Clear of its building's street doors.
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

/** Neighbours never wear the same dress or the same shopfront; every building one shopfront kind. */
export function expectVariety(city: ReliefCity): void {
	const { layout, pieces } = city;
	const kinds = new Map<number, Set<string>>();
	for (const p of pieces)
		if (p.kind === 'shop') {
			const set = kinds.get(p.building) ?? new Set<string>();
			set.add(p.placement.item);
			kinds.set(p.building, set);
		}
	for (const [id, set] of kinds)
		expect(set.size, `building ${id}: one business, one shopfront (#1094)`).toBe(1);
	const lots = layout.buildings.map((b) => b.lot);
	const touches = (a: (typeof lots)[number], b: (typeof lots)[number]) =>
		a.x0 <= b.x1 + 1 && b.x0 <= a.x1 + 1 && a.z0 <= b.z1 + 1 && b.z0 <= a.z1 + 1;
	const shopOf = new Map([...kinds].map(([id, s]) => [id, [...s][0]!]));
	// Two shops of one partnered trade side by side wear its one front (#1292): their signs say so.
	const labels = layout.oldSigns ? new Map<number, string>() : shopLabels(layout);
	const forced = (id: number) => SIGN_PARTNERS[labels.get(id) as SignLabel] !== undefined;
	for (const [a, ka] of shopOf)
		for (const [b, kb] of shopOf)
			if (a < b && touches(lots[a]!, lots[b]!) && !(forced(a) && forced(b) && ka === kb))
				expect(ka, `buildings ${a} and ${b}: neighbours`).not.toBe(kb);
}

/** The same city, the same relief. */
export function expectSteady(seed: number, pieces: readonly ReliefPiece[]): void {
	const again = cityRelief(macrossCity(seed));
	expect(again.length).toBe(pieces.length);
	for (let i = 0; i < pieces.length; i += Math.max(1, Math.floor(pieces.length / 200)))
		expect(again[i]!.placement).toEqual(pieces[i]!.placement);
}

/** The head and sill as built: their triangles and sizes are what core/city/kits says. */
export function expectBoxes(): void {
	for (const item of Object.keys(RELIEF_BOXES) as (keyof typeof RELIEF_BOXES)[]) {
		const g = reliefGeometry(item);
		expect(g.indices.length / 3, item).toBe(boxTriangles(item));
		expect(PROCEDURAL_ITEMS[item].triangles, item).toBe(boxTriangles(item));
		const lo = [0, 1, 2].map((k) => Math.min(...g.positions.filter((_, i) => i % 3 === k)));
		const hi = [0, 1, 2].map((k) => Math.max(...g.positions.filter((_, i) => i % 3 === k)));
		const { width, height, depth } = RELIEF_BOXES[item];
		expect([hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!], item).toEqual([
			width,
			height,
			depth
		]);
		expect(lo[1], item).toBe(0);
		expect(lo[2], item).toBe(0);
		expect([...PROCEDURAL_ITEMS[item].size], item).toEqual([width, height, depth]);
	}
}

/** Coverage over one city or many: what kinds of wall, dress and shopfront wore relief. */
export function coverage(
	city: ReliefCity,
	into: { walls: Set<string>; kinds: Set<string>; dresses: Set<string>; shops: Set<string> }
): void {
	for (const p of city.pieces) {
		into.walls.add(wallKind(city.layout, p));
		into.kinds.add(p.kind);
		if (p.kind === 'shop') into.shops.add(p.placement.item);
	}
	// The dress a building wears, as its pieces show it.
	const by = new Map<number, Set<string>>();
	for (const p of city.pieces) {
		const s = by.get(p.building) ?? new Set<string>();
		s.add(p.kind);
		by.set(p.building, s);
	}
	for (const s of by.values()) {
		if (s.has('head') && s.has('sill')) into.dresses.add('framed');
		else if (s.has('head')) into.dresses.add('hoods');
		else if (s.has('sill')) into.dresses.add('sills');
	}
}

export const ALL_DRESSES_SEEN = DRESSES.filter((d) => d !== 'bare');
export const ALL_SHOPS = [
	...JS_SHOPFRONTS.map((k) => `relief/shop-${k}`),
	...JS_PLAIN_SHOPFRONTS.map((k) => `relief/plain-${k}`)
];

/** A sign's box: its board from its foot `y` up, 0.6 m either side of its plane. */
function signExtent(s: CityLayout['signs'][number]): Extent {
	const d = 0.6;
	const ax = Math.abs(Math.cos(s.yaw)) * (s.width / 2) + Math.abs(Math.sin(s.yaw)) * d;
	const az = Math.abs(Math.sin(s.yaw)) * (s.width / 2) + Math.abs(Math.cos(s.yaw)) * d;
	return { x0: s.x - ax, x1: s.x + ax, y0: s.y, y1: s.y + s.height, z0: s.z - az, z1: s.z + az };
}

/** The story's signs (#655, #690, #271): the cassette shops' and the White Dragon. */
function storySigns(layout: CityLayout) {
	const story = signedBuildings(layout);
	return layout.signs.filter(
		(s) => s.label === WHITE_DRAGON || (s.building !== undefined && story.has(s.building))
	);
}

/**
 * Every shopfront says its shop's trade (#1292, the city upgrade's slice 8):
 * a shop whose English sign has a Japanese partner wears that partner's
 * front, one whose sign has none a plain one (no lettering), one with no sign
 * any (a Japanese shop with no English name, or plain). No shopfront on a story shop's building, none within
 * 2 m of a story sign, and none says RECORDS or RADIO in either language.
 * Returns the bilingual and Japanese-only shop buildings, and all of them.
 */
export function expectShopsMatchSigns(city: ReliefCity): {
	bilingual: number;
	japanese: number;
	shops: number;
} {
	const { layout, pieces } = city;
	expect(SIGN_PARTNERS.RECORDS).toBeUndefined();
	expect(SIGN_PARTNERS.RADIO).toBeUndefined();
	const labels = shopLabels(layout);
	const story = signedBuildings(layout);
	const signs = storySigns(layout);
	const bilingual = new Set<number>(),
		japanese = new Set<number>(),
		shops = new Set<number>();
	for (const p of pieces) {
		if (p.kind !== 'shop') continue;
		const at = `building ${p.building} (${p.placement.item})`;
		expect(story.has(p.building), `${at}: a story shop`).toBe(false);
		const label = labels.get(p.building);
		const partner = label === undefined ? undefined : SIGN_PARTNERS[label as SignLabel];
		shops.add(p.building);
		if (label === undefined) {
			if (p.placement.item.startsWith('relief/shop-')) japanese.add(p.building);
		} else if (partner) {
			expect(p.placement.item, `${at}: says ${label}`).toBe(`relief/shop-${partner}`);
			bilingual.add(p.building);
		} else expect(p.placement.item.startsWith('relief/plain-'), `${at}: says ${label}`).toBe(true);
		const f = facetsOf(layout.buildings[p.building]!.parts[p.part]!, () => false)[p.face]!;
		const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
		const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
		const box = pieceExtent(f, dir, p.along, p.up, p.depth);
		const pad = 2;
		const wide = {
			x0: box.x0 - pad,
			x1: box.x1 + pad,
			y0: box.y0 - pad,
			y1: box.y1 + pad,
			z0: box.z0 - pad,
			z1: box.z1 + pad
		};
		for (const s of signs)
			expect(meets(wide, signExtent(s)), `${at}: within 2 m of the story sign ${s.label}`).toBe(
				false
			);
	}
	return { bilingual: bilingual.size, japanese: japanese.size, shops: shops.size };
}

/** With `?signs=old` (#1292) the relief is exactly as before: the label never reaches it. */
export function expectOldSigns(seed: number): void {
	const layout = withOldSigns(macrossCity(seed));
	const old = cityRelief(layout);
	const shops = old.filter((p) => p.kind === 'shop');
	expect(shops.some((p) => p.placement.item.startsWith('relief/plain-'))).toBe(false);
}

/** A wall turned away from the eye uploads nothing; one the eye stands in front of, or nearly, does. */
export function expectFacing(pieces: readonly ReliefPiece[]): void {
	for (const p of pieces.slice(0, 50)) {
		const front = { x: p.wall[0] + p.out[0] * 10, z: p.wall[1] + p.out[1] * 10 };
		const behind = { x: p.wall[0] - p.out[0] * 30, z: p.wall[1] - p.out[1] * 30 };
		const edge = { x: p.wall[0] - p.out[0] * 5, z: p.wall[1] - p.out[1] * 5 };
		expect(facesEye(p, front, 20)).toBe(true);
		expect(facesEye(p, behind, 20)).toBe(false);
		expect(facesEye(p, edge, 20)).toBe(true);
	}
}

/** The relief's caps in the worst street frame (the spec's D): triangles and items (draw calls). */
export const RELIEF_CAP = {
	desktop: { triangles: 35_000, items: 25 },
	lowPower: { triangles: 15_000, items: 12 }
} as const;

/**
 * What the view uploads from a street eye: the pieces within their reach and
 * its slack whose walls face the eye (render/city/reliefView), their triangles
 * and how many items (one draw call each).
 */
export function reliefFrame(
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
		if (!facesEye(p, { x: eye[0], z: eye[2] }, GATHER_SLACK)) continue;
		triangles += itemTriangles(p.placement.item);
		items.add(p.placement.item);
	}
	return { triangles, items: items.size };
}

/** The worst relief frame of a city over street eyes `step` metres apart. */
export function worstRelief(
	pieces: readonly ReliefPiece[],
	lowPower: boolean,
	step = 40
): { triangles: number; items: number; at: [number, number] } {
	let worst = { triangles: 0, items: 0, at: [0, 0] as [number, number] };
	for (let x = CITY.x0; x <= CITY.x1; x += step)
		for (let z = CITY.z0; z <= CITY.z1; z += step) {
			const f = reliefFrame(pieces, [x, 2, z], lowPower);
			if (f.triangles > worst.triangles) worst = { ...f, at: [x, z] };
			else if (f.items > worst.items) worst = { ...worst, items: f.items };
		}
	return worst;
}
