/**
 * Where scrap can be in the Earth town (#3438, #3444): the parts out in its streets,
 * roofs and ruins, known as the town is laid, and those in its houses and corporate
 * office, worked out a building at a time as the pilot comes near, for a house is
 * only furnished when it is needed (a hitch on a phone otherwise: `CutList.md`, #2897).
 * All of it is somewhere a pilot on foot can walk up to.
 *
 * None is in a garage, beside a truck or out on the sand.
 * Engine-free. Nothing here is drawn at random but off streams of its own, so
 * nothing else in the town moves.
 */
import { seeded } from '../breach/random';
import { bodyMiddle, type Placement } from '../city/dressing';
import { groundTop } from '../city/ground';
import type { Interior, Partition } from '../city/interior';
import { insideConvex } from '../city/stairFrame';
import { itemSize, type ItemRef } from '../city/kits';
import type { Building, CityLayout } from '../city/layout';
import { officeFloor } from '../city/wreck';
import { raycast, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import type { ParkedCar } from '../drive';
import type { Vec3 } from '../math';
import { fallenBox } from '../worldStep';
import { atGarage, toRect } from './garage';
import type { HouseWays, Indoors } from './indoors';
import { isRuinId } from './ruinPlans';
import { SALVAGE_MOUNTS } from './salvageKit';
import { type ScrapKind, type ScrapPart, type ScrapPlace } from './scrap';
import { ahead, onRuin, ruinsOf, ruinYaw, type Spot } from './scrapLeft';
import { atTruck } from './trucks';

/** How many a house or the corporate office has at the most. */
export const PER_HOUSE = 2;

/** Standalone outdoor/ruin/roof props with fixed salvage mount offsets (`SALVAGE_MOUNTS`). */
interface MountSpec {
	readonly kind: ScrapKind;
	readonly mount: {
		readonly x: number;
		readonly y: number;
		readonly z: number;
		readonly yaw: number;
	};
	readonly up?: true;
}

const SALVAGE_ON: Partial<Record<ItemRef, MountSpec>> = {
	'salvage/alpha-wreck': { kind: 'alpha', mount: SALVAGE_MOUNTS['alpha-wreck'] },
	'salvage/ac-group': { kind: 'ac', mount: SALVAGE_MOUNTS['ac-group'] },
	'salvage/fuel-pump-open': { kind: 'pump', mount: SALVAGE_MOUNTS['fuel-pump-open'] },
	'salvage/dumpster-rusty': { kind: 'dumpster', mount: SALVAGE_MOUNTS['dumpster-rusty'] },
	'salvage/lawn-mower': { kind: 'mower', mount: SALVAGE_MOUNTS['lawn-mower'] },
	'salvage/radio-table': { kind: 'radio', mount: SALVAGE_MOUNTS['radio-table'] },
	'salvage/forklift': { kind: 'forklift', mount: SALVAGE_MOUNTS.forklift },
	'salvage/air-station': { kind: 'airstation', mount: SALVAGE_MOUNTS['air-station'] },
	'salvage/scooter': { kind: 'scooter', mount: SALVAGE_MOUNTS.scooter }
};

/** Legacy pack props left out in town whose part sits proud of their front face. */
const ON: Partial<Record<ItemRef, { readonly kind: ScrapKind; readonly up: number }>> = {
	'office/copier': { kind: 'copier', up: 0.75 },
	'depotstores/generator': { kind: 'generator', up: 0.9 },
	'roofplant/transformer': { kind: 'transformer', up: 0.85 }
};

/** Proud of the face it is on (m). */
const PROUD = 0.02;

/** Every place in the town, those out in it first: the same list for the same town. */
export function scrapPlaces(
	layout: CityLayout,
	dressing: readonly Placement[],
	cars: readonly ParkedCar[]
): ScrapPlace[] {
	const out: ScrapPlace[] = [];
	const shops = ruinsOf(layout, 'ruin-shop');
	const gasStations = ruinsOf(layout, 'ruin-gas');
	const warehouses = ruinsOf(layout, 'ruin-warehouse');
	const allRuins = [...shops, ...gasStations, ...warehouses];
	const barred = (p: Spot) =>
		atGarage(layout.garages, p.x, p.z) || atTruck(layout.trucks, p.x, p.z);

	for (const c of cars) {
		if (!c.seized) continue;
		const front = ahead(c, c.heading, c.hd + PROUD);
		if (barred(front)) continue;
		const bonnetY = c.item === 'rivercars/van' ? 1.02 : 0.84;
		const part = { kind: 'car', ...front, y: c.y + bonnetY, yaw: c.heading, floor: c.y } as const;
		out.push({ part, car: { id: c.id, ahead: c.hd + PROUD } });
	}

	for (const p of dressing) {
		const spec = SALVAGE_ON[p.item];
		if (spec) {
			const c = Math.cos(p.yaw),
				s = Math.sin(p.yaw);
			const { mount } = spec;
			const x = p.x + mount.x * c + mount.z * s;
			const z = p.z - mount.x * s + mount.z * c;
			const building =
				spec.kind === 'ac'
					? layout.officeStair?.building
					: allRuins.find(({ b }) => toRect(b.lot, p.x, p.z) === 0)?.building;
			const part: ScrapPart = {
				kind: spec.kind,
				x,
				y: p.y + mount.y,
				z,
				yaw: p.yaw + mount.yaw,
				...(spec.up ? { up: true as const } : {}),
				floor: p.y
			};
			out.push({
				part,
				...(building === undefined ? {} : { building })
			});
			continue;
		}
		const on = ON[p.item];
		if (!on) continue;
		const [, tall, deep] = itemSize(p.item);
		const mid = bodyMiddle(p, tall);
		const face = ahead(mid, p.yaw, ((p.tip ? tall : deep) * p.scale) / 2 + PROUD);
		const building = allRuins.find(({ b }) => toRect(b.lot, p.x, p.z) === 0)?.building;
		out.push({
			part: { kind: on.kind, ...face, y: p.y + on.up, yaw: p.yaw, floor: p.y },
			...(building === undefined ? {} : { building })
		});
	}

	const inRuin = (
		{ b, building }: { readonly b: Building; readonly building: number },
		kind: ScrapKind,
		[x, y, z]: Readonly<[number, number, number]>,
		to: readonly [number, number],
		up = 0
	) => {
		const at = onRuin(b, x, z);
		const floor = groundTop(layout, at.x, at.z) + up;
		const part = { kind, ...at, y: floor + y, yaw: ruinYaw(b, [x, z], to), floor };
		out.push({ part, building });
	};
	// Rubble heaps in the shells and outside the shops.
	for (const r of ruinsOf(layout, 'ruin-shell')) inRuin(r, 'rubble', [0, 0.3, 2.05], [0, 4], 0.08);
	for (const r of shops) inRuin(r, 'rubble', [6.1, 0.3, -6.9], [6.1, -9]);

	layout.buildings.forEach((b, house) => {
		if (b.prefab && isRuinId(b.prefab.id)) return;
		for (let nth = 0; nth < PER_HOUSE; nth++) out.push({ house, nth, lot: b.lot });
	});
	return out;
}

// ---- In the houses and corporate office ----

/** The furniture with something worth having in it, and how high that is on it, of its own height. */
const FURNITURE: Partial<Record<ItemRef, { readonly kind: ScrapKind; readonly up: number }>> = {
	'rooms/fridge': { kind: 'fridge', up: 0.35 },
	'rooms/stove': { kind: 'stove', up: 0.55 },
	'rooms/tv-unit': { kind: 'tv', up: 0.72 },
	'rooms/sink': { kind: 'sink', up: 0.45 },
	'salvage/server-rack': { kind: 'server', up: 1.15 / 2.16 },
	'office/copier': { kind: 'copier', up: 0.42 }
};
const WALL = {
	/** How high on a wall the pipes and the open panel are (m), and how far from its doorways and ends. */
	up: 1.15,
	clear: 0.6,
	/** A try each so far along it. */
	step: 0.55,
	/** Nothing hangs or stands this near on the wall. */
	near: 0.75
} as const;
/** The middle of a heap of old parts, over the floor it is on (m). */
const HEAP = 0.3;
/** No two in a house are nearer each other than this (m). */
const APART = 2.5;

interface Found extends ScrapPart {
	/** Which storey. */
	readonly k: number;
}

/** The furniture of storey `k` that has any. */
function inFurniture(inside: Interior, k: number): Found[] {
	const floor = inside.floors[k]!;
	return officeFloor(inside, k, false).flatMap((p): Found[] => {
		const on = FURNITURE[p.item];
		if (!on) return [];
		if (p.item === 'salvage/server-rack') {
			const m = SALVAGE_MOUNTS['server-rack'];
			const c = Math.cos(p.yaw),
				s = Math.sin(p.yaw);
			return [
				{
					kind: 'server',
					x: p.x + m.x * c + m.z * s,
					y: p.y + m.y,
					z: p.z - m.x * s + m.z * c,
					yaw: p.yaw + m.yaw,
					floor: floor.y,
					k
				}
			];
		}
		const [, tall, deep] = itemSize(p.item);
		const mid = bodyMiddle(p, tall);
		const lying = !!p.tip;
		const face = lying ? mid : ahead(mid, p.yaw, (deep * p.scale) / 2 + PROUD);
		return [
			{
				kind: on.kind,
				...face,
				// Tipped on its face, its back is what shows.
				y: p.y + (lying ? deep : tall * on.up) * p.scale + (lying ? PROUD : 0),
				yaw: p.yaw,
				...(lying ? { up: true as const } : {}),
				floor: floor.y,
				k
			}
		];
	});
}

/** Bare stretches of storey `k`'s inside walls, both sides of each. */
function onWalls(inside: Interior, k: number): Omit<Found, 'kind'>[] {
	const floor = inside.floors[k]!;
	const hung = officeFloor(inside, k, false).filter((p) => !/floor|sill|rug/.test(p.item));
	const along = (w: Partition): Omit<Found, 'kind'>[] => {
		const long = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		if (w.y1 - w.y0 < 2 || w.kind === 'house' || w.kind === 'lift') return [];
		const [ux, uz] = [(w.b[0] - w.a[0]) / long, (w.b[1] - w.a[1]) / long];
		const spots: Omit<Found, 'kind'>[] = [];
		for (let m = WALL.clear; m <= long - WALL.clear; m += WALL.step) {
			if (w.gaps.some((g) => m > g.from - WALL.clear && m < g.to + WALL.clear)) continue;
			for (const side of [-1, 1]) {
				const yaw = Math.atan2(-uz * side, ux * side);
				const at = ahead({ x: w.a[0] + ux * m, z: w.a[1] + uz * m }, yaw, w.thickness / 2 + PROUD);
				const shut = hung.some((p) => {
					const [wide, , deep] = itemSize(p.item);
					return (
						!/^rooms\/(wall|skirting)$/.test(p.item) &&
						Math.hypot(p.x - at.x, p.z - at.z) < WALL.near + Math.max(wide, deep) / 2
					);
				});
				if (!shut) spots.push({ ...at, y: floor.y + WALL.up, yaw, floor: floor.y, k });
			}
		}
		return spots;
	};
	return floor.walls.flatMap(along);
}

/** Clear patches of floor on storey `k` for shallow exposed floor pipes (#3444). */
function onFloor(inside: Interior, k: number): Found[] {
	const floor = inside.floors[k]!;
	const items = officeFloor(inside, k, false).filter((p) => !/floor|sill/.test(p.item));
	const xs = floor.outline.map((p) => p[0]);
	const zs = floor.outline.map((p) => p[1]);
	const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
	const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
	const holes = [
		...(floor.floorHole ? [floor.floorHole] : []),
		...(floor.ceilingHole ? [floor.ceilingHole] : [])
	];
	const spots: Found[] = [];
	for (let x = x0 + 1.4; x <= x1 - 1.4; x += 1.6) {
		for (let z = z0 + 1.4; z <= z1 - 1.4; z += 1.6) {
			if (!insideConvex(floor.outline, [x, z], 1.0)) continue;
			if (holes.some((h) => x > h.x0 - 0.9 && x < h.x1 + 0.9 && z > h.z0 - 0.9 && z < h.z1 + 0.9))
				continue;
			// Keep clear of partitions and furniture so nobody trips or clips.
			const nearWall = floor.walls.some((w) => {
				const dx = w.b[0] - w.a[0],
					dz = w.b[1] - w.a[1];
				const l2 = dx * dx + dz * dz || 1;
				const t = Math.min(Math.max(((x - w.a[0]) * dx + (z - w.a[1]) * dz) / l2, 0), 1);
				return Math.hypot(x - (w.a[0] + dx * t), z - (w.a[1] + dz * t)) < 0.85;
			});
			if (nearWall) continue;
			const nearItem = items.some((p) => {
				const [wide, , deep] = itemSize(p.item);
				return Math.hypot(p.x - x, p.z - z) < 0.75 + Math.max(wide, deep) / 2;
			});
			if (nearItem) continue;
			spots.push({
				kind: 'floorpipes',
				x,
				y: floor.y + 0.01,
				z,
				yaw: 0,
				up: true,
				floor: floor.y,
				k
			});
		}
	}
	return spots;
}

/** Whether somebody who has walked in could stand at `p` and see it; returns the clear approach yaw or null. */
function reachedYaw(ways: HouseWays, p: Found): number | null {
	const stands = p.up ? [0, 1, 2, 3].map((n) => p.yaw + (n * Math.PI) / 2) : [p.yaw];
	for (const yaw of stands) {
		const stand = { ...ahead(p, yaw, 0.85), y: p.floor };
		// From a spot known to be walked to, on the same floor: the way from there is short.
		const from = ways.lookouts
			.filter((l) => Math.abs(l.y - p.floor) < 0.4)
			.sort(
				(a, b) =>
					Math.hypot(a.x - stand.x, a.z - stand.z) - Math.hypot(b.x - stand.x, b.z - stand.z)
			)[0];
		const end = from && ways.way(from, stand)?.at(-1);
		if (!end || Math.abs(end.y - p.floor) > 0.4) continue;
		if (Math.hypot(end.x - stand.x, end.z - stand.z) > 0.35) continue;
		if (clearTo(ways.solids, { ...end, y: end.y + 1.5 }, p)) return yaw;
	}
	return null;
}

/** Whether nothing of `solids` is between `eye` and just before `p`. */
export function clearTo(solids: readonly Box[], eye: Vec3, p: ScrapPart): boolean {
	const out = p.up ? { x: p.x, z: p.z } : ahead(p, p.yaw, 0.1);
	const [x, y, z] = [out.x - eye.x, p.y + (p.up ? 0.1 : 0) - eye.y, out.z - eye.z];
	const far = Math.hypot(x, y, z);
	return far < 1e-3 || raycast(solids, eye, { x: x / far, y: y / far, z: z / far }, far) === null;
}

/** What house or office `ways` has: a couple, of different kinds, spread over it. */
function* partsIn(ways: HouseWays, seed: number): Generator<void, ScrapPart[], void> {
	const { inside } = ways;
	const rnd = seeded(seed);
	const shuffled = <T>(list: readonly T[]): T[] =>
		list
			.map((it) => ({ it, by: rnd() }))
			.sort((a, b) => a.by - b.by)
			.map(({ it }) => it);
	const storeys = [...inside.floors.keys()];
	const furniture = storeys.flatMap((k) => inFurniture(inside, k));
	yield;
	const walls = storeys.flatMap((k) => onWalls(inside, k));
	yield;
	const floorPatches = storeys.flatMap((k) => onFloor(inside, k));
	yield;
	// Corporate office puts its server rack & copier first; homes mix rare appliances with floor/wall breaches.
	const isOffice = !inside.home;
	const furnKinds = [...new Set(furniture.map((p) => p.kind))];
	const kinds: ScrapKind[] = isOffice
		? [
				...furnKinds.filter((k) => k === 'server'),
				...furnKinds.filter((k) => k === 'copier'),
				...shuffled<ScrapKind>(['floorpipes', 'pipes', 'panel'])
			]
		: [...shuffled(furnKinds), ...shuffled<ScrapKind>(['floorpipes', 'pipes', 'panel'])];
	// A shop of one glass-walled room may have no wall to hang any on: then a heap on its floor (#3815).
	kinds.push('rubble');
	const out: ScrapPart[] = [];
	for (const kind of kinds) {
		if (out.length >= PER_HOUSE) break;
		const all: Found[] =
			kind === 'pipes' || kind === 'panel'
				? walls.map((p) => ({ ...p, kind }))
				: kind === 'floorpipes'
					? floorPatches
					: kind === 'rubble'
						? floorPatches.map(({ x, z, yaw, floor, k }) => ({
								kind,
								x,
								y: floor + HEAP,
								z,
								yaw,
								floor,
								k
							}))
						: furniture.filter((p) => p.kind === kind);
		for (const p of shuffled(all)) {
			if (out.some((o) => o.floor === p.floor && Math.hypot(o.x - p.x, o.z - p.z) < APART))
				continue;
			const approach = reachedYaw(ways, p);
			yield;
			if (approach === null) continue;
			const { k, ...part } = p;
			void k;
			out.push(p.up ? { ...part, yaw: approach } : part);
			break;
		}
	}
	return out;
}

/** The parts of the town's houses, each house's worked out once: the same whoever asks, and whenever. */
export interface HouseParts {
	/** House `id`'s, if they are worked out already. */
	known(id: number): readonly ScrapPart[] | null;
	/** A tick's work on them. */
	warm(id: number): void;
	/** ...at once. */
	of(id: number): readonly ScrapPart[];
	/** Where what was in building `id` is once it has come down: the edge of the rubble. */
	edge(id: number): ScrapPart;
}

/** How much of a Soldier's tick of thought (./indoors) one of these is: a phone's frame has no room for all of it. */
const SHARE = 0.25;

export function houseParts(
	layout: CityLayout,
	indoors: Indoors,
	/** What stands in the town but for building `id`. */
	solids: (building: number) => readonly Box[]
): HouseParts {
	const done = new Map<number, readonly ScrapPart[]>();
	const begun = new Map<number, Generator<void, ScrapPart[], void>>();
	const edges = new Map<number, ScrapPart>();
	const start = (id: number) =>
		partsIn(indoors.house(id, false), (layout.seed ^ Math.imul(id + 1, 0x3438_9e37)) >>> 0);
	const step = (id: number, work: Generator<void, ScrapPart[], void>) => {
		const next = work.next();
		if (next.done) {
			done.set(id, next.value);
			begun.delete(id);
		}
		return !!next.done;
	};
	return {
		known: (id) => done.get(id) ?? null,
		warm(id) {
			if (done.has(id)) return;
			const work = begun.get(id);
			if (work) step(id, work);
			else if (indoors.ponder(id, false, SHARE)) begun.set(id, start(id));
		},
		of(id) {
			const work = begun.get(id) ?? (done.has(id) ? null : start(id));
			while (work && !step(id, work));
			return done.get(id)!;
		},
		edge(id) {
			let part = edges.get(id);
			if (!part) edges.set(id, (part = edgeOf(layout, id, solids(id))));
			return part;
		}
	};
}

/** The first spot round what is left of building `id` with room to stand before it. */
function edgeOf(layout: CityLayout, id: number, solids: readonly Box[]): ScrapPart {
	const f = fallenBox(layout, id)!;
	const tries = [0.5, 0.3, 0.7, 0.15, 0.85].flatMap((t): [number, number, number][] => [
		[f.x0 + (f.x1 - f.x0) * t, f.z1 + 0.35, 0],
		[f.x1 + 0.35, f.z0 + (f.z1 - f.z0) * t, Math.PI / 2],
		[f.x0 + (f.x1 - f.x0) * t, f.z0 - 0.35, Math.PI],
		[f.x0 - 0.35, f.z0 + (f.z1 - f.z0) * t, -Math.PI / 2]
	]);
	const room = (p: Spot) =>
		solids.every((b) => {
			const e = reachOf(b);
			if (b.center.y + e.y < 0.45 || b.center.y - e.y > 1.9) return true;
			return Math.abs(b.center.x - p.x) > e.x + 0.5 || Math.abs(b.center.z - p.z) > e.z + 0.5;
		});
	const [x, z, yaw] =
		tries.find(([a, b, way]) =>
			[0, 0.95, 1.9].every((by) => room(ahead({ x: a, z: b }, way, by)))
		) ?? tries[0]!;
	const floor = groundTop(layout, x, z);
	return { kind: 'rubble', x, y: floor + HEAP, z, yaw, floor };
}
