import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { SEAT_COLOURS } from '../livery/colours';
import { ghostRemotes } from './mp/ghosts';
import { MAX_GHOSTS, pickMpGhosts } from './mpGhosts';

describe('the scripted remote seats switch (#1808)', () => {
	it('reads ?mpghosts=N as a count from 0 to 7', () => {
		expect(pickMpGhosts('?mpghosts=1')).toBe(1);
		expect(pickMpGhosts('?biome=city&mpghosts=7')).toBe(7);
		expect(pickMpGhosts('?mpghosts=0')).toBe(0);
		// A URL word only: never an Experimental menu entry.
		expect(EXPERIMENTS.some((e) => e.param === 'mpghosts')).toBe(false);
	});

	it('is 0 when absent or not a count, and never over 7', () => {
		expect(pickMpGhosts('')).toBe(0);
		expect(pickMpGhosts('?mpghosts=')).toBe(0);
		expect(pickMpGhosts('?mpghosts=lots')).toBe(0);
		expect(pickMpGhosts('?mpghosts=-3')).toBe(0);
		expect(pickMpGhosts('?mpghosts=2.5')).toBe(0);
		expect(pickMpGhosts('?mpghosts=99')).toBe(MAX_GHOSTS);
	});
});

describe('the scripted remote seats (#1808)', () => {
	const around = { x: 100, y: 200, z: -50 };

	it('makes n craft with their own ids, names and seat colours', () => {
		const seats = ghostRemotes(7, around, 0);
		expect(seats).toHaveLength(7);
		expect(new Set(seats.map((s) => s.id)).size).toBe(7);
		expect(new Set(seats.map((s) => s.name)).size).toBe(7);
		const hexes = SEAT_COLOURS.map((c) => c.hex);
		for (const s of seats.slice(0, 4)) expect(hexes).toContain(s.colour);
		for (const s of seats) expect(s.colour).toMatch(/^#[0-9a-f]{6}$/);
		expect(new Set(seats.map((s) => s.colour)).size).toBe(7);
		expect(ghostRemotes(0, around, 0)).toEqual([]);
		expect(ghostRemotes(1, around, 0)).toHaveLength(1);
		// The same on every call, and the first seats do not change as more join.
		expect(ghostRemotes(7, around, 123)).toEqual(ghostRemotes(7, around, 123));
		expect(ghostRemotes(7, around, 123).slice(0, 3)).toEqual(ghostRemotes(3, around, 123));
	});

	it('flies each one as a Fighter near the player, in view, and moving', () => {
		for (const tick of [0, 600, 1800]) {
			for (const s of ghostRemotes(7, around, tick)) {
				const d = Math.hypot(s.pose.x - around.x, s.pose.y - around.y, s.pose.z - around.z);
				expect(d).toBeGreaterThan(20);
				expect(d).toBeLessThan(400);
				expect(s.pose).toMatchObject({ body: 'craft', form: 'fighter', progress: 0, stand: 0 });
				expect(Math.hypot(s.pose.qx, s.pose.qy, s.pose.qz, s.pose.qw)).toBeCloseTo(1, 5);
			}
		}
		const a = ghostRemotes(1, around, 0)[0]!.pose;
		const b = ghostRemotes(1, around, 60)[0]!.pose;
		expect([a.x, a.z]).not.toEqual([b.x, b.z]);
	});
});
