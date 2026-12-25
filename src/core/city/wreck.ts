/**
 * A badly hurt building's offices (#531, with Building destruction, standard
 * since #619). Scout's proposal on #454, which David said "feels
 * right": inside a wounded building the furniture is knocked over and
 * scorched, papers are everywhere, and the desks are shoved askew.
 *
 * Nothing is simulated: a floor's wreck is its standing furniture
 * (core/city/office furnishOfficeFloor) put through a few seeded rules, the
 * same for the same building and floor every visit:
 *
 * - chairs, bins, cartons, plants, low cabinets and the like (on the floor,
 *   no taller than `tipTallest`) are knocked over onto their fronts;
 * - desks and tables are twisted where they stand;
 * - what stood on a desk is knocked off onto the floor round it, some of it
 *   on its side; cups, mugs and the like are smashed (gone);
 * - paper is strewn round the desks, paid for by what was smashed, so a floor
 *   never costs more triangles than it did standing (office FLOOR_TRIANGLES);
 * - most of it is scorched (the prop shader's char, render/city/propShader).
 *
 * The walls' cladding and what hangs on them stay as they were. The office
 * pack (#317) has no wrecked desks to swap in (CutList). Engine-free.
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { LIFT, SLAB, STOREY, wellFootprints, type Floor, type Interior } from './interior';
import type { CityLayout } from './layout';
import type { Vec3 } from '../math';
import { isShell, itemSize, type ItemRef } from './kits';
import { drawnTriangles, floorArea, furnishOfficeFloor } from './office';

/*
 * Taste call (pacing for how much, materials for the scorch: the scorch is
 * on the #531 card). Guesses, not yet seen by David.
 */
export const WRECK = {
	/** Share of the pieces that can fall that do. */
	tip: 0.55,
	/** The tallest piece that falls (m): a bookcase or a copier stays up. */
	tipTallest: 1.8,
	/** A desk or table twists by up to this (radians). */
	twist: 0.22,
	/** Share of the things on a desk knocked off it; of those, the share that lands on its side. */
	knock: 0.6,
	knockOnSide: 0.5,
	/** How far from where it stood a knocked thing lands (m). */
	fling: [0.25, 1.1] as const,
	/** Share of cups, mugs and the like smashed: their triangles pay for the paper. */
	smash: 0.7,
	/** Sheets of paper round a desk at most, and the share of them crumpled. */
	papers: 4,
	crumpled: 0.15,
	/** Share of the pieces scorched, and how dark (0 clean to 1 black). */
	scorched: 0.65,
	char: [0.25, 0.7] as const
} as const;

const O = (id: string) => `office/${id}` as ItemRef;
/** Knocked over onto its front. */
const FALLS = new Set(
	[
		'chair',
		'chair-blue',
		'chair-red',
		'chair-plain',
		'chair-stack',
		'cabinet-low',
		'cabinet-mid',
		'plant',
		'cooler',
		'bin',
		'carton',
		'carton-small',
		'armchair',
		'armchair-wide',
		'armchair-blue',
		'armchair-green',
		'pedestal',
		'pedestal-drawer',
		'coffee',
		'microwave'
	].map(O)
);
/** Twisted where it stands. */
const SHOVED = new Set(
	[
		'desk',
		'desk-wide',
		'desk-booth',
		'desk-corner',
		'table-low',
		'table-high',
		'table-square',
		'table-long',
		'reception',
		'counter'
	].map(O)
);
/** Smashed, gone. */
const SMASHES = new Set(['cup', 'mug', 'takeaway', 'flower', 'speaker', 'desk-stand'].map(O));
/** On a desk: knocked off. */
const KNOCKED = new Set(
	[
		'monitor',
		'keyboard',
		'mouse',
		'laptop',
		'phone',
		'books',
		'books-stack',
		'files',
		'file',
		'notebook',
		'calculator',
		'pad',
		'paper',
		'crumple'
	].map(O)
);
/** On a desk, things start this high over the floor (m) and no higher than this. */
const ON_DESK = [0.3, 1.3] as const;
/** Clear of the outline's walls and the stair hole, for what lands on the floor (m). */
const CLEAR = 0.35;

type Rect = { x0: number; x1: number; z0: number; z1: number };

/** Is (x, z) inside the floor's outline, with `m` metres to spare each way on plan? */
function onFloor(floor: Floor, holes: readonly Rect[], x: number, z: number, m: number): boolean {
	for (const [dx, dz] of [
		[0, 0],
		[m, 0],
		[-m, 0],
		[0, m],
		[0, -m]
	] as const)
		if (!inOutline(floor.outline, x + dx, z + dz)) return false;
	for (const h of holes)
		if (x > h.x0 - m && x < h.x1 + m && z > h.z0 - m && z < h.z1 + m) return false;
	return true;
}

