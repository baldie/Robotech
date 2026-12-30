/**
 * The Earth town's corporate office and its exterior metal stair to the roof (#3444):
 * one low (two-storey, flat-roofed) generated building between the middle's homes
 * and the standing ruins is a small company's office, furnished with office gear
 * (including a copier and a server rack) and fitted with a two-flight steel switchback
 * stair up one clear exterior wall to its roof, where the rooftop AC cluster stands.
 *
 * Engine-free, deterministic, from the layout alone. Every dimension is a guess
 * (taste:silhouettes), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { CORNICE } from '../city/cornice';
import type { Placement } from '../city/dressing';
import { type Building, type CityLayout, type Rect } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import { SALVAGE_MOUNTS } from './salvageKit';

export type StairSide = 'x0' | 'x1' | 'z0' | 'z1';

export interface OfficeStair {
	/** Building index in `layout.buildings`. */
	readonly building: number;
	/** Exterior wall the stair climbs along. */
	readonly side: StairSide;
	/** Centre of the stair along the wall's tangent axis (m). */
	readonly along: number;
	/** Wall face coordinate on the side's normal axis (m). */
	readonly face: number;
	/** Flat roof top height (m). */
	readonly top: number;
	/** Full plan footprint of the stair and its ground entry apron. */
	readonly rect: Rect;
	/** Ground entry point right before the first step, facing up Flight 1. */
	readonly foot: { readonly x: number; readonly z: number; readonly yaw: number };
	/** Roof entry point on the flat roof right past the top landing, facing into the roof. */
	readonly landing: {
		readonly x: number;
		readonly y: number;
		readonly z: number;
		readonly yaw: number;
	};
}

/** Switchback stair geometry constants (m). */
const STAIR = {
	/** Each flight's run along the wall (20 steps x 0.28 m = 5.6 m for a 4 m storey). */
	steps: 20,
	tread: 0.28,
	halfRun: 2.8,
	landingLong: 1.4,
	/** Inner and outer flight lanes outward from the wall face. */
	inner: [0.05, 1.25] as const,
	outer: [1.35, 2.55] as const,
	depth: 2.6,
	slab: 0.18,
	railThick: 0.08,
	railHeight: 1.05,
	post: 0.16,
	/** Extra ground clearance kept before the bottom step so nobody is blocked. */
	entryPad: 1.4
} as const;

interface StairBasis {
	readonly cx: number;
	readonly cz: number;
	/** Unit outward normal from the building wall. */
	readonly nx: number;
	readonly nz: number;
	/** Unit tangent along the wall (+u direction of Flight 1). */
	readonly tx: number;
	readonly tz: number;
}

function basisOf(s: Pick<OfficeStair, 'side' | 'along' | 'face'>): StairBasis {
	if (s.side === 'x1') return { cx: s.face, cz: s.along, nx: 1, nz: 0, tx: 0, tz: 1 };
	if (s.side === 'x0') return { cx: s.face, cz: s.along, nx: -1, nz: 0, tx: 0, tz: -1 };
	if (s.side === 'z1') return { cx: s.along, cz: s.face, nx: 0, nz: 1, tx: -1, tz: 0 };
	return { cx: s.along, cz: s.face, nx: 0, nz: -1, tx: 1, tz: 0 };
}

/** Convert stair-local `[u0, u1] x [v0, v1] x [y0, y1]` into a world axis-aligned Box. */
function localBox(
	b: StairBasis,
	u0: number,
	u1: number,
	v0: number,
	v1: number,
	y0: number,
	y1: number
): Box {
	const xA = b.cx + b.tx * u0 + b.nx * v0;
	const xB = b.cx + b.tx * u1 + b.nx * v1;
	const zA = b.cz + b.tz * u0 + b.nz * v0;
	const zB = b.cz + b.tz * u1 + b.nz * v1;
	const x0 = Math.min(xA, xB),
		x1 = Math.max(xA, xB);
	const z0 = Math.min(zA, zB),
		z1 = Math.max(zA, zB);
	return box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);
}

function localRect(b: StairBasis, u0: number, u1: number, v0: number, v1: number): Rect {
	const xA = b.cx + b.tx * u0 + b.nx * v0;
	const xB = b.cx + b.tx * u1 + b.nx * v1;
	const zA = b.cz + b.tz * u0 + b.nz * v0;
	const zB = b.cz + b.tz * u1 + b.nz * v1;
	return {
		x0: Math.min(xA, xB),
		x1: Math.max(xA, xB),
		z0: Math.min(zA, zB),
		z1: Math.max(zA, zB)
	};
}

