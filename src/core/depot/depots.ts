/**
 * UN Spacy depots (#446, moved here from #439): squat concrete sheds with
 * roll-up doors, olive and grey, a UN Spacy-style mark on the roof so they
 * read from the air. A pilot on foot takes a toolkit from one to repair the
 * Veritech (core/depot/repair).
 *
 * A depot takes an ordinary building's place: `withDepots` swaps a few of the
 * city's buildings for depots on their own footprints, so it adds no lot, no
 * street and no collision the city did not have. The buildings it picks are
 * spread over the city (#439 `spread`) along its wide streets, the boulevard
 * and the avenues, where the fighting goes; and only buildings that cost more
 * to draw than a depot does (render/city/depot.test proves the city is never
 * heavier for them).
 *
 * Depots are ordinary buildings to #454's destruction (`Ruins`), toughness by
 * size. David (2026-12-10): when only one is left standing, it takes 1.5
 * times the hits (`toughenLastDepot`). A depot that falls is gone for the run.
 *
 * Standard since David kept it (#605 A); `?repair=off` is the kill switch,
 * and with it off the city is laid out exactly as before. Engine-free and seeded.
 *
 * Underground bunkers since #1074 (David, 2026-12-12): the building in the
 * picked one's place is only the blockhouse over a stair down to a room under
 * the apron, the rack inside (core/city/bunker). Only a lot on the street's
 * level, deep enough for the room, takes one. `?depot=shed` brings back the
 * sheds, rack on the sidewalk, as #446 built them.
 */
import { groundTop } from '../city/ground';
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import { SIDEWALK, claimable, type Building, type CityLayout, type Rect } from '../city/layout';
import { spread } from '../city/placement';
import { deadEndLot, lotOnLegs } from '../city/reach';
import { toughness, type Ruins } from '../city/ruin';
import { bunkerFits, bunkerPlan, type Bunker, type DepotKind } from '../city/bunker';

export { pickDepotKind, type DepotKind } from '../city/bunker';

export const DEPOT = {
	/** At most this many depots in the city... */
	max: 4,
	/** ...no two closer than this, wall to wall (m): a walk, never next door. */
	spacing: 260,
	/** Its height over its ground (m): squat, two storeys of shed. */
	height: 9,
	/** The streets that count as where fights go: this wide or wider (the avenues, the boulevard). */
	street: 32,
	/** Its front, along the street, at least this long (m): room for a door and the rack. */
	front: 18,
	/**
	 * The depot's shell, in triangles (render/city/build depotBody): only a
	 * building that costs at least this to draw becomes one (`drawnAtLeast`).
	 */
	shell: 18,
	/** A roll-up door: wide, tall, and the room between two (m). */
	door: { width: 4.6, height: 4.8, pitch: 7 },
	/** The most roll-up doors along its front. */
	doors: 3,
	/** The toolkit rack stands this far out of the front wall (m), on the sidewalk. */
	rackOut: 1.6,
	/** David (#446): the last depot standing takes this many times the hits. */
	lastToughness: 1.5
} as const;

export type DepotTuning = typeof DEPOT;

export type Side = 'x0' | 'x1' | 'z0' | 'z1';

/** One depot: its building, its front on the street, its doors, and where the toolkits wait. */
export interface Depot {
	readonly building: number;
	/** Its walls on plan. */
	readonly foot: Rect;
	/** Its floor: the street's, or the terrace it stands on. */
	readonly ground: number;
	/** The side on the widest street, and the unit out of it. */
	readonly front: Side;
	readonly out: { readonly x: number; readonly z: number };
	/** The roll-up doors' middles along the front, at the wall, on the ground. */
	readonly doors: readonly Vec3[];
	/** The toolkit rack: on the sidewalk before a shed, inside a bunker's room (#1074). Where the pilot takes one. */
	readonly rack: Vec3;
	/** The bunker (#1074), or null for a shed (`?depot=shed`). */
	readonly bunker: Bunker | null;
	/** The U.N. Spacy hangar's depot (#1258): its roundel is on the lift's door, not painted on the apron. */
	readonly hangar?: true;
}

