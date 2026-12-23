import { describe, expect, it } from 'vitest';
import type { CeilingBreach } from '../arrival/arrival';
import { wallBreach } from '../arrival/wall';
import { BOOM, BOOM_SIZE, boomPuff, createBoomPuff } from '../boom/boom';
import { CITY, cityLayout } from '../city/layout';
import {
	AIR_RUSH,
	airRushing,
	airRushShows,
	airRushStreaks,
	bendPuff,
	createStreakPose,
	layStreaks,
	pickAirRush,
	stepAirRush,
	streakAt,
	type AirRush
} from './airRush';
import { createRaid, pickHole, RAID, raidBlast, type Raid } from './raid';

const doors = wallBreach(cityLayout(5));
const hole = pickHole(CITY, doors, [], 9, 1);
const to = {
	x: hole.hole.x + hole.heading.x * 500 + 120,
	y: 40,
	z: hole.hole.z + hole.heading.z * 500 + 60
};
const blasted = raidBlast(createRaid(9), hole, to);
const at = (raid: Raid, ms: number): Raid => ({ ...raid, scene: { ...raid.scene!, ms } });
/** Metres into the hold (negative: out in space), across and up from the hole's middle. */
const local = (h: CeilingBreach, p: { x: number; y: number; z: number }) => {
	const r = { x: p.x - h.hole.x, z: p.z - h.hole.z };
	return {
		into: r.x * h.heading.x + r.z * h.heading.z,
		across: r.x * -h.heading.z + r.z * h.heading.x,
		up: p.y - h.hole.y
	};
};
/** Blasted at 1000 on the clock, its shutter wanted shut at 3000. */
const open = stepAirRush(null, blasted, [], 1000)!;
const shut = stepAirRush(open, at(blasted, 2000), [false], 3000)!;

