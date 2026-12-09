import { describe, expect, it } from 'vitest';
import {
	createHealth,
	DAMAGE,
	healthFraction,
	hitMany,
	hitTarget,
	isDown,
	isSmoking,
	TIERS,
	type Health
} from './damage';

/** Lands `n` hits of `damage` on a fresh target of `tier`, returning every event in order. */
function volley(tier: keyof typeof TIERS, damage: number, n: number) {
	let health: Health = createHealth(tier);
	const events: string[] = [];
	for (let i = 0; i < n; i++) {
		const hit = hitTarget(health, damage);
		health = hit.health;
		events.push(hit.event ?? 'none');
	}
	return { health, events };
}

describe('enemy health: hidden hits-to-kill (#227, #235 verdict B)', () => {
	it('starts every tier whole, with the card’s numbers', () => {
		expect(TIERS).toEqual({ grunt: 6, heavy: 18, leader: 60, breakable: 1 });
		for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
			const health = createHealth(tier);
			expect(health.left).toBe(TIERS[tier]);
			expect(health.max).toBe(TIERS[tier]);
			expect(healthFraction(health)).toBe(1);
			expect(isDown(health)).toBe(false);
			expect(isSmoking(health)).toBe(false);
		}
	});

	it('gives the gun and the missiles their weights: a round is 1, a missile 6', () => {
		expect(DAMAGE).toEqual({ round: 1, missile: 6 });
	});

	it('pops a grunt to a six-round burst, smoking from the third', () => {
		const { health, events } = volley('grunt', DAMAGE.round, 6);
		expect(events).toEqual(['hit', 'hit', 'smoking', 'hit', 'hit', 'killed']);
		expect(isDown(health)).toBe(true);
		expect(healthFraction(health)).toBe(0);
	});

	it('pops a grunt to one missile', () => {
		expect(volley('grunt', DAMAGE.missile, 1).events).toEqual(['killed']);
	});

	it('takes three missiles to pop a heavy, smoking after the second', () => {
		expect(volley('heavy', DAMAGE.missile, 3).events).toEqual(['hit', 'smoking', 'killed']);
	});

	it('breaks a city breakable to one round', () => {
		expect(volley('breakable', DAMAGE.round, 1).events).toEqual(['killed']);
	});

	it('ignores hits on a target that is already down, so a kill fires once', () => {
		const { events, health } = volley('grunt', DAMAGE.missile, 3);
		expect(events).toEqual(['killed', 'none', 'none']);
		expect(health.left).toBe(0);
	});

	it('ignores a hit of nothing', () => {
		const hit = hitTarget(createHealth('grunt'), 0);
		expect(hit.event).toBeNull();
		expect(hit.health.left).toBe(6);
	});

	it('scores 0 to 1 for the enemy AI (#192)', () => {
		const { health } = volley('leader', DAMAGE.missile, 5);
		expect(healthFraction(health)).toBeCloseTo(0.5, 9);
		expect(isSmoking(health)).toBe(true);
	});
});

describe('hitMany (#221)', () => {
	it('lands each hit in turn, with its event', () => {
		const out = hitMany(createHealth('leader'), 12, DAMAGE.missile);
		expect(out.health.left).toBe(0);
		expect(out.events).toHaveLength(10);
		expect(out.events.at(-1)).toBe('killed');
		expect(out.events).toContain('smoking');
	});

	it('never takes it below the floor, but every hit at the floor still flashes', () => {
		const out = hitMany(createHealth('leader'), 12, DAMAGE.missile, 1);
		expect(out.health.left).toBe(1);
		expect(out.events).toHaveLength(12);
		expect(out.events).not.toContain('killed');
		expect(out.events.slice(-2)).toEqual(['hit', 'hit']);
	});
});
