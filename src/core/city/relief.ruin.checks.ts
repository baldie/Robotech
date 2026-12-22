// The facade relief reacting to damage (#1291): the checks behind
// reliefRuin.test.ts (a seeded sample) and relief.ruin.sweep.test.ts (every
// seed of the sweep). Every piece of the low rise's relief and the towers' is
// owned by exactly the building whose wall it stands on, including pieces near
// a shared wall (one that outlived its building would be the visible bug); and
// for every archetype and every ruin stage, each piece's pose: clean and
// unmoved standing, charred and (a third of balconies and shopfronts) hanging
// off its wall, never into it, once wounded, rattling a few centimetres while
// it rumbles, sinking with the shell's own offset, and drawn nowhere once the
// building is rubble; the few on the heap inside its foot, within the
// triangles the rubble kept aside.
import { expect } from 'vitest';
import { itemSize, itemTriangles } from './kits';
import type { CityLayout } from './layout';
import { macrossCity } from './levels';
import { cityRelief, meets, pieceExtent, type ReliefPiece } from './relief';
import {
	DEBRIS_RESERVE,
	hangOf,
	reliefPose,
	RELIEF_RUIN,
	rubbleDebris,
	tornPiece,
	type ReliefRuinState
} from './reliefRuin';
import { footprintOf, heightOf, rubbleShape, RUIN, sinkPose, type RuinStage } from './ruin';
import { facetsOf } from './stairFrame';
import { cityTowers } from './towerRelief';

export interface RuinReliefCity {
	readonly layout: CityLayout;
	readonly pieces: readonly ReliefPiece[];
}

/** A city's whole relief: the low rise's and the towers'. */
export function ruinReliefCity(seed: number): RuinReliefCity {
	const layout = macrossCity(seed);
	return { layout, pieces: [...cityRelief(layout), ...cityTowers(layout)] };
}

/** Each building's pieces. */
export function byBuilding(pieces: readonly ReliefPiece[]): Map<number, ReliefPiece[]> {
	const out = new Map<number, ReliefPiece[]>();
	for (const p of pieces) {
		const list = out.get(p.building);
		if (list) list.push(p);
		else out.set(p.building, [p]);
	}
	return out;
}

/**
 * Every piece owned by exactly its building: its wall one of its own part's
 * facets, its box in no other building, and its foot on its own building's
 * plan, not inside another's (a shared wall belongs to the side it faces out of).
 */
export function expectOwnership(city: RuinReliefCity): void {
	const { layout, pieces } = city;
	const facets = new Map<string, ReturnType<typeof facetsOf>>();
	const facetOf = (b: number, part: number) => {
		const k = `${b}/${part}`;
		let f = facets.get(k);
		if (!f) facets.set(k, (f = facetsOf(layout.buildings[b]!.parts[part]!, () => false)));
		return f;
	};
	const feet = layout.buildings.map(footprintOf);
	const CELL = 48;
	const grid = new Map<string, number[]>();
	feet.forEach((f, id) => {
		for (let cx = Math.floor(f.x0 / CELL); cx <= Math.floor(f.x1 / CELL); cx++)
			for (let cz = Math.floor(f.z0 / CELL); cz <= Math.floor(f.z1 / CELL); cz++) {
				const k = `${cx},${cz}`;
				const list = grid.get(k);
				if (list) list.push(id);
				else grid.set(k, [id]);
			}
	});
	for (const p of pieces) {
		const at = `${p.placement.item} (${p.kind}) of building ${p.building} part ${p.part} wall ${p.face}`;
		const f = facetOf(p.building, p.part)[p.face];
		expect(f, at).toBeDefined();
		// Its wall is its own part's facet: the same start and the same out.
		expect(p.wall[0], at).toBeCloseTo(f!.a[0], 6);
		expect(p.wall[1], at).toBeCloseTo(f!.a[1], 6);
		expect(p.out[0], at).toBeCloseTo(f!.out[0], 6);
		expect(p.out[1], at).toBeCloseTo(f!.out[1], 6);
		const length = Math.hypot(f!.b[0] - f!.a[0], f!.b[1] - f!.a[1]);
		const dir: [number, number] = [(f!.b[0] - f!.a[0]) / length, (f!.b[1] - f!.a[1]) / length];
		const box = pieceExtent(f!, dir, p.along, p.up, p.depth);
		// Its foot on the wall, mid-run: on its own plan, inside no other building's.
		const mid = (p.along[0] + p.along[1]) / 2;
		const fx = f!.a[0] + dir[0] * mid,
			fz = f!.a[1] + dir[1] * mid;
		const own = feet[p.building]!;
		expect(fx >= own.x0 - 0.05 && fx <= own.x1 + 0.05, at).toBe(true);
		expect(fz >= own.z0 - 0.05 && fz <= own.z1 + 0.05, at).toBe(true);
		// Just out of the wall it faces: no other building there, so none could own it.
		const ox = fx + p.out[0] * 0.05,
			oz = fz + p.out[1] * 0.05;
		for (const id of grid.get(`${Math.floor(ox / CELL)},${Math.floor(oz / CELL)}`) ?? []) {
			if (id === p.building) continue;
			for (const q of layout.buildings[id]!.parts) {
				const inside =
					ox > q.x0 + 1e-3 &&
					ox < q.x1 - 1e-3 &&
					oz > q.z0 + 1e-3 &&
					oz < q.z1 - 1e-3 &&
					mid >= 0 &&
					p.up[0] < q.y1 &&
					p.up[1] > q.y0;
				expect(inside, `${at}: stands in building ${id}`).toBe(false);
				const e = { x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, z0: q.z0, z1: q.z1 };
				expect(meets(box, e, -0.01), `${at}: its box in building ${id}`).toBe(false);
			}
		}
	}
}

