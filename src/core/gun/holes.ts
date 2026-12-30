/**
 * Bullet holes (#483): where a round of the gun pod's (or the city intruder's
 * pulse guns) strikes the city, it leaves a mark on the face it hit. On
 * concrete, the street, a sidewalk, a roof or a wall: a chipped dark hole in a
 * ring of soot. On grass (a park's lawn, the median, a garden roof): a dirt
 * scuff. Fresh, its middle glows a moment; it holds, then fades out.
 *
 * The pool is a ring buffer with a hard cap: one mark a round, and with every
 * slot taken the next round takes the oldest's. So the oldest never pop: the
 * last few slots before the write head fade out as the ring turns
 * (`ringFade`). Low power keeps fewer.
 *
 * A gatling's rounds scatter: each hole is set a little off the aim point in
 * its face (a fixed sequence, so a capture lays the same holes), then kept on
 * the face (core/exhaust/scorch fitFace), so a hole by a roof's edge never
 * hangs over the air.
 *
 * Cars take no holes: a car is knocked about and blown up (#413, #479), so a
 * mark on it would float. The surfaces passed in leave the cars out, and a
 * round whose face is not where it landed leaves nothing. They do have the
 * raised ground the player sees (core/city/ground: the sidewalks, lawns and
 * median), which the rounds' own boxes lack: a round that lands on the road
 * under a sidewalk marks the sidewalk's top, a little short of it.
 *
 * Engine-free: render/holeView draws the pool. Every number here is a taste
 * guess (materials, #483).
 */
import { cross, type Vec3 } from '../math';
import { castSurface, fitFace, type ScorchSurfaces } from '../exhaust/scorch';

/** Marks kept at once: two triangles each (render/holeView), so 384 and 128 at most. */
export const HOLE_CAP = 192;
export const HOLE_CAP_LOW_POWER = 64;
/** Seconds a fresh mark glows. */
export const HOT_SECONDS = 0.5;
/** Seconds a mark holds full before it starts to fade. */
export const HOLE_HOLD = 20;
/** Seconds from the round's landing to gone. */
export const HOLE_LIFE = 30;
/** With the ring full, the oldest this share of it fades out ahead of the write head. */
export const RETIRE = 0.125;

/** What a round's mark looks like: a hole in hard stuff, a scuff in grass. */
export type HoleKind = 'hole' | 'scuff';
/** Every mark the pool holds: a round's, and what the Invid bled (#3236, earth/bleedMarks). */
export type MarkKind = HoleKind | 'splash' | 'drip' | 'pool';
/** Each kind's number in the shader (render/holeView). */
export const MARK_KINDS: readonly MarkKind[] = ['hole', 'scuff', 'splash', 'drip', 'pool'];
/** What a round struck. */
export type HoleSurface = 'ground' | 'grass' | 'wall';

/** Half-size (m) of each kind's mark. */
export const HOLE_SIZE: Record<HoleKind, number> = { hole: 0.55, scuff: 0.75 };
/** How far (m) from the aim point a round may land, in its face. */
export const SCATTER = 0.6;
/** A face further than this (m) from where the round landed is not the one it hit (a car's, gone). */
const ON_FACE = 0.35;
/** A face whose normal points up this much is ground (a street, a roof, a lawn); else a wall. */
const UP = 0.7;
/** Metres back along the round's line the face is looked for from: a face this far short of where it landed counts. */
const BACK = 3;

/** Which mark a surface takes. */
export function holeKind(surface: HoleSurface): HoleKind {
	return surface === 'grass' ? 'scuff' : 'hole';
}

/**
 * What a round struck: a wall (any face not facing up, the underside of the
 * highway too), grass if the ground there is (`ground`, core/city/surface
 * groundSurface), else hard ground: a street, a sidewalk, a roof.
 */
export function holeSurface(
	normal: Vec3,
	at: Vec3,
	ground: (at: Vec3) => 'grass' | 'concrete'
): HoleSurface {
	if (normal.y < UP) return 'wall';
	return ground(at) === 'grass' ? 'grass' : 'ground';
}

export interface Hole {
	x: number;
	y: number;
	z: number;
	nx: number;
	ny: number;
	nz: number;
	/** Half-size, metres. */
	size: number;
	/** When the round lands, seconds on the holes' clock. */
	born: number;
	kind: MarkKind;
	/** 0..1, for the shader's ragged edge and its turn. */
	seed: number;
}

