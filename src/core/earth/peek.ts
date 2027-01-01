/**
 * The searching eye (#3237, David's A with a note): hunting for a pilot it has
 * lost, an Invid Scout stops at a house and peeks in, and a cone of red light
 * comes in through the window, slides along the wall and moves on. While that
 * cone is out it is all the Scout sees by: stand out of it and you are not
 * seen, however near; stand in it and you are. Hunting, it makes out nobody
 * through a window any other way, or its open eyes would have found you on its
 * way up to the house, before there was a light to keep out of.
 *
 * What the cone reaches is worked out here, once, from the house's own plan:
 * its windows let it in, and an inside wall stops it but at a doorway, which
 * lets it on as far as the next wall.
 * The Scout's eyes ask it of the pilot's body (./scout), and the view draws the
 * same rays on the walls (render/city/searchLight), so the light never lies.
 *
 * Engine-free, no clock, nothing random. Taste call (taste:pacing,
 * colour-lighting): every number in PEEK is a guess, not yet seen by David.
 */
import { createInteriors, type Interior, type Partition } from '../city/interior';
import type { CityLayout } from '../city/layout';
import type { XZ } from '../city/stairFrame';
import type { Vec3 } from '../math';

export const PEEK = {
	/** The cone, either side of where the eye points (degrees). */
	half: 13,
	/** How long it looks in at one side of a house, ms: one sweep, there and back. */
	ms: 5200,
	/** It sweeps this far either side (radians), once every this many ms: slow enough to step round. */
	sweep: { wide: 0.8, everyMs: 5200 },
	/** On you this long without a break, ms, it has you: about what the cone's edge takes to cross you. */
	spotMs: 250,
	/** It opens once the Scout has all but stopped (m/s), so its eye holds still. */
	still: 0.05,
	/** The parts of a pilot the light has to touch to be on them, metres over their soles: shin, hip and head. */
	body: [0.5, 1.1, 1.6],
	/** The fan (`peekFan`): how many rays, and how far round either side of its middle (radians). */
	fan: { rays: 256, wide: 1.35 }
} as const;

/** Whether an Invid peeks in with a searching eye: always, kept (#3237, #3394); `?searchingeye=off` is only a debug kill switch. A `sim` switch: it changes what one can see. */
export function pickSearchEye(search: string): boolean {
	return new URLSearchParams(search).get('searchingeye')?.trim().toLowerCase() !== 'off';
}

/** One ray of the cone on plan, from the eye in at a window. Distances in metres; slopes, metres up a metre along. */
export interface PeekRay {
	/** Where it comes through the wall. */
	readonly at: number;
	/** The window's sill and head, as slopes from the eye. */
	readonly lo: number;
	readonly hi: number;
	/** The first inside wall it meets, a doorway's too: up to there the window alone bounds it. */
	readonly near: number;
	/** Past that, through a doorway, under its lintel: no higher than this slope... */
	readonly top: number;
	/** ...as far as this: the next wall, whatever doors it has. The same as `near` with no way through. */
	readonly far: number;
}

/** A searching eye at work: where it is, which way it points (0 = +z), and the house it looks into. */
export interface PeekLight {
	readonly building: number;
	readonly inside: Interior;
	readonly eye: Vec3;
	readonly yaw: number;
	/** Whether something out there stands between the eye and a spot on the house's wall. */
	readonly blocked?: (from: Vec3, to: Vec3) => boolean;
}

/** The insides of a town's houses, for its Scouts to peek into: made as they are asked for. */
export interface PeekInsides {
	inside(id: number): Interior;
}

const made = new WeakMap<CityLayout, PeekInsides>();
/** One set of them a town, whoever asks. */
export function peekInsides(layout: CityLayout): PeekInsides {
	let insides = made.get(layout);
	if (!insides) {
		// Every house once made: a wave's Scouts can be at more of them than any small number kept.
		const all = createInteriors(layout, layout.buildings.length);
		made.set(layout, (insides = { inside: (id) => all.interiorFor(id) }));
	}
	return insides;
}

/** The walls between the rooms of each of a town's houses (#4293), worked out the first time a look goes in there. */
export function roomWalls(layout: CityLayout): (building: number) => readonly Partition[] {
	const { inside } = peekInsides(layout);
	const walls = new Map<number, readonly Partition[]>();
	return (id) => {
		let of = walls.get(id);
		if (!of) walls.set(id, (of = inside(id).floors.flatMap((f) => f.walls)));
		return of;
	};
}

const COS = Math.cos((PEEK.half * Math.PI) / 180);

/** How far along the ray from (x, z) by (dx, dz) it crosses a-b, `past` further at each end (m), and where on that (m from `a`); null when it misses. */
function meets(
	x: number,
	z: number,
	dx: number,
	dz: number,
	a: XZ,
	b: XZ,
	past = 0
): { d: number; u: number } | null {
	const wx = b[0] - a[0];
	const wz = b[1] - a[1];
	const det = dx * wz - dz * wx;
	if (Math.abs(det) < 1e-9) return null;
	const px = a[0] - x;
	const pz = a[1] - z;
	const d = (px * wz - pz * wx) / det;
	const s = (px * dz - pz * dx) / det;
	const long = Math.hypot(wx, wz);
	const u = s * long;
	return d > 0 && u >= -past && u <= long + past ? { d, u } : null;
}

