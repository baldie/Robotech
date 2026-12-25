import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { SEAT_COLOURS } from '../livery/colours';
import { firstStalled, ghostRemotes, parkedGhosts } from './mp/ghosts';
import type { Pose } from './mp/messages';
import { MAX_GHOSTS, pickGhostPark, pickGhostStall, pickMpGhosts } from './mpGhosts';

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

describe('the scripted seats parked beside you (#2839, ?mpghostpark=on)', () => {
	const own: Pose = {
		tick: 9,
		body: 'craft',
		form: 'battloid',
		progress: 1,
		stand: 0.6,
		park: 0,
		x: 10,
		y: 20,
		z: 30,
		// A quarter turn about up: the nose along +x, the right wing toward -z.
		qx: 0,
		qy: Math.SQRT1_2,
		qz: 0,
		qw: Math.SQRT1_2
	};

	it('is off unless asked for', () => {
		expect(pickGhostPark('?mpghosts=1')).toBe(false);
		expect(pickGhostPark('?mpghosts=1&mpghostpark=on')).toBe(true);
	});

	it('stands each one off your wing in your form, partway through it too, facing your way', () => {
		const seats = parkedGhosts(2, own);
		expect(seats).toHaveLength(2);
		const [right, left] = seats;
		expect(right!.pose).toMatchObject({ form: 'battloid', progress: 1, stand: 0.6, y: 20 });
		expect(right!.pose).toMatchObject({ qy: own.qy, qw: own.qw });
		expect(right!.pose.x).toBeCloseTo(10, 5);
		expect(right!.pose.z).toBeLessThan(30 - 10);
		expect(left!.pose.z).toBeCloseTo(60 - right!.pose.z, 5);
		// The seats a room would name, as the flying ones are.
		expect(right!.colour).toBe(ghostRemotes(1, own, 0)[0]!.colour);
		expect(parkedGhosts(0, own)).toEqual([]);
	});
});

describe('a scripted seat whose page has stalled (#3049, ?mpghoststall=on)', () => {
	it('is the first one, and only when asked for', () => {
		expect(pickGhostStall('?mpghosts=2')).toBe(false);
		expect(pickGhostStall('?mpghosts=2&mpghoststall=on')).toBe(true);
		const seats = ghostRemotes(3, { x: 0, y: 0, z: 0 }, 0);
		expect(firstStalled(seats).map((s) => !!s.stalled)).toEqual([true, false, false]);
	});
});
