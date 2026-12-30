/**
 * Wreck scorch (#788, David: "when an enemy is destroyed a large burnt smudge
 * should be left behind"). Where a foe is brought down in Macross City (the
 * Regult, the Glaug, the power armour), its wreck comes down on whatever is
 * under it, a street, a roof or a floor, and leaves a big burnt smudge there:
 * a sooty black heart, a softer ragged edge, an ember glow while it is fresh.
 *
 * - **Where.** Straight down from where the foe was when it died
 *   (a `down` event, core/body/events): the first face under it that faces up. Nothing if
 *   there is none in reach, or the face is a wall.
 * - **Flat, and never over an edge.** The mark lies on that face, lifted a
 *   hair and pulled forward in depth (render/wreckScorchView, render/coplanar), and
 *   it carries the face's own rectangle (`clip`): the shader cuts it at a
 *   roof's edge or a sidewalk's kerb, so none of it hangs in the air. It stays
 *   large where the exhaust's scorch (core/exhaust/scorch fitFace) would
 *   shrink to fit.
 * - **It lasts.** No clock takes it away: the run keeps every one until the
 *   pool is full. Then a new one retires the oldest, which fades out over
 *   RETIRE_SECONDS instead of popping. The pool holds RETIRING more slots than
 *   it keeps, so the one fading still has its slot to fade in.
 * - **Cheap.** One quad a mark, two triangles, every mark one thin instance of
 *   one mesh: a draw call for the lot. Its share of the city's effects slice
 *   is core/city/fxBudget's `wreckScorch`.
 *
 * Engine-free: render/wreckScorchView draws the pool. Every number here is a
 * taste guess (colour-lighting, ship-and-log, #788).
 */
import { castSurface, type ScorchSurfaces } from '../exhaust/scorch';
import { clamp, cross, dot, rotateVector, smoothstep, type Vec3 } from '../math';

/** Slots, every one drawn at most: the most marks at once, the retiring ones too. */
export const WRECK_SCORCH_CAP = 24;
export const WRECK_SCORCH_CAP_LOW_POWER = 12;
/** Slots kept for marks fading out: the pool keeps `cap - RETIRING` for good. */
export const RETIRING = 2;
/** Seconds the oldest mark takes to fade out once a new one retires it. */
export const RETIRE_SECONDS = 4;
/** Seconds a fresh mark's ember takes to cool to black. */
export const EMBER_SECONDS = 5;
/** Seconds a fresh mark takes to darken in under the kill's bloom. */
export const SPREAD_SECONDS = 0.6;

/** A mark's half-size, metres (14 m across, the ragged edge taking a little: about a battle pod's whole stance), and how much it varies. */
export const WRECK_SCORCH_SIZE = 7;
/**
 * A blown car's mark (#1044, answer 7: scorch and rubble): its half-size,
 * metres, about twice a car's length across. Taste guess (colour-lighting).
 */
export const CAR_SCORCH_SIZE = 4;
export const SIZE_SPREAD = 0.18;
/** How far down (m) the wreck is looked for a face to land on. */
export const DROP = 400;
/** A face whose normal points up less than this is a wall: no mark. */
const UP = 0.7;
/** Metres past a face's edge it is probed for a flush neighbour, and how near in height (m) counts as flush. */
const FLUSH_PROBE = 0.25;
const FLUSH = 0.05;

export interface WreckScorch {
	/** Centre, on the face. */
	x: number;
	y: number;
	z: number;
	/** The face's outward normal, unit. */
	nx: number;
	ny: number;
	nz: number;
	/** Unit, in the face along one of its edges: the quad's own x axis. */
	tx: number;
	ty: number;
	tz: number;
	/** Half-size, metres. */
	size: number;
	/**
	 * The face's rectangle round the centre, metres: along t from u0 to u1,
	 * along cross(n, t) from v0 to v1. The shader draws nothing outside it.
	 */
	u0: number;
	u1: number;
	v0: number;
	v1: number;
	/** When the wreck came down, seconds on the scorch clock. */
	born: number;
	/** When a newer mark retired it; Infinity while kept, -Infinity once dropped. */
	retired: number;
}

export interface WreckScorchPool {
	readonly marks: WreckScorch[];
	/** Slots, the retiring ones too. */
	readonly cap: number;
	/** Marks kept for good: past this, a new one retires the oldest. */
	readonly keep: number;
	/** Marks laid so far: seeds each one's size. */
	laid: number;
}

