/**
 * Scorch marks (#414): in Macross City an afterburner plume that reaches a
 * surface, and the sudden burst of the feet's thrusters as a Fighter becomes a
 * Guardian, leaves a sooty mark where it touched. Warm when fresh, it cools to
 * black, holds a while, then fades out. Engine-free: render/scorchView draws
 * the pool this keeps.
 *
 * The pool is a fixed number of marks. A jet that keeps playing on the same
 * spot (a Guardian hovering on its feet) feeds one mark rather than piling up
 * new ones; a streak lays one every few metres; with every slot taken the
 * oldest mark is the one reused.
 *
 * Every number here is a taste guess (colour-lighting, ship-and-log, #414).
 */
import { CHAMFER_NORMALS, chamferCut, slopePlane, underSlope, type Box } from '../collision/proxy';
import type { Form } from '../guardian/mode';
import { clamp, cross, dot, rotateVector, smoothstep, type Vec3 } from '../math';
import type { NozzleGroup } from './nozzles';
import { afterburnerLevel } from './plume';

/** Marks kept at once; low power keeps fewer. */
export const SCORCH_CAP = 160;
export const SCORCH_CAP_LOW_POWER = 64;
/** Seconds a fresh mark takes to cool from its ember glow to black. */
export const COOL_SECONDS = 3;
/** Seconds a mark holds full before it starts to fade. */
export const HOLD_SECONDS = 25;
/** Seconds from birth (or the last time a jet fed it) to gone. */
export const LIFE_SECONDS = 40;

/** A jet cooler than this leaves nothing: the walk's glow (core/guardian FOOT_IDLE) does not scorch. */
export const MIN_HEAT = 0.35;
/** How far (m) past the visible flame the hot gas still scorches, as a multiple of the flame's length. */
export const REACH_FACTOR = 4;
/** The burst's extra reach: the feet's kick throws the hot gas this much further again. */
const BURST_REACH = 0.6;
/** The jet's spread (radians either side of its axis): a low pass scorches the street under its wake. */
export const SPREAD = 0.5;
/** A mark's half-size (m): this at the nozzle, growing with the distance the gas travelled. */
const SIZE_NEAR = 1.6;
const SIZE_GROW = 0.16;
export const SIZE_MAX = 5;
/** The faintest mark worth laying. */
const MIN_STRENGTH = 0.12;
/** A hit this near an existing mark (in that mark's half-sizes), on the same face, feeds it instead. */
const MERGE = 0.6;
/** A grazing jet stretches its mark along its path, at most this much. */
const STRETCH_MAX = 2.4;

/** One hot jet, world space, as last drawn (render/exhaust). */
export interface Jet {
	/** The nozzle's exit. */
	readonly origin: Vec3;
	/** Unit: the way the gas leaves. */
	readonly direction: Vec3;
	/** The flame's length at full thrust, metres. */
	readonly length: number;
	/** How hot, 0..1 (jetHeat). */
	readonly heat: number;
	/** The transform's burst (transformBurst), 0..1: reaches further. */
	readonly burst: number;
}

export interface ScorchMark {
	/** Centre, on the surface. */
	x: number;
	y: number;
	z: number;
	/** The face's outward normal. */
	nx: number;
	ny: number;
	nz: number;
	/** Unit, in the face: the way the mark is stretched (the jet's path across it). */
	tx: number;
	ty: number;
	tz: number;
	/** Half-size across, metres; along `t` it is size * stretch. */
	size: number;
	stretch: number;
	/** When it was laid or last fed, seconds on the scorch clock. */
	born: number;
	/** How dark it burns, 0..1. */
	strength: number;
	/** 0..1, for the shader's ragged edge. */
	seed: number;
	/** The box it was laid on, its place in the surfaces' `boxes`: when that leaves the world, so does the mark. */
	box: number;
	live: boolean;
}

export interface ScorchPool {
	readonly marks: ScorchMark[];
	readonly cap: number;
	/** Seeds marks: a fixed sequence, so a capture lays the same marks every time. */
	next: number;
}

export function createScorchPool(cap: number): ScorchPool {
	return { marks: [], cap, next: 0 };
}