function inOutline(outline: readonly (readonly [number, number])[], x: number, z: number): boolean {
	let inside = false;
	for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
		const [xi, zi] = outline[i]!;
		const [xj, zj] = outline[j]!;
		if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
	}
	return inside;
}

/** Lying on its front: the tip, the lift onto its depth, and its middle where it stood. */
function fallen(p: Placement, tip: number): Placement {
	const [, h, d] = itemSize(p.item);
	// It falls toward its front (+z turned by the yaw) by its height: its middle stays where it stood.
	const back = (h * p.scale) / 2;
	return {
		...p,
		x: p.x - Math.sin(p.yaw) * back * Math.sign(tip),
		z: p.z - Math.cos(p.yaw) * back * Math.sign(tip),
		tip,
		rise: (d * p.scale) / 2
	};
}

/** Floor `k` of `inside`, wrecked: `intact` is its standing furniture. */
export function wreckFloor(inside: Interior, k: number, intact: readonly Placement[]): Placement[] {
	const floor = inside.floors[k]!;
	const rnd = seeded(((inside.seed * 53 + 531) ^ Math.imul(k + 7, 0x85ebca6b)) >>> 0);
	const holes: Rect[] = [
		...(floor.floorHole ? [floor.floorHole] : []),
		...wellFootprints(inside, k)
	];
	const area = floorArea(floor.outline);
	const cost = (item: ItemRef) => drawnTriangles(item, area);
	const range = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * rnd();
	const scorch = (p: Placement): Placement =>
		// A dead lamp (#2892) stays dead: its char says so.
		(p.char ?? 0) < 0 ? p : rnd() < WRECK.scorched ? { ...p, char: range(WRECK.char) } : p;
	const out: Placement[] = [];
	const desks: Placement[] = [];
	let paid = 0;
	for (const p of intact) {
		const up = p.y - floor.y;
		// The walls' panels and the flats' finish (#1313) stand as they are.
		if (isShell(p.item)) {
			out.push(p);
			continue;
		}
		if (SMASHES.has(p.item) && up > ON_DESK[0] && rnd() < WRECK.smash) {
			paid += cost(p.item);
			continue;
		}
		if (SHOVED.has(p.item)) {
			desks.push(p);
			out.push(scorch({ ...p, yaw: p.yaw + (rnd() * 2 - 1) * WRECK.twist }));
			continue;
		}
		// A flat's furniture (#1290, core/city/rooms) and a lobby's (#1313, the venue kit),
		// by its size, not its name: a low, wide piece (a table) is shoved askew, a small
		// one on the floor (a chair, a lamp, a nightstand) can fall; the rest stays where
		// it stood. Nothing is added.
		// One already down (#2892, a looted house's) lies where it is.
		if (p.tip) {
			out.push(scorch(p));
			continue;
		}
		if ((p.item.startsWith('rooms/') || p.item.startsWith('venue/')) && up < ON_DESK[0]) {
			const [w, h, d] = itemSize(p.item);
			if (h > 0.1 && h < 0.8 && w * d > 0.5) {
				out.push(scorch({ ...p, yaw: p.yaw + (rnd() * 2 - 1) * WRECK.twist }));
				continue;
			}
			if (h > 0.1 && h <= WRECK.tipTallest && w * d < 0.6) {
				out.push(scorch(rnd() < WRECK.tip ? fallen(p, Math.PI / 2) : p));
				continue;
			}
		}
		if (FALLS.has(p.item) && up < ON_DESK[0] && itemSize(p.item)[1] * p.scale <= WRECK.tipTallest) {
			out.push(scorch(rnd() < WRECK.tip ? fallen(p, Math.PI / 2) : p));
			continue;
		}
		if (KNOCKED.has(p.item) && up > ON_DESK[0] && up < ON_DESK[1] && rnd() < WRECK.knock) {
			const a = rnd() * Math.PI * 2;
			const r = range(WRECK.fling);
			const x = p.x + Math.cos(a) * r,
				z = p.z + Math.sin(a) * r;
			// Where it lands must be floor: else it drops straight down, under the desk.
			const there = onFloor(floor, holes, x, z, CLEAR);
			const down: Placement = {
				...p,
				x: there ? x : p.x,
				z: there ? z : p.z,
				y: floor.y,
				yaw: rnd() * Math.PI * 2
			};
			out.push(scorch(rnd() < WRECK.knockOnSide ? fallen(down, Math.PI / 2) : down));
			continue;
		}
		out.push(scorch(p));
	}
	// Paper round the desks, as far as what was smashed pays for it.
	const sheet = cost(O('paper')),
		ball = cost(O('crumple'));
	for (const d of desks) {
		const n = 1 + Math.floor(rnd() * WRECK.papers);
		for (let i = 0; i < n; i++) {
			const crumple = rnd() < WRECK.crumpled;
			const price = crumple ? ball : sheet;
			if (price > paid) continue;
			const a = rnd() * Math.PI * 2;
			const [w, , dd] = itemSize(d.item);
			const r = Math.max(w, dd) * d.scale * (0.35 + 0.5 * rnd());
			const x = d.x + Math.cos(a) * r,
				z = d.z + Math.sin(a) * r;
			if (!onFloor(floor, holes, x, z, CLEAR)) continue;
			paid -= price;
			out.push({
				item: crumple ? O('crumple') : O('paper'),
				x,
				y: floor.y,
				z,
				yaw: rnd() * Math.PI * 2,
				scale: 1,
				prop: -1,
				...(rnd() < WRECK.scorched ? { char: range(WRECK.char) } : {})
			});
		}
	}
	return out;
}

