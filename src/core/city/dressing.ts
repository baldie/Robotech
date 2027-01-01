// Macross City's street dressing from David's packs (#318). Engine-free: where
// each kit item stands, for render/city/props.ts to instance.
//
// Two kinds of placement. Most take the place of a prop layout.ts already
// put down: its cars, traffic lights, street lamps, street trees and the trees
// in the planters, benches and a few of the crates and canisters dropped in
// the evacuation (BOX_DENSITY). The shell (render/city/build.ts) then leaves
// those out (`shellLayout`): a street object with a model is that model
// everywhere, never baked city geometry (#412), so what topples and what
// stops you is one rule. The rest are new, hung off the
// street lamps that already line every kerb: bins, bus shelters, vending
// machines against the shopfronts, post boxes, pavement boards; crossing
// lights on the corners the signals leave empty; cafe tables in the plazas.
// Anything new that would stand within reach of something already there is
// not placed.
//
// Every placement is its own instance (props.ts), so a later change can knock
// one over or swap it (#224, #225): `prop` names the layout prop it stands in
// for, or -1 for one added here.
import { seeded } from '../breach/random';
import {
	frontYaw,
	RIVER_CARS,
	GROVE_TREES,
	isCar,
	itemSize,
	LAMP_ITEM,
	openDoor,
	type CarSet,
	type ItemRef
} from './kits';
import { localeOf, SDF1_HOLD } from '../world/locale';
import { overlapDepth, standingBox } from '../world/placement';
import { groundTop, offRoad } from './ground';
import {
	SIDEWALK,
	type CityLayout,
	type Prop,
	type PropKind,
	type Rect,
	type Street
} from './layout';
import { groundAt, levelsOf, OVERPASS, tramPylons, tramStairRects } from './levels';
import { locate, openRoad } from './ways';
import { inBand } from './hull';
import { inMouth, tunnelCarSpots } from './tunnel';
import { PLANTER } from './solids';
import { characterAt } from './streets';
import { unplantedTree } from './treeSpots';
import {
	holdAccentDraws,
	isLampItem,
	itemsOf,
	OLD_PROPS,
	propFor,
	propStream,
	type PropRole
} from './streetProps';
import { landmarks } from './landmarks';
import { parkPlan } from './parkPlan';
import { breakKindOf } from './breakables';
import { offDoorways } from './doorways';
import { roofCar } from './roofCar';
import { leftCrates } from '../earth/crates';
import { leftBarricades } from '../earth/debris';
import { leftScrap } from '../earth/scrapLeft';
import { leftCar, leftStreets } from '../earth/leftStreets';
import { layEarthNature, pickEarthTree } from '../earth/nature';
import { isNatureOpen } from '../earth/naturePlans';

export interface Placement {
	readonly item: ItemRef;
	readonly x: number;
	/** The surface it stands on. */
	readonly y: number;
	readonly z: number;
	/** Radians about +y, 0 = +z: the item's front (a car's bonnet, a shelter's open side). */
	readonly yaw: number;
	readonly scale: number;
	/** Its own x scaled by this as well, past `scale`: a wall panel cut to its run (#417). 1 if absent. */
	readonly stretch?: number;
	/** Its own y scaled by this as well, past `scale`: a tower's fin run up its storeys (#1052). 1 if absent. */
	readonly tall?: number;
	/** The layout prop it stands in for, or -1. */
	readonly prop: number;
	/**
	 * Knocked over (#531): radians about its own x, after the yaw; at π/2 it lies
	 * on its face, its top toward its front. 0 or absent stands upright.
	 */
	readonly tip?: number;
	/**
	 * Turned about its own z first, before the tip and the yaw (#1280): at π/2 its
	 * own x stands upright, a pipe's straight run up a wall as a downpipe. 0 or absent: none.
	 */
	readonly roll?: number;
	/**
	 * Drawn only (#1280): nothing breaks or topples it, whatever its item does
	 * elsewhere. The alleys' garbage cans (core/city/alleys) are the street's bin,
	 * but the alleys are `view`: they change nothing the pilot meets.
	 */
	readonly still?: true;
	/** It stands whatever hits it, and is solid as it is drawn, on its side too (#3438, core/earth/scrapLeft). */
	readonly solid?: true;
	/** Metres its origin sits over `y` (#531): a piece on its side rests on its depth. */
	readonly rise?: number;
	/** Scorched (#531): 0 clean to 1 burnt black, by the prop shader's char. */
	readonly char?: number;
	/**
	 * One piece of a barricade (#3270, core/earth/debris): which of the town's, and how many
	 * rounds each piece stands, on its own (#4291). Nothing that drives breaks one.
	 */
	readonly barricade?: { readonly id: number; readonly shots: number };
	/**
	 * The item whose room it keeps, if not its own (#1210): a heap's crate stands
	 * where an old box stood and is spaced as that box, so nothing else moves.
	 */
	readonly clearAs?: ItemRef;
	/**
	 * A drivable car's top speed against its model's own (#1857): the garage's
	 * roof car (core/city/roofCar) runs 25% faster. 1 if absent.
	 */
	readonly topScale?: number;
	/**
	 * The building it hangs on or stands in, by its index in the layout (a ruin's
	 * vines, #3407, and all that was left in one, #4410; the office's rooftop AC,
	 * #3444): drawn sinking with it as it falls, and gone once it is rubble. Its
	 * box, if it has one, goes as the building starts down (core/world/city).
	 */
	readonly hungOn?: number;
	/**
	 * Left for years (#2893, core/earth/leftStreets): a car is rusted and never
	 * starts, a street light has no power. Absent: no.
	 */
	readonly left?: true;
}

/**
 * The layout's props the kits draw instead of the shell. The street lamp is
 * the shell's own T-lamp as an item (#386), instanced always since #412. A
 * planter stays the shell's (a concrete box nothing breaks); its tree is a kit
 * tree stood on it (`plantedTrees`), and the shell draws the box alone.
 */
export const MODELLED_KINDS: ReadonlySet<PropKind> = new Set<PropKind>([
	'car',
	'sedan',
	'van',
	'signal',
	'lamp',
	'tree',
	'bench',
	'crate',
	'canister'
]);