/** The depots and the repair (#446, standard since #605 A): false with `?repair=off`, the kill switch. */
export function pickRepair(search: string): boolean {
	const word = new URLSearchParams(search).get('repair')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

const OUT: Record<Side, { x: number; z: number }> = {
	x0: { x: -1, z: 0 },
	x1: { x: 1, z: 0 },
	z0: { x: 0, z: -1 },
	z1: { x: 0, z: 1 }
};

/** A building's walls on plan: every part's rect together. */
export function footOf(b: Building): Rect {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const p of b.parts) {
		x0 = Math.min(x0, p.x0);
		x1 = Math.max(x1, p.x1);
		z0 = Math.min(z0, p.z0);
		z1 = Math.max(z1, p.z1);
	}
	return { x0, x1, z0, z1 };
}

/**
 * The widest street a building's lot faces, and the side it faces it on: a
 * lot side on its block's edge, the sidewalk between it and the street. Null
 * for a lot inside its block.
 */
export function frontOf(layout: CityLayout, b: Building): { side: Side; width: number } | null {
	const l = b.lot;
	let best: { side: Side; width: number } | null = null;
	for (const s of layout.streets) {
		const half = s.width / 2;
		const sides: [Side, number, number, number][] =
			s.axis === 'x'
				? [
						['z0', l.z0 - (s.at + half), l.x0, l.x1],
						['z1', s.at - half - l.z1, l.x0, l.x1]
					]
				: [
						['x0', l.x0 - (s.at + half), l.z0, l.z1],
						['x1', s.at - half - l.x1, l.z0, l.z1]
					];
		for (const [side, gap, a, b2] of sides) {
			if (Math.abs(gap - SIDEWALK) > 0.75) continue;
			if (a < s.from || b2 > s.to) continue;
			if (!best || s.width > best.width) best = { side, width: s.width };
		}
	}
	return best;
}

const groundOf = (b: Building) => Math.min(...b.parts.map((p) => p.y0));
const tallOf = (b: Building) => Math.max(...b.parts.map((p) => p.y1)) - groundOf(b);
const along = (side: Side, f: Rect) => (side === 'x0' || side === 'x1' ? f.z1 - f.z0 : f.x1 - f.x0);

/**
 * The fewest triangles a building's shell is drawn with (render/city/build
 * `building`), counted low: a box part's four walls and its top (its
 * cornice's sides may all stand flush against neighbours, undrawn); a
 * chamfered box's eight walls; a wedge's four and its slope. depot.test measures it.
 */
export function drawnAtLeast(b: Building): number {
	let n = 0;
	for (const p of b.parts) {
		// A cornice's side against a neighbour's at its height is never drawn (#486): count none.
		if (p.shape === 'box') n += 10;
		else if (p.shape === 'chamfer') n += 16;
		else if (p.shape === 'wedge') n += 10;
		else n += 32;
	}
	return n;
}

/**
 * The buildings that may become depots: on a wide street, a long enough
 * front, and costlier to draw than a depot's shell.
 */
export function depotCandidates(
	layout: CityLayout,
	t: DepotTuning = DEPOT,
	kind: DepotKind = 'bunker'
): number[] {
	const out: number[] = [];
	layout.buildings.forEach((b, id) => {
		if (b.depot) return;
		if (drawnAtLeast(b) < t.shell) return;
		if (b.parts.some((p) => p.shape === 'cylinder')) return;
		const front = frontOf(layout, b);
		if (!front || front.width < t.street) return;
		if (along(front.side, footOf(b)) < t.front) return;
		// A bunker (#1074): dug from the street's level, never a terrace, its room within the lot.
		if (kind === 'bunker' && (Math.abs(groundOf(b)) > 0.01 || !bunkerFits(footOf(b), front.side)))
			return;
		out.push(id);
	});
	return out;
}

/**
 * The city's depots for its seed (#439 `spread`): the same city, the same
 * picks, spread evenly, each reached on foot and off any dead end.
 */
