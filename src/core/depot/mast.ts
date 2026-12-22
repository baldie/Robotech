/**
 * The comms mast over each U.N. Spacy depot (#1617). David, 2026-12-15: the
 * depots are underground (#1074), so they are hard to find; a tower "like a
 * cell phone tower" over each one, "a blue light on top... All the regular
 * buildings just have red lights" (#337).
 *
 * A slim three-legged lattice mast on the back corner of the depot's roof
 * (the bunker's blockhouse, or a shed's roof with `?depot=shed`), clear of
 * the roof's roundel, the blast door, the stair, the apron's stores (#1213)
 * and the hangar's lift (#1258), which are all on the ground or under it. Its
 * light stands high enough to clear the mid-rise blocks round a depot (16 to
 * 40 m, the seeds' neighbours) so it shows down the street and from the air.
 *
 * Where it stands is worked out here, once, for the fittings that draw it
 * (render/city/depotView), the blue light (render/city/beacons), the
 * shadow hull that casts it (render/city/shadowHull) and the solid the world
 * meets (#1699, `mastSolids`, core/world/city). Engine-free.
 *
 * Taste: colour-lighting, a guess not yet seen by David.
 */
import { box, type Box } from '../collision/proxy';
import type { CityLayout } from '../city/layout';
import type { Depot } from './depots';

/** The mast's sizes, metres. */
export const DEPOT_MAST = {
	/** From the roof to the light: the light at 48 m over the street on a 4 m blockhouse. */
	height: 44,
	/** The lattice's side at its foot and at its head. */
	foot: 1.8,
	head: 0.7,
	/** Its foot's middle, in from the roof's back edge and its side. */
	inset: 1.6,
	/** The pole over the lattice's head that carries the light. */
	pole: 2.2
} as const;

export type MastTuning = typeof DEPOT_MAST;

/** One depot's mast: its foot's middle on the roof, its lattice's head, and its light. */
export interface Mast {
	readonly x: number;
	readonly z: number;
	/** The roof it stands on. */
	readonly y: number;
	/** The lattice's head. */
	readonly head: number;
	/** The blue light, at the pole's tip. */
	readonly light: { readonly x: number; readonly y: number; readonly z: number };
	/** The way out of the depot's front, on plan (unit): the lattice turns a face to the street. */
	readonly out: { readonly x: number; readonly z: number };
	/** The lattice's side at its foot and at its head. */
	readonly foot: number;
	readonly headSide: number;
}

/**
 * A depot's mast, on the roof whose top is `top`: at the roof's back corner,
 * on the side to the right of the front as the street sees it.
 */
export function depotMast(d: Depot, top: number, t: MastTuning = DEPOT_MAST): Mast {
	const r = d.bunker ? d.bunker.house : d.foot;
	const { out } = d;
	// Along the front, left to right seen from the street.
	const s = { x: out.z, z: -out.x };
	const cx = (r.x0 + r.x1) / 2,
		cz = (r.z0 + r.z1) / 2;
	const along = out.x === 0 ? (r.x1 - r.x0) / 2 : (r.z1 - r.z0) / 2;
	const deep = out.x === 0 ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2;
	const u = Math.max(0, along - t.inset),
		v = Math.max(0, deep - t.inset);
	const x = cx + s.x * u - out.x * v,
		z = cz + s.z * u - out.z * v;
	const head = top + t.height - t.pole;
	return {
		x,
		z,
		y: top,
		head,
		light: { x, y: top + t.height, z },
		out,
		foot: t.foot,
		headSide: t.head
	};
}

/**
 * The lattice's three legs at a height: its corners on plan, one face to the
 * street. `k` 0 is the foot, 1 the head.
 */
export function mastRing(m: Mast, k: number): [number, number][] {
	const side = m.foot + (m.headSide - m.foot) * k;
	// An equilateral triangle's corners are side / sqrt(3) from its middle.
	const R = side / Math.sqrt(3);
	// One corner points away from the street, so a face looks down it.
	const a0 = Math.atan2(-m.out.z, -m.out.x);
	return [0, 1, 2].map((i) => {
		const a = a0 + (i * Math.PI * 2) / 3;
		return [m.x + Math.cos(a) * R, m.z + Math.sin(a) * R];
	});
}

