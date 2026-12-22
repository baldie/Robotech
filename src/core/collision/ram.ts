/**
 * Craft against craft in space (#903): the Veritech and the intruder hit and
 * bounce off each other instead of flying through. Before this the only thing
 * the craft collided with in space was the SDF-1's hull (graze.ts); the
 * intruder flew its own path (mission/sequencer) and nothing ever tested the
 * two against each other.
 *
 * Each craft is a sphere. A step's motion is swept, so a head-on pass at
 * several hundred metres a second cannot step through; on contact the two are
 * pushed apart until they only touch (split by mass), and the closing speed
 * along the line between them is turned around by an impulse, also split by
 * mass. Neither flight model has a velocity to change (the arcade model flies
 * down the nose; the intruder flies a path), so the impulse is a drift each
 * carries on top of its own motion, fading in `driftTau`. A body of infinite
 * mass is a wall: a capital ship, which never moves.
 *
 * What the hit costs is `ramDamage`: by closing speed, and never as much as
 * the guns do in the same time (the issue's rule: ramming is not a weapon).
 *
 * Engine-free. Every value is a starting guess, to be dialled in by feel.
 */
import { add, decay, dot, length, scale, sub, type Vec3 } from '../math';

export interface RamTuning {
	/** The VF-1's mass, kg: about 13.25 t empty (Macross Compendium's VF-1 specification). */
	craftMass: number;
	/** The intruder's, kg: the Queadluun-Rau's 32,500 kg (Canon.md). */
	foeMass: number;
	/** The intruder's collision sphere, m: as the gun's target radius (gun/gun.ts). */
	foeRadius: number;
	/** How much of the closing speed comes back as the bounce, 0-1. */
	restitution: number;
	/** The bounce's drift falls to 1/e in this long, seconds. */
	driftTau: number;
	/** A knocked intruder eases back onto its own course in this long, seconds. */
	returnTau: number;
	/** One contact counts once: no second hit inside this long, ms. */
	cooldownMs: number;
	/** Slower than this closing, m/s, they touch without a hit. */
	minClosing: number;
	/** At this closing speed, m/s, and over, the hit is at full weight. */
	fullSpeed: number;
	/** The player's shield drained at full weight, in hits (a fifth of the shield each). */
	craftDamage: number;
	/** The intruder's health taken at full weight, in hits (core/combat/damage). */
	foeDamage: number;
	/** The Veritech's nose knocked off the contact at full weight, degrees. */
	knockDeg: number;
}

export const RAM: RamTuning = {
	craftMass: 13_250,
	foeMass: 32_500,
	foeRadius: 7,
	restitution: 0.5,
	driftTau: 0.4,
	returnTau: 1.5,
	cooldownMs: 600,
	minClosing: 1,
	// About a head-on pass: the fighter's 200 m/s top speed and the intruder's 110.
	fullSpeed: 300,
	craftDamage: 1,
	// Four of the pod's rounds (DAMAGE.round, 1/8): a fifth of a second on the trigger.
	foeDamage: 0.5,
	knockDeg: 25
};

/** One craft over one step: where it was and where it has flown to, its mass and size. */
export interface RamBody {
	readonly from: Vec3;
	readonly to: Vec3;
	/** kg; Infinity for a wall. */
	readonly mass: number;
	readonly radius: number;
}

/** What a contact does to one body: the push out of the other this step, and the bounce's drift added, m/s. */
export interface RamResponse {
	readonly push: Vec3;
	readonly kick: Vec3;
}

export interface RamContact {
	/** Where they touch, on b's surface, at the end of the step. */
	readonly point: Vec3;
	/** Unit, from b toward a. */
	readonly normal: Vec3;
	/** How fast they were closing along `normal`, m/s; 0 when touching but not closing. */
	readonly closing: number;
	readonly a: RamResponse;
	readonly b: RamResponse;
}

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const inverse = (mass: number) => (mass > 0 && Number.isFinite(mass) ? 1 / mass : 0);

/**
 * Two bodies over the same step: null when they never touch, else how each
 * is pushed apart and kicked off the other.
 */
export function collideCraft(
	a: RamBody,
	b: RamBody,
	dtMs: number,
	restitution = RAM.restitution
): RamContact | null {
	const reach = a.radius + b.radius;
	const p0 = sub(a.from, b.from);
	const p1 = sub(a.to, b.to);
	const d = sub(p1, p0);
	const dd = dot(d, d);
	const t = dd > 1e-12 ? Math.min(1, Math.max(0, -dot(p0, d) / dd)) : 1;
	const nearest = add(p0, scale(d, t));
	const gap = length(nearest);
	if (gap >= reach) return null;
	// The line between them where they were closest; dead centre, the way a came in.
	const along = gap > 1e-9 ? nearest : length(p0) > 1e-9 ? p0 : { x: 0, y: 1, z: 0 };
	const normal = scale(along, 1 / length(along));
	const ia = inverse(a.mass);
	const ib = inverse(b.mass);
	const total = ia + ib;
	if (total <= 0) return null;
	const wa = ia / total;
	const wb = ib / total;
	// Out until they only touch, at the end of the step.
	const overlap = Math.max(0, reach - dot(p1, normal));
	const closing = dtMs > 0 ? Math.max(0, -dot(d, normal) / (dtMs / 1000)) : 0;
	// The impulse that turns the closing speed around, `restitution` of it back.
	const j = closing > 0 ? ((1 + Math.min(1, Math.max(0, restitution))) * closing) / total : 0;
	const respond = (sign: number, w: number, i: number): RamResponse =>
		i > 0
			? { push: scale(normal, sign * overlap * w), kick: scale(normal, sign * j * i) }
			: { push: ZERO, kick: ZERO };
	return {
		point: add(b.to, scale(normal, b.radius)),
		normal,
		closing,
		a: respond(1, wa, ia),
		b: respond(-1, wb, ib)
	};
}

/** A bounce's drift after `dtMs`, fading. */
export function driftOn(drift: Vec3, dtMs: number, t: RamTuning = RAM): Vec3 {
	return scale(drift, decay(dtMs, t.driftTau));
}

/** What a hit at `closing` m/s costs each: the player's shield and the intruder's health, in hits. */
export function ramDamage(closing: number, t: RamTuning = RAM): { craft: number; foe: number } {
	const k = Math.min(1, Math.max(0, closing / t.fullSpeed));
	return { craft: t.craftDamage * k, foe: t.foeDamage * k };
}