export function createWreckScorchPool(cap: number): WreckScorchPool {
	return { marks: [], cap, keep: Math.max(1, cap - RETIRING), laid: 0 };
}

/** Takes every mark away (a new run). */
export function clearWreckScorch(pool: WreckScorchPool): void {
	pool.marks.length = 0;
	pool.laid = 0;
}

/** How much of a mark still shows at `now`, 0..1: all of it while kept, fading once retired. */
export function wreckFade(mark: WreckScorch, now: number): number {
	if (mark.retired === Infinity) return 1;
	if (mark.retired === -Infinity) return 0;
	return 1 - smoothstep(mark.retired, mark.retired + RETIRE_SECONDS, now);
}

/** Marks kept for good (not retiring, not dropped). */
export function keptWreckScorches(pool: WreckScorchPool): number {
	let n = 0;
	for (const m of pool.marks) if (m.retired === Infinity) n++;
	return n;
}

/** Marks showing at `now`: kept, or still fading out. */
export function liveWreckScorches(pool: WreckScorchPool, now: number): number {
	let n = 0;
	for (const m of pool.marks) if (wreckFade(m, now) > 0) n++;
	return n;
}

/**
 * Takes away every mark `gone` says, at once (those on a building coming
 * down, #581: none left in the air). Its slot is free for the next. Returns
 * how many went.
 */
export function dropWreckScorch(
	pool: WreckScorchPool,
	gone: (mark: WreckScorch) => boolean
): number {
	let n = 0;
	for (const m of pool.marks)
		if (m.retired !== -Infinity && gone(m)) {
			m.retired = -Infinity;
			n++;
		}
	return n;
}

/** A fixed, well-spread sequence in 0..1 (the golden ratio's), for each mark's size. */
const golden = (n: number) => (n * 0.6180339887498949) % 1;

const AXES = ['x', 'y', 'z'] as const;

/** Where a wreck at `at` comes down, and the mark it leaves there; null if nothing faces up under it. */
export function wreckLanding(
	surfaces: ScorchSurfaces,
	at: Vec3,
	size: number
): Omit<WreckScorch, 'born' | 'retired'> | null {
	const hit = castSurface(surfaces, at, { x: 0, y: -1, z: 0 }, DROP);
	if (!hit || hit.normal.y < UP) return null;
	const { box: b, axis, normal: n, point: p } = hit;
	// The face's own edges: the two box axes it does not face along.
	const [ia, ib] = [0, 1, 2].filter((a) => a !== axis) as [number, number];
	const unit = (a: number) => {
		const local = { x: 0, y: 0, z: 0 };
		local[AXES[a]!] = 1;
		return rotateVector(b.orientation, local);
	};
	const t = unit(ia);
	const bt = cross(n, t);
	// Where the centre sits on the face, along each edge, and the face's half-length along it.
	const rel = { x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z };
	const at0 = dot(rel, t);
	const halfT = b.half[AXES[ia]!];
	// cross(n, t) runs along the face's other edge, one way or the other.
	const at1 = dot(rel, bt);
	const halfB = b.half[AXES[ib]!];
	const clip = { u0: -halfT - at0, u1: halfT - at0, v0: -halfB - at1, v1: halfB - at1 };
	// An edge another face carries on from, flush (a sidewalk cut in strips,
	// #664; two roofs side by side), is no edge: the mark carries on over it.
	const flush = (side: 'u0' | 'u1' | 'v0' | 'v1') => {
		const edge = clip[side];
		if (Math.abs(edge) >= size) return false;
		const out = side[0] === 'u' ? t : bt;
		const along = side[0] === 'u' ? bt : t;
		const beyond = edge + (side.endsWith('0') ? -FLUSH_PROBE : FLUSH_PROBE);
		// Along the edge, as far as the mark reaches and the face runs.
		const [lo, hi] = side[0] === 'u' ? [clip.v0, clip.v1] : [clip.u0, clip.u1];
		return [-0.6, 0, 0.6].every((k) => {
			const s = clamp(k * size, lo + FLUSH_PROBE, hi - FLUSH_PROBE);
			const q = {
				x: p.x + out.x * beyond + along.x * s + n.x,
				y: p.y + out.y * beyond + along.y * s + n.y,
				z: p.z + out.z * beyond + along.z * s + n.z
			};
			const next = castSurface(surfaces, q, { x: 0, y: -1, z: 0 }, 2);
			return !!next && next.normal.y >= UP && Math.abs(next.point.y - p.y) < FLUSH;
		});
	};
	for (const side of ['u0', 'u1', 'v0', 'v1'] as const)
		if (flush(side)) clip[side] = side.endsWith('0') ? -size : size;
	return {
		x: p.x,
		y: p.y,
		z: p.z,
		nx: n.x,
		ny: n.y,
		nz: n.z,
		tx: t.x,
		ty: t.y,
		tz: t.z,
		size,
		...clip
	};
}