/**
 * Where on plan a placement's body is drawn (#1695): its origin, moved along
 * its front by its tip. A kit item stands on its origin, its own y up, so a
 * piece knocked over (Placement.tip) lies from its origin toward its front
 * (+z turned by the yaw) by its standing height `standing` (its own y, before
 * `scale`): its middle is half that on, not on the origin. Upright, the origin
 * itself. What stops the pilot (core/onfoot/furniture boxOf) stands here, as
 * render/city/kitFrame instanceMatrix draws it.
 */
export function bodyMiddle(p: Placement, standing: number): { x: number; z: number } {
	if (!p.tip) return { x: p.x, z: p.z };
	const on = (Math.sin(p.tip) * standing * p.scale * (p.tall ?? 1)) / 2;
	return { x: p.x + Math.sin(p.yaw) * on, z: p.z + Math.cos(p.yaw) * on };
}

/** The layout the shell is built from: everything but what the kits draw. */
export function shellLayout(layout: CityLayout): CityLayout {
	return { ...layout, props: layout.props.filter((p) => !MODELLED_KINDS.has(p.kind)) };
}

/** A planter's box is this tall at size 1 (render/city/build.ts draws it; core/city/solids holds its box). */
export const PLANTER_TOP = PLANTER.top;
/** How tall a planter's tree stands over its soil at size 1, metres: the shell's baked one's crown. */
const PLANTER_TREE = 7.8;

/**
 * How many boxes Macross City keeps (#331): the share of the evacuation's
 * crate heaps left on the street, and of the spots indoors that would take a
 * box (furnish.ts). Set dressing, not clutter. The one knob for both.
 */
export const BOX_DENSITY = 0.12;
/** At most this many things in a heap left on the street. */
const HEAP_MAX = 3;

/**
 * The layout's crate heaps (layout.ts frontage: crates and canisters dropped
 * together against a shopfront), as lists of prop indices. A heap's props come
 * one after another, within a few metres of its first.
 */
export function crateHeaps(layout: CityLayout): number[][] {
	const heaps: number[][] = [];
	let heap: number[] = [];
	layout.props.forEach((p, i) => {
		const first = layout.props[heap[0] ?? -1];
		const dropped = p.kind === 'crate' || p.kind === 'canister';
		if (dropped && first && Math.hypot(p.x - first.x, p.z - first.z) < 6) {
			heap.push(i);
			return;
		}
		if (heap.length) heaps.push(heap);
		heap = dropped ? [i] : [];
	});
	if (heap.length) heaps.push(heap);
	return heaps;
}

/** The crates and canisters left on the street: BOX_DENSITY of the heaps, each cut to HEAP_MAX. */
function keptHeapProps(layout: CityLayout): Set<number> {
	const rnd = seeded(layout.seed * 29 + 331);
	const kept = new Set<number>();
	for (const heap of crateHeaps(layout))
		if (rnd() < BOX_DENSITY) for (const i of heap.slice(0, HEAP_MAX)) kept.add(i);
	return kept;
}

export interface DressingOptions {
	readonly lowPower: boolean;
}

const TREES: readonly ItemRef[] = ['trees/pine', 'trees/fir', 'trees/fir', 'trees/spruce'];
const GROVE: readonly ItemRef[] = GROVE_TREES.map((id) => `grove/${id}` as const);

/**
 * A tree for one spot, from one draw of the stream (#632): the grove's species
 * by it. It keeps the clearance the old pack's tree the same draw picks kept, so
 * nothing else the city places moves with the trees.
 */
export function pickTree(rnd: () => number): { item: ItemRef; clearAs: ItemRef } {
	const r = rnd();
	const old = TREES[Math.floor(r * TREES.length)]!;
	return { item: GROVE[Math.floor(r * GROVE.length)]!, clearAs: old };
}
const BOXES: readonly ItemRef[] = [
	'boxes/open',
	'boxes/carton',
	'boxes/crate',
	'boxes/cube',
	'boxes/tote'
];
const pick = <T>(rnd: () => number, list: readonly T[]): T =>
	list[Math.floor(rnd() * list.length)]!;

/**
 * The street's heaps from the Destructible Props pack (#1210, the city
 * upgrade's slice N1): what stands in each old box's place, no heavier than it
 * and spaced as it was (its clearance kept), so nothing else in the city moves.
 * A heap's open box is a pallet, its crate the olive military one, its carton
 * and cube a taped carton, its tote a crate, small or large by `heapRnd`.
 */
export function heapItem(box: ItemRef, heapRnd: () => number): ItemRef {
	switch (box) {
		case 'boxes/open':
			return 'breakprops/pallet';
		case 'boxes/crate':
			return 'breakprops/crate-long';
		case 'boxes/tote':
			return heapRnd() < 0.5 ? 'breakprops/crate' : 'breakprops/crate-large';
		default:
			return 'breakprops/carton';
	}
}

/** Radius an item keeps clear of others: half its footprint's diagonal. */
export function footprint(item: ItemRef, scale = 1): number {
	const [w, , d] = itemSize(item);
	return (Math.hypot(w, d) / 2) * scale;
}

/** A flat grid of circles, for keeping new things off old ones. */
class Clearance {
	private readonly cells = new Map<string, { x: number; z: number; r: number }[]>();
	private static readonly CELL = 8;
	add(x: number, z: number, r: number) {
		const key = `${Math.floor(x / Clearance.CELL)},${Math.floor(z / Clearance.CELL)}`;
		const list = this.cells.get(key);
		if (list) list.push({ x, z, r });
		else this.cells.set(key, [{ x, z, r }]);
	}
	free(x: number, z: number, r: number): boolean {
		const cx = Math.floor(x / Clearance.CELL),
			cz = Math.floor(z / Clearance.CELL);
		for (let i = -1; i <= 1; i++)
			for (let k = -1; k <= 1; k++)
				for (const c of this.cells.get(`${cx + i},${cz + k}`) ?? [])
					if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
		return true;
	}
}

/** Clearance radii of the props the shell still draws, by kind. */
const SHELL_RADIUS: Partial<Record<PropKind, number>> = {
	lamp: 0.6,
	planter: 3.4
};

