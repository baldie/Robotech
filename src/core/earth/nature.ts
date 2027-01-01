/**
 * The Earth town's plants and rocks (#3407), from EH98's Low Poly Nature Biomes
 * pack (`nature` kit), placed ring by ring with no hard line between them:
 *
 *  - **Middle, green (`greenAt`)**: oaks and birches (replacing Earth's grove
 *    trees via `pickEarthTree`), bushes, ferns, grass tufts, wildflowers
 *    (yellow, white, purple — kept well away from any Flower of Life), logs and
 *    stumps in yards, through fences, against house walls, and grass/weeds in
 *    cracks along the road edges.
 *  - **Further out, concrete and ruins**: dead trees, sparse bushes and grass
 *    tufts thinning out, rocks and cover boulders around fallen lots, and
 *    hanging vines draped along solid exterior walls of standing ruins.
 *  - **Desert (`sandAt`)**: mesa rock pillars, rock arches (passable under),
 *    sandstone outcrops, saguaros, prickly pear, Joshua trees, dead desert
 *    trees, and desert shrubs and grass.
 *
 * All solid placements (trees, boulders, mesa rocks, rock arches, sandstone,
 * cacti, stumps, logs) are identical across `lowPower` modes and stay strictly
 * clear of doorways, streets, sidewalks, trucks, garages, barricades, Flowers
 * of Life, the wrecked Alpha Fighter, the office's outside stair, the mesa, and
 * the way out. Only soft walk-through foliage is thinned
 * on `lowPower`. Distances are those of `RINGS`, and the green and the ruins hold
 * half as much again as before the town grew to 2.5 times its ground (#3815).
 *
 * Engine-free, on its own seeded random stream so nothing else in the town moves.
 */
import { seeded } from '../breach/random';
import { breakKindOf } from '../city/breakables';
import { doorwayAt } from '../city/doorways';
import { footprint, type Placement } from '../city/dressing';
import { itemSize, type ItemRef } from '../city/kits';
import { SIDEWALK, type Building, type CityLayout, type Part, type Rect } from '../city/layout';
import { placeRect } from '../city/prefabs';
import { builtOn } from '../city/ruin';
import { hangarApron, hangarPlan } from './alphaHangar';
import { atAlphaWreck } from './alphaWreck';
import { atFlowers } from './flowers';
import { atHive } from './hive';
import { garageApron, garagePlan, moundRect, toRect, within } from './garage';
import { greenAt, landTop, outwards, RINGS, sandAt } from './land';
import { atMesa, atYard } from './mesa';
import { isNatureOpen, type NatureId } from './naturePlans';
import { atOfficeStair } from './officeStair';
import { MESA_AT } from './passage';
import { isRuinId, ruinPrefab, type RuinId } from './ruinPlans';
import { truckApron, truckPlan } from './trucks';

type Rnd = () => number;
const between = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

const GREEN_TREES: readonly ItemRef[] = [
	'nature/oak-a',
	'nature/oak-b',
	'nature/oak-c',
	'nature/birch-a',
	'nature/birch-b'
];

const FLOWERS: readonly NatureId[] = ['flower-yellow', 'flower-white', 'flower-purple'];
const BUSHES: readonly NatureId[] = ['bush-a', 'bush-b'];
const FERNS: readonly NatureId[] = ['fern-a', 'fern-b'];
const GRASS: readonly NatureId[] = ['grass-a', 'grass-b'];
const LOGS_STUMPS: readonly NatureId[] = ['stump', 'log-a', 'log-b'];
const SMALL_ROCKS: readonly NatureId[] = ['rock-a', 'rock-b', 'rock-flat'];
const BIG_ROCKS: readonly NatureId[] = ['boulder', 'rock-c'];
const SAGUAROS: readonly NatureId[] = ['saguaro-a', 'saguaro-b', 'saguaro-c'];
const SANDSTONES: readonly NatureId[] = ['sandstone-a', 'sandstone-b', 'sandstone-c'];
const DESERT_SHRUBS: readonly NatureId[] = ['desert-shrub-a', 'desert-shrub-b'];

/** Pack trees that replace Earth's grove trees: oaks and birches in the green ring, dead trees past it. */
export function pickEarthTree(r: number, x: number, z: number): ItemRef {
	if (greenAt(x, z) < 0.25) return 'nature/dead-tree';
	return GREEN_TREES[Math.floor(r * GREEN_TREES.length)]!;
}