const STAGES: readonly RuinStage[] = ['standing', 'wounded', 'rumbling', 'fallen'];

/** A building's state at a stage, `t` seconds in: `settled`, a fallen one's sink is over. */
export function stateAt(
	layout: CityLayout,
	id: number,
	stage: RuinStage,
	t: number,
	settled = false
): ReliefRuinState {
	return {
		stage,
		rumbleT: stage === 'rumbling' ? t : null,
		sinkT: stage === 'fallen' && !settled ? t : null,
		tall: heightOf(layout.buildings[id]!),
		seed: rubbleShape(layout, id).seed
	};
}

/** How far each of a placed box's corners stands out of its wall (m), the item centred in depth or on its back. */
function cornersOut(piece: ReliefPiece, p = piece.placement): number[] {
	const [, h, d] = itemSize(p.item);
	const s = p.scale;
	const tall = p.tall ?? 1;
	const centred = piece.kind === 'balcony' || piece.kind === 'shop';
	const z0 = centred ? (-d * s) / 2 : 0,
		z1 = centred ? (d * s) / 2 : d * s;
	const tip = p.tip ?? 0;
	const base = (p.x - piece.wall[0]) * piece.out[0] + (p.z - piece.wall[1]) * piece.out[1];
	const out: number[] = [];
	for (const y of [0, h * s * tall])
		for (const z of [z0, z1]) out.push(base + y * Math.sin(tip) + z * Math.cos(tip));
	return out;
}

/**
 * Every archetype's buildings, a few of each (`per`), through every stage:
 * each piece posed as the stage says, and none drawn once it is rubble.
 */