export interface HolePool {
	readonly marks: Hole[];
	readonly cap: number;
	/** The slot the next round takes: once the ring is full, the oldest. */
	head: number;
	/** Rounds laid so far: seeds the scatter and the look. */
	laid: number;
}

export function createHolePool(cap: number): HolePool {
	return { marks: [], cap, head: 0, laid: 0 };
}

/** Takes every mark away (a new run). */
export function clearHoles(pool: HolePool): void {
	pool.marks.length = 0;
	pool.head = 0;
	pool.laid = 0;
}

/**
 * Takes away every mark `gone` says, at once (#581: those on a building
 * coming down, so none is left in the air). The ring turns on as ever: the
 * slot is the next round's when its turn comes. Returns how many went.
 */
export function dropHoles(pool: HolePool, gone: (mark: Hole) => boolean): number {
	let n = 0;
	for (const m of pool.marks)
		if (m.born > -Infinity && gone(m)) {
			m.born = -Infinity;
			n++;
		}
	return n;
}

/** A fixed, well-spread sequence in 0..1 (the golden ratio's). */
export const golden = (n: number) => (n * 0.6180339887498949) % 1;
/** Another, unrelated to it (the plastic number's), for the scatter's radius. */
export const plastic = (n: number) => (n * 0.7548776662466927) % 1;

/** Puts `hole` in the ring: a free slot while there is one, else the oldest's. */
export function pushHole(pool: HolePool, hole: Omit<Hole, 'seed'>): Hole {
	const seed = golden(++pool.laid);
	let m: Hole;
	if (pool.marks.length < pool.cap) {
		m = { ...hole, seed };
		pool.marks.push(m);
		pool.head = pool.marks.length % pool.cap;
	} else {
		m = pool.marks[pool.head]!;
		Object.assign(m, hole, { seed });
		pool.head = (pool.head + 1) % pool.cap;
	}
	return m;
}

/**
 * A round from `from` lands at `to`, `delay` seconds after `now`: finds the
 * face it struck, says what it is, and lays its mark there, scattered a
 * little in the face. Nothing if no face is where it landed (a car, the air).
 * `mark`: a gun's own, not the gun pod's.
 */
export function layHole(
	pool: HolePool,
	surfaces: ScorchSurfaces,
	from: Vec3,
	to: Vec3,
	now: number,
	ground: (at: Vec3) => 'grass' | 'concrete',
	delay = 0,
	mark?: HoleMark
): Hole | null {
	let dx = to.x - from.x,
		dy = to.y - from.y,
		dz = to.z - from.z;
	const l = Math.hypot(dx, dy, dz);
	if (l < 1e-6) return null;
	dx /= l;
	dy /= l;
	dz /= l;
	const back = Math.min(BACK, l);
	const start = { x: to.x - dx * back, y: to.y - dy * back, z: to.z - dz * back };
	const hit = castSurface(surfaces, start, { x: dx, y: dy, z: dz }, back + ON_FACE);
	if (!hit) return null;
	const n = hit.normal;
	const { x, y, z } = hit.point;
	if (mark && Math.abs((to.x - x) * n.x + (to.y - y) * n.y + (to.z - z) * n.z) > mark.on)
		return null;
	const surface = holeSurface(n, hit.point, ground);
	const kind = holeKind(surface);
	// Scatter in the face, on a fixed sequence.
	const k = pool.laid + 1;
	const u = cross(n, Math.abs(n.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 });
	const ul = Math.hypot(u.x, u.y, u.z);
	const ua = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
	const v = cross(n, ua);
	const angle = golden(k * 7 + 3) * Math.PI * 2;
	const r = (mark?.scatter ?? SCATTER) * Math.sqrt(plastic(k));
	const ox = Math.cos(angle) * r,
		oy = Math.sin(angle) * r;
	const point = {
		x: hit.point.x + ua.x * ox + v.x * oy,
		y: hit.point.y + ua.y * ox + v.y * oy,
		z: hit.point.z + ua.z * ox + v.z * oy
	};
	// Kept on its face: shrunk to fit, slid in from the edge.
	const fit = fitFace({
		hit: { ...hit, point },
		size: mark?.size ?? HOLE_SIZE[kind],
		strength: 1,
		along: ua,
		stretch: 1
	});
	const p = fit.hit.point;
	return pushHole(pool, {
		x: p.x,
		y: p.y,
		z: p.z,
		nx: n.x,
		ny: n.y,
		nz: n.z,
		size: fit.size,
		born: now + delay,
		kind
	});
}

