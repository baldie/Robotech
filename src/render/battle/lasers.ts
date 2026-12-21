// Laser volleys in the backdrop battle (#2236, in place of #197's missile
// salvos): thin beams between the two sides. Each beam is at full length on
// its first visible frame, both ends fixed, and fades evenly along its whole
// length until it is gone: no travelling tip, no shrinking tail. Backdrop
// only: the player's own weapons are elsewhere.
//
// Engine-free, so the schedule and the fade are tested in node; effects.ts
// draws them on the fire shell, all motion in the vertex shader off the one
// battle clock, which the visual capture's fake clock steps (#107).
//
// Who fires what (Canon.md, "Lasers in the battle"): the Zentraedi flagship
// class carries about 200 beam turrets, so the Zentraedi volleys leave a
// warship's hull and land on the RDF side of the front; the RDF's rise from its
// side, where its tracer fire comes from (plan.ts), and land on the warships.
import { seededRandom } from '../sky/starfield';
import { normalize, type Vec3 } from '../vec3';
import {
	tangents,
	TRACER_HALF_WIDTH,
	ZENTRAEDI_FIRE,
	type BattleFront,
	type BattleLook,
	type BattlePlan
} from './plan';

// `view`: `?lasers=off` draws none; anything else draws them. Only the distant backdrop shows them.
export function pickLasers(search: string): boolean {
	return new URLSearchParams(search).get('lasers')?.trim().toLowerCase() !== 'off';
}

/** The battle shader clock's wrap, in seconds (index.ts wrapTime). */
export const SHADER_CLOCK = 600;
/** Seconds a beam takes to fade from full to nothing. */
export const LASER_LIFE = 0.5;
/** Hard cap on beams across the whole battle. */
export const MAX_LASERS = 64;
/** Beams in one volley; a low-power device gets half. */
export const SHOTS_PER_VOLLEY = 6;
/** Volleys a front fires, unless the front says otherwise; RDF and Zentraedi alternate. */
export const VOLLEYS_PER_FRONT = 2;
/**
 * Where each front's first volley is when the battle starts, in seconds since
 * its first beam: the opening view and the deck shot both catch a beam fading
 * rather than waiting seconds for the first.
 */
export const FIRST_VOLLEY_AT = 0.1;

/** Beam colours: the RDF's warm, the Zentraedi's their pink (plan.ts gun colours). */
const RDF_BEAM: Vec3 = [1, 0.86, 0.45];
export const ZENTRAEDI_BEAM: Vec3 = ZENTRAEDI_FIRE;

export type Side = 'rdf' | 'zentraedi';

export interface ShotSpec {
	/** Seconds after the volley opens that this beam fires. */
	readonly delay: number;
	/** Where it lands: a unit direction. */
	readonly to: Vec3;
}

export interface VolleySpec {
	readonly side: Side;
	/** The gun: a unit direction. */
	readonly from: Vec3;
	/** Seconds between this gun's volleys, and where it is in the cycle at time 0 (0-1). */
	readonly period: number;
	readonly phase: number;
	readonly shots: readonly ShotSpec[];
	readonly color: Vec3;
	/** Beam half-width in pixels at 800 px of render height (#74: thin lines). */
	readonly width: number;
}

/** Seconds since this beam fired, in the gun's current cycle; negative before. */
export function shotClock(
	volley: Pick<VolleySpec, 'period' | 'phase'>,
	shot: Pick<ShotSpec, 'delay'>,
	time: number
): number {
	const cycle = time / volley.period + volley.phase;
	return (cycle - Math.floor(cycle)) * volley.period - shot.delay;
}

/** How bright a beam still is, by seconds since it fired: full at once, then evenly down to 0. */
export function laserFade(since: number): number {
	if (since < 0 || since >= LASER_LIFE) return 0;
	return 1 - since / LASER_LIFE;
}

/**
 * What the laser vertex shader in effects.ts draws for one vertex of a beam:
 * where along the beam it sits (0 the gun, 1 the target) and how bright it is.
 * `end` is the vertex's end of the quad, 0 or 1. Null when the beam is hidden.
 * The place is the vertex's own end at every moment, and the brightness is the
 * same at both ends, so the beam neither grows nor shrinks, and fades evenly.
 */
export function laserVertex(since: number, end: 0 | 1): { along: number; fade: number } | null {
	const fade = laserFade(since);
	return fade > 0 ? { along: end, fade } : null;
}

const DEG = Math.PI / 180;

export interface LaserOptions {
	/** Half the beams on a low-power device (devices/phone.ts isLowPower). */
	readonly lowPower: boolean;
}