/** Distance from point (x, z) to line segment (ax, az)-(bx, bz). */
function distToSegment(
	x: number,
	z: number,
	ax: number,
	az: number,
	bx: number,
	bz: number
): number {
	const dx = bx - ax;
	const dz = bz - az;
	const len2 = dx * dx + dz * dz;
	const t = len2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
	return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/**
 * Whether any of `rects` is less than `by` m from (x, z), as `toRect` measures it. Thousands of
 * spots are tried a town and nearly every rect is far off, so one is measured only if it is
 * near on both axes.
 */
function nearRect(rects: readonly Rect[], x: number, z: number, by: number): boolean {
	for (const r of rects) {
		if (r.x0 - x >= by || x - r.x1 >= by || r.z0 - z >= by || z - r.z1 >= by) continue;
		if (toRect(r, x, z) < by) return true;
	}
	return false;
}

/** Approximate footprint radius (m) for spacing a `nature/` item at `scale`. */
function natureRadius(id: NatureId, scale: number): number {
	const [w, , d] = itemSize(`nature/${id}`);
	return (Math.hypot(w, d) / 2) * scale;
}

/** Whether `id` is wide enough to need a level ground check on dunes so no edge floats. */
const WIDE_ROCKS: ReadonlySet<NatureId> = new Set([
	'mesa-rock',
	'rock-arch',
	'boulder',
	'rock-c',
	'sandstone-b',
	'sandstone-c',
	'rock-flat',
	'log-a',
	'log-b'
]);

/** Ground height for a nature placement; returns null if a solid would sit up on a dune crest or steep slope. */
function groundY(
	layout: CityLayout,
	id: NatureId,
	x: number,
	z: number,
	yaw: number,
	scale: number
): number | null {
	const centerY = landTop(layout, x, z);
	const soft = isNatureOpen(`nature/${id}`);
	// Keep solid rocks, cacti and desert trees in the flat sandy basins between dunes so
	// shifting dunes stay cleanly rideable/walkable and no rock corner ever floats.
	if (!soft && centerY > 0) return null;
	if (!WIDE_ROCKS.has(id)) return centerY > 0 ? centerY - 0.04 : 0;
	const [w, , d] = itemSize(`nature/${id}`);
	const hx = (w * scale) / 2;
	const hz = (d * scale) / 2;
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	let minY = centerY;
	let maxY = centerY;
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			const y = landTop(layout, x + sx * hx * c + sz * hz * s, z - sx * hx * s + sz * hz * c);
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
	}
	if (maxY - minY > 0.15) return null;
	return minY > 0 ? minY - 0.08 : 0;
}

/** Flat spatial hash for fast solid-prop clearance checks. */
class SpotGrid {
	private readonly cells = new Map<number, { x: number; z: number; r: number }[]>();
	private static readonly CELL = 16;
	private key(cx: number, cz: number) {
		return (cx + 512) * 1024 + cz + 512;
	}
	add(x: number, z: number, r: number) {
		const rad = Math.ceil(r / SpotGrid.CELL);
		const cx0 = Math.floor(x / SpotGrid.CELL);
		const cz0 = Math.floor(z / SpotGrid.CELL);
		for (let cx = cx0 - rad; cx <= cx0 + rad; cx++) {
			for (let cz = cz0 - rad; cz <= cz0 + rad; cz++) {
				const k = this.key(cx, cz);
				const list = this.cells.get(k);
				if (list) list.push({ x, z, r });
				else this.cells.set(k, [{ x, z, r }]);
			}
		}
	}
	clear(x: number, z: number, r: number, pad = 0): boolean {
		const rad = Math.ceil((r + pad + 8) / SpotGrid.CELL);
		const cx0 = Math.floor(x / SpotGrid.CELL);
		const cz0 = Math.floor(z / SpotGrid.CELL);
		for (let cx = cx0 - rad; cx <= cx0 + rad; cx++) {
			for (let cz = cz0 - rad; cz <= cz0 + rad; cz++) {
				for (const o of this.cells.get(this.key(cx, cz)) ?? []) {
					if (Math.hypot(o.x - x, o.z - z) < o.r + r + pad) return false;
				}
			}
		}
		return true;
	}
}

/** Keep solid desert & ruins placements off the way in from the mesa and off road-end exits. */
function inWayOut(layout: CityLayout, x: number, z: number, r: number): boolean {
	// Main street approach from the mesa mouth into town, and east exit past main street.
	const main = layout.streets[0]!;
	if (x < main.from + 25 && x > MESA_AT.town.x - 60 && Math.abs(z) < 18 + r) return true;
	if (x > main.to - 25 && x < main.to + 55 && Math.abs(z) < 14 + r) return true;
	// Short clear runway past the ends of every side street so riding straight out hits nothing.
	for (const s of layout.streets) {
		if (s.axis !== 'z') continue;
		const half = s.width / 2 + 3 + r;
		if (
			Math.abs(x - s.at) < half &&
			((z >= s.to && z < s.to + 18) || (z <= s.from && z > s.from - 18))
		)
			return true;
	}
	return false;
}

/** Vines a standing ruin wears, fewest and most, and the least gap (m) between two on one wall. */
const VINES = { least: 3, most: 5, apart: 1.5 } as const;

/** The ruins vines hang on: the water tower stands on legs, and the brick shells' model has ivy of its own. */
const VINED: ReadonlySet<string> = new Set<RuinId>(['ruin-shop', 'ruin-warehouse', 'ruin-gas']);

/** One outside wall face a vine can hang on: its middle on plan, which way it faces, how long and how tall. */
interface WallFace {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	readonly span: number;
	readonly top: number;
}