/**
 * The street a kerb-side prop stands beside: which way the road lies from it
 * (a unit vector in x/z), for a lamp, bench or anything set along a kerb.
 */
export function towardStreet(
	layout: CityLayout,
	p: Pick<Prop, 'x' | 'z' | 'yaw'>
): readonly [number, number] {
	// Beside the avenue's road (#664): toward its middle, square to its heading.
	for (const w of layout.ways ?? []) {
		const at = locate(w, p.x, p.z);
		if (!at || at.beyond) continue;
		const gap = Math.abs(at.across) - w.width / 2;
		if (gap < -0.5 || gap > SIDEWALK + 0.5) continue;
		const sg = at.across > 0 ? -1 : 1;
		return [sg * at.segment.uz, -sg * at.segment.ux];
	}
	// Kerb props are laid along their street: yaw 0 along x, pi/2 along z.
	const alongX = Math.abs(Math.sin(p.yaw)) < 0.5;
	let best = Infinity;
	let dir: [number, number] = [0, 1];
	for (const s of layout.streets) {
		if (s.axis !== (alongX ? 'x' : 'z')) continue;
		const along = alongX ? p.x : p.z;
		if (along < s.from - 1 || along > s.to + 1) continue;
		const d = s.at - (alongX ? p.z : p.x);
		const gap = Math.abs(d) - s.width / 2;
		if (gap < -0.5 || gap >= best) continue;
		best = gap;
		dir = alongX ? [0, Math.sign(d) || 1] : [Math.sign(d) || 1, 0];
	}
	return dir;
}

/**
 * The yaw that turns an item's front (+z) to face `dir`. An item baked facing
 * another way is turned once more, at the end of `dressCity` (#1155, kits.ts `ITEM_FRONTS`).
 */
export const facing = (dir: readonly [number, number]) => Math.atan2(dir[0], dir[1]);