/** Takes every mark away (a new run). */
export function clearScorch(pool: ScorchPool): void {
	pool.marks.length = 0;
	pool.next = 0;
}

/** Marks not yet faded out at `now`. */
export function liveScorches(pool: ScorchPool, now: number): number {
	let n = 0;
	for (const m of pool.marks) if (m.live && now - m.born < LIFE_SECONDS) n++;
	return n;
}

/**
 * How hot a nozzle of `group` burns for scorching at craft thrust `thrust`:
 * the fighter's nozzles only on the afterburner, never the throttle alone;
 * the feet with their thrust (the walk's glow stays under MIN_HEAT, boost does
 * not), and at least the transform's burst; verniers never.
 */
export function jetHeat(thrust: number, group: NozzleGroup, burst = 0): number {
	if (group === 'foot') return clamp(Math.max(thrust, burst), 0, 1);
	if (group === 'vernier') return 0;
	return afterburnerLevel(thrust);
}

/**
 * The sudden burst of the feet's thrusters as a Fighter becomes a Guardian,
 * 0..1: it kicks in as the feet catch (the transform's `progress` past 0.9,
 * where core/guardian footThrust lights them), and is gone once the legs lock.
 * Nothing on the way back to Fighter, and nothing at rest in Guardian.
 */
export function transformBurst(form: Form, progress: number): number {
	if (form === 'fighter' || progress >= 1) return 0;
	return smoothstep(0.9, 0.93, progress) * (1 - smoothstep(0.985, 1, progress));
}

/** How far a jet scorches, metres: a few flame lengths, further in the burst. */
export function jetReach(jet: Jet): number {
	return jet.length * REACH_FACTOR * (1 + BURST_REACH * jet.burst);
}

/** The surfaces a jet can scorch, readied for casting rays into. */
export interface ScorchSurfaces {
	readonly boxes: readonly Box[];
	/** Each box's world bounds: min xyz, max xyz, six floats a box. */
	readonly bounds: Float64Array;
	/**
	 * Whether box `i` has left the world (#2388, World.gone): a car blown to
	 * rubble leaves no roof to scorch. `castSurface` skips it, as every ray does.
	 */
	readonly gone?: (i: number) => boolean;
}

export function scorchSurfaces(
	boxes: readonly Box[],
	gone?: (i: number) => boolean
): ScorchSurfaces {
	const bounds = new Float64Array(boxes.length * 6);
	boxes.forEach((b, i) => {
		const ax = rotateVector(b.orientation, { x: b.half.x, y: 0, z: 0 });
		const ay = rotateVector(b.orientation, { x: 0, y: b.half.y, z: 0 });
		const az = rotateVector(b.orientation, { x: 0, y: 0, z: b.half.z });
		const rx = Math.abs(ax.x) + Math.abs(ay.x) + Math.abs(az.x);
		const ry = Math.abs(ax.y) + Math.abs(ay.y) + Math.abs(az.y);
		const rz = Math.abs(ax.z) + Math.abs(ay.z) + Math.abs(az.z);
		bounds.set(
			[
				b.center.x - rx,
				b.center.y - ry,
				b.center.z - rz,
				b.center.x + rx,
				b.center.y + ry,
				b.center.z + rz
			],
			i * 6
		);
	});
	return gone ? { boxes, bounds, gone } : { boxes, bounds };
}

export interface SurfaceHit {
	/** Metres along the ray. */
	readonly distance: number;
	readonly point: Vec3;
	/** The face's outward normal, unit. */
	readonly normal: Vec3;
	/**
	 * The box it hit, and which of its local axes the face is across (0 x, 1 y,
	 * 2 z), or 3 for a sloped box's slanted top (#793).
	 */
	readonly box: Box;
	/** That box's place in the surfaces' `boxes`. */
	readonly index: number;
	readonly axis: number;
}

const AXES = ['x', 'y', 'z'] as const;

/**
 * Where a ray (unit `direction`) first meets a box's face, within `maxDistance`,
 * and that face's normal. A ray that starts inside a box ignores it: the
 * nozzle is in the craft, not in the wall.
 */
