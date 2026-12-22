/**
 * Hop cracks (#804, David on 2026-12-11: "I want the thruster hop and landing
 * cracking concrete and rooftops"). A Battloid that lands a thruster hop
 * (#705, ./hop) drops its whole weight from a height, and the ground takes
 * it: under each foot the street's concrete, or a roof, cracks in a
 * starburst of inked lines. The cracks stay, so a street fight leaves a
 * trail of where it came down.
 *
 * Only the hop's landing: the push off arms it, the next landing cracks,
 * however soft (a hop onto a roof comes down near its peak). A fall off a
 * roof or a step cracks nothing. Cosmetic: no damage to
 * the building under it (#454). Grass does not crack.
 *
 * The pool is a ring with a hard cap, as the bullet holes' (core/gun/holes):
 * two marks a landing, and with every slot taken the next landing takes the
 * oldest's, the last few slots before the write head fading out as the ring
 * turns. No clock fades them: they hold for the run. Marks on a building
 * that comes down go with it (#581).
 *
 * Guardian's hard landings (#1243, David on 2026-12-13: "when the veritech
 * comes down hard on the concrete in guardian mode, it should also leave
 * cracks"): the same marks, from the same pool, when Guardian comes down at
 * GUARDIAN_HARD_SPEED or faster, smaller the softer (`guardianLanding`). A
 * soft landing, a step down, leaves none.
 *
 * Engine-free: render/crackView draws the pool. Standard since David kept
 * them (#1176); `?hopcracks=off` is the kill switch. Size, spread and how many
 * stay are taste guesses (pacing).
 */
import type { Vec3 } from '../math';
import { castSurface, fitFace, type ScorchSurfaces } from '../exhaust/scorch';

/** Marks kept at once, two a landing: 16 landings, 8 on low power. Two triangles each (render/crackView). */
export const CRACK_CAP = 32;
export const CRACK_CAP_LOW_POWER = 16;
/** Half-size (m) of a hard landing's starburst, round one foot. */
export const CRACK_SIZE = 3.4;
/** Metres from the Battloid's centre line to each foot. */
export const FOOT_SPREAD = 2.2;
/** Seconds the lines take to run out from the foot to their tips. */
export const SPREAD_SECONDS = 0.16;
/** With the ring full, the oldest this share of it fades out ahead of the write head. */
export const RETIRE = 0.125;
/** A landing this fast (m/s down) or faster cracks at full size; slower, smaller, never under `MIN_SCALE`. */
const FULL_SPEED = 15;
const MIN_SCALE = 0.7;
/** A face whose normal points up this much is ground (a street, a roof). */
const UP = 0.7;
/** The ground is looked for from this far (m) over the soles, down to as far under them. */
const PROBE = 2;

/**
 * Whether this step's landing cracks, from whether a hop is in the air
 * (`airborne`, carried step to step). The push off arms it; the next
 * landing cracks and disarms it; anything but a Battloid forgets it.
 */
export function hopLanding(
	airborne: boolean,
	step: { readonly hopped?: true; readonly landed: number | null },
	battloid: boolean
): { airborne: boolean; cracks: boolean } {
	if (!battloid) return { airborne: false, cracks: false };
	if (step.hopped) return { airborne: true, cracks: false };
	if (step.landed !== null && airborne) return { airborne: false, cracks: true };
	return { airborne, cracks: false };
}

/** Guardian landing this fast (m/s down) or faster cracks (#1243): a drop of about 5 m. Slower is soft. */
export const GUARDIAN_HARD_SPEED = 10;
/** A Guardian landing this fast cracks at full size (as hard as its thud gets, core/guardian/view landingThud). */
const GUARDIAN_FULL_SPEED = 25;
/** The smallest Guardian crack, as a share of CRACK_SIZE, just over the hard line. */
const GUARDIAN_MIN_SCALE = 0.45;

/**
 * Whether this step's landing is a hard Guardian landing (#1243), read from
 * the core's "landed at" (`step.landed`, m/s down) and the form: the size
 * its cracks take, as a share of CRACK_SIZE, growing with the impact; null
 * for a soft landing, no landing, or any other form (a Battloid's hop has
 * its own, `hopLanding`).
 */
export function guardianLanding(
	step: { readonly landed: number | null },
	form: string | null | undefined
): number | null {
	if (form !== 'guardian' || step.landed === null || !(step.landed >= GUARDIAN_HARD_SPEED))
		return null;
	const t = Math.min(
		1,
		(step.landed - GUARDIAN_HARD_SPEED) / (GUARDIAN_FULL_SPEED - GUARDIAN_HARD_SPEED)
	);
	return GUARDIAN_MIN_SCALE + (1 - GUARDIAN_MIN_SCALE) * t;
}

export interface Crack {
	x: number;
	y: number;
	z: number;
	nx: number;
	ny: number;
	nz: number;
	/** Half-size, metres. */
	size: number;
	/** When it landed, seconds on the cracks' clock. -Infinity: gone (its building fell). */
	born: number;
	/** 0..1, for the shader's rays and its turn. */
	seed: number;
}

export interface CrackPool {
	readonly marks: Crack[];
	readonly cap: number;
	/** The slot the next mark takes: once the ring is full, the oldest. */
	head: number;
	/** Marks laid so far: seeds the look. */
	laid: number;
}

export function createCrackPool(cap: number): CrackPool {
	return { marks: [], cap, head: 0, laid: 0 };
}

/** Takes every mark away (a new run). */
export function clearCracks(pool: CrackPool): void {
	pool.marks.length = 0;
	pool.head = 0;
	pool.laid = 0;
}