export function dressCity(layout: CityLayout, { lowPower }: DressingOptions): Placement[] {
	const rnd = seeded(layout.seed * 13 + 318);
	const out: Placement[] = [];
	const clear = new Clearance();
	const ramps = levelsOf(layout).ramps;
	const tram = levelsOf(layout).tram;
	const stairs = tramStairRects(tram, 1);
	/** Ground at y, off every ramp and stair, and off the tram's pylons and its stations' stairs (#932). */
	const standable = (x: number, z: number, y: number, r: number) =>
		groundAt(layout, x, z) === y &&
		// Not in the hull, nor out on its bent road (#672).
		!(layout.hull && inBand(layout.hull, x, z, r)) &&
		// Nor over a tunnel's mouth (#671).
		!inMouth(layout.tunnel, x, z, r + 2) &&
		![...ramps, ...stairs].some(
			(q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r
		) &&
		(!tram || Math.abs(z - tram.z) > 6 + r || tram.pylons.every((px) => Math.abs(x - px) > 5 + r));
	const heaps = keptHeapProps(layout);
	// The heaps' crates and cartons that break (#1210): their own stream, so nothing else moves.
	const breaking = !layout.oldProps;
	const heapRnd = seeded(layout.seed * 41 + 1210);
	const heapOf = (box: ItemRef): ItemRef => (breaking ? heapItem(box, heapRnd) : box);
	// The street's props by its character (#1045), each spaced as the old item in its place.
	const props = propStream(layout);
	const swap = (role: PropRole, x: number, z: number): ItemRef =>
		layout.oldProps ? OLD_PROPS[role] : propFor(role, characterAt(layout, x, z), props);
	const unplanted = unplantedTree(layout);
	const put = (p: Placement, clearAs: ItemRef = p.item) => {
		out.push(p);
		clear.add(p.x, p.z, footprint(clearAs, p.scale) * 0.8);
	};

	layout.props.forEach((p) => {
		const r = SHELL_RADIUS[p.kind];
		if (r) clear.add(p.x, p.z, r * p.size);
	});

	// The abandoned cars first: the streets' keep the room they had, the decks' stand above it all.
	for (const c of parkedCars(layout)) {
		if (c.prop >= 0 || c.y === 0) put(c);
		else out.push(c);
	}

	layout.props.forEach((p, i) => {
		const at = { x: p.x, y: p.y, z: p.z, prop: i };
		switch (p.kind) {
			case 'signal': {
				// The pack's lamps face +z; the shell's head faced across its arm (+x).
				put(
					{ ...at, item: swap('signal', p.x, p.z), yaw: p.yaw + Math.PI / 2, scale: 1 },
					OLD_PROPS.signal
				);
				return;
			}
			case 'tree': {
				const picked = pickTree(rnd);
				// Earth town (#3407): pack oaks, birches and dead trees replace the grove; Macross City keeps the grove.
				const item = localeOf(layout).abandoned
					? pickEarthTree(GROVE.indexOf(picked.item) / GROVE.length, p.x, p.z)
					: picked.item;
				const clearAs = picked.clearAs;
				// Where it was drawn (#2274): a tree a park's plan moved spends that spot's draws.
				const [ax, az] = p.drawnAt ?? [p.x, p.z];
				const inPark = layout.open.some(
					(o) => o.kind === 'park' && ax >= o.x0 && ax <= o.x1 && az >= o.z0 && az <= o.z1
				);
				const shotengai = characterAt(layout, ax, az) === 'shotengai';
				holdAccentDraws(layout, inPark, shotengai, ax, az, props);
				// Off its planter (#1715) or in a gantry's post (#3316): its draws and its room spent, none planted.
				if (unplanted(p)) {
					clear.add(p.x, p.z, footprint(clearAs, p.size) * 0.8);
					return;
				}
				put({ ...at, item, yaw: p.yaw, scale: p.size }, clearAs);
				return;
			}
			case 'bench': {
				put(
					{ ...at, item: swap('bench', p.x, p.z), yaw: facing(towardStreet(layout, p)), scale: 1 },
					OLD_PROPS.bench
				);
				return;
			}
			case 'crate': {
				if (!heaps.has(i) || (lowPower && rnd() < 0.5)) return;
				// A carton, often a second on top.
				const box = pick(rnd, BOXES);
				const base = heapOf(box);
				put(
					{ ...at, item: base, yaw: p.yaw, scale: 1, ...(base !== box ? { clearAs: box } : {}) },
					box
				);
				if (rnd() < 0.55) {
					const was = pick(rnd, ['boxes/cube', 'boxes/tote', 'boxes/carton'] as const);
					const top = heapOf(was);
					out.push({
						...at,
						...(top !== was ? { clearAs: was } : {}),
						item: top,
						y: p.y + itemSize(base)[1],
						yaw: p.yaw + (rnd() - 0.5) * 0.6,
						scale: 1,
						prop: -1
					});
				}
				return;
			}
			case 'canister': {
				if (!heaps.has(i) || (lowPower && rnd() < 0.5)) return;
				const roll = rnd();
				const item: ItemRef =
					roll < 0.55 ? 'street/barrel' : roll < 0.8 ? 'street/cone' : 'street/basket';
				put({ ...at, item, yaw: p.yaw, scale: 1 });
				return;
			}
			default:
				return;
		}
	});

	// Corners the signals leave empty get a crossing light.
	// Signals stand on two opposite corners of a crossing (layout.ts signals):
	// each one's mirror across the street running along z is an empty corner.
	for (const p of layout.props) {
		if (p.kind !== 'signal') continue;
		const street = layout.streets.find(
			(st) =>
				st.axis === 'z' &&
				p.z >= st.from &&
				p.z <= st.to &&
				Math.abs(Math.abs(st.at - p.x) - (st.width / 2 + 1.2)) < 0.01
		);
		if (!street) continue;
		const x = 2 * street.at - p.x;
		if (!clear.free(x, p.z, 0.8) || !standable(x, p.z, p.y, 0.8)) continue;
		// Facing across that street, at the people waiting on the far kerb.
		const yaw = facing([Math.sign(street.at - x), 0]);
		put(
			{ item: swap('crossing', x, p.z), x, y: p.y, z: p.z, yaw, scale: 1, prop: -1 },
			OLD_PROPS.crossing
		);
	}

	// New things along the kerbs, hung off the lamps.
	if (!lowPower) {
		for (const p of layout.props) {
			// Street-level and terrace lamps alike; not the roofs'.
			if (p.kind !== 'lamp' || p.y !== groundAt(layout, p.x, p.z)) continue;
			const dir = towardStreet(layout, p);
			// Along the kerb, and in from it toward the shopfronts.
			// The avenue's kerb (#664) is turned: along it is square to `dir`.
			const turned = Math.abs(dir[0]) > 1e-9 && Math.abs(dir[1]) > 1e-9;
			const along: [number, number] = turned
				? [-dir[1], dir[0]]
				: [Math.abs(dir[1]), Math.abs(dir[0])];
			const spot = (a: number, inFromKerb: number): [number, number] => [
				p.x + along[0] * a - dir[0] * (inFromKerb - 1.2),
				p.z + along[1] * a - dir[1] * (inFromKerb - 1.2)
			];
			const roll = rnd();
			// Spaced as the old item in its place (#1045), whatever stands there now.
			const tryPut = (role: PropRole, a: number, inFromKerb: number, yaw: number) => {
				const [x, z] = spot(a, inFromKerb);
				const old = OLD_PROPS[role];
				const r = footprint(old) * 0.8;
				if (!clear.free(x, z, r) || !standable(x, z, p.y, r)) return;
				// Round an avenue's corner the spot is beside another street than the
				// lamp's (#1155): a shelter, a machine or a post box faced the lamp's way
				// would turn its back on that one. The rest have no front to turn.
				if (FACED.has(role)) {
					const [sx, sz] = towardStreet(layout, { x, z, yaw: facing(dir) });
					if (sx * dir[0] + sz * dir[1] < 0.7) return;
				}
				put({ item: swap(role, x, z), x, y: p.y, z, yaw, scale: 1, prop: -1 }, old);
			};
			if (roll < 0.2) tryPut(rnd() < 0.6 ? 'bin' : 'basket', 1.5, 1.2, facing(dir));
			else if (roll < 0.27) tryPut('shelter', 7, 3.2, facing(dir));
			else if (roll < 0.34) tryPut('vending', 4 + rnd() * 6, SIDEWALK - 0.5, facing(dir));
			else if (roll < 0.38) tryPut('postbox', -2.5, 1.1, facing([-dir[0], -dir[1]]));
			else if (roll < 0.44) tryPut('aboard', 3 + rnd() * 6, SIDEWALK - 1.4, facing(along));
		}
	}

	// Cafe tables in the plazas: a laid-out one's are its plan's, set out below (#2274).
	for (const o of layout.open) {
		if (o.kind !== 'plaza' || parkPlan(o, o.kind)) continue;
		const n = lowPower ? 2 : 5;
		for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
			const x = o.x0 + 4 + rnd() * (o.x1 - o.x0 - 8);
			const z = o.z0 + 4 + rnd() * (o.z1 - o.z0 - 8);
			const y = groundAt(layout, x, z);
			if (!clear.free(x, z, footprint('street/cafe')) || !standable(x, z, y, 1.2)) continue;
			put({ item: 'street/cafe', x, y, z, yaw: rnd() * Math.PI, scale: 1, prop: -1 });
			k++;
		}
	}

	// One landmark in each plaza, park and the square (#1045), where it has room:
	// after the cafes, on its own stream, so nothing above moves.
	if (!layout.oldProps)
		for (const m of landmarks(layout, (item, x, z, yaw) => {
			const y = groundAt(layout, x, z);
			const [w, , d] = itemSize(item);
			const r = Math.hypot(w, d) / 2;
			// On paving or lawn at every corner: never out on a road.
			const corners = [-1, 1].flatMap((i) =>
				[-1, 1].map((k): [number, number] => [
					x + (i * w * Math.cos(yaw)) / 2 + (k * d * Math.sin(yaw)) / 2,
					z - (i * w * Math.sin(yaw)) / 2 + (k * d * Math.cos(yaw)) / 2
				])
			);
			return (
				clear.free(x, z, r) &&
				standable(x, z, y, r) &&
				[[x, z] as const, ...corners].every(
					([cx, cz]) =>
						groundAt(layout, cx, cz) === y && groundTop(layout, cx, cz) === groundTop(layout, x, z)
				) &&
				// On paving or lawn, or a park's or plaza's own deck (its court is the deck, #2274).
				(groundTop(layout, x, z) > y || y > 0)
			);
		}))
			put({
				item: m.item,
				x: m.x,
				y: groundAt(layout, m.x, m.z),
				z: m.z,
				yaw: m.yaw,
				scale: 1,
				prop: -1
			});

	// Each laid-out park's and plaza's seats (#2274, core/city/parkPlan): benches
	// round its court and its green and along its paths, tables grouped by its
	// trees and planters. After the landmarks, which keep their room; on their
	// own stream, so nothing above moves.
	const seatProps = seeded(layout.seed * 47 + 2274);
	for (const o of layout.open) {
		const planters = layout.props.some(
			(p) => p.kind === 'planter' && p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1
		);
		const plan = parkPlan(o, o.kind, { planters });
		if (!plan) continue;
		for (const s of plan.seats) {
			if (lowPower && s.spare) continue;
			const item: ItemRef =
				s.kind === 'table'
					? 'street/cafe'
					: layout.oldProps
						? OLD_PROPS.bench
						: propFor('bench', characterAt(layout, s.x, s.z), seatProps);
			const y = groundAt(layout, s.x, s.z);
			const r = footprint(item) * 0.8;
			if (!clear.free(s.x, s.z, r) || !standable(s.x, s.z, y, r)) continue;
			put({ item, x: s.x, y, z: s.z, yaw: facing(s.face), scale: 1, prop: -1 });
		}
		// A plaza's green lined with trees, round the seats already set out.
		plan.greenTrees.forEach(([x, z], k) => {
			const { item, clearAs } = pickTree(seatProps);
			const yaw = seatProps() * Math.PI * 2;
			const scale = 0.9 + seatProps() * 0.3;
			if (lowPower && k % 2) return;
			const y = groundAt(layout, x, z);
			const r = footprint(clearAs, scale) * 0.5;
			if (!clear.free(x, z, r) || !standable(x, z, y, r)) return;
			put({ item, x, y, z, yaw, scale, prop: -1 }, clearAs);
		});
	}

	// The street lamps (#386, always since #412): each at the layout's own spot
	// and heading, and on low power every other one, as the shell kept them
	// (render/city/build.ts). Last, so nothing above moves. On a desktop each is
	// its street's pack lamp (#1045), drawn as the T-lamp past its reach
	// (core/city/budget); on low power, the T-lamp, as before.
	let n = 0;
	layout.props.forEach((p, i) => {
		if (p.kind !== 'lamp') return;
		if (lowPower && n++ % 2) return;
		// A street's or a terrace's, not a roof's: those stay the T-lamp.
		const onGround = p.y === groundAt(layout, p.x, p.z);
		const item = lowPower || !onGround ? LAMP_ITEM : swap('lamp', p.x, p.z);
		out.push({ item, x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale: p.size, prop: i });
	});
	// Up onto the paving (#971 S6): the layout stands its props on the road's
	// level, and the paving (#483) is a kerb over it, so every one stood a kerb
	// deep in it. Not the cars, which keep to the road, nor the planters' trees,
	// which stand on the shell's planter where it stands.
	// Each item turned so its real front is where its yaw points (#1155, kits.ts ITEM_FRONTS).
	const fronted = out.map((p) => (frontYaw(p.item) ? { ...p, yaw: p.yaw + frontYaw(p.item) } : p));
	const kept = layout.oldProps ? fronted : offTheDoorways(layout, fronted);
	// A shelter or a machine that came out on the road or in a shop (#4412): left out here, after
	// its draws and its room are spent and it is off the doorways, so nothing else moves. Not in
	// a place left for years: it keeps none of them (`leftStreets`), but its lamps fell clear of them.
	const { abandoned } = localeOf(layout);
	const lifted = kept
		.filter((p) => abandoned || !KERBSIDE.has(p.item) || onPavement(layout, p))
		.map((p) => (isCar(p.item) ? p : onPaving(layout, p)));
	lifted.push(...plantedTrees(layout));
	// The parking garage's roof car (#1857): last, so nothing above moves.
	const roof = roofCar(layout);
	if (roof) lifted.push(roof);
	if (!abandoned) return lifted;
	const left = [
		...leftStreets(layout, lifted),
		// The homes' yards (#2912), laid off all of it by the layout.
		...(layout.yards ?? []).map((p) => onPaving(layout, p))
	];
	// The crates by the houses (#2896): last, so nothing above moves.
	// ...and what stands in the yard before the way in (#2905).
	const all = [...left, ...leftCrates(layout, left), ...(layout.mesa?.stores ?? [])];
	// ...the town's plants and rocks, ring by ring (#3407), clear of all of it.
	const withNature = [...all, ...layEarthNature(layout, all, { lowPower })];
	// ...and the barricades (#3270), so nothing above moves and every bypass clears rocks/trees.
	const barred = [...withNature, ...leftBarricades(layout, withNature)];
	// ...and what is worth salvaging (#3438), clear of those. A bush is no reason not to
	// leave a thing by a wall: the bushes, ferns and flowers in its place go instead.
	const scrap = leftScrap(
		layout,
		barred.filter((p) => !isNatureOpen(p.item))
	);
	const inScrap = (p: Placement) =>
		isNatureOpen(p.item) &&
		// A vine is outside the wall a shop's printer stands inside of.
		p.hungOn === undefined &&
		scrap.some((o) => {
			const m = bodyMiddle(o, itemSize(o.item)[1]);
			return Math.hypot(m.x - p.x, m.z - p.z) < 1.5;
		});
	return [...barred.filter((p) => !inScrap(p)), ...scrap];
}