export function castSurface(
	surfaces: ScorchSurfaces,
	origin: Vec3,
	direction: Vec3,
	maxDistance: number
): SurfaceHit | null {
	const { boxes, bounds, gone } = surfaces;
	// The segment's own bounds, to skip every box nowhere near it.
	const ex = origin.x + direction.x * maxDistance;
	const ey = origin.y + direction.y * maxDistance;
	const ez = origin.z + direction.z * maxDistance;
	const lx = Math.min(origin.x, ex),
		ly = Math.min(origin.y, ey),
		lz = Math.min(origin.z, ez);
	const hx = Math.max(origin.x, ex),
		hy = Math.max(origin.y, ey),
		hz = Math.max(origin.z, ez);
	let nearest = maxDistance;
	let hitBox = -1;
	let hitAxis = 0;
	let hitSign = 1;
	for (let i = 0; i < boxes.length; i++) {
		const o6 = i * 6;
		if (
			bounds[o6 + 3]! < lx ||
			bounds[o6]! > hx ||
			bounds[o6 + 4]! < ly ||
			bounds[o6 + 1]! > hy ||
			bounds[o6 + 5]! < lz ||
			bounds[o6 + 2]! > hz
		)
			continue;
		if (gone?.(i)) continue;
		const b = boxes[i]!;
		const inverse = {
			x: -b.orientation.x,
			y: -b.orientation.y,
			z: -b.orientation.z,
			w: b.orientation.w
		};
		const o = rotateVector(inverse, {
			x: origin.x - b.center.x,
			y: origin.y - b.center.y,
			z: origin.z - b.center.z
		});
		const d = rotateVector(inverse, direction);
		let near = -Infinity;
		let far = Infinity;
		let axis = 0;
		let sign = 1;
		let missed = false;
		for (let a = 0; a < 3; a++) {
			const k = AXES[a]!;
			const h = b.half[k];
			if (Math.abs(d[k]) < 1e-12) {
				if (o[k] < -h || o[k] > h) {
					missed = true;
					break;
				}
				continue;
			}
			let t0 = (-h - o[k]) / d[k];
			let t1 = (h - o[k]) / d[k];
			// The face entered: the -h face when moving +, the +h face when moving -.
			const s = d[k] > 0 ? -1 : 1;
			if (t0 > t1) [t0, t1] = [t1, t0];
			if (t0 > near) {
				near = t0;
				axis = a;
				sign = s;
			}
			if (t1 < far) far = t1;
			if (near > far) {
				missed = true;
				break;
			}
		}
		// A sloped box (#793): the air over its slant is no part of it.
		const plane = missed ? null : slopePlane(b);
		if (plane) {
			const [lo, hi] = underSlope(plane, o, d);
			if (lo > near) {
				near = lo;
				axis = 3;
			}
			far = Math.min(far, hi);
			missed = near > far;
		}
		// A chamfered box (#2111): the air outside its cut corners is no part of it.
		const cut = missed ? 0 : chamferCut(b);
		if (cut > 0) {
			const offset = (b.half.x + b.half.z - cut) * Math.SQRT1_2;
			for (let ci = 0; ci < 4; ci++) {
				const [lo, hi] = underSlope({ normal: CHAMFER_NORMALS[ci]!, offset }, o, d);
				if (lo > near) {
					near = lo;
					axis = 4 + ci;
				}
				far = Math.min(far, hi);
				if (near > far) {
					missed = true;
					break;
				}
			}
		}
		// Inside (near < 0) or behind: not a face it reaches.
		if (missed || near < 0 || near >= nearest) continue;
		nearest = near;
		hitBox = i;
		hitAxis = axis;
		hitSign = sign;
	}
	if (hitBox < 0) return null;
	const b = boxes[hitBox]!;
	let local = { x: 0, y: 0, z: 0 };
	if (hitAxis === 3) local = slopePlane(b)!.normal;
	else if (hitAxis >= 4) local = CHAMFER_NORMALS[hitAxis - 4]!;
	else local[AXES[hitAxis]!] = hitSign;
	return {
		distance: nearest,
		point: {
			x: origin.x + direction.x * nearest,
			y: origin.y + direction.y * nearest,
			z: origin.z + direction.z * nearest
		},
		normal: rotateVector(b.orientation, local),
		box: b,
		index: hitBox,
		axis: hitAxis
	};
}