function localSpot(b: StairBasis, u: number, v: number): { x: number; z: number } {
	return { x: b.cx + b.tx * u + b.nx * v, z: b.cz + b.tz * u + b.nz * v };
}

/**
 * Every collision & drawn box of the office's exterior metal stair:
 * `walk`: steps and landings; `rails`: safety guardrails; `posts`: steel support columns.
 * `drawn`: as the eye has it, the top landing ending where the roof's cornice, drawn at the
 * same height, takes over. The solid one goes on to the wall, as the cornice has no box.
 */
export function officeStairBoxes(
	stair: OfficeStair,
	drawn = false
): {
	walk: Box[];
	rails: Box[];
	posts: Box[];
} {
	const b = basisOf(stair);
	const { steps, tread, halfRun, landingLong, inner, outer, slab, railThick, railHeight, post } =
		STAIR;
	const midY = stair.top / 2;
	const rise = midY / steps;
	const walk: Box[] = [];
	const rails: Box[] = [];
	const posts: Box[] = [];

	// Flight 1: inner lane, u = -halfRun -> +halfRun, y = 0 -> midY.
	for (let i = 0; i < steps; i++) {
		const u0 = -halfRun + i * tread;
		const u1 = u0 + tread;
		const y1 = (i + 1) * rise;
		const y0 = Math.max(0, y1 - slab);
		walk.push(localBox(b, u0, u1, inner[0], inner[1], y0, y1));
	}
	// Mid landing: full width, u = +halfRun -> +halfRun + landingLong, y = midY.
	walk.push(localBox(b, halfRun, halfRun + landingLong, inner[0], outer[1], midY - slab, midY));
	// Flight 2: outer lane, u = +halfRun -> -halfRun, y = midY -> top.
	for (let i = 0; i < steps; i++) {
		const u1 = halfRun - i * tread;
		const u0 = u1 - tread;
		const y1 = midY + (i + 1) * rise;
		walk.push(localBox(b, u0, u1, outer[0], outer[1], y1 - slab, y1));
	}
	// Top landing: up to the roof, with no gap to step over and no strip of it in the roof's own plane.
	const roofEdge = drawn ? CORNICE.out : 0;
	walk.push(
		localBox(b, -halfRun - landingLong, -halfRun, roofEdge, outer[1], stair.top - slab, stair.top)
	);

	// Guardrails: stepped along the flights (4 chunks each for clean cel silhouettes & low box count)
	// and solid panels around the landings, leaving ground entry and roof entry completely open. The outer rails
	// are bolted to the outside of the steps and landings, so no face of theirs lies in the steel's.
	const chunks = 4;
	const chunkRun = (2 * halfRun) / chunks;
	const chunkRise = midY / chunks;
	for (let c = 0; c < chunks; c++) {
		// Divider rail between Flight 1 and Flight 2.
		const u0 = -halfRun + c * chunkRun;
		const u1 = u0 + chunkRun;
		const f1Top = (c + 1) * chunkRise;
		rails.push(localBox(b, u0, u1, inner[1], outer[0], f1Top - 0.1, f1Top + railHeight));
		// Outer rail along Flight 2.
		const f2U1 = halfRun - c * chunkRun;
		const f2U0 = f2U1 - chunkRun;
		const f2Top = midY + (c + 1) * chunkRise;
		rails.push(
			localBox(b, f2U0, f2U1, outer[1], outer[1] + railThick, f2Top - 0.1, f2Top + railHeight)
		);
	}
	// Mid landing rails (far end + outer side).
	rails.push(
		localBox(
			b,
			halfRun + landingLong - railThick,
			halfRun + landingLong,
			inner[0],
			outer[1],
			midY,
			midY + railHeight
		),
		localBox(
			b,
			halfRun,
			halfRun + landingLong,
			outer[1],
			outer[1] + railThick,
			midY - slab,
			midY + railHeight
		)
	);
	// Top landing rails (far end + outer side + inner return beside flight opening; roof side v=0 open!).
	rails.push(
		localBox(
			b,
			-halfRun - landingLong,
			-halfRun - landingLong + railThick,
			inner[0],
			outer[1],
			stair.top,
			stair.top + railHeight
		),
		localBox(
			b,
			-halfRun - landingLong,
			-halfRun,
			outer[1],
			outer[1] + railThick,
			stair.top - slab,
			stair.top + railHeight
		),
		localBox(
			b,
			-halfRun - railThick,
			-halfRun,
			inner[0],
			outer[0],
			stair.top,
			stair.top + railHeight
		)
	);

	// Four outer steel support columns from the ground to the underside of the landings they carry
	// (all along the outer edge v = outer[1], clear of entry).
	const vPost0 = outer[1] - post;
	const vPost1 = outer[1];
	posts.push(
		localBox(
			b,
			-halfRun - landingLong,
			-halfRun - landingLong + post,
			vPost0,
			vPost1,
			0,
			stair.top - slab
		),
		localBox(b, -halfRun - post, -halfRun, vPost0, vPost1, 0, stair.top - slab),
		localBox(b, halfRun, halfRun + post, vPost0, vPost1, 0, midY - slab),
		localBox(b, halfRun + landingLong - post, halfRun + landingLong, vPost0, vPost1, 0, midY - slab)
	);

	return { walk, rails, posts };
}

