/**
 * Battloid flips a car onto its side for cover (#704, David's Use comment on
 * #689: "Use will turn the car on its side for cover"). Facing a parked car,
 * the one context button (G, the pad's B, the on-screen slot) reads **Flip
 * car**: the Battloid braces down onto its knee beside it, lifts the near
 * edge and shoves it over, and the car rolls about its far edge onto its
 * side. It stays where it was left, for the run. The Battloid ends on its
 * knee behind it, in cover (./cover); later, facing it, Use takes cover there
 * again. Moving or firing cancels the flip: before the car tips past its
 * balance it drops back onto its wheels, after it goes over anyway.
 *
 * How a car hides a kneeling Battloid. On its side a car is under 2 m tall
 * and a kneeling Battloid near 10 m, so the car's own box hides nothing a
 * foe aims at (the pivot, 7.66 m up). Slice 1's cover is the city's real
 * geometry; a car cannot be, at 1:1. So a flipped car shelters what kneels
 * right behind it: its footprint, from the street up to `shelterHeight`, is
 * cover for the machine kneeling within `shelterReach` of it, and only that
 * machine. A line in from a foe that crosses that footprint is blocked: the
 * intruder loses sight (guide/alert, core/mind), its rounds and the shells
 * bursting beyond it miss (core/death). From any side the car is not between,
 * the machine is in the open, and an upright car is never cover. That is the
 * one abstraction here; the PR says so.
 *
 * Ships standard; `?flipcar=off` is the kill switch. Every number is a guess
 * (pacing, silhouettes), logged in Taste.md. Engine-free.
 */