export function pickDepots(
	layout: CityLayout,
	t: DepotTuning = DEPOT,
	kind: DepotKind = 'bunker'
): number[] {
	const rnd = seeded(((layout.seed * 37 + 446) ^ 0x68e31da4) >>> 0);
	const lot = (id: number) => layout.buildings[id]!.lot;
	return spread(depotCandidates(layout, t, kind), lot, rnd, {
		spacing: t.spacing,
		max: t.max,
		// #439 rule 5: even cover, no wide hole without a depot.
		even: 6,
		// Rules 6 and 7: reached on legs from the street, never up a dead end.
		// Never the White Dragon's (#1705): a pick, not a candidate, so no other city's stream moves.
		where: (id) =>
			claimable(layout.buildings[id]!) && lotOnLegs(layout, lot(id)) && !deadEndLot(layout, lot(id))
	});
}

/**
 * A depot in a building's place: a shed, one squat box on its footprint at
 * its ground; or a bunker (#1074), only its blockhouse on the lot's front,
 * as tough as the shed would have been.
 */
function depotBuilding(layout: CityLayout, b: Building, t: DepotTuning, kind: DepotKind): Building {
	const f = footOf(b);
	const y0 = groundOf(b);
	const shed: Building = {
		lot: b.lot,
		archetype: 'block',
		roof: 'bare',
		parapet: false,
		depot: true,
		parts: [
			{
				...f,
				shape: 'box',
				y0,
				y1: y0 + t.height,
				facade: 'plain',
				color: b.parts[0]!.color,
				shops: false
			}
		]
	};
	if (kind === 'shed') return shed;
	const front = frontOf(layout, b)?.side ?? 'z1';
	const bunker = bunkerPlan(f, front, y0, toughness(shed));
	return {
		...shed,
		bunker,
		parts: [{ ...shed.parts[0]!, ...bunker.house, y1: bunker.top }]
	};
}

const within = (r: Rect, x: number, z: number, margin: number) =>
	x >= r.x0 - margin && x <= r.x1 + margin && z >= r.z0 - margin && z <= r.z1 + margin;
const touches = (a: Rect, b: Rect, margin: number) =>
	a.x0 - margin < b.x1 && b.x0 - margin < a.x1 && a.z0 - margin < b.z1 && b.z0 - margin < a.z1;

/**
 * The city with `ids` (default `pickDepots`) made depots: each a squat box on
 * its building's footprint. What stood on the old building's roof or hung
 * off its walls goes with it: its roof's dressing, its shop signs and
 * awnings, the walkways to it. Everything else is the city as it was.
 */
export function withDepots(
	layout: CityLayout,
	picked?: readonly number[],
	t: DepotTuning = DEPOT,
	kind: DepotKind = 'bunker'
): CityLayout {
	const ids = picked ?? pickDepots(layout, t, kind);
	if (!ids.length) return layout;
	const chosen = new Set(ids);
	return {
		...withoutDressingOf(layout, ids),
		buildings: layout.buildings.map((b, id) =>
			chosen.has(id) ? depotBuilding(layout, b, t, kind) : b
		)
	};
}

/**
 * The city with what stood on buildings `ids`' roofs or hung off their walls
 * taken away (#446): their roofs' dressing, headhouses and roof signs, their
 * shop signs and awnings, the walkways to them. For a building that takes
 * another's place on its lot (a depot, a prefab, #1295). Its buildings as they were.
 */
export function withoutDressingOf(layout: CityLayout, ids: readonly number[]): CityLayout {
	if (!ids.length) return layout;
	const old = ids.map((id) => {
		const b = layout.buildings[id]!;
		return { foot: footOf(b), ground: groundOf(b), top: groundOf(b) + tallOf(b) };
	});
	// Up off its ground over its footprint: the roof's dressing, its headhouse, its roof sign.
	// No higher than a roof's dressing stands over it: a taller neighbour's roof rail, set in
	// RAIL_INSET from a wall on the old building's lot line, is within the margin (#1295).
	// And not on another building's own footprint: a neighbour's rail on its side of
	// the line, its roof within those 15 m of the old one's (#1295's garage, seed 2).
	const gone = new Set(ids);
	const others = layout.buildings.flatMap((b, id) => (gone.has(id) ? [] : [footOf(b)]));
	const onRoof = (x: number, y: number, z: number) =>
		old.some((o) => within(o.foot, x, z, 0.5) && y > o.ground + 1 && y <= o.top + 15) &&
		!others.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
	// Against its walls: a shop sign, an awning.
	const onWall = (x: number, y: number, z: number) =>
		old.some((o) => within(o.foot, x, z, 1.6) && y >= o.ground - 1 && y <= o.top + 1);
	return {
		...layout,
		props: layout.props.filter((p) => !onRoof(p.x, p.y, p.z)),
		signs: layout.signs.filter((s) => !onRoof(s.x, s.y, s.z) && !onWall(s.x, s.y, s.z)),
		awnings: layout.awnings.filter((a) => !onWall(a.x, a.y, a.z)),
		bridges: layout.bridges.filter((br) => !old.some((o) => touches(br, o.foot, 1.5)))
	};
}