/** The jet's axis tipped `angle` toward the ground: the edge of its spread nearest the street. */
function tippedDown(d: Vec3, angle: number): Vec3 | null {
	// Already pointing near straight down: the axis is that ray.
	if (d.y < -0.95) return null;
	const t = Math.tan(angle);
	const v = { x: d.x, y: d.y - t, z: d.z };
	const l = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** What a jet scorches this frame: where it meets a surface, how big and how dark, or null. */
export interface Scorching {
	readonly hit: SurfaceHit;
	readonly size: number;
	readonly strength: number;
	/** Unit, in the face: the jet's path across it. */
	readonly along: Vec3;
	readonly stretch: number;
}

export function jetScorch(surfaces: ScorchSurfaces, jet: Jet): Scorching | null {
	if (jet.heat < MIN_HEAT) return null;
	const reach = jetReach(jet);
	if (reach <= 0) return null;
	let hit = castSurface(surfaces, jet.origin, jet.direction, reach);
	let ray = jet.direction;
	if (!hit) {
		const down = tippedDown(jet.direction, SPREAD);
		if (down) {
			hit = castSurface(surfaces, jet.origin, down, reach);
			ray = down;
		}
	}
	if (!hit) return null;
	const near = 1 - (hit.distance / reach) ** 2;
	const strength = jet.heat * near;
	if (strength < MIN_STRENGTH) return null;
	const n = hit.normal;
	// The jet's path across the face; head-on it has none, and any in-face axis will do.
	const into = dot(ray, n);
	let along = { x: ray.x - n.x * into, y: ray.y - n.y * into, z: ray.z - n.z * into };
	let l = Math.hypot(along.x, along.y, along.z);
	if (l < 1e-4) {
		along = cross(n, Math.abs(n.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 });
		l = Math.hypot(along.x, along.y, along.z);
	}
	along = { x: along.x / l, y: along.y / l, z: along.z / l };
	const stretch = clamp(1 / Math.max(Math.abs(into), 1e-3), 1, STRETCH_MAX);
	const size = Math.min(SIZE_MAX, (SIZE_NEAR + SIZE_GROW * hit.distance) * (0.6 + 0.4 * jet.heat));
	return fitFace({ hit, size, strength, along, stretch });
}

/**
 * Keeps a mark on its face: a mark by a roof's edge or on a car would
 * otherwise hang out over the air. Shrinks it to fit the face if it must, then
 * slides it in from the edge.
 */
export function fitFace(s: Scorching): Scorching {
	const { box: b, axis } = s.hit;
	const n = s.hit.normal;
	const across = cross(n, s.along);
	const plane = slopePlane(b);
	const cut = chamferCut(b);
	// The face's own axes: each a world direction in it, its half-size along
	// it, and where its middle is along it from the box's centre.
	const faceAxes: { u: Vec3; half: number; mid: number }[] = [];
	const unit = (key: (typeof AXES)[number]) => {
		const v = { x: 0, y: 0, z: 0 };
		v[key] = 1;
		return v;
	};
	if (axis === 3 && plane && b.slope) {
		// The slanted top (#793): across the slant, the full box; down it, the
		// stretch of the plane's line inside the box's section.
		const a = b.slope.axis;
		const ridge = a === 'x' ? 'z' : 'x';
		faceAxes.push({ u: rotateVector(b.orientation, unit(ridge)), half: b.half[ridge], mid: 0 });
		const na = plane.normal[a],
			ny = plane.normal.y;
		// Down the slant: (ny, -na) in (a, y); the line is offset * normal + t * that.
		const pa = na * plane.offset,
			py = ny * plane.offset;
		let lo = -Infinity,
			hi = Infinity;
		const bound = (p0: number, dv: number, h: number) => {
			if (Math.abs(dv) < 1e-12) return;
			const t0 = (-h - p0) / dv,
				t1 = (h - p0) / dv;
			lo = Math.max(lo, Math.min(t0, t1));
			hi = Math.min(hi, Math.max(t0, t1));
		};
		bound(pa, ny, b.half[a]);
		bound(py, -na, b.half.y);
		const down = { x: 0, y: -na, z: 0 };
		down[a] = ny;
		if (hi >= lo)
			faceAxes.push({
				u: rotateVector(b.orientation, down),
				half: (hi - lo) / 2,
				mid: (hi + lo) / 2
			});
	} else if (axis >= 4 && cut > 0) {
		// A chamfered corner (#2111): vertical along y, horizontal along the 45-degree face.
		const cn = CHAMFER_NORMALS[axis - 4]!;
		const sx = cn.x > 0 ? 1 : -1;
		const sz = cn.z > 0 ? 1 : -1;
		const tangent = { x: -sz * Math.SQRT1_2, y: 0, z: sx * Math.SQRT1_2 };
		faceAxes.push({ u: rotateVector(b.orientation, unit('y')), half: b.half.y, mid: 0 });
		faceAxes.push({
			u: rotateVector(b.orientation, tangent),
			half: cut * Math.SQRT1_2,
			mid: sx * sz * (b.half.z - b.half.x) * Math.SQRT1_2
		});
	} else
		for (let a = 0; a < 3; a++) {
			if (a === axis) continue;
			const key = AXES[a]!;
			const half = cut > 0 && axis !== 1 && a !== 1 ? Math.max(0, b.half[key] - cut) : b.half[key];
			faceAxes.push({ u: rotateVector(b.orientation, unit(key)), half, mid: 0 });
		}
	// The mark's reach along an in-face direction u.
	const reachAlong = (u: Vec3) =>
		Math.abs(dot(s.along, u)) * s.size * s.stretch + Math.abs(dot(across, u)) * s.size;
	let k = 1;
	const offsets: { u: Vec3; half: number; at: number; reach: number }[] = [];
	for (const { u, half, mid } of faceAxes) {
		const reach = reachAlong(u);
		const at =
			dot(
				{
					x: s.hit.point.x - b.center.x,
					y: s.hit.point.y - b.center.y,
					z: s.hit.point.z - b.center.z
				},
				u
			) - mid;
		if (reach > half) k = Math.min(k, half / reach);
		offsets.push({ u, half, at, reach });
	}
	let { x, y, z } = s.hit.point;
	for (const o of offsets) {
		const room = Math.max(0, o.half - o.reach * k);
		const at = clamp(o.at, -room, room);
		x += o.u.x * (at - o.at);
		y += o.u.y * (at - o.at);
		z += o.u.z * (at - o.at);
	}
	// A wall under a slant (#793): kept under it, slid straight down its face.
	if (plane && axis !== 3 && axis !== 1) {
		const nw = rotateVector(b.orientation, plane.normal);
		const over =
			dot({ x: x - b.center.x, y: y - b.center.y, z: z - b.center.z }, nw) +
			reachAlong(nw) * k -
			plane.offset;
		if (over > 0 && nw.y > 1e-6) y -= over / nw.y;
	}
	// A roof or soffit on a chamfered box (#2111): kept inside the four cut corners.
	if (cut > 0 && axis === 1) {
		const offset = (b.half.x + b.half.z - cut) * Math.SQRT1_2;
		for (const cn of CHAMFER_NORMALS) {
			const nw = rotateVector(b.orientation, cn);
			const over =
				dot({ x: x - b.center.x, y: y - b.center.y, z: z - b.center.z }, nw) +
				reachAlong(nw) * k -
				offset;
			if (over > 0) {
				x -= nw.x * over;
				y -= nw.y * over;
				z -= nw.z * over;
			}
		}
	}
	if (k === 1 && x === s.hit.point.x && y === s.hit.point.y && z === s.hit.point.z) return s;
	return { ...s, size: s.size * k, hit: { ...s.hit, point: { x, y, z } } };
}

/** A fixed, well-spread sequence in 0..1 (the golden ratio's), for the marks' seeds. */
function seedOf(n: number): number {
	return (n * 0.6180339887498949) % 1;
}

/**
 * Lays `s` at `now`: feeds a live mark on the same face close by (it keeps
 * burning: fresh again, darker, a little bigger), else takes a free slot,
 * else reuses the oldest mark.
 */
export function deposit(pool: ScorchPool, s: Scorching, now: number): ScorchMark {
	const { point: p, normal: n } = s.hit;
	let oldest: ScorchMark | null = null;
	for (const m of pool.marks) {
		const alive = m.live && now - m.born < LIFE_SECONDS;
		if (!alive) {
			m.live = false;
			if (!oldest || oldest.live) oldest = m;
			continue;
		}
		if (!oldest || (oldest.live && m.born < oldest.born)) oldest = m;
		if (m.nx * n.x + m.ny * n.y + m.nz * n.z < 0.9) continue;
		const d = Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z);
		if (d > MERGE * m.size) continue;
		m.born = now;
		m.strength = Math.min(1, Math.max(m.strength, s.strength) + 0.1 * s.strength);
		m.size = Math.min(SIZE_MAX, Math.max(m.size, s.size));
		return m;
	}
	let m: ScorchMark;
	if (pool.marks.length < pool.cap) {
		m = {} as ScorchMark;
		pool.marks.push(m);
	} else m = oldest!;
	m.x = p.x;
	m.y = p.y;
	m.z = p.z;
	m.nx = n.x;
	m.ny = n.y;
	m.nz = n.z;
	m.tx = s.along.x;
	m.ty = s.along.y;
	m.tz = s.along.z;
	m.size = s.size;
	m.stretch = s.stretch;
	m.born = now;
	m.strength = s.strength;
	m.seed = seedOf(++pool.next);
	m.box = s.hit.index;
	m.live = true;
	return m;
}