/**
 * The outside faces of `b`'s solid ground-floor walls. A face is outside if
 * nothing of the building stands or lies in the half metre before it: indoors
 * the floor slab does, and rubble or a counter against a wall rules it out too.
 * Never its front: the shop's sign and the warehouse's sliding door are drawn
 * standing off it, and are no part of its boxes.
 */
function outsideWalls(b: Building): WallFace[] {
	const out: WallFace[] = [];
	const width = itemSize('nature/vine')[0];
	const [frontX, frontZ] = [Math.sin(b.prefab!.yaw), Math.cos(b.prefab!.yaw)];
	for (const p of b.parts) {
		if (p.outlying || p.slope || p.y0 > 0.2 || p.y1 - p.y0 < 3) continue;
		const alongX = p.x1 - p.x0 > p.z1 - p.z0;
		const thick = alongX ? p.z1 - p.z0 : p.x1 - p.x0;
		const span = alongX ? p.x1 - p.x0 : p.z1 - p.z0;
		if (thick < 0.2 || thick > 0.5 || span < width) continue;
		const top = Math.min(p.y1, 5.2);
		for (const side of [-1, 1]) {
			if ((alongX ? frontZ : frontX) * side > 0.5) continue;
			const face = alongX ? (side > 0 ? p.z1 : p.z0) : side > 0 ? p.x1 : p.x0;
			const [near, far] = [face + side * 0.05, face + side * 0.5];
			const [a, c] = [Math.min(near, far), Math.max(near, far)];
			const before: Rect = alongX
				? { x0: p.x0, x1: p.x1, z0: a, z1: c }
				: { x0: a, x1: c, z0: p.z0, z1: p.z1 };
			const covered = b.parts.some(
				(q) =>
					q !== p &&
					q.y0 < top &&
					q.x0 < before.x1 &&
					q.x1 > before.x0 &&
					q.z0 < before.z1 &&
					q.z1 > before.z0
			);
			if (covered) continue;
			out.push({
				x: alongX ? (p.x0 + p.x1) / 2 : face + side * 0.14,
				z: alongX ? face + side * 0.14 : (p.z0 + p.z1) / 2,
				yaw: alongX ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2,
				span,
				top
			});
		}
	}
	return out;
}

/** The wreck that stands in `b`'s place without the switch (#4019). */
function wreckOf(b: Building): Building {
	const { id, x, y, z, yaw } = b.prefab!;
	const parts = ruinPrefab(id as RuinId).parts.map((q): Part => ({
		...b.parts[0]!,
		...placeRect(q, x, z, yaw),
		y0: y + q.y0,
		y1: y + q.y1,
		...(q.slope ? { slope: { ...q.slope } } : {})
	}));
	return { ...b, parts };
}

/**
 * Hanging vines draped down the outside walls of the `VINED` standing ruins,
 * each `hungOn` its building so it goes down with it. `clear` says whether a spot is free of what stands there already.
 */
function ruinVines(
	layout: CityLayout,
	rnd: Rnd,
	lowPower: boolean,
	clear: (x: number, z: number) => boolean
): Placement[] {
	const out: Placement[] = [];
	const [width, height] = itemSize('nature/vine');
	layout.buildings.forEach((b, building) => {
		if (!b.prefab || !VINED.has(b.prefab.id)) return;
		// None on a gas station still whole (#4019), but each number it would have had is drawn: no other ruin's moves.
		const { whole } = b.prefab;
		const walls = outsideWalls(whole ? wreckOf(b) : b);
		if (!walls.length) return;
		const want = VINES.least + Math.floor(rnd() * (VINES.most - VINES.least + 1));
		const hung: { x: number; z: number }[] = [];
		for (let k = 0; k < 40 && hung.length < want; k++) {
			const w = pick(rnd, walls);
			// No wider than its wall, and no taller, so none hangs over a window or the roof's edge.
			const scale = Math.min(between(rnd, 1.0, 1.35), w.span / width, (w.top - 0.1) / height);
			const slide = (rnd() - 0.5) * (w.span - width * scale);
			const low = between(rnd, 0.5, 2.2);
			const y = Math.max(0.05, Math.min(w.top - height * scale - 0.05, low));
			const alongX = Math.abs(Math.sin(w.yaw)) < 0.5;
			const x = w.x + (alongX ? slide : 0);
			const z = w.z + (alongX ? 0 : slide);
			if (hung.some((o) => Math.hypot(o.x - x, o.z - z) < VINES.apart) || !clear(x, z)) continue;
			hung.push({ x, z });
			if (whole) continue;
			// Every other one on low power.
			if (lowPower && hung.length % 2 === 0) continue;
			out.push({ item: 'nature/vine', x, y, z, yaw: w.yaw, scale, prop: -1, hungOn: building });
		}
	});
	return out;
}

/**
 * Lay the Earth town's plants and rocks ring by ring (#3407), clear of
 * `standing` (every car, lamp, tree, yard fence/toy, crate and barricade
 * already laid in `dressCity`).
 */
