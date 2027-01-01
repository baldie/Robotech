/**
 * Standing ruins further out in the Earth town (#3405): five models from EH98's
 * Low Poly Post-Apocalyptic City pack (shop, brick shell, warehouse, gas
 * station, water tower), prepared by tools/assets/ruins.ts and baked into the
 * sealed `ruins` kit.
 *
 * Each ruin is a pre-built building (core/city/prefabs `Prefab`) with no rooms
 * (`open` absent, `standIn: []`, `seat: 0`): every box in `parts` is a real
 * solid wall, sill, lintel, pier, pillar, slab, counter or rubble heap in the
 * pack's own frame (front +z, ground y = 0, x un-negated as in the file). What
 * is left out of `parts` is genuinely open: doorways, broken windows, missing
 * walls, roofless shells, under the gas station canopy and between the water
 * tower's legs. So on-foot walking, shots and Invid sight all match what is
 * drawn, and the city's ruin system breaks and drops them like any building.
 *
 * Engine-free, plain data.
 */
import type { Rect } from '../city/layout';
import type { Prefab, PrefabBox } from '../city/prefabs';
import { stationParts } from './gasStation';

export const RUIN_IDS = [
	'ruin-shop',
	'ruin-shell',
	'ruin-warehouse',
	'ruin-gas',
	'water-tower'
] as const;
export type RuinId = (typeof RUIN_IDS)[number];
/** The ruin whose far copy lost the most to see of it, its bricks and ivy (#4504): it has a middle copy (`<id>.mid`) between. */
export const RUIN_MID_IDS: readonly RuinId[] = ['ruin-shell'];

const IDS: ReadonlySet<string> = new Set(RUIN_IDS);
/** Whether a pre-built building's `id` is a standing ruin's (#3405). */
export const isRuinId = (id: string): id is RuinId => IDS.has(id);

/** The gas station's shop, its walls and all (pack frame). */
const GAS_SHOP: Rect = { x0: -3.5, x1: 3.5, z0: -10.5, z1: -5.5 };
const OPEN_RUINS: Readonly<Partial<Record<string, { readonly shut?: Rect }>>> = {
	'water-tower': {},
	'ruin-gas': { shut: GAS_SHOP }
} satisfies Partial<Record<RuinId, { readonly shut?: Rect }>>;
/**
 * A standing ruin with open ground (between legs, under a canopy) that ground Invid walk
 * through (#3963), and what of it is `shut` to them (pack frame); undefined for any other.
 */
export const openRuin = (id: string): { readonly shut?: Rect } | undefined => OPEN_RUINS[id];

const mm = (v: number) => Math.round(v * 1000) / 1000;
const box = (
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	y0: number,
	y1: number,
	extra?: Pick<PrefabBox, 'slope' | 'outlying'>
): PrefabBox => ({
	x0: mm(x0),
	x1: mm(x1),
	z0: mm(z0),
	z1: mm(z1),
	y0: mm(y0),
	y1: mm(y1),
	...extra
});

/**
 * A wall along x (at z0..z1) or z (at x0..x1), cut by horizontal openings
 * `[from, to, sillY, headY]` in increasing order along the wall. Builds solid
 * piers full-height between openings, plus a sill under and a lintel over each
 * opening (omitted when zero-height).
 */
function piercedWall(
	axis: 'x' | 'z',
	c0: number,
	c1: number,
	u0: number,
	u1: number,
	y0: number,
	y1: number,
	openings: readonly (readonly [from: number, to: number, sill: number, head: number])[]
): PrefabBox[] {
	const out: PrefabBox[] = [];
	const span = (a: number, b: number, lo: number, hi: number) => {
		if (b - a < 0.02 || hi - lo < 0.02) return;
		out.push(axis === 'x' ? box(a, b, c0, c1, lo, hi) : box(c0, c1, a, b, lo, hi));
	};
	let cur = u0;
	for (const [a, b, sill, head] of openings) {
		span(cur, a, y0, y1);
		span(a, b, y0, sill);
		span(a, b, head, y1);
		cur = b;
	}
	span(cur, u1, y0, y1);
	return out;
}