/** The depots of a city `withDepots` made, in building order. */
export function depotsOf(layout: CityLayout, t: DepotTuning = DEPOT): Depot[] {
	const out: Depot[] = [];
	layout.buildings.forEach((b, building) => {
		if (!b.depot) return;
		const bunker = b.bunker;
		if (bunker) {
			// A bunker (#1074): the lot is its foot, the blast door its one door, the rack in its room.
			const foot = bunker.foot;
			const o = { x: bunker.out[0], z: bunker.out[1] };
			const front = (o.x < 0 ? 'x0' : o.x > 0 ? 'x1' : o.z < 0 ? 'z0' : 'z1') as Side;
			const door = {
				x: (bunker.door.a[0] + bunker.door.b[0]) / 2,
				y: bunker.ground,
				z: (bunker.door.a[1] + bunker.door.b[1]) / 2
			};
			out.push({
				building,
				foot,
				ground: bunker.ground,
				front,
				out: o,
				doors: [door],
				rack: { ...bunker.rack },
				bunker,
				...(layout.spacyHangars?.some((h) => h.building === building)
					? { hangar: true as const }
					: {})
			});
			return;
		}
		const foot = footOf(b);
		const ground = groundOf(b);
		const front = frontOf(layout, b)?.side ?? 'z1';
		const o = OUT[front];
		const wall = { x: front === 'x0' ? foot.x0 : foot.x1, z: front === 'z0' ? foot.z0 : foot.z1 };
		// Along the front: x on a z side, z on an x side.
		const onZ = front === 'z0' || front === 'z1';
		const a0 = onZ ? foot.x0 : foot.z0;
		const len = along(front, foot);
		const n = Math.max(1, Math.min(t.doors, Math.floor((len - 4) / t.door.pitch)));
		const at = (u: number): Vec3 =>
			onZ ? { x: a0 + u, y: ground, z: wall.z } : { x: wall.x, y: ground, z: a0 + u };
		const doors = Array.from({ length: n }, (_, i) =>
			at(len / 2 + (i - (n - 1) / 2) * t.door.pitch)
		);
		// The rack: out on the sidewalk, beside the middle door, toward the front's end.
		const mid = len / 2 + (n % 2 ? t.door.pitch / 2 : 0);
		const base = at(Math.min(len - 2, mid));
		// On the paving's top, not the road's level under it (#971 S6).
		const rx = base.x + o.x * t.rackOut,
			rz = base.z + o.z * t.rackOut;
		const rack = { x: rx, y: groundTop(layout, rx, rz), z: rz };
		out.push({ building, foot, ground, front, out: o, doors, rack, bunker: null });
	});
	return out;
}

/**
 * David's rule (#446): when only one depot is left standing, it takes
 * `lastToughness` times the hits, its damage kept as a share (Ruins.toughen).
 * Call it whenever a building stops standing; returns the depot it
 * toughened, or null. Once only: the last is the last.
 */
export function toughenLastDepot(
	ruins: Pick<Ruins, 'standing' | 'toughen' | 'toughened'>,
	depots: readonly number[],
	t: DepotTuning = DEPOT
): number | null {
	const left = depots.filter((id) => ruins.standing(id));
	if (left.length !== 1) return null;
	const last = left[0]!;
	if (ruins.toughened(last)) return null;
	ruins.toughen(last, t.lastToughness);
	return last;
}