/** The ray from `l`'s eye toward `yaw`, in at a window of the ground floor; null when a wall stops it there. */
export function peekRay(l: PeekLight, yaw: number): PeekRay | null {
	const f = l.inside.floors[0];
	if (!f) return null;
	const { eye } = l;
	const dx = Math.sin(yaw);
	const dz = Math.cos(yaw);
	// In through the first outside wall it meets, and out by the next.
	let first: { d: number; u: number; wall: (typeof f.perimeter)[number] } | null = null;
	let out = Infinity;
	for (const wall of f.perimeter) {
		const hit = meets(eye.x, eye.z, dx, dz, wall.a, wall.b);
		if (!hit) continue;
		if (!first || hit.d < first.d) {
			if (first) out = first.d;
			first = { ...hit, wall };
		} else out = Math.min(out, hit.d);
	}
	if (!first) return null;
	const { d: at, u, wall } = first;
	const pane = wall.glass.find((g) => u >= g.u0 && u <= g.u1);
	if (!pane) return null;
	const middle = (pane.y0 + pane.y1) / 2;
	if (l.blocked?.(eye, { x: eye.x + dx * at, y: middle, z: eye.z + dz * at })) return null;
	// Up to the first inside wall it meets, and by a doorway in that as far as the next one.
	const walls = f.walls
		.flatMap((w) => {
			// Two walls meet face to middle: no light comes between them (#4293).
			const hit = meets(eye.x, eye.z, dx, dz, w.a, w.b, w.thickness / 2);
			return hit && hit.d > at && hit.d < out ? [{ ...hit, gaps: w.gaps }] : [];
		})
		.sort((a, b) => a.d - b.d);
	const [wall1, wall2] = walls;
	const hi = (pane.y1 - eye.y) / at;
	const near = wall1?.d ?? out;
	const door = wall1?.gaps.find((g) => wall1.u >= g.from && wall1.u <= g.to);
	return {
		at,
		lo: (pane.y0 - eye.y) / at,
		hi,
		near,
		top: door ? Math.min(hi, (door.top - eye.y) / near) : hi,
		far: door ? (wall2?.d ?? out) : near
	};
}

/** Whether `p` is inside the cone itself, whatever stands in the way. */
export function inCone({ eye, yaw }: Pick<PeekLight, 'eye' | 'yaw'>, p: Vec3): boolean {
	const x = p.x - eye.x;
	const y = p.y - eye.y;
	const z = p.z - eye.z;
	const d = Math.hypot(x, y, z);
	return d > 1e-6 && (x * Math.sin(yaw) + z * Math.cos(yaw)) / d > COS;
}

/** The heights the light keeps between: the ground floor and its ceiling, a hair either way for their own faces. */
export function peekHeights({ inside }: Pick<PeekLight, 'inside'>): readonly [number, number] {
	const f = inside.floors[0];
	return f ? [f.y - 0.01, f.ceiling + 0.01] : [0, 0];
}

/** Whether `l`'s light reaches `p`, a spot on the house's ground floor. */
export function peekLit(l: PeekLight, p: Vec3): boolean {
	const [low, high] = peekHeights(l);
	if (p.y < low || p.y > high || !inCone(l, p)) return false;
	const x = p.x - l.eye.x;
	const z = p.z - l.eye.z;
	const ray = peekRay(l, Math.atan2(x, z));
	if (!ray) return false;
	const d = Math.hypot(x, z);
	const slope = (p.y - l.eye.y) / d;
	if (d < ray.at || d > ray.far || slope < ray.lo) return false;
	return slope <= (d <= ray.near ? ray.hi : ray.top);
}

/**
 * Every ray in at the windows from `l`'s eye, either side of `middle`, for the
 * view to draw by: `PEEK.fan.rays` of (near, lo, hi, 1), then as many of (far,
 * top, at, 1). A ray with no way in has 0 last, and the numbers of the open
 * one nearest it, so what is read between two rays is never half of nothing.
 */
export function peekFan(l: PeekLight, middle: number): Float32Array {
	const { rays, wide } = PEEK.fan;
	const out = new Float32Array(rays * 8);
	const found = Array.from({ length: rays }, (_, k) =>
		peekRay(l, middle + ((k + 0.5) / rays - 0.5) * 2 * wide)
	);
	const nearest = (k: number): PeekRay | null => {
		for (let n = 0; n < rays; n++) {
			const r = found[k - n] ?? found[k + n];
			if (r) return r;
		}
		return null;
	};
	found.forEach((ray, k) => {
		const r = ray ?? nearest(k);
		if (!r) return;
		const open = ray ? 1 : 0;
		out.set([r.near, r.lo, r.hi, open], k * 4);
		out.set([r.far, r.top, r.at, open], (rays + k) * 4);
	});
	return out;
}

/** How far off straight in it points, `ms` into a peek. */
export const peekSweep = (ms: number): number =>
	PEEK.sweep.wide * Math.sin((ms / PEEK.sweep.everyMs) * 2 * Math.PI);