const close = (a: Rect, b: Rect, by: number) =>
	a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.z0 < b.z1 + by && a.z1 > b.z0 - by;

/**
 * Picks one generated building between the middle's homes and the ruins to be
 * the Earth town's small corporate office (two storeys, flat roof, office
 * interior) and attaches its exterior metal stair on a clear wall.
 */
export function pickOffice(
	seed: number,
	buildings: readonly Building[],
	roads: readonly Rect[]
): { readonly buildings: Building[]; readonly officeStair: OfficeStair } {
	const rnd = seeded((seed ^ 0x3444_0ff) >>> 0);
	const generated = buildings.map((b, id) => ({ b, id })).filter(({ b }) => !b.prefab);
	// Prefer generated buildings on the outer/transition ring (low buildings outside the tall downtown core),
	// shuffled deterministically on our own stream so nothing else moves.
	const outer = generated.filter(({ b }) => {
		const cx = (b.lot.x0 + b.lot.x1) / 2;
		const cz = (b.lot.z0 + b.lot.z1) / 2;
		return Math.hypot(cx, cz) > 105 && b.parts[0]!.y1 <= 12;
	});
	const pool = outer.length ? outer : generated;
	const order = pool
		.map((it) => ({ it, by: rnd() }))
		.sort((a, b) => a.by - b.by)
		.map(({ it }) => it);
	const uHalf = STAIR.halfRun + STAIR.landingLong;
	const sides: readonly StairSide[] = ['x0', 'x1', 'z0', 'z1'];
	let chosen: { id: number; side: StairSide; stair: OfficeStair } | null = null;
	for (const { b, id } of order) {
		const { lot } = b;
		const [w, d] = [lot.x1 - lot.x0, lot.z1 - lot.z0];
		// Shuffle sides too so it varies across seeds.
		const sOrder = [...sides].sort(() => rnd() - 0.5);
		for (const side of sOrder) {
			const span = side === 'x0' || side === 'x1' ? d : w;
			if (span < uHalf * 2 + 2) continue;
			const along = side === 'x0' || side === 'x1' ? (lot.z0 + lot.z1) / 2 : (lot.x0 + lot.x1) / 2;
			const face =
				side === 'x0' ? lot.x0 : side === 'x1' ? lot.x1 : side === 'z0' ? lot.z0 : lot.z1;
			const basis = basisOf({ side, along, face });
			// Include the ground entry apron past -halfRun on the inner lane so nothing blocks the foot.
			const rect = localRect(basis, -uHalf - STAIR.entryPad, uHalf + 0.5, 0.02, STAIR.depth + 0.5);
			if (roads.some((r) => close(rect, r, 0.6))) continue;
			if (buildings.some((o, k) => k !== id && close(rect, o.lot, 1.5))) continue;
			const footSpot = localSpot(
				basis,
				-STAIR.halfRun - 0.85,
				(STAIR.inner[0] + STAIR.inner[1]) / 2
			);
			const landSpot = localSpot(basis, -STAIR.halfRun - STAIR.landingLong / 2, -1.2);
			const top = 8; // Two storeys (8 m): low corporate office with flat roof.
			const stair: OfficeStair = {
				building: id,
				side,
				along,
				face,
				top,
				rect,
				foot: { ...footSpot, yaw: Math.atan2(basis.tx, basis.tz) },
				landing: { ...landSpot, y: top, yaw: Math.atan2(-basis.nx, -basis.nz) }
			};
			chosen = { id, side, stair };
			break;
		}
		if (chosen) break;
	}
	// Fallback (should never happen: every generated building has 8 m gap around it).
	if (!chosen) {
		const { b, id } = order[0]!;
		const { lot } = b;
		const along = (lot.z0 + lot.z1) / 2;
		const face = lot.x1;
		const basis = basisOf({ side: 'x1', along, face });
		const rect = localRect(basis, -uHalf - STAIR.entryPad, uHalf + 0.5, 0.02, STAIR.depth + 0.5);
		const top = 8;
		chosen = {
			id,
			side: 'x1',
			stair: {
				building: id,
				side: 'x1',
				along,
				face,
				top,
				rect,
				foot: {
					...localSpot(basis, -STAIR.halfRun - 0.85, (STAIR.inner[0] + STAIR.inner[1]) / 2),
					yaw: Math.atan2(basis.tx, basis.tz)
				},
				landing: {
					...localSpot(basis, -STAIR.halfRun - STAIR.landingLong / 2, -1.2),
					y: top,
					yaw: Math.atan2(-basis.nx, -basis.nz)
				}
			}
		};
	}
	const out = buildings.map((b, id): Building => {
		if (id !== chosen.id) return b;
		const p0 = b.parts[0]!;
		return {
			lot: b.lot,
			archetype: 'block',
			roof: 'bare',
			parapet: false,
			office: true,
			parts: [
				{
					x0: p0.x0,
					x1: p0.x1,
					z0: p0.z0,
					z1: p0.z1,
					shape: 'box',
					y0: 0,
					y1: chosen.stair.top,
					facade: 'housewide',
					color: p0.color,
					shops: false
				}
			]
		};
	});
	return { buildings: out, officeStair: chosen.stair };
}