/**
 * Takes away every mark whose box has left the world (#2924): a car blown up,
 * driven off or thrown takes the soot on its roof with it.
 */
export function dropGoneScorch(pool: ScorchPool, { gone }: ScorchSurfaces): void {
	if (!gone) return;
	for (const m of pool.marks) if (m.live && gone(m.box)) m.live = false;
}

/** Every jet this frame scorches what it reaches. Returns how many marks it laid or fed. */
export function scorchJets(
	pool: ScorchPool,
	surfaces: ScorchSurfaces,
	jets: readonly Jet[],
	now: number
): number {
	let n = 0;
	for (const jet of jets) {
		const s = jetScorch(surfaces, jet);
		if (!s) continue;
		deposit(pool, s, now);
		n++;
	}
	return n;
}

/**
 * How a mark looks `age` seconds after it was laid (the shader mirrors this):
 * `ember` the warm glow, 1 fresh to 0 cooled; `soot` its darkness, held
 * full, then fading out to nothing at LIFE_SECONDS.
 */
export function scorchLook(age: number): { ember: number; soot: number } {
	const ember = 1 - smoothstep(0, COOL_SECONDS, age);
	const soot = 1 - smoothstep(HOLD_SECONDS, LIFE_SECONDS, age);
	return { ember: age < 0 ? 0 : ember, soot: age < 0 ? 0 : soot };
}