/**
 * The dressing slid off the ground outside every street and back door
 * (#1045, core/city/doorways): each ground prop that would stand in a way out
 * moved along the facade past the door, what is stacked on it with it. One
 * that cannot clear is left out. Not the cars, which keep to the road, nor
 * the lamps, whose light the layout places.
 */
function offTheDoorways(layout: CityLayout, out: readonly Placement[]): Placement[] {
	const fixed = (p: Placement) =>
		isCar(p.item) || isLampItem(p.item) || p.y > groundAt(layout, p.x, p.z) + STACK;
	const spot = (p: Placement) => `${p.x},${p.z}`;
	// A stack clears as its widest box.
	const widest = new Map<string, number>();
	for (const p of out)
		if (!fixed(p)) widest.set(spot(p), Math.max(widest.get(spot(p)) ?? 0, doorRadius(p)));
	const moved = new Map<string, { x: number; z: number } | null>();
	const kept: Placement[] = [];
	for (const p of out) {
		if (fixed(p)) {
			kept.push(p);
			continue;
		}
		const at = spot(p);
		let to = moved.get(at);
		if (to === undefined) moved.set(at, (to = offDoorways(layout, p.x, p.z, widest.get(at)!)));
		if (to) kept.push(to.x === p.x && to.z === p.z ? p : { ...p, x: to.x, z: to.z });
	}
	return kept;
}

