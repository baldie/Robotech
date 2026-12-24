import { expect } from 'vitest';
import type { Biome } from '../city/pick';
import { box, type Box } from '../collision/proxy';
import { add, scale, type Vec3 } from '../math';
import { CITY_BOUNDS } from './city';
import {
	BODY_KINDS,
	bodyAt,
	deepest,
	KINDS,
	meet,
	mirrors,
	resolve,
	type Body,
	type BodyKind,
	type ContactTable,
	type Resolution
} from './contact';
import { boxOccluders, occluders, type Occluders } from './occlusion';
import { boxBounds, OPEN_BOUNDS } from './bounds';
import { LAYER } from './layers';

/**
 * The contact step's checks (#971 S3), shared by contact.test (a sample of
 * headings) and contact.sweep.test (every heading): every pair of body kinds
 * in every biome they can meet in, held to its cell of the table.
 */

/** Where a pair is met in each biome: clear of the SDF-1 in space, in the hold's middle in the city. */
export const ORIGIN: { readonly [B in Biome]: Vec3 } = {
	space: { x: 30_000, y: 0, z: 30_000 },
	city: { x: 0, y: 0, z: 0 },
	earth: { x: 0, y: 0, z: 0 }
};

/** Each biome's world with nothing in it but its bounds: what two bodies alone meet. */
export const EMPTY: { readonly [B in Biome]: Occluders } = {
	space: occluders({ biome: 'space', boxes: [], bounds: OPEN_BOUNDS }),
	city: occluders({ biome: 'city', boxes: [], bounds: CITY_BOUNDS }),
	earth: occluders({
		biome: 'earth',
		boxes: [],
		bounds: boxBounds({ x: -600, y: 0, z: -600 }, { x: 600, y: Infinity, z: 600 })
	})
};

/** Every pair of kinds and every biome they share, rows first. */
export function pairsByBiome(): { a: BodyKind; b: BodyKind; biome: Biome }[] {
	const out: { a: BodyKind; b: BodyKind; biome: Biome }[] = [];
	for (const a of KINDS)
		for (const b of KINDS) for (const biome of meet(a, b)) out.push({ a, b, biome });
	return out;
}

/** The table is whole and agrees with itself: every cell read both ways, every pass with its reason. */
export function checkTable(t: ContactTable): void {
	for (const a of KINDS) {
		const w = t[a].world;
		if (typeof w !== 'string')
			expect(Object.values(w)[0]!.length, `${a} vs world`).toBeGreaterThan(8);
		for (const b of KINDS) {
			const r = t[a][b];
			expect(mirrors(r, t[b][a]), `${a} vs ${b} read both ways`).toBe(true);
			if (typeof r !== 'string')
				expect(Object.values(r)[0]!.length, `${a} vs ${b}`).toBeGreaterThan(5);
			const never = typeof r !== 'string' && 'pass' in r && r.pass === 'never in the same biome';
			// A pair said never to meet can't share a biome; one that can't, says so.
			expect(never, `${a} vs ${b}: ${meet(a, b).join(',') || 'no biome'}`).toBe(
				meet(a, b).length === 0
			);
		}
	}
}

/** The middle of a body's boxes, up and down. */
function midY(boxes: readonly Box[]): number {
	let lo = Infinity;
	let hi = -Infinity;
	for (const b of boxes) {
		lo = Math.min(lo, b.center.y - b.half.y);
		hi = Math.max(hi, b.center.y + b.half.y);
	}
	return (lo + hi) / 2;
}

const lift = (body: Body, dy: number): Body => ({
	...body,
	at: add(body.at, { x: 0, y: dy, z: 0 }),
	from: add(body.from, { x: 0, y: dy, z: 0 }),
	base: body.base + dy,
	boxes: body.boxes.map((b) => ({ ...b, center: add(b.center, { x: 0, y: dy, z: 0 }) }))
});

/** The bodies after a resolution: each moved by its push. */
export function applied(bodies: readonly Body[], r: Resolution): Body[] {
	return bodies.map((b, i) => {
		const by = r.push[i]!;
		return {
			...b,
			at: add(b.at, by),
			base: b.base + by.y,
			boxes: b.boxes.map((x) => ({ ...x, center: add(x.center, by) }))
		};
	});
}

/**
 * `a` driven at `b` from `heading` (radians on plan) in `biome`: `b` stands
 * at the biome's origin facing `facing`, `a` a metre in from the side it came
 * from, its middle level with b's, closing at `speed` m/s.
 */
