/**
 * Pre-built buildings (#1295, David 2026-12-13: "there are some pre-built
 * buildings in low-poly tactical city that we should be able to drop-in (just
 * remove any cars or trees)"): a whole model takes a generated building's
 * place on a lot of its size.
 *
 * The mechanism is generic, so River City's landmark towers (#1294) only add
 * entries to `PREFABS`:
 *  - A prefab is a kit item (`prefabs/<id>`, tools/assets/kits.ts) in the
 *    pack's own frame, its front facing +z, standing on y = 0.
 *  - It carries a part list: boxes approximating it, in that frame, as
 *    measured from the pack's file. The game draws every kit item with the
 *    pack's x negated (glTF's right hand to Babylon's left, render/city/kitView
 *    vertexData), so `placeRect` negates it too on the way onto the lot (#1413):
 *    the parts land where the model is drawn. On the
 *    lot they become the building's `parts`, so collision, enemy sight, the
 *    ruin and its rubble, the radar and every roof rule read it as any
 *    building, and every guarantee they keep holds for it unchanged.
 *  - `withPrefabs` swaps the picked buildings for prefabs on their own lots, as
 *    `withDepots` does (core/depot/depots): no lot, street or prop moves, and
 *    the picks are drawn from a seeded stream of their own. What stood on the
 *    old roof or hung off its walls goes with it (`withoutDressingOf`).
 *  - The model is drawn over the parts (render/city/prefabView); the shell
 *    draws the parts themselves, set in from the model's walls, as its far
 *    stand-in and its rubble's budget (render/city/build).
 *
 * Exterior only for the first slice: a prefab is sealed, no street door, no
 * inside (core/city/interior `sealedInterior`), its rooms cut away at bake
 * (KitItem.hollow). A sealed building shows no enterable door: the model's own
 * doorways look onto the stand-in's wall just behind them.
 *
 * River City's landmark towers (#1294, David's A on #1310) are prefabs too, of
 * the `towers` kit: the twist, the sail, the diagrid and the town hall, one of
 * each at most, on downtown lots (a lot on a downtown street, in a generated
 * tower's place; the town hall any building's), from a stream of their own
 * drawn after the Tactical City picks, so no other pick moves. Their parts are
 * stacked boxes, each band of their height cut to what is solid through it
 * (core/city/towerParts, derived from and held to the baked model).
 *
 * Standard (the `?prefabs=old` choice was deleted, David's A on #1780);
 * `?landmarks=off` (a debug word since David's A on
 * #1310) the generated towers in the landmarks' place. `sim`: the parts are
 * solid. Engine-free and seeded.
 */
import type { HomeId } from '../earth/homePlans';
import { homePrefab, isHomeId } from '../earth/homePrefabs';
import { isRuinId, ruinPrefab, type RuinId } from '../earth/ruinPlans';
import { seeded } from '../breach/random';
import { localeOf } from '../world/locale';
import { frontOf, withoutDressingOf, type Side } from '../depot/depots';
import {
	OPEN_PREFAB_IDS,
	PREFAB_IDS,
	TOWER_IDS,
	type ItemRef,
	type KitId,
	type OpenPrefabId,
	type PrefabId,
	type TowerId
} from './kits';
import type { Placement } from './dressing';
import { KERB } from './ground';
import {
	claimable,
	type Building,
	type CityLayout,
	type Part,
	type PrefabBackDoor,
	type PrefabOpen,
	type PrefabPlace,
	type Rect,
	type Slope
} from './layout';
import { spread } from './placement';
import { PREFAB_COLLISION } from './prefabCollision';
import { TOWER_PARTS } from './towerParts';

/** Rounded to the millimetre, so a quarter turn's cosines leave no 1e-16 on a wall. */
const mm = (v: number) => Math.round(v * 1000) / 1000;

/** Any pre-built building: Tactical City's (`prefabs` kit) or a River City landmark (`towers` kit). */
export type PrefabKind = PrefabId | TowerId;

/** The kit a prefab's model is an item of. */
export const prefabKit = (id: PrefabKind | HomeId | RuinId): KitId =>
	isHomeId(id)
		? 'homes'
		: isRuinId(id)
			? 'ruins'
			: (TOWER_IDS as readonly string[]).includes(id)
				? 'towers'
				: 'prefabs';

/** A box of a prefab's part list, in its own frame, the pack's (metres, front +z, ground y = 0; x as in the pack's file, not yet negated as drawn). */
export interface PrefabBox extends Rect {
	readonly y0: number;
	readonly y1: number;
	/**
	 * Solid, but no part of the shell's stand-in (render/city/build): a porch
	 * or canopy the model draws open, where a box set in from it would show.
	 */
	readonly solidOnly?: true;
	/**
	 * Its top slants (#1406): a ramp's run, walked and driven up as a wedge's
	 * slanted roof is (core/collision/proxy BoxSlope), its top `drop` under
	 * `y1` at `side` (in its own frame, turned with it onto the lot).
	 */
	readonly slope?: Pick<Slope, 'side' | 'drop'>;
	/** Out on the ground past the building (layout `Part.outlying`). */
	readonly outlying?: true;
}

export interface Prefab {
	/** Its footprint in its own frame: the lot must hold it, its front (z1) on the street. */
	readonly foot: Rect;
	/** Bottom to top: boxes approximating it. The last is its main roof. */
	readonly parts: readonly PrefabBox[];
	/** Index into PALETTE: its stand-in's walls (past the model's reach) and its rubble. */
	readonly color: number;
	/**
	 * How far the shell's stand-in is set in from its parts (m): into its outer
	 * walls' thickness, so near the eye the model's walls hide it and through
	 * its doorways it reads as a shut door.
	 */
	readonly inset: number;
	/** The most lot to spare round it (m): along its front, and behind it. */
	readonly slack: { readonly along: number; readonly deep: number };
	/**
	 * What the shell draws as its stand-in instead of its parts set in by
	 * `inset`, in its own frame, as they are: for an open-sided building (the
	 * parking garage), whose parts' boxes would show through its open decks.
	 * Each box lies inside the model's own solid concrete (its slabs, parapets
	 * and columns), so near the eye the model hides it.
	 */
	readonly standIn?: readonly PrefabBox[];
	/** How it is walked into (#1381): absent on a sealed one. */
	readonly enter?: PrefabEnter;
	/**
	 * The model's own ground floor at the street (#1500), in its frame and at its
	 * scale, as measured from the baked model: its top (m) and where it draws it.
	 * The model is seated with that top on the paving's (`seatOf`). Absent: it
	 * draws none, its walls and steps stand on y = 0, seated there on the paving.
	 */
	readonly floor?: { readonly top: number; readonly rect: Rect };
	/** How high its model's y = 0 stands (m), given outright (#2912, a home's: its floor at our ground floor's). */
	readonly seat?: number;
}

/**
 * How high a prefab's model stands (#1500): its own ground floor's top on the
 * paving's (KERB), so its thresholds, ramps and steps are flush with the
 * pavement it is walked in from, never under it. Its parts go with it.
 */
export function seatOf(p: Prefab): number {
	return p.seat ?? mm(KERB - (p.floor?.top ?? 0));
}

/**
 * A pre-built building you can walk into (#1381, OPEN_PREFABS): its last part
 * is its body, its outer walls' faces (its front, z1, the plane its street
 * doors stand in, inside the model's wall), and the city plans the inside of
 * that box as any building's (core/city/interior): floors at our storey, a
 * stair, rooms. The model's walls are the inside's walls, its glass see-through.
 */
export interface PrefabEnter {
	/** The model's scale: 1, or as much as brings its doorway to our street door's rule. */
	readonly scale: number;
	/** Each street door's middle along its body's front (its own x, m): the model's doorways. */
	readonly doors: readonly number[];
	/** The top floor's ceiling (m): just under the model's own, where ours would cut across its glass. */
	readonly ceiling?: number;
	/**
	 * The model's other doorways at the ground (#1706), each shut by its leaf, in
	 * the order they are tried: the city opens the first with walkable ground
	 * outside as a back door (core/city/interior withPrefabBackDoors), so no
	 * walk-in building is a dead end (#1065). The rest stay shut, their leaves
	 * drawn as the stand-in's (render/city/build).
	 */
	readonly back?: readonly PrefabDoorway[];
}