const wrecked = new WeakMap<Interior, Map<number, Placement[]>>();

/**
 * One floor of offices as it stands now: the plain floor, or (the building
 * badly hurt) its wreck. The view and the pilot's collision both ask, so
 * what is drawn is what stops you; each is planned once.
 */
export function officeFloor(inside: Interior, k: number, wreck: boolean): Placement[] {
	const intact = furnishOfficeFloor(inside, k);
	// A floor the inside does not have (#1380: a sealed prefab's): nothing standing, nothing to wreck.
	if (!wreck || !inside.floors[k]) return intact;
	let floors = wrecked.get(inside);
	if (!floors) wrecked.set(inside, (floors = new Map()));
	let list = floors.get(k);
	if (!list) floors.set(k, (list = wreckFloor(inside, k, intact)));
	return list;
}

/** The haze under a wrecked floor's ceiling (#531): how many spots, how far round the pilot, how far under the slab. */
export const HAZE = { spots: 6, near: 1.5, far: 6, under: 0.9, wall: 0.6 } as const;

/**
 * How spots are laid under a ceiling round the pilot: `HAZE`, or the ceiling
 * dust's (#806). `facing` (radians, the pilot's look on the ground plane) and
 * `arc` keep them within `arc` either side of it, where the eye is.
 */
export interface SpotsAround {
	readonly spots: number;
	readonly near: number;
	readonly far: number;
	readonly under: number;
	readonly wall: number;
	readonly facing?: number;
	readonly arc?: number;
}

/**
 * Where the smoke under the ceiling is born round a pilot whose feet are at
 * `feet`, inside building `id` (#531): `at.spots` points round them (`HAZE`
 * by default), under the ceiling of the storey they stand on, kept inside the
 * part they are in. Empty if they are in none of its parts.
 */
export function ceilingSpots(
	layout: CityLayout,
	id: number,
	feet: Vec3,
	rnd: () => number,
	at: SpotsAround = HAZE
): Vec3[] {
	const part = layout.buildings[id]?.parts.find(
		(p) =>
			feet.x >= p.x0 &&
			feet.x <= p.x1 &&
			feet.z >= p.z0 &&
			feet.z <= p.z1 &&
			feet.y >= p.y0 - 0.5 &&
			feet.y < p.y1
	);
	if (!part) return [];
	const k = Math.max(0, Math.round((feet.y - LIFT) / STOREY));
	const y = Math.min((k + 1) * STOREY + LIFT - SLAB, part.y1) - at.under;
	const m = at.wall;
	const clamp = (v: number, a: number, b: number) =>
		a + m > b - m ? (a + b) / 2 : Math.min(b - m, Math.max(a + m, v));
	const out: Vec3[] = [];
	for (let i = 0; i < at.spots; i++) {
		const u = (i + rnd()) / at.spots;
		const a =
			at.facing === undefined ? u * Math.PI * 2 : at.facing + (u * 2 - 1) * (at.arc ?? Math.PI);
		const r = at.near + (at.far - at.near) * rnd();
		out.push({
			x: clamp(feet.x + Math.cos(a) * r, part.x0, part.x1),
			y,
			z: clamp(feet.z + Math.sin(a) * r, part.z0, part.z1)
		});
	}
	return out;
}
