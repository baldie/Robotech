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
	VERITECH,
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
		expect(TIERS).toEqual({ grunt: 6, heavy: 18, siege: 36, leader: 60, breakable: 1 });
		for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
			const health = createHealth(tier);
			expect(health.left).toBe(TIERS[tier]);
			expect(health.max).toBe(TIERS[tier]);
			expect(healthFraction(health)).toBe(1);
			expect(isDown(health)).toBe(false);
			expect(isSmoking(health)).toBe(false);
		}
	});

	it('gives the gun and the missiles their weights, cut by David (#638): a round 1/8, a missile 3', () => {
		expect(VERITECH).toEqual({ round: 1 / 8, missile: 1 / 2 });
		expect(DAMAGE).toEqual({ round: 1 / 8, missile: 3, dumbfire: 6 });
		// The dumbfire's blast keeps a missile's weight from before #638.
		expect(DAMAGE.dumbfire).toBe(DAMAGE.missile / VERITECH.missile);
	});

	it('pops a grunt to a 48-round burst, smoking from the 24th', () => {
		const { health, events } = volley('grunt', DAMAGE.round, 48);
		expect(events.indexOf('smoking')).toBe(23);
		expect(events.at(-1)).toBe('killed');
		expect(events.filter((e) => e === 'killed')).toHaveLength(1);
		expect(isDown(health)).toBe(true);
		expect(healthFraction(health)).toBe(0);
		expect(volley('grunt', DAMAGE.round, 47).events).not.toContain('killed');
	});

	it('pops a grunt to two missiles, smoking after the first', () => {
		expect(volley('grunt', DAMAGE.missile, 2).events).toEqual(['smoking', 'killed']);
	});

	it('takes six missiles to pop a heavy, smoking after the third', () => {
		expect(volley('heavy', DAMAGE.missile, 6).events).toEqual([
			'hit',
			'hit',
			'smoking',
			'hit',
			'hit',
			'killed'
		]);
	});

	it('takes 20 missiles or 480 rounds to pop the leader (the boss)', () => {
		expect(volley('leader', DAMAGE.missile, 20).events.at(-1)).toBe('killed');
		expect(volley('leader', DAMAGE.missile, 19).events).not.toContain('killed');
		expect(volley('leader', DAMAGE.round, 480).events.at(-1)).toBe('killed');
		expect(volley('leader', DAMAGE.round, 479).events).not.toContain('killed');
	});

	it('breaks a city breakable to eight rounds', () => {
		expect(volley('breakable', DAMAGE.round, 8).events.at(-1)).toBe('killed');
		expect(volley('breakable', DAMAGE.round, 7).events).not.toContain('killed');
	});

	it('ignores hits on a target that is already down, so a kill fires once', () => {
		const { events, health } = volley('grunt', DAMAGE.missile, 4);
		expect(events).toEqual(['smoking', 'killed', 'none', 'none']);
		expect(health.left).toBe(0);
	});

	it('ignores a hit of nothing', () => {
		const hit = hitTarget(createHealth('grunt'), 0);
		expect(hit.event).toBeNull();
		expect(hit.health.left).toBe(6);
	});

	it('scores 0 to 1 for the enemy AI (#192)', () => {
		const { health } = volley('leader', DAMAGE.missile, 10);
		expect(healthFraction(health)).toBeCloseTo(0.5, 9);
		expect(isSmoking(health)).toBe(true);
	});
});

describe('hitMany (#221)', () => {
	it('lands each hit in turn, with its event', () => {
		const out = hitMany(createHealth('leader'), 24, DAMAGE.missile);
		expect(out.health.left).toBe(0);
		expect(out.events).toHaveLength(20);
		expect(out.events.at(-1)).toBe('killed');
		expect(out.events).toContain('smoking');
	});

	it('never takes it below the floor, but every hit at the floor still flashes', () => {
		const out = hitMany(createHealth('leader'), 24, DAMAGE.missile, 1);
		expect(out.health.left).toBe(1);
		expect(out.events).toHaveLength(24);
		expect(out.events).not.toContain('killed');
		expect(out.events.slice(-2)).toEqual(['hit', 'hit']);
	});
});
