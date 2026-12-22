import { describe, expect, it } from 'vitest';
import { add, length, scale, sub, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { collideCraft, driftOn, ramDamage, RAM, type RamBody, type RamTuning } from './ram';

const DT = STEP_MS / 1000;
const zero: Vec3 = { x: 0, y: 0, z: 0 };
const distance = (a: Vec3, b: Vec3) => length(sub(a, b));

interface Flier {
	position: Vec3;
	/** Its own velocity: the flight model's, never changed by a bounce. */
	velocity: Vec3;
	/** The bounce's, decaying. */
	drift: Vec3;
	mass: number;
	radius: number;
}

/**
 * Two craft flown straight at each other for `n` steps: the closest they came,
 * every contact's hit (one per cooldown), and where they ended up.
 */
function fly(a: Flier, b: Flier, n: number, t: RamTuning = RAM) {
	let closest = Infinity;
	const hits: { closing: number; atMs: number }[] = [];
	let lastHitAt = -Infinity;
	for (let i = 0; i < n; i++) {
		const atMs = i * STEP_MS;
		const a0 = a.position;
		const b0 = b.position;
		a.drift = driftOn(a.drift, STEP_MS, t);
		b.drift = driftOn(b.drift, STEP_MS, t);
		const a1 = add(a0, scale(add(a.velocity, a.drift), DT));
		const b1 = add(b0, scale(add(b.velocity, b.drift), DT));
		const bodyA: RamBody = { from: a0, to: a1, mass: a.mass, radius: a.radius };
		const bodyB: RamBody = { from: b0, to: b1, mass: b.mass, radius: b.radius };
		const contact = collideCraft(bodyA, bodyB, STEP_MS);
		a.position = a1;
		b.position = b1;
		if (contact) {
			a.position = add(a1, contact.a.push);
			b.position = add(b1, contact.b.push);
			a.drift = add(a.drift, contact.a.kick);
			b.drift = add(b.drift, contact.b.kick);
			if (contact.closing > t.minClosing && atMs - lastHitAt >= t.cooldownMs) {
				hits.push({ closing: contact.closing, atMs });
				lastHitAt = atMs;
			}
		}
		closest = Math.min(closest, distance(a.position, b.position));
	}
	return { closest, hits, a, b };
}

const veritech = (position: Vec3, velocity: Vec3): Flier => ({
	position,
	velocity,
	drift: { ...zero },
	mass: RAM.craftMass,
	radius: 7
});
const queadluun = (position: Vec3, velocity: Vec3): Flier => ({
	position,
	velocity,
	drift: { ...zero },
	mass: RAM.foeMass,
	radius: RAM.foeRadius
});

describe('craft against craft in space (#903)', () => {
	it('bounces two craft on a head-on course apart, and never lets them overlap', () => {
		const a = veritech({ x: 0, y: 0, z: -100 }, { x: 0, y: 0, z: 200 });
		const b = queadluun({ x: 0, y: 0, z: 100 }, { x: 0, y: 0, z: -110 });
		const before = a.velocity.z - b.velocity.z;
		// Only for the moment of contact: afterwards they would fly on into each other.
		const run = fly(a, b, 45);
		expect(run.closest).toBeGreaterThanOrEqual(7 + RAM.foeRadius - 1e-6);
		// Each was pushed back along the line between them.
		expect(run.a.drift.z).toBeLessThan(0);
		expect(run.b.drift.z).toBeGreaterThan(0);
		// After the bounce the gap is opening again.
		const after = run.a.velocity.z + run.a.drift.z - (run.b.velocity.z + run.b.drift.z);
		expect(before).toBeGreaterThan(0);
		expect(after).toBeLessThan(0);
	});

	it('pushes the lighter craft the farther: the push is split by mass', () => {
		const a = veritech({ x: 0, y: 0, z: -40 }, { x: 0, y: 0, z: 150 });
		const b = queadluun({ x: 0, y: 0, z: 40 }, { x: 0, y: 0, z: -150 });
		let kickA = 0;
		let kickB = 0;
		for (let i = 0; i < 30 && !kickA; i++) {
			const a1 = add(a.position, scale(a.velocity, DT));
			const b1 = add(b.position, scale(b.velocity, DT));
			const c = collideCraft(
				{ from: a.position, to: a1, mass: a.mass, radius: a.radius },
				{ from: b.position, to: b1, mass: b.mass, radius: b.radius },
				STEP_MS
			);
			a.position = a1;
			b.position = b1;
			if (c) {
				kickA = Math.hypot(c.a.kick.x, c.a.kick.y, c.a.kick.z);
				kickB = Math.hypot(c.b.kick.x, c.b.kick.y, c.b.kick.z);
				// Momentum is kept: each takes the same impulse.
				expect(kickA * a.mass).toBeCloseTo(kickB * b.mass, 3);
			}
		}
		expect(kickA).toBeGreaterThan(kickB);
		expect(kickA / kickB).toBeCloseTo(RAM.foeMass / RAM.craftMass, 5);
	});

	it('counts one contact once: a single shield hit for both, however long they touch', () => {
		// The Veritech overtakes slowly from behind and keeps pressing into it.
		const a = veritech({ x: 0, y: 0, z: -30 }, { x: 0, y: 0, z: 140 });
		const b = queadluun({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 110 });
		const run = fly(a, b, Math.round(RAM.cooldownMs / STEP_MS) - 1);
		expect(run.hits).toHaveLength(1);
		expect(run.closest).toBeGreaterThanOrEqual(7 + RAM.foeRadius - 1e-6);
	});

	it('catches a contact a fast pass would step straight through', () => {
		// 600 m/s closing is 10 m a step, close to the 13 m the two spheres span.
		const a = veritech({ x: 0, y: 0, z: -12 }, { x: 0, y: 0, z: 320 });
		const b = queadluun({ x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: -320 });
		const run = fly(a, b, 3);
		expect(run.hits).toHaveLength(1);
		expect(run.a.position.z).toBeLessThan(run.b.position.z);
	});

	it('misses two craft that pass wide of each other', () => {
		const a = veritech({ x: 0, y: 0, z: -100 }, { x: 0, y: 0, z: 200 });
		const b = queadluun({ x: 20, y: 0, z: 100 }, { x: 0, y: 0, z: -110 });
		expect(fly(a, b, 120).hits).toHaveLength(0);
	});

	it('scales the damage with closing speed: a bump does little, a head-on ram a lot', () => {
		const bump = ramDamage(15);
		const ram = ramDamage(310);
		expect(bump.craft).toBeLessThan(0.1);
		expect(bump.foe).toBeLessThan(0.05);
		expect(ram.craft).toBeGreaterThan(bump.craft * 5);
		expect(ram.foe).toBeGreaterThan(bump.foe * 5);
		expect(ramDamage(10_000)).toEqual(ramDamage(RAM.fullSpeed));
		expect(ramDamage(0)).toEqual({ craft: 0, foe: 0 });
	});

	it('never makes ramming a better weapon than the guns', async () => {
		const { GUN } = await import('../gun/gun');
		const { DAMAGE } = await import('../combat/damage');
		// The gun pod's damage per second, held on target.
		const gun = (GUN.roundsPerMinute / 60) * DAMAGE.round;
		// Ramming at its hardest, once a cooldown, every cooldown.
		const ram = ramDamage(RAM.fullSpeed).foe * (1000 / RAM.cooldownMs);
		expect(ram).toBeLessThan(gun / 2);
	});

	it('bounces the Veritech off a capital ship as off a wall, which does not move', () => {
		const a = veritech({ x: 0, y: 0, z: -100 }, { x: 0, y: 0, z: 200 });
		const wall: Flier = {
			position: { x: 0, y: 0, z: 100 },
			velocity: { ...zero },
			drift: { ...zero },
			mass: Infinity,
			radius: 80
		};
		const run = fly(a, wall, 60);
		expect(run.b.position).toEqual({ x: 0, y: 0, z: 100 });
		expect(run.b.drift).toEqual(zero);
		expect(run.closest).toBeGreaterThanOrEqual(87 - 1e-6);
		// Bounced back at about the restitution share of its speed in.
		expect(run.hits).toHaveLength(1);
		expect(run.hits[0]!.closing).toBeCloseTo(200, 0);
	});

	it('lets the bounce fade', () => {
		let drift: Vec3 = { x: 0, y: 0, z: -100 };
		for (let i = 0; i < 120; i++) drift = driftOn(drift, STEP_MS);
		expect(Math.abs(drift.z)).toBeLessThan(1);
		expect(sub(driftOn(zero, STEP_MS), zero)).toEqual(zero);
	});
});
