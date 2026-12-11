/**
 * Footprints (#839, David: "intruders should leave footprints in the street
 * that dissappear over time"). A walking Zentraedi, the Regult or the Glaug,
 * presses a print into whatever its foot comes down on, street, sidewalk or
 * roof; the prints hold a while and fade, so a pod's recent path reads as a
 * trail and old trails clear away.
 *
 * - **When.** Each footfall, read off the run's fixed steps: a walker's
 *   `stride` passing a step (core/foes/pods GAIT, the same moment its
 *   footstep sounds), side A on even steps and side B on odd
 *   (core/foes/podGait legPhase); and both feet when it lands from a jump or
 *   a drop. None in the air or hovering on boosters (#770), none for a foe
 *   that flies. Anything that walks on a stride leaves them, a song-held foe
 *   walking to its spot too (#786).
 * - **Where.** At the foot's real place as it landed: its side's offset and
 *   the gait's reach ahead (podGait footAt at phase 0), backed off by the
 *   ground walked since in the step, turned by the pod's heading. Cast straight
 *   down onto the city's faces (core/exhaust/scorch castSurface), flat on the
 *   first one facing up. A print that would hang over a kerb or a roof's
 *   edge is not laid at all: every corner must sit on a face flush with its
 *   centre (a sidewalk cut in strips, #664, is still flush).
 * - **How long.** Full for HOLD_SECONDS, then fading out over FADE_SECONDS.
 *   The pool is capped; with `cap - RETIRING` prints showing, the next one
 *   retires the oldest, which fades over RETIRE_SECONDS instead of popping.
 * - **Cheap.** One quad a print, one thin instance of one mesh: a draw call
 *   for the lot (render/footprintView). Its share of the city's effects slice
 *   is core/city/fxBudget's `footprints`.
 *
 * Engine-free and gameplay-free: nothing reads it back. Every number here is
 * a taste guess (pacing, colour-lighting: ship-and-log, #839).
 */
import { castSurface, type ScorchSurfaces } from '../exhaust/scorch';
import type { Lead } from '../guide/lead';
import { cross, dot, rotateVector, smoothstep, type Vec3 } from '../math';
import { POD_WALK, gaitWeight } from './podGait';
import { FOE_LOOKS, GAIT, foeModel, type FoeModelId, type PodTuning } from './pods';

/** Slots, every one drawn at most: the most prints at once, the retiring ones too. */
export const FOOTPRINT_CAP = 80;
export const FOOTPRINT_CAP_LOW_POWER = 40;
/** Slots kept for prints fading out early: the pool shows `cap - RETIRING` in full. */
export const RETIRING = 8;
/** Seconds a print holds dark, then the seconds it fades out over. */
export const HOLD_SECONDS = 8;
export const FADE_SECONDS = 16;
/** Seconds the oldest print takes to fade once a new one retires it (the pool full). */
export const RETIRE_SECONDS = 1.5;

/**
 * A model's foot, as the print draws it: its centre's offset from the pod's
 * centre line (m, side A's way in the model's own space) and forward of it at
 * rest, the print's half-length (m), and its shape (0 the Regult's two-toed
 * foot, 1 the Glaug's hooked one). Read off #436's figures: the foot parts
 * podGait's `bonesOf` cuts, their boxes' centres and lengths.
 */
export interface FootShape {
	readonly x: number;
	readonly z: number;
	readonly half: number;
	readonly shape: 0 | 1;
}

export const FEET: Readonly<Record<FoeModelId, FootShape | null>> = {
	// Its foot block: 1.2 to 4.0 m out, 2.2 m behind to 2.8 m ahead.
	regult: { x: 2.5, z: 0.3, half: 2.6, shape: 0 },
	// Broader and longer: 0.5 to 5.4 m out (its hooks), 2.8 m behind to 2.6 m ahead.
	glaug: { x: 2.9, z: -0.1, half: 2.8, shape: 1 },
	// The power armour flies.
	queadluun: null
};