/** A walk-in opening and an open sight/shot window on each ruin (pack frame), verified against the baked GLB. */
export interface RuinCheck {
	/** Two points (pack frame, [x, z]) joined by a straight walk-in path through an entrance into the interior. */
	readonly walkIn: readonly [readonly [number, number], readonly [number, number]];
	/** Two points (pack frame, [x, y, z]) with a clear sight/shot line through an open window or gap. */
	readonly openLine: readonly [
		readonly [number, number, number],
		readonly [number, number, number]
	];
	/** Two points (pack frame, [x, y, z]) separated by a solid wall or pillar that must block sight and shots. */
	readonly solidLine: readonly [
		readonly [number, number, number],
		readonly [number, number, number]
	];
	/** A point (pack frame, [x, z]) inside the ruin where the pilot stands clear of walls and obstacles. */
	readonly inside: readonly [number, number];
}

// ---------------------------------------------------------------- shop
// 10 x 8 m corner shop, back-right corner blown out floor-to-roof, front-right
// bay open to walk straight in, left bay boarded shut, rooftop stairhead box,
// rubble heap spilled outside the blown-out corner.
function shopParts(): PrefabBox[] {
	return [
		// Floor slab (y0 = 0 first, as every building's).
		box(-4.72, 4.72, -3.72, 3.72, 0, 0.1),
		// Front wall (z1 = 3.72..4.00): left bay boarded solid (-5..-1.33), open middle bay
		// (-1.33..1.33 over 0.35 m sill), pier (1.33..2.00), flush walk-in right bay (2.00..4.67,
		// open 0.10..2.40 under rolled shutter), right corner (4.67..5.00).
		...piercedWall('x', 3.72, 4.0, -5, 5, 0, 5.05, [
			[-1.33, 1.33, 0.35, 2.45],
			[2.0, 4.67, 0.1, 2.4]
		]),
		// Back wall (z0 = -4.00..-3.72): standing to x = 1.67 with two open windows, broken sill
		// (1.67..3.34) and blown completely open past 3.34.
		...piercedWall('x', -4.0, -3.72, -5, 1.67, 0, 5.05, [
			[-4.15, -2.53, 1.0, 2.45],
			[-0.8, 0.8, 1.0, 2.45]
		]),
		box(1.67, 3.34, -4.0, -3.72, 0, 0.96),
		box(1.67, 4.25, -4.0, -3.72, 2.5, 4.2),
		// Left wall (x0 = -5.00..-4.72): full length with two open windows.
		...piercedWall('z', -5.0, -4.72, -3.72, 3.72, 0, 5.05, [
			[-3.0, -1.04, 1.0, 2.45],
			[1.04, 3.0, 1.0, 2.45]
		]),
		// Right wall (x1 = 4.72..5.00): blown open for z < 0 (jagged upper stub only), open side
		// window bay for z = 0.40..3.60 (0.35..2.08).
		box(4.72, 5.0, -2.0, 0, 2.85, 4.2),
		...piercedWall('z', 4.72, 5.0, 0, 3.72, 0, 5.05, [[0.4, 3.6, 0.35, 2.08]]),
		// Remaining roof slab (open over the blown-out corner x > 1.67, z < 0).
		box(-5.0, 1.67, -4.0, 4.0, 3.96, 4.2),
		box(1.67, 5.0, 0, 4.0, 3.96, 4.2),
		// Interior metal shelving and wooden counter (shifted slightly left in ruins.ts for a clear
		// walk-through aisle from front-right entrance to the blown-out back corner).
		box(-3.64, -1.36, -0.28, 0.89, 0.1, 2.0),
		box(-2.02, 0.22, -0.72, 0.07, 0.1, 2.0),
		box(-0.41, 1.81, -0.35, 0.33, 0.1, 2.0),
		box(0.36, 2.64, -2.34, -1.17, 0.1, 2.0),
		box(0.7, 3.1, 0.4, 1.6, 0.1, 1.05),
		// Outside rubble mound spilled from the blown-out corner (outlying: no part of collapse pile).
		box(4.4, 7.9, -6.7, -3.55, 0, 1.25, { outlying: true }),
		// Rooftop stairhead box (last part: thick solid box for prefabStandIn's hidden rubble padding).
		box(-1.3, 1.3, 0.9, 3.1, 4.2, 6.6)
	];
}