/** Whether `(x, z)` lies within `pad` metres of the office's exterior stair footprint. */
export function atOfficeStair(
	stair: OfficeStair | undefined,
	x: number,
	z: number,
	pad = 0
): boolean {
	if (!stair) return false;
	const { x0, x1, z0, z1 } = stair.rect;
	return x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad;
}

/** Where the rooftop AC cluster stands on the corporate office's flat roof, facing toward the stair landing. */
export function officeAcPlacement(layout: CityLayout): Placement | null {
	const stair = layout.officeStair;
	if (!stair) return null;
	const b = layout.buildings[stair.building];
	if (!b) return null;
	const { lot } = b;
	const basis = basisOf(stair);
	// Stand toward the opposite side of the roof from the stair, facing back toward the stair entry,
	// leaving wide open roof space for both the pilot and an Invid Scout landing.
	const spanIn = stair.side === 'x0' || stair.side === 'x1' ? lot.x1 - lot.x0 : lot.z1 - lot.z0;
	const inDist = Math.max(4.5, spanIn - 3.6);
	const spot = localSpot(basis, 0, -inDist);
	const yaw = Math.atan2(basis.nx, basis.nz);
	return {
		item: 'salvage/ac-group',
		x: spot.x,
		y: stair.top,
		z: spot.z,
		yaw,
		scale: 1,
		prop: -1,
		solid: true
	};
}

/**
 * What among `placements` stands on the corporate office, with its building: the
 * rooftop AC cluster. It comes down with the office, its box (core/world/city) and
 * its mesh (render/city/props) alike.
 */
export function officeOwners(
	layout: CityLayout,
	placements: readonly Placement[]
): Map<Placement, number> {
	const out = new Map<Placement, number>();
	const stair = layout.officeStair;
	if (stair)
		for (const p of placements) if (p.item === 'salvage/ac-group') out.set(p, stair.building);
	return out;
}

/** Footprint of the office's rooftop AC cluster (for Invid Scout roof obstacle avoidance). */
export function officeAcRect(layout: CityLayout): {
	readonly building: number;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly top: number;
} | null {
	const p = officeAcPlacement(layout);
	const stair = layout.officeStair;
	if (!p || !stair) return null;
	const r = 2.15;
	return {
		building: stair.building,
		x0: p.x - r,
		x1: p.x + r,
		z0: p.z - r,
		z1: p.z + r,
		top: p.y + 1.15
	};
}

/** World position and yaw of the rooftop AC cluster's open salvage point. */
export function officeAcPart(layout: CityLayout) {
	const p = officeAcPlacement(layout);
	const stair = layout.officeStair;
	if (!p || !stair) return null;
	const m = SALVAGE_MOUNTS['ac-group'];
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	return {
		building: stair.building,
		part: {
			kind: 'ac' as const,
			x: p.x + m.x * c + m.z * s,
			y: p.y + m.y,
			z: p.z - m.x * s + m.z * c,
			yaw: p.yaw + m.yaw,
			floor: p.y
		}
	};
}