/**
 * `?depotmast=off` takes the masts and their lights away (#1617), the kill
 * switch: `sim`, their solids go with them (#1699), so nothing stands unseen.
 */
export function pickDepotMast(search: string): boolean {
	const word = new URLSearchParams(search).get('depotmast')?.trim().toLowerCase();
	return !(word === 'off' || word === '0' || word === 'false');
}

/** The mast's solid (#1699): this many boxes up the lattice, then one round the pole. */
export const MAST_TIERS = 4;
/** The pole's half width in the solid: render's pole (0.12) and a little for the light on it. */
const POLE_HALF = 0.15;

/**
 * The mast as the world meets it (#1699): the craft flown into it, a round
 * fired at it, the pilot on its roof. The lattice as `MAST_TIERS` stacked
 * boxes, each round its triangle at its foot (one face to the street, the
 * corner behind), so it is never thinner than drawn; then the pole to the
 * light. Thin on purpose: a 44 m steel tower, not a wall.
 */
export function mastSolids(m: Mast, tiers = MAST_TIERS): Box[] {
	const out: Box[] = [];
	// Along the street-out axis the triangle runs from its back corner (R behind the middle) to its face (R/2 ahead).
	const alongX = m.out.x !== 0;
	for (let k = 0; k < tiers; k++) {
		const side = m.foot + (m.headSide - m.foot) * (k / tiers);
		const R = side / Math.sqrt(3);
		const shift = -R / 4;
		const deep = (3 * R) / 4,
			wide = side / 2;
		const y0 = m.y + ((m.head - m.y) * k) / tiers,
			y1 = m.y + ((m.head - m.y) * (k + 1)) / tiers;
		const cx = m.x + (alongX ? m.out.x * shift : 0),
			cz = m.z + (alongX ? 0 : m.out.z * shift);
		out.push(
			box(
				{ x: cx, y: (y0 + y1) / 2, z: cz },
				{ x: alongX ? deep : wide, y: (y1 - y0) / 2, z: alongX ? wide : deep }
			)
		);
	}
	out.push(
		box(
			{ x: m.x, y: (m.head + m.light.y) / 2, z: m.z },
			{ x: POLE_HALF, y: (m.light.y - m.head) / 2, z: POLE_HALF }
		)
	);
	return out;
}

/**
 * Depot `d`'s mast solids on its own roof (#1699): one source for the world's
 * boxes (core/world/city) and the attachment record (core/city/attachments).
 */
export function depotMastSolids(layout: CityLayout, d: Depot): Box[] {
	const top = Math.max(...layout.buildings[d.building]!.parts.map((p) => p.y1));
	return mastSolids(depotMast(d, top));
}

/**
 * `?shotmastmarks` (#1762, capture only; `view`): rounds laid up every
 * depot's mast as soon as the holes are up, to see them go with the depot
 * (#1748). Never a feature: only `npm run shot` asks for it.
 */
export function pickShotMastMarks(search: string): boolean {
	return new URLSearchParams(search).has('shotmastmarks');
}

/** `per` rounds fired from the street at depot `d`'s mast, foot to head, for `?shotmastmarks`. */
export function mastRounds(
	layout: CityLayout,
	d: Depot,
	per = 24
): {
	from: { x: number; y: number; z: number };
	to: { x: number; y: number; z: number };
	travelMs: number;
}[] {
	const top = Math.max(...layout.buildings[d.building]!.parts.map((p) => p.y1));
	const m = depotMast(d, top);
	const side = { x: m.out.z, z: -m.out.x };
	return Array.from({ length: per }, (_, k) => {
		const y = m.y + 2 + ((m.head - m.y - 4) * k) / Math.max(1, per - 1);
		const s = ((k % 3) - 1) * 0.5;
		const x = m.x + side.x * s,
			z = m.z + side.z * s;
		return { from: { x: x + m.out.x * 30, y, z: z + m.out.z * 30 }, to: { x, y, z }, travelMs: 0 };
	});
}