// ---------------------------------------------------------------- shell
// 12 x 9 m three-storey roofless brick shell. All four walls stand to 9.6 m
// (top-storey corners blown out on front-right and back-left), pierced by 3 rows
// of open windows. Ground front and back middle windows are cut down to flush
// walk-through doorways (-0.72..0.72, y 0.08..2.45).
const SHELL_WIN_X = [
	[-5.38, -4.22],
	[-2.98, -1.82],
	[-0.58, 0.58],
	[1.82, 2.98],
	[4.22, 5.38]
] as const;
const SHELL_WIN_Z = [
	[-3.9, -2.84],
	[-1.66, -0.59],
	[0.59, 1.66],
	[2.84, 3.9]
] as const;
const SHELL_BANDS = [
	[0, 3.2, 1.0, 2.45],
	[3.2, 6.4, 4.1, 5.55],
	[6.4, 9.6, 7.3, 8.75]
] as const;

function shellWallX(c0: number, c1: number, topCut: 'right' | 'left'): PrefabBox[] {
	const out: PrefabBox[] = [];
	SHELL_BANDS.forEach(([y0, y1, sill, head], storey) => {
		const u0 = storey === 2 && topCut === 'left' ? -3.6 : -6;
		const u1 = storey === 2 && topCut === 'right' ? 3.6 : 6;
		const opens = SHELL_WIN_X.filter(([a, b]) => a >= u0 + 0.05 && b <= u1 - 0.05).map(
			([a, b]): readonly [number, number, number, number] =>
				// Middle ground bay cut down to a flush doorway (-0.72..0.72, sill 0.08).
				storey === 0 && a < 0 && b > 0 ? [-0.72, 0.72, 0.08, head] : [a, b, sill, head]
		);
		out.push(...piercedWall('x', c0, c1, u0, u1, y0, y1, opens));
	});
	return out;
}

function shellWallZ(c0: number, c1: number, topCut: 'back' | 'front'): PrefabBox[] {
	const out: PrefabBox[] = [];
	SHELL_BANDS.forEach(([y0, y1, sill, head], storey) => {
		const u0 = storey === 2 && topCut === 'back' ? -2.25 : -4.22;
		const u1 = storey === 2 && topCut === 'front' ? 2.25 : 4.22;
		const opens = SHELL_WIN_Z.filter(([a, b]) => a >= u0 + 0.05 && b <= u1 - 0.05).map(
			([a, b]): readonly [number, number, number, number] => [a, b, sill, head]
		);
		out.push(...piercedWall('z', c0, c1, u0, u1, y0, y1, opens));
	});
	return out;
}

function shellParts(): PrefabBox[] {
	return [
		// Dirt floor slab (y0 = 0 first).
		box(-5.72, 5.72, -4.22, 4.22, 0, 0.08),
		...shellWallX(4.22, 4.5, 'right'),
		...shellWallX(-4.5, -4.22, 'left'),
		...shellWallZ(-6.0, -5.72, 'back'),
		...shellWallZ(5.72, 6.0, 'front'),
		// Interior rubble heap (leaves wide aisles on both sides and front/back corridors).
		box(-2.65, 2.7, -1.9, 1.85, 0.08, 1.35),
		box(1.3, 3.85, -2.2, 0.6, 0.08, 1.25),
		// Dead tree trunk standing inside left-front.
		box(-3.15, -2.85, 0.7, 1.05, 0.08, 4.25),
		// Solid ground corner pier (last part: 0.62 x 0.28 x 3.2 m brick for hidden rubble padding).
		box(-6.0, -5.38, 4.22, 4.5, 0, 3.2)
	];
}

