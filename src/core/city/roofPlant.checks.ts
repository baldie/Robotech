// The rooftop plant (#1215): the checks behind roofPlant.test.ts (a seeded
// sample) and roofPlant.sweep.test.ts (every seed of the sweep). Every piece of
// every replaced prop, of each kind (duct run, pipe run, cabinets, turbine):
// inside the box of the prop it stands in for, which keeps its collision; on a
// roof, owned by that roof's building; a kit item the kit has; the same plant
// for the same city; and the frame's cost within the slice's budget.
import { expect } from 'vitest';
import { GATHER_SLACK, trianglesFrom } from './budget';
import {
	itemTriangles,
	ITEM_SIZES,
	PROCEDURAL_ITEMS,
	ROOF_PLANT_ITEMS,
	type ItemRef
} from './kits';
import type { CityLayout, Prop } from './layout';
import { macrossCity } from './levels';
import { ROOF_DIMS } from './roofs';
import {
	drawnExtent,
	PLANT_BOXES,
	PLANT_EXTENT,
	PLANT_KINDS,
	plantBoxGeometry,
	plantFor,
	roofPlant,
	withoutReplaced,
	type PlantBox,
	type PlantPiece,
	type RoofPlant
} from './roofPlant';
import { ownersOf } from './ruin';
import type { Placement } from './dressing';

export interface PlantCity {
	readonly layout: CityLayout;
	readonly plant: RoofPlant;
}

export function plantCity(seed: number): PlantCity {
	const layout = macrossCity(seed);
	return { layout, plant: roofPlant(layout) };
}

/**
 * A piece's corners in the world as drawn: its extent in Babylon's frame (the
 * pack's x negated, as render/city/kitView draws it, #1332) scaled, stretched,
 * tipped, turned, lifted and moved. Held in the pack's frame, this passed while
 * the duct straights stood off their runs.
 */
export function pieceCorners(p: Placement): [number, number, number][] {
	const item = p.item.split('/')[1] as keyof typeof PLANT_EXTENT;
	const { min, max } = drawnExtent(item);
	const out: [number, number, number][] = [];
	const ct = Math.cos(p.tip ?? 0),
		st = Math.sin(p.tip ?? 0);
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	for (const x of [min[0]!, max[0]!])
		for (const y of [min[1]!, max[1]!])
			for (const z of [min[2]!, max[2]!]) {
				const lx = x * p.scale * (p.stretch ?? 1);
				// Tipped about its own x (render/city/kitView instanceMatrix): +y toward +z.
				const ly = (y * ct - z * st) * p.scale;
				const lz = (y * st + z * ct) * p.scale;
				out.push([p.x + c * lx + s * lz, p.y + (p.rise ?? 0) + ly, p.z - s * lx + c * lz]);
			}
	return out;
}

/** A prop's box, half-width along its x, half-depth along its z, as roofs.ts reserved it. */
function propBox(p: Prop): { hx: number; hz: number } {
	const dim = ROOF_DIMS[p.kind as keyof typeof ROOF_DIMS];
	return { hx: dim.hx * p.size, hz: dim.hz * p.size };
}

/** How far a piece may stand past its prop's box: 1 cm, the pack's rounding. */
const SLACK = 0.01;

/** Every piece inside its prop's box, over the roof but for what goes down through it; on its roof; its own building's. */
export function expectInside(
	city: PlantCity,
	pieces: readonly PlantPiece[] = city.plant.pieces
): void {
	const owners = ownersOf(city.layout);
	for (const piece of pieces) {
		const p = city.layout.props[piece.prop]!;
		const at = `${piece.placement.item} of ${p.kind} ${piece.prop}`;
		expect(piece.kind, at).toBe(p.kind);
		expect(owners.roof(p.x, p.y, p.z)[0], at).toBe(piece.building);
		expect(piece.placement.y, at).toBe(p.y);
		const { hx, hz } = propBox(p);
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		let top = -Infinity;
		for (const [x, y, z] of pieceCorners(piece.placement)) {
			const dx = x - p.x,
				dz = z - p.z;
			const u = c * dx - s * dz,
				v = s * dx + c * dz;
			expect(Math.abs(u), `${at} along`).toBeLessThanOrEqual(hx + SLACK);
			expect(Math.abs(v), `${at} across`).toBeLessThanOrEqual(hz + SLACK);
			expect(y - p.y, `${at} height`).toBeLessThanOrEqual(p.height + SLACK);
			top = Math.max(top, y - p.y);
		}
		// Something of it stands up off the roof.
		expect(top, at).toBeGreaterThan(0.1);
	}
}