/**
 * One of a walk-in model's own doorways (#1706): the wall it is in (`side`, in
 * the pack's frame) and the leaf that shuts it, a box in the wall's thickness
 * as wide and high as the doorway, in the pack's frame at the walk-in scale.
 */
export interface PrefabDoorway {
	readonly side: Side;
	readonly leaf: PrefabBox;
}

/** A walk-in prefab building's own doorways (#1706, `PrefabEnter.back`) where the city stands them, in their order. */
export function placedDoorways(b: Building): PrefabBackDoor[] {
	const place = b.prefab;
	if (!place?.open) return [];
	const body = b.parts.at(-1)!;
	return (prefabOf(place).enter?.back ?? []).map(({ side, leaf }, index) => {
		const r = placeRect(leaf, place.x, place.z, place.yaw);
		const s = placeSide(side, place.yaw);
		const mx = (r.x0 + r.x1) / 2,
			mz = (r.z0 + r.z1) / 2;
		const at: readonly [number, number] =
			s === 'x0'
				? [body.x0, mz]
				: s === 'x1'
					? [body.x1, mz]
					: s === 'z0'
						? [mx, body.z0]
						: [mx, body.z1];
		const width = s[0] === 'x' ? r.z1 - r.z0 : r.x1 - r.x0;
		return { index, at, width: mm(width), top: mm(place.y + leaf.y1) };
	});
}

/** The parking garage's columns' centres, in its own frame: three lines of five, 7.8 m apart. */
const GARAGE_COLUMNS: readonly (readonly [number, number])[] = [-9.6, 0, 9.6].flatMap((x) =>
	[-15.6, -7.8, 0, 7.8, 15.6].map((z) => [x, z] as const)
);

/** A box in the parking garage's frame, from its centre on plan and its half sizes. */
const square = (x: number, z: number, h: number, y0: number, y1: number): PrefabBox => ({
	x0: x - h,
	x1: x + h,
	z0: z - h,
	z1: z + h,
	y0,
	y1
});

/** The parking garage's ramp lane in its own frame (#1406): the opening its decks leave for the ramps. */
const GARAGE_LANE = { x0: 6.4, x1: 9.7, z0: -11, z1: 11 } as const;

/**
 * One storey's run of the parking garage's ramp (#1406), as the model draws it:
 * a 0.3 m slab up the lane from its foot at z = 11 (its top at `foot`) to its
 * head at z = -11 (`head`, the deck above's top), 1:6.7. Walkable, so a run of
 * wedges whose slanted tops lie on the ramp's one plane, each with a level
 * underside under its low end: a storey's headroom over the run below kept
 * (2.7 m at least).
 */
function garageRamp(foot: number, head: number): PrefabBox[] {
	const { x0, x1, z0, z1 } = GARAGE_LANE;
	const pieces = 11;
	const len = (z1 - z0) / pieces;
	const rise = ((head - foot) * len) / (z1 - z0);
	const out: PrefabBox[] = [];
	for (let i = 0; i < pieces; i++) {
		const lo = mm(foot + rise * i),
			hi = mm(foot + rise * (i + 1));
		out.push({
			x0,
			x1,
			z0: mm(z1 - len * (i + 1)),
			z1: mm(z1 - len * i),
			y0: Math.max(0, mm(lo - 0.3)),
			y1: hi,
			// Low toward its foot (+z).
			slope: { side: 'z1', drop: mm(hi - lo) }
		});
	}
	return out;
}

/** One of the parking garage's decks (#1406): its slab round the ramp's opening, the middle piece last. */
function garageDeck(y0: number, y1: number): PrefabBox[] {
	const { x0, z0, z1 } = GARAGE_LANE;
	return [
		{ x0: -10, x1: 10, z0: -16, z1: z0, y0, y1 },
		{ x0: -10, x1: 10, z0: z1, z1: 16, y0, y1 },
		{ x0: -10, x1: x0, z0, z1, y0, y1 }
	];
}

/**
 * The parapet round one of the parking garage's decks (#1406): 0.24 m thick,
 * from under its slab to `top`; and the steel handrail along the ramp's
 * opening on its inner side, 7 cm under it (the model's is 6 cm thick: ours
 * 12, still a rail).
 */
function garageParapet(y0: number, top: number): PrefabBox[] {
	const t = 0.24;
	const { x0, z0, z1 } = GARAGE_LANE;
	return [
		{ x0: -10, x1: 10, z0: -16, z1: -16 + t, y0, y1: top },
		{ x0: -10, x1: 10, z0: 16 - t, z1: 16, y0, y1: top },
		{ x0: -10, x1: -10 + t, z0: -16 + t, z1: 16 - t, y0, y1: top },
		{ x0: 10 - t, x1: 10, z0: -16 + t, z1: 16 - t, y0, y1: top },
		{ x0: x0 - 0.06, x1: x0 + 0.06, z0, z1, y0, y1: mm(top - 0.07) }
	];
}

/**
 * The parking garage's stand-in (#1295): each deck's slab, its parapet ring and
 * the columns, 3 cm inside the model's concrete. The slabs leave out the ramp's
 * and the stairwell's openings, where the model draws its ramp and stairs.
 * The ramps, the stair core and the booth are no part of it: past the model's
 * reach a few metres of them are lost in the decks.
 */
function garageStandIn(): PrefabBox[] {
	const e = 0.03;
	const out: PrefabBox[] = [];
	// Each deck: its slab (concrete under the asphalt) and its parapet on it.
	for (const [s0, s1, p1] of [
		[3.05, 3.38, 4.5],
		[6.35, 6.68, 7.8]
	] as const) {
		const y0 = s0 + e,
			y1 = s1 - e;
		// The ramp's opening at x 6.4..9.7, z -11..11; the stairwell's at x -9.62..-6.88, z 10.48..14.3.
		out.push(
			{ x0: -10 + e, x1: 10 - e, z0: -16 + e, z1: -11 - e, y0, y1 },
			{ x0: -10 + e, x1: 6.4 - e, z0: -11 - e, z1: 10.48 - e, y0, y1 },
			{ x0: -6.88 + e, x1: 6.4 - e, z0: 10.48 - e, z1: 11 + e, y0, y1 },
			{ x0: -6.88 + e, x1: 10 - e, z0: 11 + e, z1: 16 - e, y0, y1 },
			{ x0: -10 + e, x1: -6.88 + e, z0: 14.3 + e, z1: 16 - e, y0, y1 }
		);
		// The parapet: a ring 0.24 m thick round the deck's edge, from the asphalt (0.02 m over the slab).
		const q0 = s1 + 0.02 + e,
			q1 = p1 - e,
			t = 0.24 - e;
		out.push(
			{ x0: -10 + e, x1: 10 - e, z0: -16 + e, z1: -16 + t, y0: q0, y1: q1 },
			{ x0: -10 + e, x1: 10 - e, z0: 16 - t, z1: 16 - e, y0: q0, y1: q1 },
			{ x0: -10 + e, x1: -10 + t, z0: -16 + t, z1: 16 - t, y0: q0, y1: q1 },
			{ x0: 10 - t, x1: 10 - e, z0: -16 + t, z1: 16 - t, y0: q0, y1: q1 }
		);
	}
	// The columns, 0.6 m square, from the ground slab to under the roof's (one box through deck 2).
	for (const [x, z] of GARAGE_COLUMNS) out.push(square(x, z, 0.3 - e, 0.1 + e, 6.35 - e));
	return out;
}

/** The bank's slab (#1500): 0.1 m over the pack's street, its walls' footprint (its portico's floor is the pavement). */
const BANK_FLOOR = { top: 0.1, rect: { x0: -10.25, x1: 10.25, z0: -7.25, z1: 7.25 } } as const;

/**
 * The prefabs, by kit item. Measured from the baked model (`prefabs/<id>` in
 * public/assets/kits/kits.json; prefabs.test holds the two together).
 *
 * The bank (Low Poly Tactical City `bank`): two 4 m storeys, ours, so kept
 * whole at the pack's size; stone cladding round a 20.5 x 14.5 m block to its
 * cornice at 9.05 m, and a portico of two columns under a canopy, 1.4 m out
 * over its steps. Its roof mast is no part: a pilot passes it.
 */