// ---------------------------------------------------------------- warehouse
// 20 x 13 m corrugated steel shed, eaves 7.0 m, gable peak 8.58 m. Wide open
// front loading bay (-6..-2, y 0.06..4.60, sliding door slid left) and breached
// back bay (2..6, y 0.06..4.20). Huge hole torn open in the front roof slope
// (x -2..6, z 0..5.0) so shots and Invid sight pass straight through the roof.
function warehouseParts(): PrefabBox[] {
	return [
		// Concrete floor slab (y0 = 0 first).
		box(-10.0, 10.0, -6.5, 6.5, 0, 0.06),
		// Front wall (z1 = 6.22..6.55): wide open bay x = -6..-2 (y 0.06..4.60).
		...piercedWall('x', 6.22, 6.55, -10, 10, 0, 7.0, [[-6.0, -2.0, 0.06, 4.6]]),
		// Back wall (z0 = -6.55..-6.22): breached opening x = 2..6 (y 0.06..4.20).
		...piercedWall('x', -6.55, -6.22, -10, 10, 0, 7.0, [[2.0, 6.0, 0.06, 4.2]]),
		// Left & right end walls (solid corrugated steel up to eaves + gable triangle).
		box(-10.05, -9.72, -6.22, 6.22, 0, 7.0),
		box(9.72, 10.05, -6.22, 6.22, 0, 7.0),
		// Back roof slope (intact across the whole 20 m length, sloping down toward -z).
		box(-10.0, 10.0, -6.8, 0, 7.0, 8.55, { slope: { side: 'z0', drop: 1.55 } }),
		// Front roof slope: intact left (-10..-2) and right (6..10); torn open across x = -2..6, z = 0..5.0.
		box(-10.0, -2.0, 0, 6.8, 7.0, 8.55, { slope: { side: 'z1', drop: 1.55 } }),
		box(6.0, 10.0, 0, 6.8, 7.0, 8.55, { slope: { side: 'z1', drop: 1.55 } }),
		box(-2.0, 6.0, 5.0, 6.8, 7.0, 7.45, { slope: { side: 'z1', drop: 0.45 } }),
		// Five interior pallet + wooden crate stacks (waist-high cover, clear of both bays).
		box(-8.89, -7.69, 3.38, 4.38, 0.06, 1.3),
		box(-8.07, -6.87, 2.19, 3.19, 0.06, 1.3),
		box(-8.36, -7.16, -5.0, -4.0, 0.06, 1.3),
		box(-2.09, -0.89, -5.46, -4.46, 0.06, 1.3),
		box(3.78, 4.98, 3.03, 4.03, 0.06, 1.3),
		// Solid left dado corner (last part: thick concrete block for hidden rubble padding).
		box(-10.0, -9.72, -6.22, 6.22, 0, 1.7)
	];
}

// ---------------------------------------------------------------- gas_station
// Sagging forecourt canopy on 4 pillars (front-right collapsed), two pump
// islands with smashed pumps, tall price sign, and a 7 x 5 m convenience shop
// behind with wide walk-through openings on front and right plus broken windows.
function gasStationParts(): PrefabBox[] {
	return [
		// Shop floor slab (y0 = 0 first).
		box(-3.22, 3.22, -10.22, -5.78, 0, 0.1),
		// Two pump islands (low 0.18 m kerbs) + standing left pump + smashed pump debris.
		box(-3.2, -2.0, -2.4, 2.4, 0, 0.18),
		box(2.0, 3.2, -2.4, 2.4, 0, 0.18),
		box(-2.98, -2.22, 0.9, 1.5, 0.18, 2.2),
		box(-3.8, -2.2, -1.46, 0.55, 0, 1.1),
		box(1.7, 3.0, 0.3, 3.1, 0, 1.3),
		box(1.8, 3.0, -1.34, 0.55, 0, 0.77),
		// Canopy pillars (3 standing, front-right snapped + rubble heap).
		box(-4.65, -4.15, 1.95, 2.45, 0, 4.5),
		box(-4.65, -4.15, -2.45, -1.95, 0, 4.5),
		box(4.15, 4.65, -2.45, -1.95, 0, 3.6),
		box(3.3, 5.4, 1.2, 3.45, 0, 1.95),
		// Sagging canopy deck (sloped down toward +x where the front-right pillar snapped;
		// high enough to walk freely under across x = -6.7..3.5).
		box(-6.7, -1.0, -4.05, 4.0, 3.7, 5.2, { slope: { side: 'x1', drop: 0.9 } }),
		box(-1.0, 3.5, -4.05, 4.0, 2.8, 4.3, { slope: { side: 'x1', drop: 0.75 } }),
		box(3.5, 6.35, -4.05, 4.0, 1.9, 3.55, { slope: { side: 'x1', drop: 0.65 } }),
		// Tall price sign (two steel legs + boards on top, open between the legs).
		box(7.6, 7.9, 3.5, 3.8, 0, 6.2),
		box(9.0, 9.3, 3.5, 3.8, 0, 6.2),
		box(7.4, 9.5, 3.45, 3.88, 3.9, 6.6),
		// Convenience shop walls:
		// Front (z = -5.78..-5.50): two wide walk-in openings (-3.22..-1.40 flush, -0.93..0.93 over 0.35 m sill),
		// right bay boarded shut (0.93..3.50).
		...piercedWall('x', -5.78, -5.5, -3.5, 3.5, 0, 3.4, [
			[-3.22, -1.4, 0.1, 2.9],
			[-0.93, 0.93, 0.35, 2.9]
		]),
		// Back (z = -10.50..-10.22): left and right open windows, middle boarded shut.
		...piercedWall('x', -10.5, -10.22, -3.5, 3.5, 0, 3.4, [
			[-2.9, -1.77, 1.0, 2.45],
			[1.77, 2.9, 1.0, 2.45]
		]),
		// Left (x = -3.50..-3.22): two open windows.
		...piercedWall('z', -3.5, -3.22, -10.22, -5.78, 0, 3.4, [
			[-9.85, -8.65, 1.0, 2.45],
			[-7.35, -6.15, 1.0, 2.45]
		]),
		// Right (x = 3.22..3.50): flush walk-in opening (-10.22..-8.25), front bay boarded shut.
		...piercedWall('z', 3.22, 3.5, -10.22, -5.78, 0, 3.4, [[-10.22, -8.25, 0.1, 2.9]]),
		// Shop roof slab (last part: solid 7 x 5 x 0.24 m slab for hidden rubble padding).
		box(-3.5, 3.5, -10.5, -5.5, 3.16, 3.4)
	];
}