/**
 * The model's +x, in craft space: the glTF loader's handedness turn mirrors
 * the figure in x (render/foeModels), so side A stands on the craft's -x.
 */
const SIDE_A = -1;

/** A foot come down this step: where (x, z), the height to look down from and how far, its heading, which foot, whose. */
export interface Footfall {
	readonly x: number;
	readonly z: number;
	readonly top: number;
	readonly drop: number;
	/** Radians about +y; 0 faces +z. */
	readonly yaw: number;
	readonly side: 0 | 1;
	readonly shape: 0 | 1;
	readonly half: number;
}

/** Metres under its soles a foot is looked for: a kerb stepped down off, a step's sink. */
const BELOW = 4;

function yawOf(lead: Lead): number {
	const f = rotateVector(lead.orientation, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

/**
 * The feet `after` (wearing `model`) put down since `before`, one fixed step
 * apart. Empty unless both are a walker on its feet: steps passed, or it
 * landed this step (both feet).
 */
export function footfalls(
	before: Lead | null | undefined,
	after: Lead | null | undefined,
	model: FoeModelId
): Footfall[] {
	const foot = FEET[model];
	const w0 = before?.walker;
	const w1 = after?.walker;
	if (!foot || !w0 || !w1 || !after || !w1.grounded || w1.hovering) return [];
	const step = GAIT.stride;
	const yaw = yawOf(after);
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	const p = after.position;
	const out: Footfall[] = [];
	const put = (side: 0 | 1, ahead: number, back: number, dir: { x: number; z: number }) => {
		const lx = foot.x * (side === 0 ? SIDE_A : -SIDE_A);
		out.push({
			x: p.x - dir.x * back + lx * c + ahead * s,
			z: p.z - dir.z * back - lx * s + ahead * c,
			top: p.y - w1.stand + BELOW / 2,
			drop: BELOW,
			yaw,
			side,
			shape: foot.shape,
			half: foot.half
		});
	};
	// Landed from a jump or a drop: both feet, at rest under it.
	if (!w0.grounded) {
		put(0, foot.z, 0, { x: 0, z: 0 });
		put(1, foot.z, 0, { x: 0, z: 0 });
		return out;
	}
	const k0 = Math.floor(w0.stride / step);
	const k1 = Math.floor(w1.stride / step);
	if (k1 <= k0) return out;
	const walk = FOE_LOOKS[model].walk ?? POD_WALK;
	const v = after.roam?.velocity;
	const speed = v ? Math.hypot(v.x, v.z) : 0;
	const g = gaitWeight(speed, walk);
	// Its travel this step: the way it walked, else the way it faces.
	const dir = speed > 1e-3 ? { x: v!.x / speed, z: v!.z / speed } : { x: s, z: c };
	// A planted foot lands this far ahead of its rest place (podGait footAt, phase 0).
	const ahead = foot.z + g * (walk.duty * step - walk.back);
	// At most two a step: a stride never covers more in 16 ms.
	for (let k = Math.max(k0 + 1, k1 - 1); k <= k1; k++)
		put(k % 2 === 0 ? 0 : 1, ahead, w1.stride - k * step, dir);
	return out;
}

/** A run's walkers, as footfalls reads them: the lead and the wave's escorts. */
export interface Walkers {
	readonly lead: Lead | null;
	readonly waves?: { readonly escorts: readonly Lead[] } | null;
}

/** Metres a slot's foe may move in one step and still be the same foe (a new wave refills the slots). */
const SAME_FOE = 30;

/** Every foot the run's walkers put down between `prev` and `next`, one fixed step apart. */
export function foeFootfalls(
	prev: Walkers,
	next: Walkers,
	pods: PodTuning | null | undefined
): Footfall[] {
	if (!pods) return [];
	const pairs: [Lead | null | undefined, Lead | null | undefined][] = [[prev.lead, next.lead]];
	const was = prev.waves?.escorts ?? [];
	(next.waves?.escorts ?? []).forEach((foe, i) => pairs.push([was[i], foe]));
	const out: Footfall[] = [];
	for (const [a, b] of pairs) {
		if (!a || !b || a.role !== b.role) continue;
		const d = Math.hypot(b.position.x - a.position.x, b.position.z - a.position.z);
		if (d > SAME_FOE) continue;
		out.push(...footfalls(a, b, foeModel(b.role, pods)));
	}
	return out;
}

export interface Footprint {
	/** Centre, on the face. */
	x: number;
	y: number;
	z: number;
	/** The face's outward normal, unit. */
	nx: number;
	ny: number;
	nz: number;
	/** Unit, in the face: the foot's heading, its toes' way. */
	tx: number;
	ty: number;
	tz: number;
	/** Half-length, metres. */
	half: number;
	/** Its shape and foot: (shape + 1), negative for side B (drawn mirrored). */
	code: number;
	/** When it went down, seconds on the prints' clock. */
	born: number;
	/** When a newer print retired it; Infinity while kept, -Infinity once dropped. */
	retired: number;
}

export interface FootprintPool {
	readonly prints: Footprint[];
	readonly cap: number;
	/** Prints shown in full: past this, a new one retires the oldest. */
	readonly keep: number;
}

export function createFootprintPool(cap: number): FootprintPool {
	return { prints: [], cap, keep: Math.max(1, cap - RETIRING) };
}

/** Takes every print away (a new run). */
export function clearFootprints(pool: FootprintPool): void {
	pool.prints.length = 0;
}

/** How much of a print shows at `now`, 0..1: full, then fading with age, or faster once retired. */
export function footprintFade(p: Footprint, now: number): number {
	const age = 1 - smoothstep(p.born + HOLD_SECONDS, p.born + HOLD_SECONDS + FADE_SECONDS, now);
	if (p.retired === Infinity) return age;
	return Math.min(age, 1 - smoothstep(p.retired, p.retired + RETIRE_SECONDS, now));
}

/** Prints showing at `now`. */
export function liveFootprints(pool: FootprintPool, now: number): number {
	let n = 0;
	for (const p of pool.prints) if (footprintFade(p, now) > 0) n++;
	return n;
}

/** Takes away every print `gone` says, at once (a building coming down, #581). Returns how many went. */
export function dropFootprints(pool: FootprintPool, gone: (p: Footprint) => boolean): number {
	let n = 0;
	for (const p of pool.prints)
		if (p.retired !== -Infinity && gone(p)) {
			p.retired = -Infinity;
			n++;
		}
	return n;
}

/** A face whose normal points up less than this is a wall: no print. */
const UP = 0.7;
/** How near in height (m) a corner's face must be to the centre's to count as flush. */
const FLUSH = 0.05;
/** The print's half-width, as a share of its half-length (render/footprintView draws inside it). */
export const WIDTH = 0.6;

/** Where a foot comes down: the print it leaves, or null if it would not lie whole on a face. */
export function printLanding(
	surfaces: ScorchSurfaces,
	fall: Footfall
): Omit<Footprint, 'born' | 'retired'> | null {
	const down = { x: 0, y: -1, z: 0 };
	const hit = castSurface(surfaces, { x: fall.x, y: fall.top, z: fall.z }, down, fall.drop);
	if (!hit || hit.normal.y < UP) return null;
	const n = hit.normal;
	const p = hit.point;
	// The heading, laid into the face.
	const f = { x: Math.sin(fall.yaw), y: 0, z: Math.cos(fall.yaw) };
	const into = dot(f, n);
	const tv = { x: f.x - n.x * into, y: f.y - n.y * into, z: f.z - n.z * into };
	const tl = Math.hypot(tv.x, tv.y, tv.z);
	const t: Vec3 = { x: tv.x / tl, y: tv.y / tl, z: tv.z / tl };
	const b = cross(n, t);
	// Every corner on a face flush with the centre's: none of it over a kerb or an edge.
	const along = fall.half * 0.95;
	const across = fall.half * WIDTH;
	for (const [i, j] of [
		[1, 1],
		[1, -1],
		[-1, 1],
		[-1, -1]
	] as const) {
		const q = {
			x: p.x + t.x * along * i + b.x * across * j,
			y: p.y + t.y * along * i + b.y * across * j,
			z: p.z + t.z * along * i + b.z * across * j
		};
		const corner = castSurface(surfaces, { x: q.x, y: q.y + 1, z: q.z }, down, 2);
		if (!corner || corner.normal.y < UP || Math.abs(corner.point.y - q.y) > FLUSH) return null;
	}
	return {
		x: p.x,
		y: p.y,
		z: p.z,
		nx: n.x,
		ny: n.y,
		nz: n.z,
		...{ tx: t.x, ty: t.y, tz: t.z },
		half: fall.half,
		code: (fall.shape + 1) * (fall.side === 0 ? 1 : -1)
	};
}

/**
 * Lays the print of `fall` at `now`: a free slot while there is one, else one
 * a print has faded out of, else the one longest retiring. With `keep`
 * prints already showing in full, the oldest of them is retired. Returns the
 * print, or null if it would not lie whole on a face.
 */
export function layFootprint(
	pool: FootprintPool,
	surfaces: ScorchSurfaces,
	fall: Footfall,
	now: number
): Footprint | null {
	const landing = printLanding(surfaces, fall);
	if (!landing) return null;
	let kept = 0;
	let oldest: Footprint | null = null;
	for (const p of pool.prints)
		if (p.retired === Infinity && footprintFade(p, now) > 0) {
			kept++;
			if (!oldest || p.born < oldest.born) oldest = p;
		}
	if (kept >= pool.keep && oldest) oldest.retired = now;
	const print: Footprint = { ...landing, born: now, retired: Infinity };
	if (pool.prints.length < pool.cap) {
		pool.prints.push(print);
		return print;
	}
	// A slot faded out (or dropped); else the one longest retiring, else the oldest.
	let slot = -1;
	let best = Infinity;
	for (let i = 0; i < pool.prints.length; i++) {
		const p = pool.prints[i]!;
		if (footprintFade(p, now) <= 0) {
			slot = i;
			break;
		}
		const rank = p.retired === Infinity ? 1e9 + p.born : p.retired;
		if (rank < best) {
			best = rank;
			slot = i;
		}
	}
	Object.assign(pool.prints[slot]!, print);
	return pool.prints[slot]!;
}

/** Floats a print takes in the instance buffer (render/footprintView): the matrix slot's four vec4s. */
export const FOOTPRINT_STRIDE = 16;

/**
 * Writes the prints showing at `now` into `out`, FOOTPRINT_STRIDE floats
 * each: centre and half-length, heading and fade, normal and code, and its
 * age (the rest spare). Returns how many it wrote.
 */
export function writeFootprints(pool: FootprintPool, now: number, out: Float32Array): number {
	let n = 0;
	for (const p of pool.prints) {
		const fade = footprintFade(p, now);
		if (fade <= 0 || now < p.born) continue;
		const o = n * FOOTPRINT_STRIDE;
		if (o + FOOTPRINT_STRIDE > out.length) break;
		out[o] = p.x;
		out[o + 1] = p.y;
		out[o + 2] = p.z;
		out[o + 3] = p.half;
		out[o + 4] = p.tx;
		out[o + 5] = p.ty;
		out[o + 6] = p.tz;
		out[o + 7] = fade;
		out[o + 8] = p.nx;
		out[o + 9] = p.ny;
		out[o + 10] = p.nz;
		out[o + 11] = p.code;
		out[o + 12] = now - p.born;
		out[o + 13] = 0;
		out[o + 14] = 0;
		out[o + 15] = 1;
		n++;
	}
	return n;
}

/** `?footprints=off` (a kill switch, debug): no prints. On otherwise. */
export function pickFootprints(search: string): boolean {
	const raw = new URLSearchParams(search).get('footprints')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