/** How wide a prop stands in a doorway: a tree or a pole by its trunk, else its footprint. */
export function doorRadius(p: Placement): number {
	const kind = breakKindOf(p.item);
	return kind === 'tree' || kind === 'pole'
		? 0.4 * p.scale
		: footprint(p.clearAs ?? p.item, p.scale) * 0.8;
}

/** A stack's height over its ground (a carton on a carton): lifted with what it stands on. */
const STACK = 2;

/** The kerb props with a front to face their street (#1155): the rest are kept wherever they fit. */
const FACED: ReadonlySet<PropRole> = new Set(['shelter', 'vending', 'postbox']);

/** The shelters and vending machines, old and new (#4412): stood on the pavement whole, or not at all. */
const KERBSIDE: ReadonlySet<ItemRef> = new Set([
	OLD_PROPS.shelter,
	OLD_PROPS.vending,
	...itemsOf('shelter'),
	...itemsOf('vending')
]);

/**
 * Whether all of `p`'s footprint, its middle and every corner, is on one level of
 * raised ground (paving, or a terrace's deck), and none of it in a building's lot (#4412).
 */
function onPavement(layout: CityLayout, p: Placement): boolean {
	const [w, , d] = itemSize(p.item);
	const cos = Math.cos(p.yaw),
		sin = Math.sin(p.yaw);
	const top = groundTop(layout, p.x, p.z);
	// The road is at 0: nothing raised is under it there.
	if (top <= 0) return false;
	for (const a of [-w / 2, w / 2])
		for (const b of [-d / 2, d / 2]) {
			const at = groundTop(layout, p.x + a * cos + b * sin, p.z - a * sin + b * cos);
			if (Math.abs(at - top) > 1e-6) return false;
		}
	return !layout.buildings.some((b) => carOverlaps(p, b.lot));
}

/**
 * `p` raised onto the paving, lawn or median under it (core/city/ground
 * groundTop), when it stands on (or within a stack's height over) the ground
 * under that: the same placement when nothing raised is under it.
 */
export function onPaving(layout: CityLayout, p: Placement): Placement {
	const base = groundAt(layout, p.x, p.z);
	if (p.y < base - 1e-6 || p.y > base + STACK) return p;
	const lift = groundTop(layout, p.x, p.z) - base;
	return lift > 0 ? { ...p, y: p.y + lift } : p;
}

/**
 * The trees in the plazas' and the esplanade's planters (#412): a kit tree on
 * each planter's soil, where the shell drew one of its own. On a stream of
 * their own, so nothing else the city places moves.
 */
export function plantedTrees(layout: CityLayout): Placement[] {
	const rnd = seeded(layout.seed * 31 + 412);
	const out: Placement[] = [];
	layout.props.forEach((p, i) => {
		if (p.kind !== 'planter') return;
		const item = pickTree(rnd).item;
		const yaw = rnd() * Math.PI * 2;
		// As tall as the shell's own planter tree was: its crown topped out PLANTER_TREE over the soil.
		const scale = (PLANTER_TREE * p.size) / itemSize(item)[1];
		out.push({ item, x: p.x, y: p.y + PLANTER_TOP * p.size, z: p.z, yaw, scale, prop: i });
	});
	return out;
}

/**
 * Every car the layout parks, the garage's roof car (#1857, core/city/roofCar)
 * last: what the world, the foes' minds and the roam guide stand as solid.
 * The dressing places the roof car itself, last of all (`dressCity`).
 */
export function standingCars(layout: CityLayout): readonly Placement[] {
	const roof = roofCar(layout);
	return roof ? [...parkedCars(layout), roof] : parkedCars(layout);
}

const parkedIn = new WeakMap<CityLayout, readonly Placement[]>();

/**
 * The cars parked in `layout`, the same objects to every caller (#3126): the
 * street's props and the world's boxes both take them from here, and a car
 * off the street takes its box with it by being the very one (`World.gone`).
 */
export function parkedCars(layout: CityLayout): readonly Placement[] {
	let cars = parkedIn.get(layout);
	if (!cars) parkedIn.set(layout, (cars = parkCars(layout)));
	return cars;
}

/**
 * Every abandoned car, on the streets and up on the raised road decks (#322):
 * the layout's, stoppedCars' and deckCars'. Macross City was evacuated:
 * nothing drives, every car stands where it stopped (#331). On random streams
 * of their own, so the city's collision boxes (biome.ts) are the very cars
 * drawn, on any power.
 */