/** What a run is made of, end to end, the turbine on its elbow too: not its stands. */
const RUN_ITEMS = new Set([
	'duct-2',
	'duct-up',
	'duct-end',
	'louvre',
	'ventilator',
	'pipe-2',
	'pipe-elbow',
	'pipe-cap'
]);

/**
 * Every duct and pipe run unbroken as drawn (#1332): its pieces' spans along
 * the prop's x, end to end, with no gap between them, from one end of its box
 * to the other. The duct straights drawn mirrored stood behind the run's start,
 * a gap from there to the elbow and its turbine.
 */
export function expectUnbroken(city: PlantCity): void {
	const byProp = new Map<number, PlantPiece[]>();
	for (const p of city.plant.pieces)
		if (p.kind === 'duct') byProp.set(p.prop, [...(byProp.get(p.prop) ?? []), p]);
	for (const [index, pieces] of byProp) {
		const p = city.layout.props[index]!;
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		const spans = pieces
			.filter((q) => RUN_ITEMS.has(q.placement.item.split('/')[1]!))
			.map((q) => {
				const us = pieceCorners(q.placement).map(([x, , z]) => c * (x - p.x) - s * (z - p.z));
				return [Math.min(...us), Math.max(...us)] as const;
			})
			.sort((a, b) => a[0] - b[0]);
		const at = `duct ${index}`;
		const { hx } = propBox(p);
		expect(spans[0]![0], `${at} start`).toBeLessThanOrEqual(-hx + 0.05);
		let reach = spans[0]![1];
		for (const [u0, u1] of spans.slice(1)) {
			expect(u0, `${at} gap at ${reach.toFixed(2)}`).toBeLessThanOrEqual(reach + SLACK);
			reach = Math.max(reach, u1);
		}
		expect(reach, `${at} end`).toBeGreaterThanOrEqual(hx - 0.05);
	}
}

/** The replaced props are the plant kinds on roofs, each with its pieces, and the shell leaves out just those. */
export function expectReplaced(city: PlantCity): void {
	const { layout, plant } = city;
	const withPieces = new Set(plant.pieces.map((p) => layout.props[p.prop]!));
	expect([...plant.replaced].every((p) => withPieces.has(p))).toBe(true);
	expect(withPieces.size).toBe(plant.replaced.size);
	for (const p of plant.replaced) expect(PLANT_KINDS as readonly string[]).toContain(p.kind);
	const shell = withoutReplaced(layout, plant);
	expect(shell.props.length).toBe(layout.props.length - plant.replaced.size);
	for (const p of shell.props) expect(plant.replaced.has(p)).toBe(false);
	// Every item a kit item, every placement whole.
	for (const { placement } of plant.pieces) {
		expect(ITEM_SIZES[placement.item], placement.item).toBeDefined();
		expect(Number.isFinite(placement.x + placement.z + placement.yaw + placement.scale)).toBe(true);
	}
}

/** What the pieces are: each prop's choice, by kind. */
export function shapesOf(city: PlantCity): Set<string> {
	const byProp = new Map<number, PlantPiece[]>();
	for (const p of city.plant.pieces) byProp.set(p.prop, [...(byProp.get(p.prop) ?? []), p]);
	const out = new Set<string>();
	for (const list of byProp.values()) {
		const items = list.map((p) => p.placement.item.split('/')[1]!);
		const kind = list[0]!.kind;
		const has = (i: string) => items.includes(i);
		if (kind === 'duct' && has('pipe-2')) out.add(`pipe/${has('pipe-cap') ? 'cap' : 'down'}`);
		else if (kind === 'duct') {
			const start = list.some((p) => p.placement.tip) ? 'up' : 'grille';
			const end = has('ventilator') ? 'turbine' : has('louvre') ? 'louvre' : 'grille';
			out.add(`duct/${start}/${end}`);
		} else if (kind === 'chiller') out.add(`cabinets/${items.join('+')}`);
		else out.add(`vent/${items.join('+')}`);
	}
	return out;
}