import { box, raycast, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import type { Vec3 } from '../math';

export interface FlipTuning {
	/** How near (m, the pivot to the car's footprint, level) a car must be to be flipped. */
	readonly reach: number;
	/** Within this many degrees of where it faces: the one in front is what Use takes (David). */
	readonly facing: number;
	/** The car's street within this much (m) of the soles: not a car on a deck overhead. */
	readonly level: number;
	/** Brace: down onto its knee beside it (the kneel's own time, ./cover downSeconds). */
	readonly braceMs: number;
	/** Lift: the near edge comes up to `liftAngle`, slow, a 12.7 m machine taking the weight. */
	readonly liftMs: number;
	/** Radians the car is rolled at the end of the lift. */
	readonly liftAngle: number;
	/** Shove: over the rest of the way onto its side, falling. */
	readonly shoveMs: number;
	/** Cancelled before it is past this roll (rad), it drops back onto its wheels... */
	readonly tip: number;
	/** ...over this long. */
	readonly backMs: number;
	/** A flipped car shelters the machine kneeling this near it (m, pivot to footprint, level)... */
	readonly shelterReach: number;
	/** ...from the street up to this height (m): a kneeling Battloid's head. */
	readonly shelterHeight: number;
	/** Its footprint widened by this (m) each way, as a car's box is for a round (#479). */
	readonly pad: number;
}

export const defaultFlipTuning: FlipTuning = {
	reach: 9,
	facing: 80,
	level: 2,
	braceMs: 450,
	liftMs: 700,
	liftAngle: 1.05,
	shoveMs: 350,
	tip: 0.9,
	backMs: 450,
	shelterReach: 11,
	shelterHeight: 10.5,
	pad: 0.3
};

/** `?flipcar=off` (#704): the kill switch. On unless it says off. */
export function pickFlipCar(search: string): boolean {
	const raw = new URLSearchParams(search).get('flipcar')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * One car flipped, or being flipped, this run: which (its index in the run's
 * cars, core/city/dressing parkedCars), which way it rolls (+1 toward its own
 * +x, -1 toward -x: always away from the machine), when it began (ms of the
 * run's clock) and, if the flip was cancelled before it tipped, when.
 */
export interface CarFlip {
	readonly car: number;
	readonly side: 1 | -1;
	readonly at: number;
	readonly back?: number;
}

/** The whole flip, brace to landing, ms. */
export function flipMs(t: FlipTuning): number {
	return t.braceMs + t.liftMs + t.shoveMs;
}

const ease = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (u: number) => Math.max(0, Math.min(1, u));

/** How far the car is rolled (rad, 0 on its wheels .. pi/2 on its side) at `now`, uncancelled. */
function rolled(f: CarFlip, now: number, t: FlipTuning): number {
	const ms = now - f.at - t.braceMs;
	if (ms <= 0) return 0;
	if (ms < t.liftMs) return t.liftAngle * ease(ms / t.liftMs);
	const u = clamp01((ms - t.liftMs) / t.shoveMs);
	// Falling: slow off the lift, fast onto the street.
	return t.liftAngle + (Math.PI / 2 - t.liftAngle) * u * u;
}

/** The car's roll at `now` (rad): up and over, or, cancelled early, back down onto its wheels. */
export function flipAngle(f: CarFlip, now: number, t: FlipTuning): number {
	if (f.back === undefined) return rolled(f, now, t);
	const from = rolled(f, f.back, t);
	const u = clamp01((now - f.back) / t.backMs);
	return from * (1 - u * u);
}

/** Whether a flip is over: on its side for good, or back on its wheels. */
export function flipSettled(f: CarFlip, now: number, t: FlipTuning): boolean {
	return f.back !== undefined ? now - f.back >= t.backMs : now - f.at >= flipMs(t);
}

/** On its side for good: the flip ran to its end. */
export function flipped(f: CarFlip, now: number, t: FlipTuning): boolean {
	return f.back === undefined && now - f.at >= flipMs(t);
}

/**
 * The flip after the machine stops it at `now` (moving, firing, no longer on
 * its knee): before it has tipped, the car drops back; past that, it goes over.
 */
export function cancelFlip(f: CarFlip, now: number, t: FlipTuning): CarFlip {
	if (f.back !== undefined || rolled(f, now, t) >= t.tip) return f;
	return { ...f, back: now };
}

/** The car's own axes in the world (Babylon's yaw: local x -> (cos, -sin), z -> (sin, cos)). */
function axes(p: Placement) {
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	return { x: { x: c, z: -s }, z: { x: s, z: c } };
}

/** Yaw only, as a quaternion about +y. */
function yawQuat(yaw: number) {
	return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/** The car's footprint upright, half extents along its own x and z, padded. */
function footprint(p: Placement, pad: number) {
	const [w, , d] = itemSize(p.item);
	return { hx: (w / 2) * p.scale + pad, hz: (d / 2) * p.scale + pad };
}

/** Level distance from `at` to the nearest point of a footprint centred at `c`, turned as `p`. */
function distanceTo(
	p: Placement,
	c: { x: number; z: number },
	hx: number,
	hz: number,
	at: Vec3
): { d: number; nx: number; nz: number } {
	const a = axes(p);
	const dx = at.x - c.x,
		dz = at.z - c.z;
	const lx = Math.max(-hx, Math.min(hx, dx * a.x.x + dz * a.x.z));
	const lz = Math.max(-hz, Math.min(hz, dx * a.z.x + dz * a.z.z));
	const nx = c.x + lx * a.x.x + lz * a.z.x;
	const nz = c.z + lx * a.x.z + lz * a.z.z;
	return { d: Math.hypot(nx - at.x, nz - at.z), nx, nz };
}

/** Where a car on its side lies: its centre on the street, rolled `side` about its far edge. */
function lyingCentre(p: Placement, side: 1 | -1): { x: number; z: number } {
	const [w, h] = itemSize(p.item);
	const a = axes(p);
	const off = (side * (w + h) * p.scale) / 2;
	return { x: p.x + a.x.x * off, z: p.z + a.x.z * off };
}

/** A car flipped onto its side (#704): its box, as it lies. */
export function lyingBox(p: Placement, side: 1 | -1): Box {
	const [w, h, d] = itemSize(p.item);
	const c = lyingCentre(p, side);
	return box(
		{ x: c.x, y: p.y + (w * p.scale) / 2, z: c.z },
		{ x: (h * p.scale) / 2, y: (w * p.scale) / 2, z: (d * p.scale) / 2 },
		yawQuat(p.yaw)
	);
}

/**
 * The shelter a flipped car gives the machine kneeling behind it (#704): its
 * footprint on its side, padded, from the street up to `shelterHeight`.
 */
export function shelterBox(p: Placement, side: 1 | -1, t: FlipTuning): Box {
	const [, h, d] = itemSize(p.item);
	const c = lyingCentre(p, side);
	return box(
		{ x: c.x, y: p.y + t.shelterHeight / 2, z: c.z },
		{ x: (h * p.scale) / 2 + t.pad, y: t.shelterHeight / 2, z: (d * p.scale) / 2 + t.pad },
		yawQuat(p.yaw)
	);
}

/** The level unit vector of `forward`, or null pointing straight up or down. */
function level(forward: Vec3): { x: number; z: number } | null {
	const flat = Math.hypot(forward.x, forward.z);
	return flat < 1e-6 ? null : { x: forward.x / flat, z: forward.z / flat };
}

/** The cosine off the nose of the nearest point, or null out of reach or behind it. */
function facingCos(
	near: { d: number; nx: number; nz: number },
	at: Vec3,
	f: { x: number; z: number },
	reach: number,
	facing: number
): number | null {
	if (near.d > reach || near.d < 1e-6) return null;
	const cos = ((near.nx - at.x) * f.x + (near.nz - at.z) * f.z) / near.d;
	return cos >= Math.cos((facing * Math.PI) / 180) ? cos : null;
}

/**
 * The car Use would flip now (#704), for a machine at `at` (its pivot), soles
 * at `soles`, facing `forward`: a car on its wheels on the machine's own
 * street, its footprint within `reach` and `facing` of the nose; the one
 * faced most squarely wins. `side` rolls it away from the machine. `cos` is
 * how squarely it is faced, to weigh against a wall's cover. A car `gone`
 * says is not there to flip (#702: picked up, or thrown).
 */
export function carToFlip(
	cars: readonly Placement[],
	flips: readonly CarFlip[],
	at: Vec3,
	soles: number,
	forward: Vec3,
	t: FlipTuning,
	gone: (car: number) => boolean = () => false
): { car: number; side: 1 | -1; cos: number } | null {
	const f = level(forward);
	if (!f) return null;
	const taken = new Set(flips.map((x) => x.car));
	let best: { car: number; side: 1 | -1; cos: number } | null = null;
	cars.forEach((p, i) => {
		if (taken.has(i) || Math.abs(p.y - soles) > t.level || gone(i)) return;
		const { hx, hz } = footprint(p, 0);
		if (Math.hypot(p.x - at.x, p.z - at.z) > t.reach + hx + hz) return;
		const cos = facingCos(distanceTo(p, p, hx, hz, at), at, f, t.reach, t.facing);
		if (cos === null || (best && best.cos >= cos)) return;
		const a = axes(p);
		const away = (p.x - at.x) * a.x.x + (p.z - at.z) * a.x.z;
		best = { car: i, side: away >= 0 ? 1 : -1, cos };
	});
	return best;
}

/**
 * How squarely the machine faces a car it has flipped (#704), as a cosine
 * off its nose, or null for none in reach: Use takes cover behind it.
 */
export function flippedAhead(
	cars: readonly Placement[],
	flips: readonly CarFlip[],
	now: number,
	at: Vec3,
	soles: number,
	forward: Vec3,
	t: FlipTuning
): number | null {
	const f = level(forward);
	if (!f) return null;
	let best: number | null = null;
	for (const flip of flips) {
		const p = cars[flip.car];
		if (!p || !flipped(flip, now, t) || Math.abs(p.y - soles) > t.level) continue;
		const [, h, d] = itemSize(p.item);
		const c = lyingCentre(p, flip.side);
		const near = distanceTo(p, c, (h * p.scale) / 2, (d * p.scale) / 2, at);
		const cos = facingCos(near, at, f, t.shelterReach, t.facing);
		if (cos !== null && (best === null || cos > best)) best = cos;
	}
	return best;
}

/**
 * The shelters the flipped cars give a machine kneeling at `at` (#704): each
 * flipped car on its street whose footprint is within `shelterReach`.
 */
export function shelters(
	cars: readonly Placement[],
	flips: readonly CarFlip[],
	now: number,
	at: Vec3,
	soles: number,
	t: FlipTuning
): Box[] {
	const out: Box[] = [];
	for (const flip of flips) {
		const p = cars[flip.car];
		if (!p || !flipped(flip, now, t) || Math.abs(p.y - soles) > t.level) continue;
		const [, h, d] = itemSize(p.item);
		const c = lyingCentre(p, flip.side);
		if (distanceTo(p, c, (h * p.scale) / 2, (d * p.scale) / 2, at).d > t.shelterReach) continue;
		out.push(shelterBox(p, flip.side, t));
	}
	return out;
}

/** Whether a line in from `from` to the machine at `to` crosses a shelter on its way. */
export function shelteredFrom(boxes: readonly Box[], from: Vec3, to: Vec3): boolean {
	if (!boxes.length) return false;
	const dx = to.x - from.x,
		dy = to.y - from.y,
		dz = to.z - from.z;
	const reach = Math.hypot(dx, dy, dz);
	if (reach < 1e-6) return false;
	const dir = { x: dx / reach, y: dy / reach, z: dz / reach };
	return raycast(boxes, from, dir, reach) !== null;
}

/**
 * A car's instance matrix rolled `angle` about its edge on the `side` it
 * falls to (#704), written into `out` at instance `at`: Babylon's row-major
 * layout, as core/city/breakables writeBroken writes a dented one.
 */
export function writeFlip(
	out: Float32Array,
	at: number,
	p: Placement,
	side: 1 | -1,
	angle: number
): void {
	const [w] = itemSize(p.item);
	const s = p.scale;
	// The roll about the car's own z, through its edge at x = side * w / 2: the top goes toward +side.
	const phi = -side * angle;
	const cp = Math.cos(phi),
		sp = Math.sin(phi);
	// Local axes after the roll.
	const ex: [number, number, number] = [cp, sp, 0];
	const ey: [number, number, number] = [-sp, cp, 0];
	const ez: [number, number, number] = [0, 0, 1];
	// The edge stays put: translation = P - R P, P = (side * w / 2, 0, 0).
	const px = (side * w) / 2;
	const tx = px - cp * px,
		ty = -sp * px;
	const c = Math.cos(p.yaw),
		sn = Math.sin(p.yaw);
	const yaw = (v: readonly number[]): [number, number, number] => [
		(v[0]! * c + v[2]! * sn) * s,
		v[1]! * s,
		(-v[0]! * sn + v[2]! * c) * s
	];
	const [ox, oy, oz] = yaw([tx, ty, 0]);
	out.set([...yaw(ex), 0, ...yaw(ey), 0, ...yaw(ez), 0, p.x + ox, p.y + oy, p.z + oz, 1], at * 16);
}