function parkCars(layout: CityLayout): Placement[] {
	const rnd = seeded(layout.seed * 17 + 322);
	const cars = RIVER_CARS;
	const out: Placement[] = [];
	layout.props.forEach((p, i) => {
		if (p.kind !== 'car' && p.kind !== 'sedan' && p.kind !== 'van') return;
		const item = pick(rnd, cars[p.kind]);
		out.push({ item, x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale: 1, prop: i });
	});
	const { abandoned } = localeOf(layout);
	// Nobody was driving out of a place left for years (#2893): only its own cars.
	if (!abandoned) out.push(...stoppedCars(layout, out));
	out.push(...deckCars(layout), ...tunnelCars(layout));
	// Never across the way up (#322), nor in a tram station's stair (#932):
	// dropped after, so the stream is not shifted.
	const aprons = [...entryAprons(layout), ...tramStairRects(levelsOf(layout).tram, 1)];
	// Nor in the avenue's planted median, nor where a superblock closed a street (#664).
	// Nor in the long walls' pilasters and dressing (#971 S6: the outer streets
	// run along the walls, and a car on the far lane stood in them).
	aprons.push(...localeOf(layout).wallBands);
	const kept = out.filter(
		(c) =>
			!aprons.some((a) => carOverlaps(c, a)) &&
			(c.y > 1 || openRoad(layout, c.x, c.z, 2.5)) &&
			// Nor over a tunnel's mouth (#671): the street there is a trench.
			(c.y < 0 || !inMouth(layout.tunnel, c.x, c.z, 3)) &&
			// Nor on the boulevard's median or up on a kerb (#971 S6): a car keeps to the road.
			(c.y !== 0 || !offRoad(layout, c.x, c.z))
	);
	// Nor in another car (#971 S6): each street's cars are drawn on their own
	// stream, so two could land in one place; the first stands.
	const boxes: ReturnType<typeof carBox>[] = [];
	const standing = kept.filter((c) => {
		const b = carBox(c);
		if (boxes.some((o) => overlapDepth(o, b) > 0)) return false;
		boxes.push(b);
		return true;
	});
	const parked = leftOpen(standing, seeded(layout.seed * 37 + 1044), OPEN_DOORS.street);
	return abandoned ? parked.map(leftCar) : parked;
}

/**
 * How often a River City car was left with its driver's door open (#1044,
 * #336's "door left open"): about one in six on the streets, more in the
 * evacuation's jams, where people got out and ran. Pacing guess.
 */
export const OPEN_DOORS = { street: 1 / 6, jam: 1 / 3 } as const;

/**
 * `cars` with some doors left open, on a stream of their own drawn once per
 * car after every car is placed, so nothing moves (#1044). The old kits have
 * no open door: unchanged.
 */
export function leftOpen(
	cars: readonly Placement[],
	rnd: () => number,
	share: number
): Placement[] {
	return cars.map((c) => {
		const open = rnd() < share ? openDoor(c.item) : c.item;
		return open === c.item ? c : { ...c, item: open };
	});
}

/** A car's box: its baked size, turned to its heading, on its surface. */
function carBox(c: Placement) {
	const [w, h, d] = itemSize(c.item);
	return standingBox(c.x, c.y, c.z, w, h, d, c.yaw);
}

/**
 * The hold's bands along its walls, for the SDF-1's own evacuation
 * (core/city/evacuation). Cars parked in any place keep out of its locale's.
 */
export const WALL_BANDS: readonly Rect[] = SDF1_HOLD.wallBands;

/**
 * The tunnel's stopped cars (#671): a few left in its lanes in the rush out
 * (#331), never two abreast (core/city/tunnel tunnelCarSpots).
 */
export function tunnelCars(layout: CityLayout): Placement[] {
	const t = layout.tunnel;
	if (!t) return [];
	const rnd = seeded(layout.seed * 23 + 671);
	const cars = RIVER_CARS;
	return tunnelCarSpots(t).map((s) => ({
		item: pick(rnd, cars[rnd() < 0.2 ? 'van' : rnd() < 0.5 ? 'sedan' : 'car']),
		x: s.x,
		y: t.road,
		z: s.z,
		yaw: s.yaw,
		scale: 1,
		prop: -1
	}));
}

/** How far a ramp's or a flight's foot, and its top, is kept clear of parked cars. */
export const ENTRY_APRON = 8;

/**
 * The ground in front of every ramp foot and stair entry, top and bottom (the
 * levels' terraces and the decks' stairs): the ramp's own rectangle, run
 * ENTRY_APRON metres past each end along its climb.
 */
export function entryAprons(layout: CityLayout): Rect[] {
	return levelsOf(layout).ramps.map((r) =>
		r.high === 'x0' || r.high === 'x1'
			? { x0: r.x0 - ENTRY_APRON, x1: r.x1 + ENTRY_APRON, z0: r.z0, z1: r.z1 }
			: { x0: r.x0, x1: r.x1, z0: r.z0 - ENTRY_APRON, z1: r.z1 + ENTRY_APRON }
	);
}

/** Whether a car's turned footprint overlaps a rectangle (separating axes). */
export function carOverlaps(c: Placement, a: Rect): boolean {
	const [w, , d] = itemSize(c.item);
	const cos = Math.cos(c.yaw),
		sin = Math.sin(c.yaw);
	// Babylon's yaw: local x -> (cos, -sin), local z -> (sin, cos).
	const hx = (w / 2) * Math.abs(cos) + (d / 2) * Math.abs(sin);
	const hz = (w / 2) * Math.abs(sin) + (d / 2) * Math.abs(cos);
	if (c.x + hx <= a.x0 || c.x - hx >= a.x1 || c.z + hz <= a.z0 || c.z - hz >= a.z1) return false;
	// Inside the world-axis bounds: now the car's own axes against the rectangle.
	const cx = (a.x0 + a.x1) / 2 - c.x,
		cz = (a.z0 + a.z1) / 2 - c.z;
	const ex = (a.x1 - a.x0) / 2,
		ez = (a.z1 - a.z0) / 2;
	const u = cx * cos - cz * sin,
		v = cx * sin + cz * cos;
	const ru = ex * Math.abs(cos) + ez * Math.abs(sin),
		rv = ex * Math.abs(sin) + ez * Math.abs(cos);
	return Math.abs(u) < w / 2 + ru && Math.abs(v) < d / 2 + rv;
}

/** About one car in this many metres of lane, each way, on the last streets out. */
const STOPPED_SPACING = 320;
/** A stopped car keeps this far from any other car, and from a pylon or post. */
const STOPPED_CLEAR = 8;

/**
 * The last streets out of the city: the boulevard (the street with the
 * median) and every third other street, none with a ramp or stair of the
 * levels (#297) built into it.
 */