// ---------------------------------------------------------------- water_tower
// 17.3 m timber tank on 4 open tapered steel legs + concrete footings. Entire
// ground space between the legs (4.4 x 4.4 m) is open to walk, ride, shoot and
// see straight through.
function towerLegs(): PrefabBox[] {
	const out: PrefabBox[] = [];
	const steps: readonly (readonly [y0: number, y1: number, at: number, half: number])[] = [
		[0.5, 3.5, 2.75, 0.22],
		[3.5, 6.5, 2.58, 0.22],
		[6.5, 9.5, 2.4, 0.22],
		[9.5, 12.0, 2.24, 0.22]
	];
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			// Concrete footing pad at ground.
			out.push(box(sx * 2.9 - 0.45, sx * 2.9 + 0.45, sz * 2.9 - 0.45, sz * 2.9 + 0.45, 0, 0.5));
			for (const [y0, y1, at, h] of steps)
				out.push(box(sx * at - h, sx * at + h, sz * at - h, sz * at + h, y0, y1));
		}
	}
	return out;
}

function waterTowerParts(): PrefabBox[] {
	return [
		...towerLegs(),
		// Steel platform deck at y = 12.0..12.12.
		box(-3.2, 3.2, -3.2, 3.2, 12.0, 12.12),
		// Conical roof cap.
		box(-2.4, 2.4, -2.4, 2.4, 15.92, 16.85),
		// Wooden water tank (last part: thick 5 x 5.2 x 3.8 m solid for hidden rubble padding).
		box(-2.53, 2.53, -2.6, 2.6, 12.12, 15.92)
	];
}

const RUIN_FOOT: Readonly<Record<RuinId, { readonly foot: Rect; readonly color: number }>> = {
	'ruin-shop': { foot: { x0: -5.12, x1: 8.1, z0: -6.85, z1: 4.25 }, color: 2 },
	'ruin-shell': { foot: { x0: -6.12, x1: 6.15, z0: -4.65, z1: 4.65 }, color: 3 },
	'ruin-warehouse': { foot: { x0: -10.2, x1: 10.4, z0: -6.85, z1: 6.85 }, color: 8 },
	'ruin-gas': { foot: { x0: -6.85, x1: 9.6, z0: -10.65, z1: 4.15 }, color: 9 },
	'water-tower': { foot: { x0: -3.35, x1: 3.35, z0: -3.35, z1: 3.45 }, color: 6 }
};

const RUIN_PARTS: Readonly<Record<RuinId, () => PrefabBox[]>> = {
	'ruin-shop': shopParts,
	'ruin-shell': shellParts,
	'ruin-warehouse': warehouseParts,
	'ruin-gas': gasStationParts,
	'water-tower': waterTowerParts
};

const made = new Map<string, Prefab>();