/**
 * The volleys for a look. Its own random stream, so the rest of the battle
 * lays out exactly as it does without them, and `?lasers=off` only removes them.
 */
export function generateLasers(
	look: BattleLook,
	plan: BattlePlan,
	{ lowPower }: LaserOptions,
	seed = 0x1a5e2
): VolleySpec[] {
	const rnd = seededRandom(seed);
	const volleys: VolleySpec[] = [];
	let budget = MAX_LASERS;
	for (const front of look.fronts) {
		const others = look.fronts.filter((f) => f !== front);
		// This front's warships: those nearer its centre than any other front's.
		const ships = plan.ships.filter((ship) =>
			others.every((o) => dot(ship.direction, front.centre) > dot(ship.direction, o.centre))
		);
		const count = front.volleys ?? VOLLEYS_PER_FRONT;
		const perVolley = lowPower ? Math.ceil(SHOTS_PER_VOLLEY / 2) : SHOTS_PER_VOLLEY;
		// The budget counts full volleys either way, so a low-power device fires
		// from the same guns on the same schedule, only fewer beams.
		for (let s = 0; s < count && budget >= SHOTS_PER_VOLLEY; s++) {
			const side: Side = s % 2 === 0 ? 'rdf' : 'zentraedi';
			const volley = generateVolley(front, ships, side, s, rnd);
			if (!volley) continue;
			volleys.push({ ...volley, shots: volley.shots.slice(0, perVolley) });
			budget -= SHOTS_PER_VOLLEY;
		}
	}
	return volleys;
}

function generateVolley(
	front: BattleFront,
	ships: BattlePlan['ships'],
	side: Side,
	index: number,
	rnd: () => number
): VolleySpec | null {
	const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();
	const centre = front.centre;
	const [right, up] = tangents(centre);
	const [spreadX, spreadY] = front.spread;
	const at = (x: number, y: number): Vec3 =>
		normalize(add(centre, add(scale(right, Math.tan(x * DEG)), scale(up, Math.tan(y * DEG)))));
	/** A direction nudged by degrees across and up its own tangent plane. */
	const nudge = (d: Vec3, x: number, y: number): Vec3 => {
		const [r, u] = tangents(d);
		return normalize(add(d, add(scale(r, Math.tan(x * DEG)), scale(u, Math.tan(y * DEG)))));
	};
	// The nearest ship first: the hero, which plan.ts puts last.
	const byNearness = [...ships].reverse();
	const ship = byNearness[Math.floor(index / 2) % Math.max(1, byNearness.length)];
	if (!ship) return null;
	const reach = Math.min(3, ship.size * 0.25);
	let from: Vec3, target: Vec3, scatter: number;
	if (side === 'zentraedi') {
		// A beam turret along the hull, firing at the RDF side of the front.
		from = nudge(ship.direction, between(-reach, reach), between(-0.5, 0.5));
		target = at(between(-0.95, -0.4) * spreadX, between(-0.6, 0.6) * spreadY);
		scatter = 3;
	} else {
		// The RDF's side, where its tracers come from, onto a warship's hull.
		from = at(between(-1, -0.55) * spreadX, between(-0.7, 0.3) * spreadY);
		target = nudge(ship.direction, between(-reach, reach) * 0.5, between(-0.3, 0.3));
		scatter = 1.5;
	}
	const shots: ShotSpec[] = [];
	const stagger = between(0.12, 0.2);
	for (let m = 0; m < SHOTS_PER_VOLLEY; m++) {
		shots.push({
			delay: m === 0 ? 0 : m * stagger + between(0, 0.05),
			to: nudge(target, between(-scatter, scatter), between(-scatter, scatter) * 0.6)
		});
	}
	const longest = Math.max(...shots.map((s) => s.delay)) + LASER_LIFE;
	// A whole number of volleys in the shader clock's 600 s (index.ts wrapTime),
	// so nothing on screen jumps when it wraps. Rounding only shortens the wait
	// by a fraction of one period, never below the volley's own length.
	const raw = Math.max(between(3, 5.5), longest + 0.5);
	const period = SHADER_CLOCK / Math.floor(SHADER_CLOCK / raw);
	return {
		side,
		from,
		period,
		phase: index === 0 ? FIRST_VOLLEY_AT / period : rnd(),
		shots,
		color: side === 'rdf' ? RDF_BEAM : ZENTRAEDI_BEAM,
		width: between(TRACER_HALF_WIDTH[0], TRACER_HALF_WIDTH[1])
	};
}

function add(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a: Vec3, s: number): Vec3 {
	return [a[0] * s, a[1] * s, a[2] * s];
}
function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
