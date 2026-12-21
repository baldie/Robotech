import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../vec3';
import { generateBattle, LOOKS, TRACER_HALF_WIDTH } from './plan';
import {
	FIRST_VOLLEY_AT,
	generateLasers,
	LASER_LIFE,
	laserFade,
	laserVertex,
	MAX_LASERS,
	pickLasers,
	SHADER_CLOCK,
	SHOTS_PER_VOLLEY,
	shotClock,
	type VolleySpec
} from './lasers';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function lasersFor(id: 'a' | 'c' | 'd', lowPower = false): VolleySpec[] {
	const look = LOOKS[id];
	return generateLasers(look, generateBattle(look), { lowPower });
}

describe('pickLasers', () => {
	it('is on by default; off removes them', () => {
		expect(pickLasers('')).toBe(true);
		expect(pickLasers('?lasers=on')).toBe(true);
		expect(pickLasers('?lasers=Off')).toBe(false);
		expect(pickLasers('?light=b&lasers=off')).toBe(false);
		expect(pickLasers('?lasers=what')).toBe(true);
	});
});

describe('shotClock', () => {
	const volley = { period: 4, phase: 0.25 };
	it('counts seconds since this beam fired, cycle after cycle', () => {
		const shot = { delay: 0.5 };
		// At time 0 the volley is 1 s into its cycle.
		expect(shotClock(volley, shot, 0)).toBeCloseTo(0.5);
		expect(shotClock(volley, shot, 1)).toBeCloseTo(1.5);
		expect(shotClock(volley, shot, 5)).toBeCloseTo(shotClock(volley, shot, 1));
		// Before it fires in a cycle it is negative: not fired yet.
		expect(shotClock(volley, shot, 3.2)).toBeLessThan(0);
	});
});

describe('a laser beam on screen (#2236)', () => {
	const FRAME = 1 / 60;

	it('is at full length on its first visible frame, both ends fixed, and fades evenly', () => {
		for (const volley of lasersFor('c')) {
			for (const shot of volley.shots) {
				// Step the battle clock a frame at a time across two of this gun's cycles.
				// A beam already on screen as the battle opens is not a shot first seen.
				const frames: { gun: number; target: number; fade: number }[][] = [[]];
				let wasShown = true;
				for (let t = 0; t < volley.period * 2; t += FRAME) {
					const since = shotClock(volley, shot, t);
					const gun = laserVertex(since, 0),
						target = laserVertex(since, 1);
					// Both ends show together or not at all: never one end alone.
					expect(gun === null).toBe(target === null);
					if (!gun || !target) {
						if (wasShown) frames.push([]);
						wasShown = false;
						continue;
					}
					if (t === 0) continue;
					wasShown = true;
					frames[frames.length - 1]!.push({
						gun: gun.along,
						target: target.along,
						fade: gun.fade
					});
					// The same brightness at both ends: no bright tip, no dim tail.
					expect(target.fade).toBe(gun.fade);
				}
				const shots = frames.slice(1).filter((f) => f.length > 0);
				expect(shots.length).toBeGreaterThan(0);
				for (const seen of shots) {
					// Its first visible frame already spans gun to target.
					expect(seen[0]!.gun).toBe(0);
					expect(seen[0]!.target).toBe(1);
					expect(seen[0]!.fade).toBeGreaterThan(0.9);
					// And the ends stay put while it fades.
					for (const frame of seen) {
						expect(frame.gun).toBe(0);
						expect(frame.target).toBe(1);
					}
					// The fade only falls, by the same step each frame: evenly.
					for (let i = 1; i < seen.length; i++) {
						const step = seen[i - 1]!.fade - seen[i]!.fade;
						expect(step).toBeCloseTo(FRAME / LASER_LIFE, 6);
					}
				}
			}
		}
	});

	it('fades from full to nothing over its life', () => {
		expect(laserFade(-0.01)).toBe(0);
		expect(laserFade(0)).toBe(1);
		expect(laserFade(LASER_LIFE / 2)).toBeCloseTo(0.5);
		expect(laserFade(LASER_LIFE)).toBe(0);
		expect(laserVertex(LASER_LIFE, 0)).toBeNull();
	});
});

describe('generateLasers', () => {
	it('fires volleys from both sides, within the beam cap, on every look', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			const volleys = lasersFor(id);
			expect(volleys.length).toBeGreaterThanOrEqual(2);
			const beams = volleys.reduce((n, v) => n + v.shots.length, 0);
			expect(beams).toBeLessThanOrEqual(MAX_LASERS);
			expect(new Set(volleys.map((v) => v.side))).toEqual(new Set(['rdf', 'zentraedi']));
		}
	});

	it('is deterministic for a seed', () => {
		expect(lasersFor('c')).toEqual(lasersFor('c'));
	});

	it('beams are thin, like the tracers (#74)', () => {
		for (const volley of lasersFor('c')) {
			expect(volley.width).toBeGreaterThanOrEqual(TRACER_HALF_WIDTH[0]);
			expect(volley.width).toBeLessThanOrEqual(TRACER_HALF_WIDTH[1]);
		}
	});

	it('periods fit the shader clock a whole number of times, longer than the volley', () => {
		for (const volley of lasersFor('d')) {
			const fits = SHADER_CLOCK / volley.period;
			expect(Math.abs(fits - Math.round(fits))).toBeLessThan(1e-9);
			const last = Math.max(...volley.shots.map((s) => s.delay));
			expect(volley.period).toBeGreaterThan(last + LASER_LIFE);
		}
	});

	it("each front's first volley is mid-fade as the battle opens", () => {
		const first = lasersFor('a')[0]!;
		const since = shotClock(first, first.shots[0]!, 0);
		expect(since).toBeCloseTo(FIRST_VOLLEY_AT);
		expect(laserFade(since)).toBeGreaterThan(0);
	});

	it('beams cross the front: each lands away from its gun', () => {
		for (const volley of lasersFor('c')) {
			for (const shot of volley.shots) expect(dot(volley.from, shot.to)).toBeLessThan(0.99999);
		}
	});

	it('a low-power device fires half the beams from the same guns', () => {
		const full = lasersFor('c');
		const low = lasersFor('c', true);
		expect(low.map((v) => v.from)).toEqual(full.map((v) => v.from));
		for (const v of low) expect(v.shots.length).toBe(Math.ceil(SHOTS_PER_VOLLEY / 2));
	});
});