/** Standing ruin `id` as a pre-built building (core/city/prefabs), built lazily on first use. `whole`: the gas station as it stands before it blows (#4019, ./gasStation), on the same ground. */
export function ruinPrefab(id: RuinId, whole = false): Prefab {
	const key = whole ? `${id} whole` : id;
	let p = made.get(key);
	if (!p) {
		const { foot, color } = RUIN_FOOT[id];
		p = {
			foot,
			parts: whole ? stationParts() : RUIN_PARTS[id](),
			color,
			inset: 0.2,
			slack: { along: 0, deep: 0 },
			standIn: [],
			seat: 0
		};
		made.set(key, p);
	}
	return p;
}

/** Footprint size (width along x, depth along z) of standing ruin `id` in metres. */
export function ruinFootSize(id: RuinId): { readonly wide: number; readonly deep: number } {
	const f: Rect = RUIN_FOOT[id].foot;
	return { wide: mm(f.x1 - f.x0), deep: mm(f.z1 - f.z0) };
}

/**
 * Walk-in, open-sight and solid-wall checks for each ruin (pack frame), used
 * both by unit tests (walking, shots, Invid sight) and by the asset test that
 * holds the baked `ruins` GLB to these collision boxes.
 */
export const RUIN_CHECKS: Readonly<Record<RuinId, RuinCheck>> = {
	'ruin-shop': {
		// Straight through the front-right walk-in bay (x = 3.8) into the interior aisle.
		walkIn: [
			[3.8, 5.2],
			[3.8, 2.4]
		],
		// Sight/shot through the open left-wall window (z = 2.0, y = 1.7).
		openLine: [
			[-6.0, 1.7, 2.0],
			[-2.0, 1.7, 2.0]
		],
		// Blocked by the boarded-up left storefront wall (x = -3.3, z = 3.85, y = 1.7).
		solidLine: [
			[-3.3, 1.7, 5.2],
			[-3.3, 1.7, 2.4]
		],
		inside: [3.8, 2.4]
	},
	'ruin-shell': {
		// Straight through the cut front doorway (x = 0, z = 4.35) into the front corridor.
		walkIn: [
			[0, 5.8],
			[0, 3.0]
		],
		// Sight/shot through an open front ground window (x = -2.4, y = 1.7).
		openLine: [
			[-2.4, 1.7, 5.8],
			[-2.4, 1.7, 2.8]
		],
		// Blocked by the solid brick pier between windows (x = -1.2, z = 4.35, y = 1.7).
		solidLine: [
			[-1.2, 1.7, 5.8],
			[-1.2, 1.7, 2.8]
		],
		inside: [0, 3.0]
	},
	'ruin-warehouse': {
		// Straight through the wide open front loading bay (x = -4.0, z = 6.4).
		walkIn: [
			[-4.0, 8.2],
			[-4.0, 2.0]
		],
		// Sight/shot through the breached back opening (x = 4.0, y = 1.7).
		openLine: [
			[4.0, 1.7, -8.2],
			[4.0, 1.7, -2.0]
		],
		// Blocked by the solid front wall right of the bay (x = 3.0, z = 6.4, y = 1.7).
		solidLine: [
			[3.0, 1.7, 8.2],
			[3.0, 1.7, 2.0]
		],
		inside: [0, 0]
	},
	'ruin-gas': {
		// Straight into the convenience shop through its flush front-left opening (x = -2.3, z = -5.6).
		walkIn: [
			[-2.3, -4.0],
			[-2.3, -8.0]
		],
		// Sight/shot through the shop's open left window (z = -6.75, y = 1.7).
		openLine: [
			[-4.8, 1.7, -6.75],
			[-1.0, 1.7, -6.75]
		],
		// Blocked by the boarded-shut front-right bay of the shop (x = 2.3, z = -5.6, y = 1.7).
		solidLine: [
			[2.3, 1.7, -4.0],
			[2.3, 1.7, -8.0]
		],
		inside: [0, -8.0]
	},
	'water-tower': {
		// Straight under the tower between its legs from outside to the middle.
		walkIn: [
			[0, 5.0],
			[0, 0]
		],
		// Sight/shot clear right through between the four steel legs (y = 1.7).
		openLine: [
			[-5.0, 1.7, 0],
			[5.0, 1.7, 0]
		],
		// Blocked by the front-right steel leg at (2.75, 2.75) at y = 1.7.
		solidLine: [
			[2.75, 1.7, 4.5],
			[2.75, 1.7, 1.0]
		],
		inside: [0, 0]
	}
};