export function expectPoses(city: RuinReliefCity, per = 3): void {
	const { layout, pieces } = city;
	const own = byBuilding(pieces);
	const seen = new Map<string, number>();
	let hung = 0,
		hangable = 0;
	for (const [id, list] of own) {
		const arch = layout.buildings[id]!.archetype;
		const n = seen.get(arch) ?? 0;
		if (n >= per) continue;
		seen.set(arch, n + 1);
		for (const stage of STAGES)
			for (const t of [0, 0.37, 1.9])
				for (const p of list) {
					const at = `${p.kind} of ${arch} building ${id}, ${stage} at ${t} s`;
					const state = stage === 'standing' ? null : stateAt(layout, id, stage, t);
					const pose = reliefPose(layout.seed, p, state);
					if (stage === 'standing') {
						expect(pose.placement, at).toBe(p.placement);
						expect(pose.char, at).toBe(0);
						continue;
					}
					expect(pose.placement, at).not.toBeNull();
					expect(pose.char, at).toBeGreaterThan(0);
					const q = pose.placement!;
					const angle = hangOf(layout.seed, p);
					if (stage === 'wounded') {
						// Hanging off its wall, never into it; else exactly where it stood.
						expect(q.tip ?? 0, at).toBeCloseTo((p.placement.tip ?? 0) + angle, 9);
						for (const o of cornersOut(p, q)) expect(o, at).toBeGreaterThanOrEqual(-1e-6);
						if (!angle) {
							expect(q.x, at).toBeCloseTo(p.placement.x, 9);
							expect(q.y, at).toBeCloseTo(p.placement.y, 9);
							expect(q.z, at).toBeCloseTo(p.placement.z, 9);
						}
					}
					const rest = reliefPose(layout.seed, p, stateAt(layout, id, 'wounded', 0)).placement!;
					if (stage === 'rumbling') {
						// A rattle on plan, a few centimetres.
						expect(Math.hypot(q.x - rest.x, q.z - rest.z), at).toBeLessThanOrEqual(
							RELIEF_RUIN.rattle.amp * Math.SQRT2 + 1e-9
						);
						expect(q.y, at).toBeCloseTo(rest.y, 9);
					}
					if (stage === 'fallen') {
						// With the shell: its very offset.
						const s = sinkPose(t, heightOf(layout.buildings[id]!), rubbleShape(layout, id).seed);
						expect(q.x - rest.x, at).toBeCloseTo(s.dx, 9);
						expect(q.y - rest.y, at).toBeCloseTo(-s.drop, 9);
						expect(q.z - rest.z, at).toBeCloseTo(s.dz, 9);
					}
				}
		// Rubble: none of its pieces drawn, nor a torn shopfront's rags.
		for (const p of list) {
			const settled = stateAt(layout, id, 'fallen', RUIN.sinkS, true);
			expect(reliefPose(layout.seed, p, settled).placement, `${p.kind} of ${id}`).toBeNull();
			if (p.kind === 'shop')
				expect(reliefPose(layout.seed, tornPiece(p), settled).placement).toBeNull();
			if (RELIEF_RUIN.hang[p.kind]) {
				hangable++;
				if (hangOf(layout.seed, p)) hung++;
			}
		}
		expectDebris(layout, id, list);
	}
	// Every archetype that wears relief was posed.
	const archetypes = new Set([...own.keys()].map((id) => layout.buildings[id]!.archetype));
	for (const a of archetypes) expect(seen.has(a), a).toBe(true);
	// About a third hang.
	if (hangable >= 30) {
		expect(hung / hangable).toBeGreaterThan(RELIEF_RUIN.hangShare * 0.5);
		expect(hung / hangable).toBeLessThan(RELIEF_RUIN.hangShare * 1.5);
	}
}

/**
 * A fallen building's debris: at most four of its own small pieces, inside its
 * foot (and the rubble's spill), on the pile, and within DEBRIS_RESERVE; no
 * more triangles than its relief drew standing. The same every time.
 */
export function expectDebris(layout: CityLayout, id: number, own: readonly ReliefPiece[]): void {
	const shape = rubbleShape(layout, id);
	const debris = rubbleDebris(layout, id, own, shape);
	expect(debris).toEqual(rubbleDebris(layout, id, [...own].reverse(), shape));
	expect(debris.length).toBeLessThanOrEqual(RELIEF_RUIN.debris.most);
	const items = new Set(
		own.filter((p) => RELIEF_RUIN.debris.kinds.includes(p.kind)).map((p) => p.placement.item)
	);
	let tris = 0;
	for (const d of debris) {
		const at = `debris ${d.item} of building ${id}`;
		expect(items.has(d.item), at).toBe(true);
		expect(d.x, at).toBeGreaterThanOrEqual(shape.foot.x0);
		expect(d.x, at).toBeLessThanOrEqual(shape.foot.x1);
		expect(d.z, at).toBeGreaterThanOrEqual(shape.foot.z0);
		expect(d.z, at).toBeLessThanOrEqual(shape.foot.z1);
		expect(d.y, at).toBeGreaterThanOrEqual(shape.ground);
		expect(d.y, at).toBeLessThanOrEqual(shape.ground + shape.height);
		const [w] = itemSize(d.item);
		expect(w * d.scale * (d.stretch ?? 1), at).toBeLessThanOrEqual(
			RELIEF_RUIN.debris.longest + 1e-6
		);
		tris += itemTriangles(d.item);
	}
	expect(tris).toBeLessThanOrEqual(DEBRIS_RESERVE);
	const before = own.reduce((n, p) => n + itemTriangles(p.placement.item), 0);
	expect(tris).toBeLessThanOrEqual(before);
}
