// Missile salvos in the backdrop battle (#197): swarms that arc between the
// two sides on curling smoke trails and end in small explosions. Backdrop
// only: the player's own weapons stay cut (CutList.md, 2026-12-04).
//
// Engine-free, so the schedule and the arcs are tested in node; effects.ts
// draws them on the fire shell, all motion in the vertex shader off the one
// battle clock, which the visual capture's fake clock steps (#107).
//
// Who fires what (Canon.md, "Missiles in the battle"): the SDF-1 carries 48
// ten-tube defensive missile launcher boxes, and the Zentraedi flagship class
// carries missile turrets. The RDF's salvos rise from its side of the front,
// where its tracer fire comes from (plan.ts), and land on the Zentraedi
// warships; the Zentraedi salvos leave a warship's hull and land on the RDF side.
import { seededRandom } from '../sky/starfield';
import { normalize, type Vec3 } from '../vec3';
import { tangents, type BattleFront, type BattleLook, type BattlePlan } from './plan';

/** `?salvos=off` draws none, as before #197; anything else draws them. */
export function pickSalvos(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('salvos')?.trim().toLowerCase() !== 'off';
}

/** The battle shader clock's wrap, in seconds (index.ts wrapTime). */
export const SHADER_CLOCK = 600;
/** Seconds a puff of smoke lasts after the missile has passed it. */
export const SMOKE_LIFE = 2.2;
/** Seconds a missile's impact burst lasts. */
export const IMPACT_LIFE = 0.5;
/** Hard cap on missiles in flight across the whole battle. */
export const MAX_MISSILES = 64;
/** Missiles in one salvo; a low-power device gets half. */
export const MISSILES_PER_SALVO = 8;
/** Salvos a front fires from, unless the front says otherwise; RDF and Zentraedi alternate. */
export const SALVOS_PER_FRONT = 2;
/**
 * Where each front's first salvo is in its flight when the battle starts, in
 * seconds since launch: the opening view and the deck shot both catch it in
 * the air rather than waiting seconds for the first launch.
 */
export const FIRST_SALVO_AT = 0.9;

/** Missile head colours: the RDF's warm, the Zentraedi's their pink (plan.ts gun colours). */
const RDF_HEAD: Vec3 = [1, 0.9, 0.55];
export const ZENTRAEDI_HEAD: Vec3 = [1, 0.5, 0.8];

export type Side = 'rdf' | 'zentraedi';

export interface MissileSpec {
	/** Seconds after the salvo fires that this missile leaves its rail. */
	readonly delay: number;
	/** Seconds from launch to impact. */
	readonly flight: number;
	/** Where it lands: a unit direction. */
	readonly to: Vec3;
	/** Its arc's control point, a unit-shell offset direction (not normalised). */
	readonly ctrl: Vec3;
	/** The curl: a unit-shell offset at full swing, how many swings, and where they start. */
	readonly curl: Vec3;
	readonly curlFreq: number;
	readonly curlPhase: number;
}

export interface SalvoSpec {
	readonly side: Side;
	/** The launcher: a unit direction. */
	readonly from: Vec3;
	/** Seconds between this launcher's salvos, and where it is in the cycle at time 0 (0-1). */
	readonly period: number;
	readonly phase: number;
	readonly missiles: readonly MissileSpec[];
	readonly color: Vec3;
	/** Smoke half-width in pixels at 800 px of render height. */
	readonly smokeWidth: number;
	/** Impact radius in pixels at 800 px of render height. */
	readonly impactSize: number;
}

/** Seconds since this missile left its rail, in the launcher's current cycle; negative before. */
export function missileClock(
	salvo: Pick<SalvoSpec, 'period' | 'phase'>,
	missile: Pick<MissileSpec, 'delay'>,
	time: number
): number {
	const cycle = time / salvo.period + salvo.phase;
	return (cycle - Math.floor(cycle)) * salvo.period - missile.delay;
}

/**
 * The stretch of the arc the trail covers, as arc parameters 0-1: the head
 * (the missile, or the impact once it has landed) and the tail, a smoke life
 * behind it. Null when there is nothing to draw.
 */
export function trailSpan(since: number, flight: number): { head: number; tail: number } | null {
	if (since < 0 || since >= flight + SMOKE_LIFE) return null;
	return {
		head: Math.min(since / flight, 1),
		tail: Math.min(Math.max((since - SMOKE_LIFE) / flight, 0), 1)
	};
}

/** How thick a puff of smoke still is, by its age in seconds. */
export function smokeFade(age: number): number {
	if (age < 0 || age >= SMOKE_LIFE) return 0;
	return (1 - age / SMOKE_LIFE) ** 1.5;
}

/**
 * A point on a missile's arc, as a unit direction: a quadratic curve through
 * its control point, plus a curl that swings either side and dies away at
 * both ends. The salvo vertex shaders in effects.ts compute the same.
 */
