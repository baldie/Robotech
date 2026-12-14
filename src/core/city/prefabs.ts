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
 *  - It carries a part list: boxes approximating it, in that frame. On the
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
 * Standard; `?prefabs=old` (Options > Experimental) the generated buildings
 * everywhere, as before. `sim`: the parts are solid. Engine-free and seeded.
 */
import { seeded } from '../breach/random';
import { frontOf, withoutDressingOf, type Side } from '../depot/depots';
import { PREFAB_IDS, type PrefabId } from './kits';
import type { Building, CityLayout, Part, Rect } from './layout';
import { spread } from './placement';

/** A box of a prefab's part list, in its own frame (metres, front +z, ground y = 0). */
export interface PrefabBox extends Rect {
	readonly y0: number;
	readonly y1: number;
	/**
	 * Solid, but no part of the shell's stand-in (render/city/build): a porch
	 * or canopy the model draws open, where a box set in from it would show.
	 */
	readonly solidOnly?: true;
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
}

/**
 * The prefabs, by kit item. Measured from the baked model (`prefabs/<id>` in
 * public/assets/kits/kits.json; prefabs.test holds the two together).
 *
 * The bank (Low Poly Tactical City `bank`): two 4 m storeys, ours, so kept
 * whole at the pack's size; stone cladding round a 20.5 x 14.5 m block to its
 * cornice at 9.05 m, and a portico of two columns under a canopy, 1.4 m out
 * over its steps. Its roof mast is no part: a pilot passes it.
 */
export const PREFABS: Readonly<Record<PrefabId, Prefab>> = {
	bank: {
		foot: { x0: -10.25, x1: 10.25, z0: -7.25, z1: 8.66 },
		parts: [
			{ x0: -3, x1: 3, z0: 7.25, z1: 8.66, y0: 0, y1: 4.3, solidOnly: true },
			{ x0: -10.25, x1: 10.25, z0: -7.25, z1: 7.25, y0: 0, y1: 9.05 }
		],
		color: 2,
		// Its walls' faces at 10 and 7 m, 0.3 m thick: the stand-in at 9.75 and 6.75.
		inset: 0.5,
		slack: { along: 12, deep: 16 }
	}
};

export const PREFAB = {
	/** At most this many prefabs in a city... */
	max: 3,
	/** ...no two closer than this, wall to wall (m): a landmark, never a row of them. */
	spacing: 400,
	/** Lot to keep clear round the model (m), so it never touches a neighbour's wall. */
	margin: 0.5
} as const;

/** The pre-built buildings (#1295): standard; `old` the generated ones everywhere (`?prefabs=old`, Options > Experimental). */
export function pickPrefabs(search: string): 'prefab' | 'old' {
	const raw = new URLSearchParams(search).get('prefabs')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'prefab';
}

/** The model's yaw (Placement's: 0 = +z) that turns its front to `side`. */
const YAW: Record<Side, number> = { z1: 0, x1: Math.PI / 2, z0: Math.PI, x0: -Math.PI / 2 };

/** Its front's outward unit on plan. */
const OUT: Record<Side, readonly [number, number]> = {
	x0: [-1, 0],
	x1: [1, 0],
	z0: [0, -1],
	z1: [0, 1]
};

/** Rounded to the millimetre, so a quarter turn's cosines leave no 1e-16 on a wall. */
const mm = (v: number) => Math.round(v * 1000) / 1000;

/**
 * A rect of a prefab's frame on the lot: turned by `yaw` (a quarter turn's
 * multiple) about its origin, then moved to (x, z). Placement's turn: its +z
 * goes to (sin, cos), its +x to (cos, -sin).
 */
export function placeRect(r: Rect, x: number, z: number, yaw: number): Rect {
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

const alongOf = (side: Side, r: Rect) => (side[0] === 'x' ? r.z1 - r.z0 : r.x1 - r.x0);
const deepOf = (side: Side, r: Rect) => (side[0] === 'x' ? r.x1 - r.x0 : r.z1 - r.z0);

/** The prefab that fits building `b`'s lot, facing `side`, or null. */
function fitting(b: Building, side: Side, t = PREFAB): PrefabId | null {
	for (const id of PREFAB_IDS) {
		const p = PREFABS[id];
		const along = p.foot.x1 - p.foot.x0 + 2 * t.margin;
		const deep = p.foot.z1 - p.foot.z0 + t.margin;
		const la = alongOf(side, b.lot),
			ld = deepOf(side, b.lot);
		if (la >= along && ld >= deep && la <= along + p.slack.along && ld <= deep + p.slack.deep)
			return id;
	}
	return null;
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
		if (!front || !fitting(b, front.side, t)) return;
		out.push(id);
	});
	return out;
}

/** The city's prefab picks for its seed: a stream of their own, spread over the city. */
export function pickPrefabLots(layout: CityLayout, t = PREFAB): number[] {
	const rnd = seeded(((layout.seed * 41 + 1295) ^ 0x2f6b9c3d) >>> 0);
	const lot = (id: number) => layout.buildings[id]!.lot;
	return spread(prefabCandidates(layout, t), lot, rnd, { spacing: t.spacing, max: t.max, even: 6 });
}

/** Building `b` as prefab `id` on its lot, its front on `side`: flush with the lot's front, centred along it. */
export function prefabBuilding(b: Building, id: PrefabId, side: Side): Building {
	const p = PREFABS[id];
	const yaw = YAW[side];
	const [ox, oz] = OUT[side];
	const l = b.lot;
	// The lot's front edge's middle, then back by the model's front (its foot's z1).
	const fx = ox > 0 ? l.x1 : ox < 0 ? l.x0 : (l.x0 + l.x1) / 2;
	const fz = oz > 0 ? l.z1 : oz < 0 ? l.z0 : (l.z0 + l.z1) / 2;
	const back = p.foot.z1 + PREFAB.margin;
	// Its foot's middle along the front is at its own x = (x0 + x1) / 2: centred on the lot.
	const mid = (p.foot.x0 + p.foot.x1) / 2;
	const [ax, az] = [Math.round(Math.cos(yaw)), -Math.round(Math.sin(yaw))];
	const x = mm(fx - ox * back - ax * mid);
	const z = mm(fz - oz * back - az * mid);
	const y = 0;
	const parts: Part[] = p.parts.map((q) => ({
		...placeRect(q, x, z, yaw),
		shape: 'box',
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
		prefab: { id, x, y, z, yaw }
	};
}

/**
 * The city with `ids` (default `pickPrefabLots`) made prefabs, each on its own
 * lot; what stood on the old building's roof or hung off its walls goes with
 * it. Everything else is the city as it was.
 */
export function withPrefabs(layout: CityLayout, picked?: readonly number[]): CityLayout {
	const ids = picked ?? pickPrefabLots(layout);
	if (!ids.length) return layout;
	const made = new Map<number, Building>();
	for (const id of ids) {
		const b = layout.buildings[id]!;
		const front = frontOf(layout, b);
		const prefab = front && fitting(b, front.side);
		if (!front || !prefab) continue;
		made.set(id, prefabBuilding(b, prefab, front.side));
	}
	if (!made.size) return layout;
	return {
		...withoutDressingOf(layout, [...made.keys()]),
		buildings: layout.buildings.map((b, id) => made.get(id) ?? b)
	};
}