/**
 * The foe brought down at `at` leaves its mark under it at `now`: a free slot
 * while there is one, else one a retired mark has faded out of (or the one
 * longest retiring). With `keep` marks already kept, the oldest is retired.
 * Returns the mark, or null if nothing faces up under it.
 */
export function layWreckScorch(
	pool: WreckScorchPool,
	surfaces: ScorchSurfaces,
	at: Vec3,
	now: number,
	half: number = WRECK_SCORCH_SIZE
): WreckScorch | null {
	const k = pool.laid + 1;
	const size = half * (1 + SIZE_SPREAD * (golden(k) * 2 - 1));
	const landing = wreckLanding(surfaces, at, size);
	if (!landing) return null;
	pool.laid = k;
	return placeWreckScorch(pool, landing, now);
}

/**
 * Puts a mark already placed (`landing`) into the pool at `now`, as
 * layWreckScorch does: a soot streak on a wall (#1710, core/city/sootStreaks)
 * is laid this way. Returns the mark.
 */
export function placeWreckScorch(
	pool: WreckScorchPool,
	landing: Omit<WreckScorch, 'born' | 'retired'>,
	now: number
): WreckScorch {
	// Too many kept: the oldest starts to fade out.
	if (keptWreckScorches(pool) >= pool.keep) {
		let oldest: WreckScorch | null = null;
		for (const m of pool.marks)
			if (m.retired === Infinity && (!oldest || m.born < oldest.born)) oldest = m;
		if (oldest) oldest.retired = now;
	}
	const mark: WreckScorch = { ...landing, born: now, retired: Infinity };
	if (pool.marks.length < pool.cap) {
		pool.marks.push(mark);
		return mark;
	}
	// A slot faded out (or dropped); else the one longest retiring, which pops.
	let slot = -1;
	for (let i = 0; i < pool.marks.length; i++) {
		const m = pool.marks[i]!;
		if (m.retired === Infinity) continue;
		if (wreckFade(m, now) <= 0) {
			slot = i;
			break;
		}
		if (slot < 0 || m.retired < pool.marks[slot]!.retired) slot = i;
	}
	// Every slot kept (a pool with no retiring room): the oldest goes.
	if (slot < 0)
		pool.marks.forEach((m, i) => {
			if (slot < 0 || m.born < pool.marks[slot]!.born) slot = i;
		});
	Object.assign(pool.marks[slot]!, mark);
	return pool.marks[slot]!;
}

/** Floats a mark takes in the instance buffer (render/wreckScorchView): the matrix slot's four vec4s. */
export const WRECK_SCORCH_STRIDE = 16;

/**
 * Writes the marks showing at `now` into `out`, WRECK_SCORCH_STRIDE floats
 * each: centre and size, edge axis and fade, normal and birth, and the face's
 * rectangle. Returns how many it wrote.
 */
export function writeWreckScorches(pool: WreckScorchPool, now: number, out: Float32Array): number {
	let n = 0;
	for (const m of pool.marks) {
		const fade = wreckFade(m, now);
		if (fade <= 0 || now < m.born) continue;
		const o = n * WRECK_SCORCH_STRIDE;
		if (o + WRECK_SCORCH_STRIDE > out.length) break;
		out[o] = m.x;
		out[o + 1] = m.y;
		out[o + 2] = m.z;
		out[o + 3] = m.size;
		out[o + 4] = m.tx;
		out[o + 5] = m.ty;
		out[o + 6] = m.tz;
		out[o + 7] = fade;
		out[o + 8] = m.nx;
		out[o + 9] = m.ny;
		out[o + 10] = m.nz;
		out[o + 11] = m.born;
		out[o + 12] = m.u0;
		out[o + 13] = m.u1;
		out[o + 14] = m.v0;
		out[o + 15] = m.v1;
		n++;
	}
	return n;
}