export function arcPoint(
	from: Vec3,
	ctrl: Vec3,
	to: Vec3,
	curl: Vec3,
	curlFreq: number,
	curlPhase: number,
	u: number
): [number, number, number] {
	const a = (1 - u) * (1 - u),
		b = 2 * u * (1 - u),
		c = u * u;
	const swing = Math.sin(2 * Math.PI * curlFreq * u + curlPhase) * 4 * u * (1 - u);
	return normalize([
		a * from[0] + b * ctrl[0] + c * to[0] + curl[0] * swing,
		a * from[1] + b * ctrl[1] + c * to[1] + curl[1] * swing,
		a * from[2] + b * ctrl[2] + c * to[2] + curl[2] * swing
	]);
}

const DEG = Math.PI / 180;

export interface SalvoOptions {
	/** Half the missiles on a low-power device (devices/phone.ts isLowPower). */
	readonly lowPower: boolean;
}

/**
 * The salvos for a look. Its own random stream, so the rest of the battle
 * lays out exactly as it did before #197, and `?salvos=off` only removes them.
 */
export function generateSalvos(
	look: BattleLook,
	plan: BattlePlan,
	{ lowPower }: SalvoOptions,
	seed = 0x5a1f0
): SalvoSpec[] {
	const rnd = seededRandom(seed);
	const salvos: SalvoSpec[] = [];
	let budget = MAX_MISSILES;
	for (const front of look.fronts) {
		const others = look.fronts.filter((f) => f !== front);
		// This front's warships: those nearer its centre than any other front's.
		const ships = plan.ships.filter((ship) =>
			others.every((o) => dot(ship.direction, front.centre) > dot(ship.direction, o.centre))
		);
		const count = front.salvos ?? SALVOS_PER_FRONT;
		const perSalvo = lowPower ? Math.ceil(MISSILES_PER_SALVO / 2) : MISSILES_PER_SALVO;
		// The budget counts full salvos either way, so a low-power device fires
		// from the same launchers on the same schedule, only with fewer missiles.
		for (let s = 0; s < count && budget >= MISSILES_PER_SALVO; s++) {
			const side: Side = s % 2 === 0 ? 'rdf' : 'zentraedi';
			const salvo = generateSalvo(front, ships, side, s, rnd);
			if (!salvo) continue;
			salvos.push({ ...salvo, missiles: salvo.missiles.slice(0, perSalvo) });
			budget -= MISSILES_PER_SALVO;
		}
	}
	return salvos;
}

function generateSalvo(
	front: BattleFront,
	ships: BattlePlan['ships'],
	side: Side,
	index: number,
	rnd: () => number
): SalvoSpec | null {
	const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();
	const centre = front.centre;
	const [right, up] = tangents(centre);
	const [spreadX, spreadY] = front.spread;
	const k = front.scale;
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
		// A missile turret along the hull, at a spot on the RDF side of the front.
		from = nudge(ship.direction, between(-reach, reach), between(-0.5, 0.5));
		target = at(between(-0.95, -0.4) * spreadX, between(-0.6, 0.6) * spreadY);
		scatter = 3;
	} else {
		// The RDF's side, where its tracers come from, onto a warship's hull.
		from = at(between(-1, -0.55) * spreadX, between(-0.7, 0.3) * spreadY);
		target = nudge(ship.direction, between(-reach, reach) * 0.5, between(-0.3, 0.3));
		scatter = 1.5;
	}
	const chord = Math.acos(Math.min(1, dot(from, target)));
	// Lofted: the swarm climbs (or dives) away from the straight line, then converges.
	const loft = (rnd() < 0.7 ? 1 : -1) * between(0.18, 0.32);
	const mid = normalize(add(from, target));
	const along = normalize(sub(target, from));
	const across = normalize(cross(mid, along));
	const missiles: MissileSpec[] = [];
	const stagger = between(0.07, 0.12);
	for (let m = 0; m < MISSILES_PER_SALVO; m++) {
		const to = nudge(target, between(-scatter, scatter), between(-scatter, scatter) * 0.6);
		// Each missile its own bend, so the salvo fans out of the launcher.
		const bend = Math.tan(chord * (loft + between(-0.12, 0.12)));
		missiles.push({
			delay: m === 0 ? 0 : m * stagger + between(0, 0.04),
			flight: between(2.4, 3.3),
			to,
			ctrl: add(mid, scale(across, bend)),
			curl: scale(across, Math.tan(between(0.25, 0.7) * k * DEG)),
			curlFreq: between(1.2, 2.6),
			curlPhase: rnd() * 2 * Math.PI
		});
	}
	const longest = Math.max(...missiles.map((m) => m.delay + m.flight));
	// A whole number of salvos in the shader clock's 600 s (index.ts wrapTime),
	// so nothing in flight jumps when it wraps. Rounding only shortens the wait
	// by a fraction of one period, never below the salvo's own length.
	const raw = Math.max(between(7, 11), longest + SMOKE_LIFE + 0.5);
	const period = SHADER_CLOCK / Math.floor(SHADER_CLOCK / raw);
	return {
		side,
		from,
		period,
		phase: index === 0 ? FIRST_SALVO_AT / period : rnd(),
		missiles,
		color: side === 'rdf' ? RDF_HEAD : ZENTRAEDI_HEAD,
		smokeWidth: between(1.1, 1.4),
		impactSize: between(5, 8) * k
	};
}

function add(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale(a: Vec3, s: number): Vec3 {
	return [a[0] * s, a[1] * s, a[2] * s];
}
function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