describe('air rushing out of a raid’s hole (#2583)', () => {
	it('is on unless `=off` asks it away (#2669)', () => {
		expect(pickAirRush('')).toBe(true);
		expect(pickAirRush('?airrush=off')).toBe(false);
		expect(pickAirRush('?airrush=on')).toBe(true);
	});

	it('goes from the hole opening until its shutter has slammed', () => {
		expect(airRushing(open, 1000 + RAID.openMs - 1)).toBe(false);
		expect(airRushing(open, 1000 + RAID.openMs)).toBe(true);
		// Wanted open, or not cut in the wall yet: it goes on.
		expect(stepAirRush(open, at(blasted, 9000), [true], 10_000)).toBe(open);
		expect(stepAirRush(open, at(blasted, 100), [], 1100)).toBe(open);
		expect(shut.stopAt).toBe(3000 + RAID.shutMs);
		expect(airRushing(shut, shut.stopAt - 1)).toBe(true);
		expect(airRushing(shut, shut.stopAt)).toBe(false);
		expect(airRushShows(shut, shut.stopAt + AIR_RUSH.flutterMs - 1)).toBe(true);
		expect(airRushShows(shut, shut.stopAt + AIR_RUSH.flutterMs)).toBe(false);
	});

	it('outlives the cutscene, never starts twice for one hole, and goes with its run', () => {
		const over: Raid = { ...blasted, scene: null };
		expect(stepAirRush(open, over, [true], 20_000)).toBe(open);
		expect(stepAirRush(shut, at(blasted, 8000), [false], 9000)).toBe(shut);
		expect(stepAirRush(open, createRaid(9), [], 2000)).toBeNull();
		expect(stepAirRush(open, null, [], 2000)).toBeNull();
		expect(stepAirRush(open, over, [true], 10)).toBeNull();
		// The next wave's hole takes it over; a hole staged with no blast has none.
		const next = raidBlast(over, pickHole(CITY, doors, [hole], 9, 2), to);
		expect(stepAirRush(shut, next, [false], 50_000)).toMatchObject({ index: 1, stopAt: Infinity });
		expect(stepAirRush(null, over, [false], 50)).toBeNull();
	});

	it('stops with the run, its foes frozen in the hole and the shutter never shut', () => {
		const ended = stepAirRush(open, at(blasted, 2000), [true], 3000, true)!;
		expect(ended.stopAt).toBe(3000);
		expect(airRushing(ended, 3000)).toBe(false);
		expect(stepAirRush(ended, at(blasted, 2000), [true], 60_000, true)).toBe(ended);
	});

	it('drags the blast’s smoke out through the opening, and none of it into the wall', () => {
		const from = {
			x: hole.hole.x + hole.heading.x * 8,
			y: hole.hole.y,
			z: hole.hole.z + hole.heading.z * 8
		};
		let out = 0;
		for (let i = 0; i < BOOM.fire + BOOM.smoke; i++) {
			let before = Infinity;
			for (let ms = 0; ms < 3000; ms += 50) {
				const p = createBoomPuff();
				if (!boomPuff(BOOM, 3, i, ms, p, BOOM_SIZE.breach)) continue;
				p.x += from.x;
				p.y += from.y;
				p.z += from.z;
				const plain = { ...p };
				bendPuff(open, 1000 + ms, 1000, from, p);
				if (ms <= RAID.openMs) expect(p).toEqual(plain);
				const l = local(hole, p);
				// Once the pull has it, it only ever goes outward.
				if (ms > RAID.openMs + 500) {
					expect(l.into).toBeLessThan(before);
					before = l.into;
				}
				if (l.into < -5 && p.alpha > 0.05) {
					out++;
					expect(Math.abs(l.across)).toBeLessThan(hole.half.z);
					expect(Math.abs(l.up)).toBeLessThan(hole.half.y! + 5);
				}
				expect(p.alpha).toBeLessThanOrEqual(plain.alpha);
			}
			// Every puff ends its life out in space.
			expect(before).toBeLessThan(-20);
		}
		expect(out).toBeGreaterThan(20);
	});

	it('leaves alone an explosion elsewhere, and one after the slam', () => {
		const p = { x: 5, y: 50, z: 5, radius: 8, alpha: 1, seed: 2 };
		const far = {
			...hole.hole,
			x: hole.hole.x + hole.heading.x * 200,
			z: hole.hole.z + hole.heading.z * 200
		};
		for (const [born, boomAt] of [
			[1200, far],
			[shut.stopAt + 5, hole.hole]
		] as const) {
			const q = { ...p };
			bendPuff(shut, shut.stopAt + 1500, born, boomAt, q);
			expect(q).toEqual(p);
		}
	});

	it('lays the same streaks for the same raid, paper and dust, some past the camera’s first stand', () => {
		for (const lowPower of [false, true]) {
			const streaks = layStreaks(open, airRushStreaks(lowPower));
			expect(streaks).toEqual(layStreaks(open, airRushStreaks(lowPower)));
			const paper = streaks.filter((s) => s.paper).length;
			expect(paper).toBeGreaterThan(streaks.length / 4);
			expect(paper).toBeLessThan((streaks.length * 3) / 4);
			const v = RAID.vantage;
			const pass = streaks.filter(
				(s) => s.into > v.ahead && Math.hypot(s.across - v.side, s.up + v.below) < 120
			);
			expect(pass.length).toBeGreaterThan(streaks.length / 5);
		}
	});

	it('flies every streak out through the opening while the air goes', () => {
		const pose = createStreakPose();
		for (const s of layStreaks(open, 40)) {
			let outside = 0;
			for (let ms = 0; ms < 6000; ms += 10) {
				if (!streakAt(open, s, open.openAt + ms, pose)) continue;
				const l = local(hole, pose);
				expect(Math.hypot(pose.dx, pose.dy, pose.dz)).toBeCloseTo(1, 6);
				expect(pose.dx * hole.heading.x + pose.dz * hole.heading.z).toBeLessThanOrEqual(0);
				if (l.into > 0) continue;
				outside++;
				expect(Math.abs(l.across)).toBeLessThan(hole.half.z);
				expect(Math.abs(l.up)).toBeLessThan(hole.half.y!);
			}
			expect(outside).toBeGreaterThan(0);
		}
	});

	it('at the slam drops the dust, and flutters the sheets down inside the hold without a jump', () => {
		const a = createStreakPose();
		const b = createStreakPose();
		let sheets = 0;
		for (const s of layStreaks(shut as AirRush, 40)) {
			const before = streakAt(shut, s, shut.stopAt, a);
			if (!streakAt(shut, s, shut.stopAt + 1, b)) continue;
			expect(s.paper).toBe(true);
			expect(before).toBe(true);
			sheets++;
			expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(1);
			let y = Infinity;
			for (let ms = 1000; ms < AIR_RUSH.flutterMs; ms += 100) {
				if (!streakAt(shut, s, shut.stopAt + ms, b)) continue;
				expect(b.y).toBeLessThan(y);
				y = b.y;
				expect(local(hole, b).into).toBeGreaterThan(0);
			}
			expect(streakAt(shut, s, shut.stopAt + AIR_RUSH.flutterMs, b)).toBe(false);
		}
		expect(sheets).toBeGreaterThan(5);
	});
});