export const PREFABS: Readonly<Record<PrefabKind, Prefab>> = {
	bank: {
		foot: { x0: -10.25, x1: 10.25, z0: -7.25, z1: 8.66 },
		parts: [
			// The portico (#1406): its two columns and its canopy, open between them as drawn.
			{ x0: -2.47, x1: -1.93, z0: 7.63, z1: 8.17, y0: 0, y1: 4, solidOnly: true },
			{ x0: 1.93, x1: 2.47, z0: 7.63, z1: 8.17, y0: 0, y1: 4, solidOnly: true },
			{ x0: -3, x1: 3, z0: 7.25, z1: 8.66, y0: 3.95, y1: 4.3, solidOnly: true },
			{ x0: -10.25, x1: 10.25, z0: -7.25, z1: 7.25, y0: 0, y1: 9.05 }
		],
		color: 2,
		// Its walls' faces at 10 and 7 m, 0.3 m thick: the stand-in at 9.75 and 6.75.
		inset: 0.5,
		slack: { along: 12, deep: 16 },
		// Its slab, 0.1 m over the pack's street, under its walls.
		floor: BANK_FLOOR
	},
	// City hall: a 40.4 x 12.4 m block of two storeys (5.1 m and 4.5 m: kept whole,
	// sealed) to its roof at 9.6 m under a parapet, a stair tower to 12.55 m off
	// centre, and a portico of six columns under a flat canopy at 7.5 m, out to
	// its steps. Its two flagpoles (12 m) are no part: a pilot passes them.
	city_hall: {
		foot: { x0: -20.19, x1: 20.19, z0: -6.19, z1: 11.56 },
		parts: [
			// The portico (#1406): six columns on their 1.2 m plinths and the canopy over them,
			// open between as drawn, the floor under it a step over the street.
			...[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((x): PrefabBox => ({
				x0: x - 0.6,
				x1: x + 0.6,
				z0: 8.6,
				z1: 9.8,
				y0: 0,
				y1: 6.6,
				solidOnly: true
			})),
			{ x0: -9.4, x1: 9.4, z0: 6.19, z1: 10.15, y0: 6.6, y1: 7.5, solidOnly: true },
			{ x0: -20.19, x1: 20.19, z0: -6.19, z1: 6.19, y0: 0, y1: 9.6 },
			{ x0: -10.8, x1: -7.5, z0: -0.79, z1: 5.85, y0: 0, y1: 12.55 }
		],
		color: 9,
		// Its walls' outer faces 0.2 m proud of their glass: the stand-in behind the glass.
		inset: 0.5,
		slack: { along: 12, deep: 16 },
		// The portico's floor, 0.1 m over the pack's street; its three shallow steps down to the
		// street (to 3 cm under the floor) are under the paving.
		floor: { top: 0.1, rect: { x0: -9, x1: 9, z0: 5.99, z1: 10 } }
	},
	// A row of seven shops (Low Poly Tactical City `shops_row`): 55.4 x 12.4 m, two
	// 4 m storeys, ours, to its roof at 8 m; a few false fronts and signs stand
	// above it (to 10.95 m) and its awnings 1.5 m out over the pavement, no part.
	shops_row: {
		foot: { x0: -27.72, x1: 27.72, z0: -6.22, z1: 7.68 },
		parts: [{ x0: -27.72, x1: 27.72, z0: -6.22, z1: 6.22, y0: 0, y1: 8 }],
		color: 3,
		inset: 0.5,
		slack: { along: 12, deep: 16 }
	},
	// Flats (`apartments`): a 36.4 x 14.4 m block of four 3.3 m storeys over a 3.9 m
	// ground floor (kept whole, sealed: the pack's own proportions) to its roof at
	// 13.9 m, a stair headhouse to 16.85 m, and two stacks of balconies 1.3 m out
	// on its front, no part.
	apartments: {
		foot: { x0: -18.22, x1: 18.35, z0: -7.36, z1: 8.47 },
		parts: [
			{ x0: -18.22, x1: 18.22, z0: -7.2, z1: 7.2, y0: 0, y1: 13.9 },
			{ x0: -2.41, x1: 2.41, z0: 1.05, z1: 7, y0: 0, y1: 16.85 }
		],
		color: 6,
		inset: 0.5,
		slack: { along: 12, deep: 16 }
	},
	// A warehouse: a 34 x 26 m shed to its roof at 8.3 m (skylights to 8.8 m), a
	// 1.2 m loading dock along its front under three roller doors, and steps.
	warehouse: {
		foot: { x0: -19.1, x1: 17.22, z0: -14.8, z1: 18.8 },
		parts: [
			{ x0: -16, x1: 16, z0: 13, z1: 17, y0: 0, y1: 1.2 },
			// The steps up onto the dock along its whole front (#1406): six 0.2 m risers, 0.3 m treads.
			...[1.2, 1, 0.8, 0.6, 0.4, 0.2].map((y1, i): PrefabBox => ({
				x0: -16.6,
				x1: 16.6,
				z0: mm(17 + 0.3 * i),
				z1: mm(17.3 + 0.3 * i),
				y0: 0,
				y1,
				solidOnly: true
			})),
			{ x0: -17, x1: 17, z0: -13, z1: 13, y0: 0, y1: 8.3 }
		],
		color: 5,
		inset: 0.5,
		slack: { along: 12, deep: 16 }
	},
	// A glass cafe pavilion: 14.8 x 10.8 m to its roof at 4.35 m, its sign on the
	// roof to 5.2 m, and a terrace of tables under parasols round two sides, no part.
	cafe_pavilion: {
		foot: { x0: -7.4, x1: 9.8, z0: -5.4, z1: 9.2 },
		parts: [{ x0: -7.4, x1: 7.4, z0: -5.4, z1: 5.4, y0: 0, y1: 4.35 }],
		color: 11,
		// Its roof 0.4 m out over its glass: the stand-in 0.1 m behind the glass.
		inset: 0.5,
		slack: { along: 12, deep: 16 }
	},
	// A parking garage (`parking_garage`): open-sided, 20 x 32 m, the ground and two
	// decks (their slabs' tops at 3.4 and 6.7 m, each under a 1.1 m parapet) on
	// three lines of 0.6 m columns; a straight ramp up each storey in a lane down
	// its right side (x 6.4 to 9.7 m, z -11 to 11), a stair core in its front left
	// corner, and a ticket booth and barrier before its entrance. Its seven parked
	// cars are left out at bake (tools/assets/kits.ts PREFAB_SKIP). Its parts are
	// what it is solid in, walked as it looks (#1406): each ramp's run sloped up
	// the lane (`garageRamp`), the decks as slabs over open storeys round the
	// ramp's opening, every column, the kerb beside the lane, the parapets round
	// the decks, the stair core whole (sealed: its stair is inside) and the booth.
	// The sign over its entrance (to 10.5 m) is no part: a pilot passes it. Its
	// stand-in is its own (`standIn`): its parts set in would show through its
	// open sides.
	parking_garage: {
		foot: { x0: -10.02, x1: 10.01, z0: -16.01, z1: 18.6 },
		parts: [
			// The stair core, from the ground to the roof deck.
			{ x0: -9.75, x1: -6.75, z0: 10.33, z1: 15.6, y0: 0, y1: 6.7 },
			// The ramp: the ground floor (its asphalt at 0.1 m) up to deck 2, deck 2 up to the roof deck.
			...garageRamp(0.1, 3.4),
			...garageRamp(3.4, 6.7),
			// The kerb along the lane's inner side on the ground floor, a step high.
			{ x0: 6.25, x1: 6.4, z0: -11, z1: 11, y0: 0, y1: 0.5, solidOnly: true },
			// The ticket booth before the entrance.
			{ x0: 6.3, x1: 7.5, z0: 17.2, z1: 18.6, y0: 0, y1: 2.6, solidOnly: true },
			// The columns, to under the roof deck (the lane's outer three beside the ramp).
			...GARAGE_COLUMNS.map(([x, z]) => square(x, z, 0.3, 0, 6.35)),
			// The parapets and the opening's handrails, from under each deck's slab: a rim over its
			// asphalt, as a generated roof's.
			...garageParapet(3.05, 4.5),
			...garageParapet(6.35, 7.8),
			// Deck 2's slab, then the roof deck's, its middle piece the main roof.
			...garageDeck(3.05, 3.4),
			...garageDeck(6.35, 6.7)
		],
		color: 8,
		inset: 0.5,
		slack: { along: 12, deep: 16 },
		standIn: garageStandIn(),
		// Its ground floor's asphalt, 0.1 m over the pack's street: the ramp's foot on it.
		floor: { top: 0.1, rect: { x0: -10, x1: 10, z0: -16, z1: 16 } }
	},
	// River City's landmark towers (#1294): each its baked model's footprint, its parts
	// TOWER_PARTS. They are in no stand-in's way: each band's boxes lie inside its
	// skin all its height, so set in by `inset` they stay hidden behind it.
	// The twist: a 25.5 m square plan turning as it rises, white floor edges and
	// pale glass, to its roof at 152.3 m (a helipad) under a glass rail to 155.2 m.
	twist: tower('twist', { x0: -16.62, x1: 16.62, z0: -16.62, z1: 16.62 }, 9),
	// The sail: a rounded plan narrowing as it rises, two sky gardens cut into its
	// side, to its roof at 137.9 m (a helipad) inside a parapet to 140.8 m.
	sail: tower('sail', { x0: -18.05, x1: 18.05, z0: -11.91, z1: 11.91 }, 9),
	// The diagrid: the gherkin, its steel lattice over smoked glass, swelling to
	// 35.4 m across at 66 m and closing to a point at 147.65 m; parts to 144 m.
	diagrid: tower('diagrid', { x0: -17.72, x1: 17.72, z0: -17.72, z1: 17.72 }, 11),
	// The town hall: a 30 x 18 m block of three tall storeys to its eaves at 13.8 m
	// under a pitched roof, and a clock tower over its front to the belfry at
	// 30.5 m, its copper spire to 44.3 m no part.
	town_hall: tower('town_hall', { x0: -15.2, x1: 15.2, z0: -9.79, z1: 9.79 }, 2)
};

/** The shops row's street doors (#1381): each in the middle of a shop's own doorway, as cut to our size (the last one 5 cm in, clear of the end wall). */
const SHOP_DOORS: readonly number[] = [-20.75, -7.25, 6.25, 18.85, 25.9];

/** The flats' scale as walked into (#1381): their 13.9 m body made 16 m, four of our storeys. */
const FLATS = 1.152;

/** A box of the flats' frame (the pack's) at their walk-in scale. */
function flats<T extends Rect>(b: T): T {
	const out = { ...b } as unknown as Record<string, unknown>;
	for (const k of ['x0', 'x1', 'z0', 'z1', 'y0', 'y1'])
		if (typeof out[k] === 'number') out[k] = mm((out[k] as number) * FLATS);
	return out as unknown as T;
}

/**
 * A leaf shutting one of a walk-in model's doors the city gives it none of
 * (#1381): 1.24 m wide (the pack's 1.2 m doors), from the ground to `top`, in
 * its wall's thickness between `out` (the wall's outer side) and `inner`. `at`
 * is its middle along the wall on `side` of the model, in the pack's frame.
 */
function leaf(at: number, side: Side, out: number, inner: number, top: number): PrefabBox {
	const [a, b] = [at - 0.62, at + 0.62];
	const sign = side === 'z0' || side === 'x0' ? -1 : 1;
	const [w0, w1] = [Math.min(out, inner) * sign, Math.max(out, inner) * sign].sort(
		(p, q) => p - q
	) as [number, number];
	return side[0] === 'z'
		? { x0: mm(a), x1: mm(b), z0: mm(w0), z1: mm(w1), y0: 0, y1: top }
		: { x0: mm(w0), x1: mm(w1), z0: mm(a), z1: mm(b), y0: 0, y1: top };
}

/**
 * The reveals round a doorway cut through a walk-in model's front wall at bake
 * (#1381, tools/assets/kits.ts OPEN_CUTS): a jamb each side and a lintel over
 * it, 4 cm thick, between the wall's faces (z0..z1), so the cut shows a wall's
 * thickness, not the hollow between its skins. `u` is its middle and `half`
 * its half width, from `sill` to `head`; in its own frame, at its scale.
 */
function reveals(
	u: number,
	half: number,
	sill: number,
	head: number,
	z0: number,
	z1: number
): PrefabBox[] {
	const t = 0.04;
	return [
		{ x0: mm(u - half - t), x1: mm(u - half), z0, z1, y0: sill, y1: head },
		{ x0: mm(u + half), x1: mm(u + half + t), z0, z1, y0: sill, y1: head },
		{ x0: mm(u - half - t), x1: mm(u + half + t), z0, z1, y0: head, y1: mm(head + t) }
	];
}

/**
 * A walk-in model's front wall where it stands proud of its body (#1381): the
 * body's front is 5 cm inside the wall's inner skin, so a door's leaves stand
 * in the wall's thickness, but the wall's outer face is 20 cm farther out. Solid
 * strips from `z0` (the body's front) to `z1` (the outer face), from the ground
 * to `top` beside each door (`half` wide each side of `doors`), and one across
 * its whole front over the doors' reveals (`head` up), so the pilot and rounds
 * stop on the drawn face. In its own frame; open (solidOnly), no stand-in.
 */
function facade(
	doors: readonly number[],
	half: number,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	head: number,
	top: number
): PrefabBox[] {
	const edges = [x0, ...doors.flatMap((u) => [mm(u - half), mm(u + half)]), x1];
	const out: PrefabBox[] = [];
	for (let i = 0; i < edges.length; i += 2)
		if (edges[i + 1]! - edges[i]! > 1e-6)
			out.push({ x0: edges[i]!, x1: edges[i + 1]!, z0, z1, y0: 0, y1: top, solidOnly: true });
	out.push({ x0, x1, z0, z1, y0: mm(head + 0.04), y1: top, solidOnly: true });
	return out;
}

/**
 * The pre-built buildings you can walk into (#1381, Options > Experimental >
 * Pre-built doors on Enterable): each its model from the `openprefabs` kit (its
 * glass see-through), its parts with its body last. Measured from the source,
 * at the scale given. What each kept or scaled, and why:
 *
 * The bank: kept at the pack's size. Its storeys are already ours (its upper
 * floor at 4.3 m, its roof's ceiling at 7.7 m), and its doorway, 2.6 m wide
 * and 2.9 m high between the portico's columns, holds our 2.4 x 2.7 m door
 * (its head 0.1 m into the model's lintel). Its body is its walls' outer
 * faces, its front 5 cm inside the front wall, so the door's leaves stand in
 * the wall's thickness; the portico's two columns and its canopy are solid,
 * open between, so the way to the door is clear. Its stand-in is the roof's
 * slab, inside the model's (no box shows through its glass), and a leaf
 * shutting each of its back and side doors (1.2 m, the pack's), framed by the
 * frames the bake keeps (tools/assets/kits.ts OPEN_HOLLOW_KEEP), but the one
 * the city opens as its back door (#1706, `PrefabEnter.back`).
 */
export const OPEN_PREFABS: Readonly<Record<OpenPrefabId, Prefab>> = {
	bank: {
		foot: PREFABS.bank.foot,
		parts: [
			{ x0: -2.47, x1: -1.93, z0: 7.63, z1: 8.17, y0: 0, y1: 4, solidOnly: true },
			{ x0: 1.93, x1: 2.47, z0: 7.63, z1: 8.17, y0: 0, y1: 4, solidOnly: true },
			{ x0: -3, x1: 3, z0: 7, z1: 8.6, y0: 3.95, y1: 4.3, solidOnly: true },
			{ x0: -10, x1: 10, z0: -7, z1: 6.95, y0: 0, y1: 9.05 }
		],
		color: PREFABS.bank.color,
		inset: PREFABS.bank.inset,
		slack: PREFABS.bank.slack,
		standIn: [{ x0: -9.95, x1: 9.95, z0: -6.95, z1: 6.9, y0: 7.72, y1: 7.96 }],
		enter: {
			scale: 1,
			doors: [0],
			ceiling: 7.68,
			// Its back and side doors (1.2 m, the pack's), each a leaf in its wall's thickness:
			// one opens as a back door (#1706). In the pack's frame, as every box here
			// (placeRect turns them as drawn, #1413).
			back: [
				{ side: 'z0', leaf: { x0: -6.22, x1: -4.98, z0: -6.95, z1: -6.75, y0: 0, y1: 2.32 } },
				{ side: 'x1', leaf: { x0: 9.75, x1: 9.95, z0: 3.38, z1: 4.62, y0: 0, y1: 2.32 } }
			]
		},
		floor: BANK_FLOOR
	},
	// The cafe pavilion: scaled 1.2. Its door is 2.0 x 2.6 m in the pack, under our
	// rule; at 1.2 it is 2.4 x 3.1 m, our door in it. Its one storey (glass to 4.5 m,
	// its ceiling at 4.8 m) is taller than ours, so its floor's ceiling is the model's,
	// not a storey's, where ours would cut across its glass. Its body is its glass
	// walls, 16.8 x 12 m to its roof at 5.22 m; its roof's overhang (0.48 m) is no part.
	cafe_pavilion: {
		foot: { x0: -8.88, x1: 11.76, z0: -6.48, z1: 11.04 },
		parts: [{ x0: -8.4, x1: 8.4, z0: -6, z1: 6, y0: 0, y1: 5.22 }],
		color: PREFABS.cafe_pavilion.color,
		inset: PREFABS.cafe_pavilion.inset,
		slack: PREFABS.cafe_pavilion.slack,
		standIn: [
			{ x0: -8.85, x1: 8.85, z0: -6.45, z1: 6.45, y0: 4.83, y1: 5.17 },
			// The pack leaves a bay of its front open beside the door, and a bay beside its
			// side door: no way in for us, so each is shut with a panel in its frame. In the
			// pack's frame (see the bank).
			{ x0: 1.3, x1: 3.48, z0: 5.94, z1: 6.06, y0: 0.48, y1: 4.5 },
			{ x0: 8.34, x1: 8.46, z0: 1.14, z1: 3.3, y0: 0.48, y1: 4.5 }
		],
		enter: {
			scale: 1.2,
			doors: [0],
			ceiling: 4.78,
			// Its side door, a panel in its frame until it opens as a back door (#1706).
			back: [{ side: 'x1', leaf: { x0: 8.34, x1: 8.46, z0: -1.2, z1: 0.96, y0: 0, y1: 4.5 } }]
		}
	},
	// The shops row: kept at the pack's size. Its two storeys are ours already (its
	// upper floor at 4.3 m, its top ceiling at 7.6 m), but its five shop doors are
	// 1.6 m wide and 2.5 m high: each is cut wider and taller at bake to our door's
	// opening, 2.5 x 3.0 m round the model's own doorway (tools/assets/kits.ts
	// OPEN_CUTS), a reveal lining each cut. One street door per shop doorway; its four
	// back doors (1.2 m, the pack's) shut. Its body is its walls' outer faces, its
	// front 5 cm inside the front wall's inner skin, and its front wall's outer face
	// (6.15 m) solid beside and over its doors; its awnings are no part, as sealed.
	shops_row: {
		foot: PREFABS.shops_row.foot,
		parts: [
			...facade(SHOP_DOORS, 1.25, -27.5, 27.5, 5.95, 6.15, 3, 8),
			{ x0: -27.5, x1: 27.5, z0: -6, z1: 5.95, y0: 0, y1: 8 }
		],
		color: PREFABS.shops_row.color,
		inset: PREFABS.shops_row.inset,
		slack: PREFABS.shops_row.slack,
		standIn: [
			{ x0: -27.45, x1: 27.45, z0: -5.95, z1: 5.9, y0: 7.62, y1: 7.86 },
			...[-17.75, -4.25, 9.25, 21.7].map((x) => leaf(x, 'z0', 6.1, 5.9, 2.4)),
			...SHOP_DOORS.flatMap((u) => reveals(u, 1.25, 0.11, 3, 5.87, 6.14))
		],
		enter: { scale: 1, doors: SHOP_DOORS, ceiling: 7.58 }
	},
	// The flats: scaled 1.152. Their storeys are 3.9 m on the ground and 3.3 m over
	// it, so no one scale makes them all ours: at 1.152 the body is 16 m, four of our
	// storeys for the model's four, and each of our slabs lies in the wall between
	// one row of windows and the next (the model's floors 0.4, 0.25 and 0.05 m over
	// ours). Its 1.4 m front door is cut wider and taller to our door's opening, 2.5 x
	// 3.0 m at that scale, its back and side doors shut but one (#1706). Its stair headhouse stands on
	// its roof (its core inside, and its corridor and cross walls, are cut away at bake
	// with its rooms: tools/assets/kits.ts OPEN_ROOMS); its balconies are no part.
	apartments: {
		foot: flats({ x0: -18.22, x1: 18.35, z0: -7.36, z1: 8.47 }),
		parts: [
			// Its front wall's cladding on the ground storey, either side of the door: solid,
			// 0.2 m proud of the body (the ground part first, as every building's).
			flats({ x0: -18.16, x1: -1.13, z0: 6.96, z1: 7.16, y0: 0, y1: 3.9, solidOnly: true }),
			flats({ x0: 1.13, x1: 18.16, z0: 6.96, z1: 7.16, y0: 0, y1: 3.9, solidOnly: true }),
			flats({ x0: -2.41, x1: 2.41, z0: 1.05, z1: 7, y0: 13.9, y1: 16.85 }),
			flats({ x0: -18, x1: 18, z0: -7, z1: 6.96, y0: 0, y1: 13.9 })
		],
		color: PREFABS.apartments.color,
		inset: PREFABS.apartments.inset,
		slack: PREFABS.apartments.slack,
		standIn: [
			flats({ x0: -17.95, x1: 17.95, z0: -6.95, z1: 6.9, y0: 13.52, y1: 13.76 }),
			...reveals(0, 1.25, mm(0.11 * FLATS), 3, mm(6.87 * FLATS), mm(7.14 * FLATS))
		],
		enter: {
			scale: FLATS,
			doors: [0],
			ceiling: 15.53,
			// Its back and side doors, shut until one opens as a back door (#1706).
			back: [
				{ side: 'z0', leaf: flats(leaf(-9, 'z0', 7.1, 6.9, 2.4)) },
				{ side: 'x1', leaf: flats(leaf(-3.5, 'x1', 18.1, 17.9, 2.4)) }
			]
		}
	},
	// City hall: kept at the pack's size, two storeys (5.1 and 4.5 m) in a 9.6 m body:
	// two of ours, the ground floor's ceiling under its windows' head and the upper
	// floor a tall hall under the model's high windows. Its front door (2.4 x 2.8 m in
	// its frame) is cut to our door's opening, 2.6 x 3.0 m like the bank's; its two side
	// doors, its end doors and its back door shut, but one opened at the back or an end
	// (#1706; its front side doors stay shut behind the solid front). The portico as sealed, open between
	// its columns: 1.8 m between the middle two, the way out to the street. Its stair
	// tower stands on its roof; the stair core under it, up both storeys, is cut away
	// at bake with whatever else of the model stood in its rooms (tools/assets/kits.ts
	// OPEN_ROOMS). Its front wall's outer face (6.15 m) is solid beside and over its door.
	city_hall: {
		foot: PREFABS.city_hall.foot,
		parts: [
			...facade([0], 1.3, -20, 20, 5.95, 6.15, 3, 9.6),
			...PREFABS.city_hall.parts.filter((q) => q.solidOnly),
			{ x0: -10.8, x1: -7.5, z0: -0.79, z1: 5.85, y0: 9.6, y1: 12.55 },
			{ x0: -20, x1: 20, z0: -6, z1: 5.95, y0: 0, y1: 9.6 }
		],
		color: PREFABS.city_hall.color,
		inset: PREFABS.city_hall.inset,
		slack: PREFABS.city_hall.slack,
		standIn: [
			{ x0: -19.95, x1: 19.95, z0: -5.95, z1: 5.9, y0: 9.22, y1: 9.46 },
			leaf(-12, 'z1', 5.9, 6.1, 2.4),
			leaf(12, 'z1', 5.9, 6.1, 2.4),
			...reveals(0, 1.3, 0.11, 3, 5.87, 6.14)
		],
		enter: {
			scale: 1,
			doors: [0],
			ceiling: 9.18,
			// Its back door, then its end doors, shut until one opens as a back door (#1706).
			back: [
				{ side: 'z0', leaf: leaf(-6, 'z0', 6.1, 5.9, 2.4) },
				{ side: 'x0', leaf: leaf(0, 'x0', 20.1, 19.9, 2.4) },
				{ side: 'x1', leaf: leaf(0, 'x1', 20.1, 19.9, 2.4) }
			]
		},
		floor: PREFABS.city_hall.floor!
	}
};

/**
 * The Tactical City prefabs with their collision baked from their models
 * (#1525, David's A on #1506): their parts PREFAB_COLLISION (core/city/
 * prefabCollision, written by tools/assets/prefab-collision.ts), boxes for
 * walls and slabs and wedges for ramps, as the model is drawn. Their stand-in
 * stays what it was: the hand-made parts' boxes set in by `inset` (or their own
 * `standIn`), so near the eye and far off they look as before; only what is
 * solid changed. `?bakedcollision=off` the hand-made parts (PREFABS), as before.
 */
export const BAKED_PREFABS: Readonly<Record<PrefabId, Prefab>> = Object.fromEntries(
	PREFAB_IDS.map((id) => {
		const hand = PREFABS[id];
		const s = hand.inset;
		const standIn =
			hand.standIn ??
			hand.parts
				.filter((q) => !q.solidOnly)
				.map(({ x0, x1, z0, z1, y0, y1 }) => ({
					x0: mm(x0 + s),
					x1: mm(x1 - s),
					z0: mm(z0 + s),
					z1: mm(z1 - s),
					y0,
					y1: mm(y1 - s)
				}));
		return [id, { ...hand, parts: PREFAB_COLLISION[id], standIn }];
	})
) as unknown as Record<PrefabId, Prefab>;

/** What a prefab building is: its kind's sealed prefab (baked, #1525, or hand-made), or the one you can walk into (#1381). */
export function prefabOf(place: {
	readonly id: PrefabKind | HomeId | RuinId;
	readonly open?: unknown;
	readonly baked?: boolean;
	readonly whole?: boolean;
}): Prefab {
	if (isHomeId(place.id)) return homePrefab(place.id);
	if (isRuinId(place.id)) return ruinPrefab(place.id, place.whole);
	if (place.open) return OPEN_PREFABS[place.id as OpenPrefabId];
	return place.baked ? BAKED_PREFABS[place.id as PrefabId] : PREFABS[place.id as PrefabKind];
}

/** Whether a prefab of `kind` (walk-in with `open`) takes its baked collision when asked for it: the sealed Tactical City ones (#1525, slice 1). */
const bakes = (kind: PrefabKind | HomeId | RuinId, open: boolean) =>
	!open && (PREFAB_IDS as readonly string[]).includes(kind);

/**
 * Collision baked from each model's geometry (#1525, David's A on #1506):
 * standard, the sealed pre-built buildings' parts baked from their models;
 * `off` (`?bakedcollision=off`, a kill switch) their hand-made boxes, as
 * before. `sim`: what is solid.
 */
export function pickBakedCollision(search: string): 'baked' | 'off' {
	const raw = new URLSearchParams(search).get('bakedcollision')?.trim().toLowerCase();
	return raw === 'off' ? 'off' : 'baked';
}

/** The kit item a prefab building's model is (#1381: a walk-in one's from `openprefabs`). */
export function prefabItem(place: Pick<PrefabPlace, 'id' | 'open'>): ItemRef {
	return `${place.open && !isHomeId(place.id) ? 'openprefabs' : prefabKit(place.id)}/${place.id}` as ItemRef;
}

/**
 * Where a pre-built model's item meets the pavement (#1515, after #1500), in
 * the pack's frame: the paving's top (its own floor's, `floor.top`, or y = 0)
 * and the rect the paving is opened under (its floor's), or null for an item
 * that is no pre-built model. Its far copy (`.far`) is seated the same.
 * render/city/hiddenFloors cutSeatPlane cuts what of the model lies in that
 * plane past the opening, where the pavement is.
 */
export function seatPlaneOf(item: string): { readonly y: number; readonly open?: Rect } | null {
	const [kit, name = ''] = item.split('/');
	const id = name.replace(/\.far$/, '');
	const p =
		kit === 'openprefabs'
			? (OPEN_PREFABS as Record<string, Prefab>)[id]
			: kit === 'prefabs' || kit === 'towers'
				? (PREFABS as Record<string, Prefab>)[id]
				: undefined;
	if (!p) return null;
	return p.floor ? { y: p.floor.top, open: p.floor.rect } : { y: 0 };
}

/** Each prefab building's model as a placement (render/city/prefabView draws them), with the building it is. */
export function prefabPlacements(
	layout: CityLayout
): { readonly placement: Placement; readonly building: number }[] {
	const out: { placement: Placement; building: number }[] = [];
	layout.buildings.forEach((b, building) => {
		const p = b.prefab;
		// A whole gas station (#4019) has no kit's model: render/city/gasStationView draws it.
		if (!p || p.whole) return;
		// A walk-in one (#1381): the `openprefabs` kit's model, at its own scale.
		const item: ItemRef = prefabItem(p);
		const scale = prefabOf(p).enter?.scale ?? 1;
		out.push({
			placement: { item, x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale, prop: -1 },
			building
		});
	});
	return out;
}

/** Pre-built doors (#1381, decided: Enterable): `open` ships, the bank, the cafe, the shops row, the flats and city hall enterable. `?prefabdoors=sealed` is the debug kill switch, the old shut buildings. A `sim` switch: their doors open, their insides are walked. */
export function pickPrefabDoors(search: string): 'sealed' | 'open' {
	const raw = new URLSearchParams(search).get('prefabdoors')?.trim().toLowerCase();
	return raw === 'sealed' ? 'sealed' : 'open';
}

/** A landmark tower (#1294): its footprint, its parts from TOWER_PARTS, sealed like any prefab. */
function tower(id: TowerId, foot: Rect, color: number): Prefab {
	return { foot, parts: TOWER_PARTS[id], color, inset: 0.5, slack: { along: 12, deep: 16 } };
}

export const PREFAB = {
	/** At most this many prefabs in a city (one of each kind)... */
	max: 7,
	/** ...no two closer than this, wall to wall (m): a landmark, never a row of them. */
	spacing: 250,
	/** Lot to keep clear round the model (m), so it never touches a neighbour's wall. */
	margin: 0.5
} as const;

/** The model's yaw (Placement's: 0 = +z) that turns its front to `side`. */
const YAW: Record<Side, number> = { z1: 0, x1: Math.PI / 2, z0: Math.PI, x0: -Math.PI / 2 };

/** Its front's outward unit on plan. */
const OUT: Record<Side, readonly [number, number]> = {
	x0: [-1, 0],
	x1: [1, 0],
	z0: [0, -1],
	z1: [0, 1]
};

/**
 * A rect of a prefab's frame (the pack's) as the model is drawn in its own
 * frame (#1413): x negated, as render/city/kitView's vertexData negates every
 * kit item's (glTF is right-handed, Babylon left). The model's doors, ramps and
 * stair stand on the other side of x = 0 from the pack's file.
 */
export function drawnRect(r: Rect): Rect {
	return { x0: -r.x1, x1: -r.x0, z0: r.z0, z1: r.z1 };
}

/**
 * A rect of a prefab's frame (the pack's) on the lot, where the model is drawn:
 * its x negated as drawn (`drawnRect`), turned by `yaw` (a quarter turn's
 * multiple) about its origin, then moved to (x, z). Placement's turn: its +z
 * goes to (sin, cos), its +x to (cos, -sin).
 */
export function placeRect(pack: Rect, x: number, z: number, yaw: number): Rect {
	const r = drawnRect(pack);
	const c = Math.round(Math.cos(yaw)),
		s = Math.round(Math.sin(yaw));
	const xs: number[] = [],
		zs: number[] = [];
	for (const [u, w] of [
		[r.x0, r.z0],
		[r.x1, r.z0],
		[r.x0, r.z1],
		[r.x1, r.z1]
	] as const) {
		xs.push(u * c + w * s);
		zs.push(-u * s + w * c);
	}
	return {
		x0: mm(x + Math.min(...xs)),
		x1: mm(x + Math.max(...xs)),
		z0: mm(z + Math.min(...zs)),
		z1: mm(z + Math.max(...zs))
	};
}

/**
 * A side of a prefab's frame (the pack's) on the lot, as `placeRect` turns its
 * rects (#1406): x negated as drawn, then turned by `yaw`.
 */
export function placeSide(side: Side, yaw: number): Side {
	const [u, w] = OUT[side];
	const c = Math.round(Math.cos(yaw)),
		s = Math.round(Math.sin(yaw));
	const x = -u * c + w * s,
		z = u * s + w * c;
	return x > 0.5 ? 'x1' : x < -0.5 ? 'x0' : z > 0.5 ? 'z1' : 'z0';
}

const alongOf = (side: Side, r: Rect) => (side[0] === 'x' ? r.z1 - r.z0 : r.x1 - r.x0);
const deepOf = (side: Side, r: Rect) => (side[0] === 'x' ? r.x1 - r.x0 : r.z1 - r.z0);

/** The prefabs of `ids` that fit building `b`'s lot, facing `side`, in their order. */
function fitting<K extends PrefabKind>(
	b: Building,
	side: Side,
	t: { readonly margin: number },
	ids: readonly K[]
): K[] {
	return ids.filter((id) => holds(b, side, t, PREFABS[id], true));
}

/** Whether building `b`'s lot, facing `side`, holds prefab `p` (with `snug`, with little to spare). */
function holds(
	b: Building,
	side: Side,
	t: { readonly margin: number },
	p: Prefab,
	snug: boolean
): boolean {
	const la = alongOf(side, b.lot),
		ld = deepOf(side, b.lot);
	const along = p.foot.x1 - p.foot.x0 + 2 * t.margin;
	const deep = p.foot.z1 - p.foot.z0 + t.margin;
	if (la < along || ld < deep) return false;
	return !snug || (la <= along + p.slack.along && ld <= deep + p.slack.deep);
}

/**
 * Which of the prefabs that fit a lot it takes: the one the city has fewest of
 * so far, so a city shows several kinds; a tie broken by a hash of the seed and
 * the building, so no stream is drawn on and the pick is the same every time.
 */
function choose(
	fits: readonly PrefabId[],
	used: ReadonlyMap<PrefabId, number>,
	seed: number,
	id: number
): PrefabId {
	const least = Math.min(...fits.map((f) => used.get(f) ?? 0));
	const pool = fits.filter((f) => (used.get(f) ?? 0) === least);
	const h = Math.imul((seed * 7919 + id * 104729) ^ 0x5bd1e995, 0x27d4eb2d) >>> 0;
	return pool[h % pool.length]!;
}

/**
 * The buildings a prefab may replace: an ordinary building on the street's
 * own level (no terrace, no cut), its lot facing a street and holding a
 * prefab with little to spare.
 */
export function prefabCandidates(layout: CityLayout, t = PREFAB): number[] {
	const out: number[] = [];
	layout.buildings.forEach((b, id) => {
		if (b.depot || b.prefab) return;
		if (Math.abs(Math.min(...b.parts.map((p) => p.y0))) > 0.01) return;
		const front = frontOf(layout, b);
		if (!front || !fitting(b, front.side, t, PREFAB_IDS).length) return;
		out.push(id);
	});
	return out;
}

/** A prefab pick: the building it replaces and the prefab it becomes. */
export interface PrefabPick {
	readonly id: number;
	readonly kind: PrefabId;
}

/**
 * The city's prefab picks for its seed, from a stream of their own: one of each
 * kind at most, the kinds in a shuffled order, each on a lot that holds it and
 * spread over the city clear of the picks before it. So a city shows several
 * kinds, not six of whichever fits the most lots.
 */
export function prefabPicks(layout: CityLayout, t = PREFAB): PrefabPick[] {
	const where = (id: number) => claimable(layout.buildings[id]!);
	const rnd = seeded(((layout.seed * 41 + 1295) ^ 0x2f6b9c3d) >>> 0);
	const lot = (id: number) => layout.buildings[id]!.lot;
	const kinds = [...PREFAB_IDS];
	for (let i = kinds.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
	}
	const fitsOf = new Map<number, PrefabId[]>();
	for (const id of prefabCandidates(layout, t)) {
		const b = layout.buildings[id]!;
		fitsOf.set(id, fitting(b, frontOf(layout, b)!.side, t, PREFAB_IDS));
	}
	const out: PrefabPick[] = [];
	for (const kind of kinds) {
		if (out.length >= t.max) break;
		const pool = [...fitsOf].filter(([, f]) => f.includes(kind)).map(([id]) => id);
		if (!pool.length) continue;
		const keepFrom = out.map((p) => ({ area: lot(p.id), distance: t.spacing }));
		// Never the White Dragon's (#1705): a pick, not a candidate, so no other city's stream moves.
		const [id] = spread(pool, lot, rnd, { spacing: t.spacing, max: 1, keepFrom, even: 6, where });
		if (id !== undefined) out.push({ id, kind });
	}
	return out;
}

/** The buildings `prefabPicks` makes prefabs. */
export function pickPrefabLots(layout: CityLayout, t = PREFAB): number[] {
	return prefabPicks(layout, t).map((p) => p.id);
}

/**
 * Building `b` as prefab `id` on its lot, its front on `side`: flush with the
 * lot's front, centred along it. Its collision baked from its model (#1525)
 * unless `baked` is false, where it has one (the sealed Tactical City kinds).
 */
export function prefabBuilding(
	b: Pick<Building, 'lot'>,
	id: PrefabKind | HomeId | RuinId,
	side: Side,
	open = false,
	baked = true,
	/** A gas station that still stands whole (#4019). */
	whole = false
): Building {
	const bake = baked && bakes(id, open);
	const p = prefabOf({ id, open, baked: bake, whole });
	const yaw = YAW[side];
	const [ox, oz] = OUT[side];
	const l = b.lot;
	// The lot's front edge's middle, then back by the model's front (its foot's z1).
	const fx = ox > 0 ? l.x1 : ox < 0 ? l.x0 : (l.x0 + l.x1) / 2;
	const fz = oz > 0 ? l.z1 : oz < 0 ? l.z0 : (l.z0 + l.z1) / 2;
	const back = p.foot.z1 + PREFAB.margin;
	// Its foot's middle along the front, as drawn (x negated, #1413): centred on the lot.
	const foot = drawnRect(p.foot);
	const mid = (foot.x0 + foot.x1) / 2;
	const [ax, az] = [Math.round(Math.cos(yaw)), -Math.round(Math.sin(yaw))];
	const x = mm(fx - ox * back - ax * mid);
	const z = mm(fz - oz * back - az * mid);
	// Seated on the paving (#1500): its own ground floor's top on the paving's.
	const y = seatOf(p);
	const parts: Part[] = p.parts.map((q) => ({
		...placeRect(q, x, z, yaw),
		// A ramp's run (#1406): a wedge, its slant turned as its rect is.
		shape: q.slope ? 'wedge' : 'box',
		...(q.slope ? { slope: { side: placeSide(q.slope.side, yaw), drop: q.slope.drop } } : {}),
		...(q.outlying ? { outlying: true as const } : {}),
		y0: y + q.y0,
		y1: y + q.y1,
		facade: 'plain',
		color: p.color,
		shops: false
	}));
	return {
		lot: b.lot,
		archetype: 'block',
		roof: 'bare',
		parapet: false,
		parts,
		prefab: {
			id,
			x,
			y,
			z,
			yaw,
			...(bake ? { baked: true as const } : {}),
			...(whole ? { whole: true as const } : {}),
			...(p.enter && open ? { open: openOf(p.enter, p, x, z, yaw) } : {}),
			...(p.floor ? { floor: placeRect(p.floor.rect, x, z, yaw) } : {})
		}
	};
}

/** A walk-in prefab's inside as the layout carries it (#1381): its doors on its body's front, in the world. */
function openOf(enter: PrefabEnter, p: Prefab, x: number, z: number, yaw: number): PrefabOpen {
	const body = p.parts.at(-1)!;
	const doors = enter.doors.map((u): readonly [number, number] => {
		const r = placeRect({ x0: u, x1: u, z0: body.z1, z1: body.z1 }, x, z, yaw);
		return [r.x0, r.z0];
	});
	return {
		scale: enter.scale,
		doors,
		...(enter.ceiling !== undefined ? { ceiling: enter.ceiling } : {})
	};
}

/**
 * The city with its pre-built buildings you can walk into (#1381): each prefab
 * of a kind in OPEN_PREFABS, where its lot holds the walk-in one (a scaled
 * model is bigger), made that one in its place, facing the same street. The
 * picks are the sealed city's, so no lot changes hands; a lot too small for
 * the scaled model keeps it sealed.
 */
export function withOpenPrefabs(layout: CityLayout): CityLayout {
	const made = new Map<number, Building>();
	layout.buildings.forEach((b, id) => {
		const p = b.prefab;
		if (!p || p.open || !(OPEN_PREFAB_IDS as readonly string[]).includes(p.id)) return;
		const front = frontOf(layout, b);
		if (!front || !holds(b, front.side, PREFAB, OPEN_PREFABS[p.id as OpenPrefabId], false)) return;
		made.set(id, prefabBuilding(b, p.id, front.side, true));
	});
	if (!made.size) return layout;
	return { ...layout, buildings: layout.buildings.map((b, id) => made.get(id) ?? b) };
}

/**
 * The city with its prefab picks (default `prefabPicks`; given bare building
 * ids, each takes the fitting prefab the city has fewest of so far) made
 * prefabs, each on its own lot; what stood on the old building's roof or hung
 * off its walls goes with it. Everything else is the city as it was.
 */
export function withPrefabs(
	layout: CityLayout,
	picked?: readonly number[],
	baked = true
): CityLayout {
	const made = new Map<number, Building>();
	if (!picked) {
		for (const { id, kind } of prefabPicks(layout)) {
			const b = layout.buildings[id]!;
			made.set(id, prefabBuilding(b, kind, frontOf(layout, b)!.side, false, baked));
		}
	} else {
		const used = new Map<PrefabId, number>();
		for (const id of picked) {
			const b = layout.buildings[id]!;
			const front = frontOf(layout, b);
			const fits = front ? fitting(b, front.side, PREFAB, PREFAB_IDS) : [];
			if (!front || !fits.length) continue;
			const prefab = choose(fits, used, layout.seed, id);
			used.set(prefab, (used.get(prefab) ?? 0) + 1);
			made.set(id, prefabBuilding(b, prefab, front.side, false, baked));
		}
	}
	return withMade(layout, made);
}

/** The city with the buildings in `made` in their old ones' places, and what stood on or against those gone. */
function withMade(layout: CityLayout, made: ReadonlyMap<number, Building>): CityLayout {
	if (!made.size) return layout;
	return {
		...withoutDressingOf(layout, [...made.keys()]),
		buildings: layout.buildings.map((b, id) => made.get(id) ?? b)
	};
}

export const TOWERS = {
	/** At most this many landmark towers in a city (one of each kind)... */
	max: 4,
	/** ...no two closer than this, wall to wall (m): each a landmark of its own to steer by. */
	spacing: 150,
	/** A downtown lot: on a street at least this wide (core/city/roadMarks' downtown: the boulevard, the avenue-wide streets). */
	street: 32,
	/** A tower takes a tall building's place (m), never a low one's, so the skyline is not punched up out of a low street. */
	tall: 30,
	/**
	 * Downtown: the lot's middle within this of the city's centre, in the measure
	 * the generator raises its towers by (core/city/layout heightAt: 0 at the
	 * centre, 1 where the centre's lift has gone): the middle of the city.
	 */
	downtown: 0.5,
	/** Lot to keep clear round the model (m), as PREFAB's. */
	margin: PREFAB.margin
} as const;

/**
 * How far (x, z) is from the middle of the city's ground (core/world/locale), as
 * core/city/layout heightAt reads it in the SDF-1's hold: 1 where its lift ends.
 * Keep the two alike.
 */
export function fromCentre(layout: CityLayout, x: number, z: number): number {
	const { x0, x1, z0, z1 } = localeOf(layout).ground;
	const dx = x - (x0 + x1) / 2,
		dz = z - (z0 + z1) / 2;
	return Math.hypot(dx / (x1 - x0), (dz / (z1 - z0)) * 1.4) * 1.6;
}

/** The landmark towers (#1294): standard; `off` the generated towers in their place (`?landmarks=off`, a debug word for before and after). `sim`: their parts are solid. */
export function pickTowers(search: string): 'on' | 'off' {
	const raw = new URLSearchParams(search).get('landmarks')?.trim().toLowerCase();
	return raw === 'off' ? 'off' : 'on';
}

/**
 * The buildings a landmark tower may replace, with the towers that fit each:
 * an ordinary building on the street's own level, its lot on a downtown street
 * and holding a tower with little to spare; for the twist, the sail and the
 * diagrid a tall one (TOWERS.tall), for the town hall any.
 */
export function towerCandidates(layout: CityLayout, t = TOWERS): Map<number, TowerId[]> {
	const out = new Map<number, TowerId[]>();
	layout.buildings.forEach((b, id) => {
		if (b.depot || b.prefab) return;
		if (Math.abs(Math.min(...b.parts.map((p) => p.y0))) > 0.01) return;
		const front = frontOf(layout, b);
		if (!front || front.width < t.street) return;
		const mx = (b.lot.x0 + b.lot.x1) / 2,
			mz = (b.lot.z0 + b.lot.z1) / 2;
		if (fromCentre(layout, mx, mz) > t.downtown) return;
		const tall = Math.max(...b.parts.map((p) => p.y1)) >= t.tall;
		const fits = fitting(b, front.side, t, TOWER_IDS).filter((k) => tall || k === 'town_hall');
		if (fits.length) out.set(id, fits);
	});
	return out;
}

/**
 * The city's landmark tower picks for its seed, from a stream of their own (not
 * the Tactical City picks'): one of each kind at most, the kinds in a shuffled
 * order, each on a lot that holds it, clear of the picks before it.
 */
export function towerPicks(layout: CityLayout, t = TOWERS): { id: number; kind: TowerId }[] {
	const where = (id: number) => claimable(layout.buildings[id]!);
	const rnd = seeded(((layout.seed * 43 + 1294) ^ 0x6c8e9cf5) >>> 0);
	const lot = (id: number) => layout.buildings[id]!.lot;
	const kinds = [...TOWER_IDS];
	for (let i = kinds.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
	}
	const fitsOf = towerCandidates(layout, t);
	const out: { id: number; kind: TowerId }[] = [];
	for (const kind of kinds) {
		if (out.length >= t.max) break;
		const pool = [...fitsOf].filter(([, f]) => f.includes(kind)).map(([id]) => id);
		if (!pool.length) continue;
		const keepFrom = out.map((p) => ({ area: lot(p.id), distance: t.spacing }));
		// Never the White Dragon's (#1705): a pick, not a candidate, so no other city's stream moves.
		const [id] = spread(pool, lot, rnd, { spacing: t.spacing, max: 1, keepFrom, even: 6, where });
		if (id !== undefined) out.push({ id, kind });
	}
	return out;
}

/** The city with its landmark towers (#1294) on their lots; everything else as it was. */
export function withTowers(layout: CityLayout): CityLayout {
	const made = new Map<number, Building>();
	for (const { id, kind } of towerPicks(layout)) {
		const b = layout.buildings[id]!;
		made.set(id, prefabBuilding(b, kind, frontOf(layout, b)!.side));
	}
	return withMade(layout, made);
}