/** `?scorch=off` lays no marks, a debug kill switch; anything else lays them. */
export function pickScorch(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('scorch')?.trim().toLowerCase() !== 'off';
}

/** Floats a mark takes in the instance buffer (render/scorchView): four vec4s. */
export const SCORCH_STRIDE = 16;

/**
 * Writes the live marks into `out`, SCORCH_STRIDE floats each: centre and
 * size, stretch axis and stretch, normal and seed, birth and strength.
 * Returns how many it wrote.
 */
export function writeScorches(pool: ScorchPool, now: number, out: Float32Array): number {
	let n = 0;
	for (const m of pool.marks) {
		if (!m.live || now - m.born >= LIFE_SECONDS) continue;
		const o = n * SCORCH_STRIDE;
		if (o + SCORCH_STRIDE > out.length) break;
		out[o] = m.x;
		out[o + 1] = m.y;
		out[o + 2] = m.z;
		out[o + 3] = m.size;
		out[o + 4] = m.tx;
		out[o + 5] = m.ty;
		out[o + 6] = m.tz;
		out[o + 7] = m.stretch;
		out[o + 8] = m.nx;
		out[o + 9] = m.ny;
		out[o + 10] = m.nz;
		out[o + 11] = m.seed;
		out[o + 12] = m.born;
		out[o + 13] = m.strength;
		out[o + 14] = 0;
		out[o + 15] = 0;
		n++;
	}
	return n;
}