export function layEarthNature(
	layout: CityLayout,
	standing: readonly Placement[],
	{ lowPower }: { readonly lowPower: boolean }
): Placement[] {
	const greenRnd = seeded((layout.seed ^ 0x3407_a1) >>> 0);
	const ruinRnd = seeded((layout.seed ^ 0x3407_b2) >>> 0);
	const desertRnd = seeded((layout.seed ^ 0x3407_c3) >>> 0);
	let rnd = greenRnd;
	const out: Placement[] = [];
	const solids = new SpotGrid();
	// What stands on a street or its pavement, apart: low power has other lamps and fewer
	// bins there, and every solid plant and rock keeps off the pavement whatever stands on it.
	const kerbside = new SpotGrid();

	const homes: { readonly rect: Rect; readonly ruin: boolean; readonly b: Building }[] =
		layout.buildings.map((b) => ({
			rect: builtOn(b),
			ruin: !!(b.prefab && isRuinId(b.prefab.id)),
			b
		}));
	const felled = layout.buildings.filter((b) => b.parts.some((p) => p.outlying)).map((b) => b.lot);
	const houses = homes.filter((h) => !h.ruin).map((h) => h.rect);
	const ruins = homes.filter((h) => h.ruin).map((h) => h.rect);
	// What `atGarage` and `atTruck` keep clear, worked out once.
	const stops: Rect[] = [
		...(layout.garages ?? []).flatMap((g) => [garagePlan(g), garageApron(g)]),
		...(layout.trucks ?? []).flatMap((t) => [truckPlan(t), truckApron(t)]),
		...(layout.hangar ? [hangarPlan(layout.hangar), hangarApron(layout.hangar)] : [])
	];
	const atStop = (x: number, z: number, by: number) => stops.some((q) => within(q, x, z, by));
	const mounds = (layout.land ?? []).filter((m) => m.kind !== 'dune').map(moundRect);
	const roads: Rect[] = layout.streets.map((s) => {
		const half = s.width / 2 + SIDEWALK;
		return s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
			: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
	});

	// Track existing props, crates, and fallen/lying poles (leftStreets.test keeps 0.5 m clear of fallen shafts,
	// crates.test keeps every non-heap prop outside each crate's footprint).
	const crates: { x: number; z: number; r: number }[] = [];
	const fallenShafts: { ax: number; az: number; bx: number; bz: number; small: boolean }[] = [];
	for (const p of standing) {
		const [w, h, d] = itemSize(p.item);
		const r = (Math.hypot(w, d) / 2) * p.scale;
		const onRoad = roads.some((q) => toRect(q, p.x, p.z) <= 0);
		(onRoad ? kerbside : solids).add(p.x, p.z, Math.max(0.6, r * 0.75));
		if (breakKindOf(p.item) === 'heap')
			crates.push({ x: p.x, z: p.z, r: footprint(p.item, p.scale) });
		if (p.still || p.tip) {
			// Where it lies, a little longer than it is: forward of its foot if tipped, to either side if rolled.
			const len = h * p.scale + 0.5;
			const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
			const [ux, uz] = p.roll ? [cos, -sin] : [sin, cos];
			const back = p.roll ? len : 0.5;
			fallenShafts.push({
				ax: p.x - ux * back,
				az: p.z - uz * back,
				bx: p.x + ux * len,
				bz: p.z + uz * len,
				// A sign flat on the pavement, which low power leaves out: no solid comes near the pavement.
				small: onRoad && len < 2.5
			});
		}
	}

	const nearFallen = (x: number, z: number, pad: number, solid = false) =>
		fallenShafts.some(
			(s) => !(solid && s.small) && distToSegment(x, z, s.ax, s.az, s.bx, s.bz) < pad
		);

	const nearCrate = (x: number, z: number, pad = 0.25) =>
		crates.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + pad);

	/** Whether a solid nature prop of radius `r` may stand at (x, z). */
	const canPlaceSolid = (x: number, z: number, r: number, pad = 1.8): boolean => {
		if (atYard(x, z) || atMesa(x, z, r + 6) || atHive(layout.hive, x, z, r)) return false;
		if (inWayOut(layout, x, z, r)) return false;
		if (nearRect(roads, x, z, r + 1.6)) return false;
		if (nearRect(houses, x, z, r + 2.6) || nearRect(ruins, x, z, r + 4.5)) return false;
		if (nearRect(felled, x, z, r + 1.5)) return false;
		if (nearRect(mounds, x, z, r + 4.0)) return false;
		if (atStop(x, z, r + 4.5)) return false;
		if (atFlowers(layout.flowers, x, z, r + 4.5)) return false;
		// Room to walk round to the wreck's open bay and up the office's stair (#3444).
		if (atAlphaWreck(layout.alpha, x, z, r + 1.5)) return false;
		if (atOfficeStair(layout.officeStair, x, z, r + 1.5)) return false;
		if (doorwayAt(layout, x, z, r + 3.0)) return false;
		if (nearCrate(x, z, r + 1.0)) return false;
		if (nearFallen(x, z, r + 1.2, true)) return false;
		if (!solids.clear(x, z, r, pad)) return false;
		return true;
	};

	/** Whether soft walk-through foliage may grow at (x, z). */
	const canPlaceSoft = (
		x: number,
		z: number,
		{ allowRoad = false, isFlower = false }: { allowRoad?: boolean; isFlower?: boolean } = {}
	): boolean => {
		if (atYard(x, z) || atMesa(x, z, 3) || atHive(layout.hive, x, z)) return false;
		if (!allowRoad && nearRect(roads, x, z, 0.25)) return false;
		if (nearRect(houses, x, z, 0.25) || nearRect(ruins, x, z, 1.5)) return false;
		if (nearRect(mounds, x, z, 0.6)) return false;
		if (atStop(x, z, 2.5)) return false;
		if (atFlowers(layout.flowers, x, z, isFlower ? 20 : 2.5)) return false;
		if (atAlphaWreck(layout.alpha, x, z, 0.6)) return false;
		if (atOfficeStair(layout.officeStair, x, z, 0.6)) return false;
		if (doorwayAt(layout, x, z, 2.0)) return false;
		if (nearCrate(x, z, 0.35)) return false;
		if (nearFallen(x, z, 0.9)) return false;
		return true;
	};

	let softIdx = 0;
	const pushSoft = (id: NatureId, x: number, z: number, yaw: number, scale: number, y?: number) => {
		// Always consume index consistently; thin soft foliage on lowPower.
		const keep = !lowPower || softIdx % 2 === 0;
		softIdx++;
		if (!keep) return;
		const py = y ?? groundY(layout, id, x, z, yaw, scale);
		if (py === null) return;
		out.push({ item: `nature/${id}`, x, y: py, z, yaw, scale, prop: -1 });
	};

	const trySolid = (
		id: NatureId,
		x: number,
		z: number,
		yaw: number,
		scale: number,
		pad = 1.8
	): Placement | null => {
		const r = natureRadius(id, scale);
		if (!canPlaceSolid(x, z, r, pad)) return null;
		const py = groundY(layout, id, x, z, yaw, scale);
		if (py === null) return null;
		const p: Placement = { item: `nature/${id}`, x, y: py, z, yaw, scale, prop: -1 };
		out.push(p);
		solids.add(x, z, r);
		return p;
	};

	// =========================================================================
	// RING 1: MIDDLE, GREEN (oaks, birches, bushes, ferns, grass, flowers, logs, stumps)
	// =========================================================================

	// 1a. Extra oaks & birches enriching the green yards and softening into the concrete/ruins transition.
	for (let k = 0, laid = 0; laid < 39 && k < 1400; k++) {
		const x = between(rnd, -385, 385);
		const z = between(rnd, -290, 290);
		const d = outwards(x, z);
		const g = greenAt(x, z);
		const id = pick(rnd, ['oak-a', 'oak-b', 'oak-c', 'birch-a', 'birch-b'] as const);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.85, 1.25);
		if (d < 50 || d > 300 || rnd() > g * 0.95) continue;
		if (trySolid(id, x, z, yaw, scale, 2.8)) laid++;
	}

	// 1b. Fallen logs & stumps in green yards and clearings, often with a fern or grass tuft tucked beside them.
	for (let k = 0, laid = 0; laid < 54 && k < 2200; k++) {
		const x = between(rnd, -355, 355);
		const z = between(rnd, -255, 255);
		const g = greenAt(x, z);
		const id = pick(rnd, LOGS_STUMPS);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.95, 1.28);
		if (rnd() > g) continue;
		const placed = trySolid(id, x, z, yaw, scale, 2.0);
		if (!placed) continue;
		laid++;
		// Tuck a fern or bush/grass tuft right beside the log/stump.
		for (let j = 0; j < 2; j++) {
			const a = rnd() * Math.PI * 2;
			const off = natureRadius(id, scale) + between(rnd, 0.25, 0.65);
			const fx = x + Math.cos(a) * off;
			const fz = z + Math.sin(a) * off;
			const tuft =
				rnd() < 0.5 ? pick(rnd, FERNS) : rnd() < 0.75 ? pick(rnd, GRASS) : pick(rnd, BUSHES);
			const ts = between(rnd, 1.05, 1.45);
			if (canPlaceSoft(fx, fz)) pushSoft(tuft, fx, fz, rnd() * Math.PI * 2, ts);
		}
	}

	// 1c. Through fences: bushes, ferns, grass tufts and wildflowers growing through picket & privacy panels.
	for (const yProp of layout.yards ?? []) {
		if (!yProp.item.includes('picket') && !yProp.item.includes('privacy')) continue;
		const g = greenAt(yProp.x, yProp.z);
		const c = Math.cos(yProp.yaw);
		const s = Math.sin(yProp.yaw);
		for (let slot = 0; slot < 2; slot++) {
			const roll = rnd();
			const slide = between(rnd, -1.25, 1.25);
			const off = between(rnd, -0.45, 0.45);
			const yaw = rnd() * Math.PI * 2;
			const scale = between(rnd, 1.05, 1.48);
			if (roll > (slot === 0 ? 0.85 : 0.42) * g) continue;
			const fx = yProp.x + slide * c + off * s;
			const fz = yProp.z - slide * s + off * c;
			const pickRoll = rnd();
			const isFlower = pickRoll > 0.78;
			const id: NatureId =
				pickRoll < 0.34
					? pick(rnd, BUSHES)
					: pickRoll < 0.6
						? pick(rnd, FERNS)
						: pickRoll < 0.78
							? pick(rnd, GRASS)
							: pick(rnd, FLOWERS);
			if (canPlaceSoft(fx, fz, { isFlower })) pushSoft(id, fx, fz, yaw, scale);
		}
	}

	// 1d. Against house walls: soft bushes, ferns, grass and wildflowers nestled along residential walls, clear of doors.
	for (const h of homes) {
		if (h.ruin) continue;
		const mx = (h.rect.x0 + h.rect.x1) / 2;
		const mz = (h.rect.z0 + h.rect.z1) / 2;
		const g = greenAt(mx, mz);
		if (g < 0.15) continue;
		for (let t = 0; t < 10; t++) {
			const side = Math.floor(rnd() * 4);
			const u = between(rnd, 0.08, 0.92);
			const outOff = between(rnd, 0.5, 1.05);
			const yaw = rnd() * Math.PI * 2;
			const scale = between(rnd, 1.05, 1.5);
			const pickRoll = rnd();
			if (rnd() > g * 0.9) continue;
			const fx =
				side === 0
					? h.rect.x0 - outOff
					: side === 1
						? h.rect.x1 + outOff
						: h.rect.x0 + u * (h.rect.x1 - h.rect.x0);
			const fz =
				side === 2
					? h.rect.z0 - outOff
					: side === 3
						? h.rect.z1 + outOff
						: h.rect.z0 + u * (h.rect.z1 - h.rect.z0);
			const isFlower = pickRoll > 0.8;
			const id: NatureId =
				pickRoll < 0.44
					? pick(rnd, BUSHES)
					: pickRoll < 0.7
						? pick(rnd, FERNS)
						: pickRoll < 0.8
							? pick(rnd, GRASS)
							: pick(rnd, FLOWERS);
			if (canPlaceSoft(fx, fz, { isFlower })) pushSoft(id, fx, fz, yaw, scale);
		}
	}

	// 1e. In cracks of the road: small walk-through grass tufts and occasional tiny yellow/white weeds along road edges.
	for (const st of layout.streets) {
		const step = 7;
		for (let a = st.from + 6; a < st.to - 6; a += step) {
			const jitter = between(rnd, -2.5, 2.5);
			const side = rnd() < 0.5 ? -1 : 1;
			const edge = st.width / 2 - between(rnd, 0.1, 0.85);
			const roll = rnd();
			const yaw = rnd() * Math.PI * 2;
			const scale = between(rnd, 0.8, 1.2);
			const fx = st.axis === 'x' ? a + jitter : st.at + side * edge;
			const fz = st.axis === 'x' ? st.at + side * edge : a + jitter;
			const g = greenAt(fx, fz);
			// Thin smoothly from green into concrete (a few dry tufts still break through outer asphalt cracks).
			const chance = 0.22 + 0.58 * g;
			if (roll > chance) continue;
			const isFlower = g > 0.45 && rnd() < 0.16;
			const id: NatureId = isFlower
				? rnd() < 0.5
					? 'flower-yellow'
					: 'flower-white'
				: pick(rnd, GRASS);
			if (!canPlaceSoft(fx, fz, { allowRoad: true, isFlower })) continue;
			if (!solids.clear(fx, fz, 0.55, 0.35) || !kerbside.clear(fx, fz, 0.55, 0.35)) continue;
			pushSoft(id, fx, fz, yaw, isFlower ? scale * 0.85 : scale, 0);
		}
	}

	// 1f. Green yard undergrowth (bushes, ferns, grass tufts, wildflower patches), thinning out past RINGS.green[0].
	for (let k = 0; k < 780; k++) {
		const x = between(rnd, -365, 365);
		const z = between(rnd, -255, 255);
		const g = greenAt(x, z);
		const pickRoll = rnd();
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 1.05, 1.5);
		if (rnd() > g * 0.95) continue;
		const isFlower = pickRoll > 0.78;
		const id: NatureId =
			pickRoll < 0.3
				? pick(rnd, BUSHES)
				: pickRoll < 0.56
					? pick(rnd, FERNS)
					: isFlower
						? pick(rnd, FLOWERS)
						: pick(rnd, GRASS);
		if (!canPlaceSoft(x, z, { isFlower })) continue;
		pushSoft(id, x, z, yaw, scale);
		// Wildflowers grow in tiny natural clumps of 2-3, never solo dots.
		if (isFlower) {
			for (let j = 0; j < 2; j++) {
				const a = rnd() * Math.PI * 2;
				const fx = x + Math.cos(a) * between(rnd, 0.45, 0.95);
				const fz = z + Math.sin(a) * between(rnd, 0.45, 0.95);
				if (canPlaceSoft(fx, fz, { isFlower: true }))
					pushSoft(id, fx, fz, rnd() * Math.PI * 2, between(rnd, 0.9, 1.3));
			}
		}
	}

	// =========================================================================
	// RING 2: FURTHER OUT, CONCRETE AND RUINS (dead trees, rocks, sparse bushes/grass, vines on ruins)
	// =========================================================================
	rnd = ruinRnd;

	// 2a. Hanging vines draped along solid exterior walls of standing ruins.
	//     On a stream of their own, so how many there are moves no tree or rock.
	const vineRnd = seeded((layout.seed ^ 0x3407_d4) >>> 0);
	out.push(...ruinVines(layout, vineRnd, lowPower, (x, z) => !nearCrate(x, z, 0.8)));

	// 2b. Dead trees across the ruins ring, overlapping gently into the green edge and the sand edge.
	for (let k = 0, laid = 0; laid < 72 && k < 2800; k++) {
		const x = between(rnd, -535, 535);
		const z = between(rnd, -410, 410);
		const d = outwards(x, z);
		const w = (1 - greenAt(x, z) * 0.85) * (1 - sandAt(x, z) * 0.85);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.85, 1.25);
		if (d < 175 || d > 420 || rnd() > w) continue;
		if (trySolid('dead-tree', x, z, yaw, scale, 3.2)) laid++;
	}

	// 2c. Rocks and cover boulders around the concrete & ruins ring (plus a few at green's outer edge).
	for (let k = 0, laid = 0; laid < 114 && k < 3600; k++) {
		const x = between(rnd, -540, 540);
		const z = between(rnd, -415, 415);
		const d = outwards(x, z);
		const w = (1 - greenAt(x, z) * 0.75) * (1 - sandAt(x, z) * 0.75);
		const big = rnd() < 0.36;
		const id = big ? pick(rnd, BIG_ROCKS) : pick(rnd, SMALL_ROCKS);
		const yaw = rnd() * Math.PI * 2;
		const scale = big ? between(rnd, 0.88, 1.18) : between(rnd, 0.9, 1.35);
		if (d < 165 || d > 430 || rnd() > w) continue;
		const placed = trySolid(id, x, z, yaw, scale, big ? 3.2 : 2.0);
		if (!placed) continue;
		laid++;
		// Pair rocks with a smaller rock and/or tuft of grass or bush at their foot.
		const a = rnd() * Math.PI * 2;
		const off = natureRadius(id, scale) + 1.0;
		const sx = x + Math.cos(a) * off;
		const sz = z + Math.sin(a) * off;
		if (big && rnd() < 0.6) {
			trySolid(pick(rnd, SMALL_ROCKS), sx, sz, rnd() * Math.PI * 2, between(rnd, 0.8, 1.2), 0.5);
		} else if (canPlaceSoft(sx, sz)) {
			const tuft = rnd() < 0.35 ? pick(rnd, BUSHES) : pick(rnd, GRASS);
			pushSoft(tuft, sx, sz, rnd() * Math.PI * 2, between(rnd, 1.0, 1.4));
		}
	}

	// 2d. Sparse bushes & grass tufts thinning out across concrete & ruins into the edge of sand.
	for (let k = 0; k < 420; k++) {
		const x = between(rnd, -535, 535);
		const z = between(rnd, -410, 410);
		const d = outwards(x, z);
		const w = (1 - greenAt(x, z) * 0.55) * (1 - sandAt(x, z));
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.95, 1.4);
		const id = rnd() < 0.38 ? pick(rnd, BUSHES) : pick(rnd, GRASS);
		if (d < 190 || d > 410 || rnd() > w * 0.85) continue;
		if (canPlaceSoft(x, z)) pushSoft(id, x, z, yaw, scale);
	}

	// 2e. Weeds & tufts poking up right around the edges of fallen foundation plinths.
	for (const m of layout.land ?? []) {
		if (m.kind !== 'plinth') continue;
		const r = moundRect(m);
		for (let t = 0; t < 5; t++) {
			const side = Math.floor(rnd() * 4);
			const u = between(rnd, 0.05, 0.95);
			const outOff = between(rnd, 0.7, 1.4);
			const fx = side === 0 ? r.x0 - outOff : side === 1 ? r.x1 + outOff : r.x0 + u * (r.x1 - r.x0);
			const fz = side === 2 ? r.z0 - outOff : side === 3 ? r.z1 + outOff : r.z0 + u * (r.z1 - r.z0);
			const id = rnd() < 0.35 ? pick(rnd, BUSHES) : pick(rnd, GRASS);
			if (canPlaceSoft(fx, fz)) pushSoft(id, fx, fz, rnd() * Math.PI * 2, between(rnd, 0.95, 1.4));
		}
	}

	// =========================================================================
	// RING 3: DESERT (mesa rock, rock arch, sandstone, saguaro, prickly pear,
	//         Joshua trees, dead desert trees, desert shrubs & grass)
	// =========================================================================
	rnd = desertRnd;

	// Helper: sample a spot in the desert annulus [rMin, rMax] (by `outwards`).
	const desertSpot = (rMin: number, rMax: number): [number, number] => {
		const angle = rnd() * Math.PI * 2;
		const rad = Math.sqrt(between(rnd, rMin * rMin, rMax * rMax));
		const sx = Math.cos(angle) * rad;
		const sz = Math.sin(angle) * rad;
		// Stretch slightly along the town's spine so the desert ring matches `outwards`.
		const x = sx + (sx >= 0 ? RINGS.spine * 0.65 : -RINGS.spine * 0.65) * Math.abs(Math.cos(angle));
		return [x, sz];
	};

	// 3a. Iconic desert rock arches (7-8 well-spaced arches, passable right through the middle!).
	const arches: { x: number; z: number }[] = [];
	for (let k = 0; arches.length < 8 && k < 700; k++) {
		const [x, z] = desertSpot(415, 690);
		const d = outwards(x, z);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.95, 1.18);
		if (d < 410 || d > 705 || sandAt(x, z) < 0.75) continue;
		if (arches.some((a) => Math.hypot(a.x - x, a.z - z) < 125)) continue;
		if (trySolid('rock-arch', x, z, yaw, scale, 6.0)) arches.push({ x, z });
	}

	// 3b. Mesa rock formations (tall desert pillars providing dramatic silhouettes and Invid cover).
	for (let k = 0, laid = 0; laid < 20 && k < 900; k++) {
		const [x, z] = desertSpot(405, 715);
		const d = outwards(x, z);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.9, 1.35);
		if (d < 400 || d > 725 || sandAt(x, z) < 0.65) continue;
		if (trySolid('mesa-rock', x, z, yaw, scale, 7.5)) laid++;
	}

	// 3c. Sandstone outcrops across the desert, thinning in from the ruins/sand edge.
	for (let k = 0, laid = 0; laid < 80 && k < 1800; k++) {
		const [x, z] = desertSpot(330, 720);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const id = pick(rnd, SANDSTONES);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.9, 1.32);
		if (d < 320 || d > 735 || rnd() > 0.15 + 0.85 * s) continue;
		const placed = trySolid(id, x, z, yaw, scale, 4.0);
		if (!placed) continue;
		laid++;
		// Tuck a desert shrub or grass tuft at the base of the sandstone rock.
		for (let j = 0; j < 2; j++) {
			const a = rnd() * Math.PI * 2;
			const off = natureRadius(id, scale) + between(rnd, 0.55, 1.15);
			const fx = x + Math.cos(a) * off;
			const fz = z + Math.sin(a) * off;
			const tuft = rnd() < 0.55 ? pick(rnd, DESERT_SHRUBS) : 'desert-grass';
			if (canPlaceSoft(fx, fz))
				pushSoft(tuft, fx, fz, rnd() * Math.PI * 2, between(rnd, 1.05, 1.5));
		}
	}

	// 3d. Saguaros, Joshua trees, dead desert trees, and prickly pear across the sand.
	for (let k = 0, laid = 0; laid < 84 && k < 1800; k++) {
		const [x, z] = desertSpot(345, 720);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const id = pick(rnd, SAGUAROS);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.88, 1.25);
		if (d < 340 || d > 735 || rnd() > 0.1 + 0.9 * s) continue;
		if (trySolid(id, x, z, yaw, scale, 3.8)) laid++;
	}

	for (let k = 0, laid = 0; laid < 42 && k < 1100; k++) {
		const [x, z] = desertSpot(345, 715);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.88, 1.22);
		if (d < 340 || d > 725 || rnd() > 0.1 + 0.9 * s) continue;
		if (trySolid('joshua-tree', x, z, yaw, scale, 4.2)) laid++;
	}

	for (let k = 0, laid = 0; laid < 30 && k < 900; k++) {
		const [x, z] = desertSpot(320, 675);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 0.88, 1.2);
		if (d < 315 || d > 690 || rnd() > 0.25 + 0.75 * s) continue;
		if (trySolid('dead-desert-tree', x, z, yaw, scale, 4.2)) laid++;
	}

	for (let k = 0, laid = 0; laid < 70 && k < 1500; k++) {
		const [x, z] = desertSpot(330, 715);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 1.05, 1.45);
		if (d < 320 || d > 725 || rnd() > 0.15 + 0.85 * s) continue;
		if (trySolid('prickly-pear', x, z, yaw, scale, 2.8)) laid++;
	}

	// 3e. Desert shrubs & desert grass, blending softly in from the ruins edge out across the sand.
	for (let k = 0; k < 440; k++) {
		const [x, z] = desertSpot(305, 725);
		const d = outwards(x, z);
		const s = sandAt(x, z);
		const id = rnd() < 0.5 ? pick(rnd, DESERT_SHRUBS) : 'desert-grass';
		const yaw = rnd() * Math.PI * 2;
		const scale = between(rnd, 1.05, 1.55);
		if (d < 300 || d > 740 || rnd() > 0.2 + 0.8 * s) continue;
		if (canPlaceSoft(x, z) && solids.clear(x, z, 0.5, 0.3)) pushSoft(id, x, z, yaw, scale);
	}

	// Sanity guard: every soft item placed here is walk-through, never accidentally solid.
	return out;
}

export { isNatureOpen };