function lastStreetsOut(layout: CityLayout): Street[] {
	const ramps = levelsOf(layout).ramps;
	const blocked = (s: Street) =>
		ramps.some((r) =>
			s.axis === 'x'
				? r.z0 < s.at + s.width / 2 && r.z1 > s.at - s.width / 2 && r.x1 > s.from && r.x0 < s.to
				: r.x0 < s.at + s.width / 2 && r.x1 > s.at - s.width / 2 && r.z1 > s.from && r.z0 < s.to
		);
	return layout.streets.filter((s, i) => (s.median > 0 || i % 3 === 1) && !blocked(s));
}

/**
 * The cars still driving out when the city emptied (#318's traffic, stopped
 * for good by #331): left in their lanes on the last streets out, one lane
 * each way, a little askew where they braked. Clear of the cars already
 * there, the highway's pylons, the gantries' posts and the tram's pylons.
 */
function stoppedCars(layout: CityLayout, others: readonly Placement[]): Placement[] {
	const rnd = seeded(layout.seed * 23 + 331);
	const cars = RIVER_CARS;
	const out: Placement[] = [];
	const posts: [number, number][] = [
		...(layout.highway?.pylons.map((p): [number, number] => [p.x, p.z]) ?? []),
		...layout.gantries.flatMap((g) => g.posts.map((z): [number, number] => [(g.x0 + g.x1) / 2, z]))
	];
	const tram = levelsOf(layout).tram;
	if (tram) posts.push(...tramPylons(tram).map((p): [number, number] => [p.x, p.z]));
	const clear = (x: number, z: number) =>
		[...others, ...out].every((c) => c.y > 1 || Math.hypot(c.x - x, c.z - z) >= STOPPED_CLEAR) &&
		posts.every(([px, pz]) => Math.hypot(px - x, pz - z) >= STOPPED_CLEAR);
	for (const s of lastStreetsOut(layout)) {
		const carriage = (s.width - s.median) / 2;
		const length = s.to - s.from;
		const n = Math.max(1, Math.floor(length / STOPPED_SPACING));
		for (const dir of [1, -1] as const) {
			const lane = s.at + dir * (s.median / 2 + carriage / 2);
			for (let i = 0; i < n; i++) {
				// Clear of the walls at the street's ends.
				const d = 20 + ((i + rnd() * 0.6) / n) * (length - 40);
				const along = dir > 0 ? s.from + d : s.to - d;
				const across = lane + (rnd() - 0.5) * 1.2;
				const heading = (dir > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.5;
				const item = carItem(rnd, cars);
				const [x, z] = s.axis === 'x' ? [along, across] : [across, along];
				if (groundAt(layout, x, z) !== 0 || !clear(x, z)) continue;
				out.push({
					item,
					x,
					y: 0,
					z,
					yaw: (s.axis === 'x' ? Math.PI / 2 : 0) + heading,
					scale: 1,
					prop: -1
				});
			}
		}
	}
	return out;
}

/** Street cars, by layout.ts cars(): a wedge most often, then a sedan, then a van. */
function carItem(rnd: () => number, cars: CarSet): ItemRef {
	const shape = rnd();
	return pick(rnd, cars[shape < 0.6 ? 'car' : shape < 0.85 ? 'sedan' : 'van']);
}

/** Highway cars: one in about this many metres of deck (the streets: one in about 78). */
const DECK_SPACING = 100;
/** Two deck cars stand at least this far apart along the road: never side by side, so a Guardian gets past. */
const DECK_GAP = 14;

/**
 * Cars left on the raised road decks (#322): along the elevated highway, a
 * little thinner than on a street, in either lane, some skewed where they
 * braked, a gap here and there; and one on every road bridge of the levels
 * (#297), pulled over to a rail so the bridge still reads as a road a craft
 * can land on and a Guardian can cross. Footbridges and the tram's beam are
 * no road: nothing parks on them.
 */
export function deckCars(layout: CityLayout): Placement[] {
	const rnd = seeded(layout.seed * 19 + 322);
	const cars = RIVER_CARS;
	const out: Placement[] = [];
	const hw = layout.highway;
	if (hw) {
		const length = hw.spans.reduce((n, s) => n + s.length, 0);
		const n = Math.floor((length / DECK_SPACING) * (0.8 + rnd() * 0.4));
		const along: number[] = [];
		for (let tries = 0; along.length < n && tries < n * 8; tries++) {
			// Clear of the walls it runs out of and into.
			const d = 30 + rnd() * (length - 60);
			if (along.some((a) => Math.abs(a - d) < DECK_GAP)) continue;
			along.push(d);
		}
		along.sort((a, b) => a - b);
		const lane = hw.width / 2 - 0.5;
		for (const d of along) {
			let start = 0;
			const s = hw.spans.find((s) => (start += s.length) >= d)!;
			const t = d - (start - s.length) - s.length / 2;
			const side = rnd() < 0.5 ? -1 : 1;
			// Across from the crown, in its lane, clear of the barrier however it is turned.
			const across = -side * (1.6 + rnd() * (lane - 4.2));
			const heading = (side > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.7;
			const sin = Math.sin(s.yaw),
				cos = Math.cos(s.yaw);
			out.push({
				item: carItem(rnd, cars),
				x: s.x + sin * t + cos * across,
				y: hw.y,
				z: s.z + cos * t - sin * across,
				yaw: s.yaw + heading,
				scale: 1,
				prop: -1
			});
		}
	}
	for (const o of levelsOf(layout).overpasses) {
		const alongX = o.axis === 'x';
		const [a0, a1] = alongX ? [o.x0, o.x1] : [o.z0, o.z1];
		const mid = alongX ? (o.z0 + o.z1) / 2 : (o.x0 + o.x1) / 2;
		const d = a0 + 6 + rnd() * (a1 - a0 - 12);
		const side = rnd() < 0.5 ? -1 : 1;
		// Pulled over against a rail: the bridge is 16 m wide, rails 0.3 m in.
		const across = mid + side * (OVERPASS.width / 2 - 2.9 + rnd() * 0.6);
		const heading = (side > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.4;
		out.push({
			item: carItem(rnd, cars),
			x: alongX ? d : across,
			y: o.y,
			z: alongX ? across : d,
			yaw: (alongX ? Math.PI / 2 : 0) + heading,
			scale: 1,
			prop: -1
		});
	}
	return out;
}