/** A gun's own mark (#4099, earth/shotMarks): its half-size, its scatter, and how far (m) off its face a round may have landed. */
export interface HoleMark {
	readonly size: number;
	readonly scatter: number;
	readonly on: number;
}

/** A round in flight to the city: from where it was fired, where it lands, and when. */
export interface HoleShot {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	/** Absent: the gun pod's. */
	readonly mark?: HoleMark;
}

/** Every round of `shots` lays its mark. Returns how many did. */
export function layHoles(
	pool: HolePool,
	surfaces: ScorchSurfaces,
	shots: readonly HoleShot[],
	now: number,
	ground: (at: Vec3) => 'grass' | 'concrete'
): number {
	let n = 0;
	for (const s of shots)
		if (layHole(pool, surfaces, s.from, s.to, now, ground, s.travelMs / 1000, s.mark)) n++;
	return n;
}

/**
 * How much of a mark the ring still shows, 0..1: all of it until the ring is
 * full, then the oldest RETIRE share fades out toward the write head, so the
 * slot the next round takes is already gone.
 */
export function ringFade(pool: HolePool, slot: number): number {
	if (pool.marks.length < pool.cap) return 1;
	const rank = (slot - pool.head + pool.cap) % pool.cap;
	const span = Math.max(1, Math.round(pool.cap * RETIRE));
	return Math.min(1, rank / span);
}

/**
 * How a mark looks `age` seconds after its round landed (the shader mirrors
 * this): `hot` its glow, 1 at the strike to 0; `fade` held full, then to
 * nothing at HOLE_LIFE. Nothing before it lands.
 */
export function holeLook(age: number): { hot: number; fade: number } {
	if (age < 0 || age >= HOLE_LIFE) return { hot: 0, fade: 0 };
	const hot = Math.max(0, 1 - age / HOT_SECONDS);
	const t = Math.min(1, Math.max(0, (age - HOLE_HOLD) / (HOLE_LIFE - HOLE_HOLD)));
	return { hot: hot * hot, fade: 1 - t * t * (3 - 2 * t) };
}

/** `?bulletholes=off` lays no holes, a debug kill switch; anything else lays them. */
export function pickBulletHoles(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('bulletholes')?.trim().toLowerCase() !== 'off';
}

/** Floats a mark takes in the instance buffer (render/holeView): the matrix slot's four vec4s. */
export const HOLE_STRIDE = 16;

/**
 * Writes the marks still showing at `now` into `out`, HOLE_STRIDE floats each:
 * centre and size, normal and seed, birth, kind (MARK_KINDS) and the
 * ring's fade. Marks not landed yet are written too (the shader hides them
 * till they land). Returns how many it wrote.
 */
export function writeHoles(pool: HolePool, now: number, out: Float32Array): number {
	let n = 0;
	for (let i = 0; i < pool.marks.length; i++) {
		const m = pool.marks[i]!;
		if (now - m.born >= HOLE_LIFE) continue;
		const ring = ringFade(pool, i);
		if (ring <= 0) continue;
		const o = n * HOLE_STRIDE;
		if (o + HOLE_STRIDE > out.length) break;
		out[o] = m.x;
		out[o + 1] = m.y;
		out[o + 2] = m.z;
		out[o + 3] = m.size;
		out[o + 4] = m.nx;
		out[o + 5] = m.ny;
		out[o + 6] = m.nz;
		out[o + 7] = m.seed;
		out[o + 8] = m.born;
		out[o + 9] = MARK_KINDS.indexOf(m.kind);
		out[o + 10] = ring;
		out[o + 11] = 0;
		out[o + 12] = 0;
		out[o + 13] = 0;
		out[o + 14] = 0;
		out[o + 15] = 0;
		n++;
	}
	return n;
}

/** Marks showing at `now` (landed, not faded, not retired). */
export function liveHoles(pool: HolePool, now: number): number {
	let n = 0;
	for (let i = 0; i < pool.marks.length; i++) {
		const m = pool.marks[i]!;
		if (holeLook(now - m.born).fade > 0 && ringFade(pool, i) > 0) n++;
	}
	return n;
}