export function drive(
	a: BodyKind,
	b: BodyKind,
	biome: Biome,
	heading: number,
	facing = 0,
	speed = 12
): Body[] {
	const o = ORIGIN[biome];
	const B = bodyAt(b, o, facing, o, { grounded: BODY_KINDS[b].base === 'soles' });
	const dir = { x: Math.sin(heading), y: 0, z: Math.cos(heading) };
	// A metre in, or a quarter of the smaller's reach: the pilot is narrower than a metre.
	const into = Math.min(1, 0.25 * Math.min(BODY_KINDS[a].wall.radius, BODY_KINDS[b].wall.radius));
	const at = add(o, scale(dir, -into));
	const from = add(at, scale(dir, -speed / 60));
	const A0 = bodyAt(a, at, heading, from);
	return [lift(A0, midY(B.boxes) - midY(A0.boxes)), B];
}

/** The pair's cell honoured after one step: no overlap for push and ram, no push for pass and own, a break said. */
export function checkPair(
	t: ContactTable,
	a: BodyKind,
	b: BodyKind,
	biome: Biome,
	heading: number,
	facing = 0
): void {
	const bodies = drive(a, b, biome, heading, facing);
	const label = `${a} into ${b} in ${biome} from ${heading.toFixed(2)}`;
	expect(
		deepest(bodies[0]!.boxes, bodies[1]!.boxes),
		`${label}: they start inside each other`
	).not.toBeNull();
	const r = resolve(bodies, EMPTY[biome], { table: t });
	const after = applied(bodies, r);
	const rule = t[a][b];
	const moved = r.push.some((p) => Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) > 1e-9);
	if (rule === 'push' || rule === 'ram') {
		const swept = rule === 'ram' && (a === 'spaceIntruder' || b === 'spaceIntruder');
		if (swept) {
			const gap = Math.hypot(
				after[0]!.at.x - after[1]!.at.x,
				after[0]!.at.y - after[1]!.at.y,
				after[0]!.at.z - after[1]!.at.z
			);
			expect(gap, label).toBeGreaterThanOrEqual(BODY_KINDS[a].ball + BODY_KINDS[b].ball - 1e-6);
		} else {
			const o = deepest(after[0]!.boxes, after[1]!.boxes);
			expect(o?.depth ?? 0, label).toBeLessThan(1e-6);
		}
		expect(
			r.contacts.some((c) => c.b === 1 && c.what === (rule === 'ram' ? 'ram' : 'bump')),
			label
		).toBe(true);
		// Each gave way by the other's share of their mass; a body that never gives way stayed put.
		for (const [k, kind] of [a, b].entries())
			if (!(BODY_KINDS[kind].mass < Infinity))
				expect(r.push[k], `${label}: ${kind} held`).toEqual({ x: 0, y: 0, z: 0 });
	} else if (rule === 'break' || rule === 'broken') {
		expect(moved, label).toBe(false);
		const [who, what] = rule === 'break' ? [0, 1] : [1, 0];
		expect(
			r.contacts.some((c) => c.what === 'break' && c.a === who && c.b === what),
			label
		).toBe(true);
	} else {
		expect(moved, label).toBe(false);
		expect(
			r.contacts.filter((c) => c.b !== null),
			label
		).toEqual([]);
	}
}

/** A building beside the origin: its face `gap` metres off along +x, a block tall and long. */
export function wallAt(o: Vec3, gap: number): Box {
	return box({ x: o.x + gap + 20, y: 60, z: o.z }, { x: 20, y: 60, z: 60 });
}

/** A body whose row stands in or clears the world, put a metre into a wall: it ends out of it. */
export function checkWall(t: ContactTable, kind: BodyKind, heading: number): void {
	const o = ORIGIN.city;
	const spec = BODY_KINDS[kind];
	const wall = wallAt(o, spec.wall.radius - 1);
	const world = boxOccluders([wall], LAYER.BUILDING);
	const y = spec.base === 'soles' ? 0 : 20;
	const at = { x: o.x, y, z: o.z };
	const body = bodyAt(kind, at, heading, at, { grounded: true });
	const r = resolve([body], world, { table: t });
	const p = add(at, r.push[0]!);
	const face = wall.center.x - wall.half.x;
	const rule = t[kind].world;
	if (rule === 'stand' || rule === 'clear') {
		expect(face - p.x, `${kind} vs a wall`).toBeGreaterThanOrEqual(spec.wall.radius - 1e-6);
		expect(
			r.contacts.some((c) => c.b === null),
			kind
		).toBe(true);
	} else
		expect(r.push[0], `${kind} is left to ${JSON.stringify(rule)}`).toEqual({ x: 0, y: 0, z: 0 });
}