/** Takes away every mark `gone` says (those on a building coming down, #581). Returns how many went. */
export function dropCracks(pool: CrackPool, gone: (mark: Crack) => boolean): number {
	let n = 0;
	for (const m of pool.marks)
		if (m.born > -Infinity && gone(m)) {
			m.born = -Infinity;
			n++;
		}
	return n;
}

/** A fixed, well-spread sequence in 0..1 (the golden ratio's). */
const golden = (n: number) => (n * 0.6180339887498949) % 1;

function pushCrack(pool: CrackPool, crack: Omit<Crack, 'seed'>): Crack {
	const seed = golden(++pool.laid);
	let m: Crack;
	if (pool.marks.length < pool.cap) {
		m = { ...crack, seed };
		pool.marks.push(m);
		pool.head = pool.marks.length % pool.cap;
	} else {
		m = pool.marks[pool.head]!;
		Object.assign(m, crack, { seed });
		pool.head = (pool.head + 1) % pool.cap;
	}
	return m;
}

/** How big a landing `speed` m/s down cracks, as a share of CRACK_SIZE. */
export function crackScale(speed: number): number {
	const t = Math.min(1, Math.max(0, speed / FULL_SPEED));
	return MIN_SCALE + (1 - MIN_SCALE) * t;
}

/**
 * A Battloid with its pivot at `at`, its soles `footHeight` under it, lands a
 * hop `speed` m/s down at `now`: each foot, `FOOT_SPREAD` either side along
 * `right` (unit, level), cracks the hard ground under it. `scale` (a share of
 * CRACK_SIZE) overrides the hop's own from `speed` (Guardian's, #1243).
 * Returns the marks laid.
 */
export function crackFeet(
	pool: CrackPool,
	surfaces: ScorchSurfaces,
	at: Vec3,
	footHeight: number,
	right: Vec3,
	speed: number,
	now: number,
	ground: (at: Vec3) => 'grass' | 'concrete',
	scale = crackScale(speed)
): number {
	const sole = at.y - footHeight;
	const size = CRACK_SIZE * scale;
	let n = 0;
	for (const side of [-1, 1]) {
		const from = {
			x: at.x + right.x * FOOT_SPREAD * side,
			y: sole + PROBE,
			z: at.z + right.z * FOOT_SPREAD * side
		};
		const hit = castSurface(surfaces, from, { x: 0, y: -1, z: 0 }, PROBE * 2);
		if (!hit || hit.normal.y < UP) continue;
		if (ground(hit.point) === 'grass') continue;
		const n0 = hit.normal;
		const along = Math.abs(n0.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
		// Kept on its face: shrunk to fit, slid in from the edge.
		const fit = fitFace({ hit, size, strength: 1, along, stretch: 1 });
		const p = fit.hit.point;
		pushCrack(pool, {
			x: p.x,
			y: p.y,
			z: p.z,
			nx: n0.x,
			ny: n0.y,
			nz: n0.z,
			size: fit.size,
			born: now
		});
		n++;
	}
	return n;
}

/**
 * How much of a mark the ring still shows, 0..1: all of it until the ring is
 * full, then the oldest RETIRE share fades out toward the write head, so the
 * slot the next landing takes is already gone.
 */
export function crackFade(pool: CrackPool, slot: number): number {
	if (pool.marks.length < pool.cap) return 1;
	const rank = (slot - pool.head + pool.cap) % pool.cap;
	const span = Math.max(1, Math.round(pool.cap * RETIRE));
	return Math.min(1, rank / span);
}

/** How far the lines have run out from the foot, 0..1, `age` seconds after it landed (the shader mirrors this). */
export function crackReveal(age: number): number {
	if (age <= 0) return 0;
	const t = Math.min(1, age / SPREAD_SECONDS);
	return 1 - (1 - t) * (1 - t);
}

/** Marks showing (not gone with a building, not retired by the ring). Nothing fades them with time. */
export function liveCracks(pool: CrackPool, now: number): number {
	let n = 0;
	for (let i = 0; i < pool.marks.length; i++) {
		const m = pool.marks[i]!;
		if (m.born > -Infinity && m.born <= now && crackFade(pool, i) > 0) n++;
	}
	return n;
}

/**
 * Hop cracks (#804): standard since David kept them (#1176). A `view` switch:
 * `?hopcracks=off` (or `0`, `false`) is the kill switch. Anything else: on.
 */
export function pickHopCracks(search: string): boolean {
	const raw = new URLSearchParams(search).get('hopcracks')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Floats a mark takes in the instance buffer (render/crackView): the matrix slot's four vec4s. */
export const CRACK_STRIDE = 16;

/**
 * Writes the marks still showing into `out`, CRACK_STRIDE floats each: centre
 * and size, normal and seed, birth and the ring's fade. Returns how many.
 */
export function writeCracks(pool: CrackPool, out: Float32Array): number {
	let n = 0;
	for (let i = 0; i < pool.marks.length; i++) {
		const m = pool.marks[i]!;
		if (m.born === -Infinity) continue;
		const ring = crackFade(pool, i);
		if (ring <= 0) continue;
		const o = n * CRACK_STRIDE;
		if (o + CRACK_STRIDE > out.length) break;
		out[o] = m.x;
		out[o + 1] = m.y;
		out[o + 2] = m.z;
		out[o + 3] = m.size;
		out[o + 4] = m.nx;
		out[o + 5] = m.ny;
		out[o + 6] = m.nz;
		out[o + 7] = m.seed;
		out[o + 8] = m.born;
		out[o + 9] = ring;
		out.fill(0, o + 10, o + CRACK_STRIDE);
		n++;
	}
	return n;
}