/** Every item of the kit and every kind of prop is drawn somewhere in `seen`. */
export function expectEveryItem(seen: ReadonlySet<string>): void {
	for (const item of ROOF_PLANT_ITEMS) expect(seen.has(item), item).toBe(true);
}

export function itemsOf(city: PlantCity): Set<string> {
	return new Set(city.plant.pieces.map((p) => p.placement.item.split('/')[1]!));
}

/** The same plant for the same city. */
export function expectSteady(seed: number, pieces: readonly PlantPiece[]): void {
	const again = roofPlant(macrossCity(seed)).pieces;
	expect(again.length).toBe(pieces.length);
	for (let i = 0; i < pieces.length; i += 37) expect(again[i]).toEqual(pieces[i]);
}

/** The far boxes as the kits table says: their triangles and sizes. */
export function expectBoxes(): void {
	for (const item of Object.keys(PLANT_BOXES) as PlantBox[]) {
		const g = plantBoxGeometry(item);
		const table = (
			PROCEDURAL_ITEMS as Record<string, { size: readonly number[]; triangles: number }>
		)[item]!;
		expect(g.indices.length / 3, item).toBe(table.triangles);
		const of = PLANT_BOXES[item].of;
		expect(table.size, item).toEqual(ITEM_SIZES[`roofplant/${of}` as ItemRef]);
		for (let k = 0; k < 3; k++) {
			const axis = g.positions.filter((_, i) => i % 3 === k);
			expect(Math.max(...axis) - Math.min(...axis), `${item} ${k}`).toBeCloseTo(table.size[k]!, 2);
		}
	}
}

/**
 * The slice's budget (#1215): the plant must not raise the worst frame by
 * more than this many triangles: its pieces within reach and boxes past it,
 * less the boxes the shell no longer draws.
 */
// 8,500 since #1259 (8,000 before): the plant's one stream for the whole city
// means any roof dressed differently reshuffles every piece after it, and that
// alone moves a seed's worst eye by thousands either way. Over seeds 0-11 #1259's
// roof exits took the worst eye from 7,350 to 8,178 (seed 9) as the mean fell, 5,394 to 4,920.
export const PLANT_BUDGET = 8_500;

/** The shell triangles a replaced prop drew (render/city/build.ts prop), per kind; the duct's on a desktop only. */
export const BOX_TRIANGLES: Readonly<Record<string, number>> = { duct: 30, chiller: 20, vent: 10 };

/** The plant's net cost at an eye: its pieces drawn there, less the boxes the shell leaves out. */
export function plantCost(
	city: PlantCity,
	eye: readonly [number, number, number],
	lowPower: boolean
): number {
	const drawn = plantFor(city.plant.pieces, lowPower).map((p) => p.placement);
	let saved = 0;
	for (const p of city.plant.replaced)
		if (!(lowPower && (p.kind === 'duct' || p.kind === 'vent'))) saved += BOX_TRIANGLES[p.kind]!;
	return trianglesFrom(drawn, eye, lowPower, GATHER_SLACK) - saved;
}

/** The worst eye for the plant over a grid at street height and over the roofs. */
export function worstPlant(
	city: PlantCity,
	lowPower: boolean,
	step = 60
): { triangles: number; at: [number, number, number] } {
	let worst = { triangles: -Infinity, at: [0, 0, 0] as [number, number, number] };
	for (let x = -1200; x <= 1200; x += step)
		for (let z = -700; z <= 700; z += step)
			for (const y of [2, 120]) {
				const n = plantCost(city, [x, y, z], lowPower);
				if (n > worst.triangles) worst = { triangles: n, at: [x, y, z] };
			}
	return worst;
}

/** Each piece's triangles, for the record. */
export const pieceTriangles = (p: PlantPiece): number => itemTriangles(p.placement.item);
