/**
 * A raid's foes fly in smoothly (#1471). David, 2026-12-14: "the enemy
 * trajectory is too rigid. They turn on a dime and fly at the same speed
 * throughout. It needs to be smoother and more natural." So each speeds up
 * out of the hole, cruises, and slows into its drop, along a curve through the
 * same points, its nose turning no faster than a cap, a little bank in its
 * turns, and a small seeded difference per foe. Every one still lands on its
 * spot. `?raidflight=rigid` (sim) keeps the three straight legs.
 */
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import type { Lead } from '../guide/lead';
import { bossMoment, FLIGHT, flightSeed, pickBossZoom, pickRaidFlight } from './flight';
import { flyIn, roughFlights, turnBetween } from './flight.checks';
import { RAID, raidView } from './raid';
import { SLOTS } from './waves';

const turnCap = FLIGHT.turnRate * (STEP_MS / 1000);

describe('raid flight (#1471)', () => {
	const { foes } = flyIn(7, 3, 2);

	it('never turns faster than the cap, in the air or coming down', () => {
		for (const f of foes) {
			let most = 0;
			for (let i = 1; i <= f.landedAt; i++)
				most = Math.max(most, turnBetween(f.facing[i - 1]!, f.facing[i]!));
			expect(most).toBeLessThanOrEqual(turnCap + 1e-6);
			// ...and it does turn: through the hole level, then nose down toward the street.
			expect(most).toBeGreaterThan(0.1 * turnCap);
		}
		// The rigid flight it replaces snaps round at its corner: what the cap rules out.
		const straight = flyIn(7, 3, 2, true).foes[0]!;
		let most = 0;
		for (let i = 1; i <= straight.landedAt; i++)
			most = Math.max(most, turnBetween(straight.facing[i - 1]!, straight.facing[i]!));
		expect(most).toBeGreaterThan(turnCap * 4);
	});

	it('speeds up out of the hole, cruises, and slows into the drop, never in a jump', () => {
		const speedCap = FLIGHT.accel * (STEP_MS / 1000);
		for (const f of foes) {
			const moving = f.speed
				.map((v, i) => ({ v, i }))
				.filter(({ i }) => f.stage[i] === undefined && f.at[i] !== f.at[i - 1]);
			const first = moving[0]!.v;
			const top = Math.max(...moving.map((m) => m.v));
			const last = moving[moving.length - 1]!.v;
			expect(first).toBeLessThan(top * 0.5);
			expect(top).toBeGreaterThan(RAID.pace * 0.85);
			expect(last).toBeLessThan(top * 0.6);
			for (let i = 1; i <= f.landedAt; i++)
				expect(Math.abs(f.speed[i]! - f.speed[i - 1]!)).toBeLessThanOrEqual(speedCap + 1e-6);
		}
	});

	it('banks into its turns, a little', () => {
		let most = 0;
		for (const f of foes)
			for (let i = 0; i < f.landedAt; i++) {
				if (f.stage[i] !== undefined) continue;
				const right = rotateVector(f.facing[i]!, { x: 1, y: 0, z: 0 });
				most = Math.max(most, Math.abs(Math.asin(Math.max(-1, Math.min(1, right.y)))));
			}
		expect(most).toBeGreaterThan(0.02);
		expect(most).toBeLessThanOrEqual(FLIGHT.bankMax + 1e-6);
	});

	it('every foe lands on its own spot, upright (a sample; the sweep has every city)', () => {
		for (const f of foes) {
			expect(f.landedAt).toBeGreaterThan(0);
			expect(f.end.position.x).toBeCloseTo(f.to.x, 6);
			expect(f.end.position.z).toBeCloseTo(f.to.z, 6);
			expect(f.end.position.y).toBeCloseTo(f.land!, 6);
			expect(Math.abs(f.end.orientation.x) + Math.abs(f.end.orientation.z)).toBeLessThan(1e-9);
		}
		expect(roughFlights(7, [1, 2, 3])).toEqual([]);
		// ...inside the cutscene, with room for the tail.
		for (const f of foes) expect((f.landedAt + 1) * STEP_MS + RAID.tailMs).toBeLessThan(RAID.maxMs);
	});

	it('the same seed flies the same; another foe, or another run, flies its own way', () => {
		const again = flyIn(7, 3, 2).foes;
		expect(again).toEqual(foes);
		// Two foes of a wave are not one path shifted: their curves bow differently.
		const shape = (f: (typeof foes)[number]) => {
			const n = f.at.length;
			const mid = f.at[Math.floor(n / 2)]!;
			return Math.hypot(mid.x - f.to.x, mid.z - f.to.z);
		};
		expect(new Set(foes.map((f) => shape(f).toFixed(1))).size).toBe(foes.length);
		const other = flyIn(7, 4, 2).foes;
		expect(other.map((f) => f.delayMs)).not.toEqual(foes.map((f) => f.delayMs));
		expect(flightSeed(3, 2)).not.toEqual(flightSeed(4, 2));
		// ...and the wave keeps its order, the lead its time out of the smoke.
		for (let k = 1; k < foes.length; k++)
			expect(foes[k]!.delayMs).toBeGreaterThan(foes[k - 1]!.delayMs);
		expect(foes[0]!.delayMs).toBeGreaterThanOrEqual(RAID.blastMs);
	});

	it('without a landing (`?landing=off`), it eases to a hover before the roam takes it', () => {
		const speedCap = FLIGHT.accel * (STEP_MS / 1000);
		for (const f of flyIn(7, 3, 1, false, false).foes) {
			expect(f.end.drop ?? null).toBeNull();
			const v = f.at.slice(0, f.landedAt + 1).map((p, i, at) => {
				const q = at[i - 1] ?? p;
				return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / (STEP_MS / 1000);
			});
			// Handed to the roam near a hover, as the straight legs were (8 m/s), not at its drop
			// speed. Its last tick is the sliver left to its spot, so it is read from the one before.
			expect(v[v.length - 2]!).toBeLessThanOrEqual(FLIGHT.hover + 6);
			for (let i = 2; i < v.length - 1; i++)
				expect(Math.abs(v[i]! - v[i - 1]!)).toBeLessThanOrEqual(speedCap + 1);
			expect(f.end.position.x).toBeCloseTo(f.to.x, 6);
			expect(f.end.position.z).toBeCloseTo(f.to.z, 6);
		}
	});

	it('`?raidflight=rigid` is the kill switch', () => {
		expect(pickRaidFlight('')).toBe('smooth');
		expect(pickRaidFlight('?raidflight=smooth')).toBe('smooth');
		expect(pickRaidFlight('?raidflight=rigid')).toBe('rigid');
		expect(pickRaidFlight('?raidflight=off')).toBe('rigid');
	});
});

describe("the boss's moment (#1471)", () => {
	// A boss-led wave (wave 12's, #2252) in the third wave's place.
	const led = [{ ...SLOTS.boss, ace: true as const }, SLOTS.tactical, SLOTS.tactical];
	const { hole, foes } = flyIn(7, 3, 2, false, true, led);
	const boss = foes[0]!;
	const escort = foes[1]!;

	it('only she has one: she slows as she clears the hole, then flies on', () => {
		expect(boss.role).toBe('boss');
		expect(escort.moment.every((m) => m === null)).toBe(true);
		const during = boss.moment.map((m, i) => ({ m, i })).filter(({ m }) => m !== null);
		expect(during.length * STEP_MS).toBeGreaterThanOrEqual(FLIGHT.moment.ms - 2 * STEP_MS);
		const first = during[0]!.i;
		// Clear of the hole when it starts.
		const at = boss.at[first]!;
		const into = (at.x - hole.hole.x) * hole.heading.x + (at.z - hole.hole.z) * hole.heading.z;
		expect(into).toBeGreaterThanOrEqual(RAID.clear);
		const mid = during[Math.floor(during.length / 2)]!.i;
		expect(boss.speed[mid]!).toBeLessThan(RAID.pace * 0.4);
	});

	it('the cut camera pushes in on her for it, then pulls back to the follow shot', () => {
		const view = (i: number, zoom: boolean) => {
			const ms = boss.delayMs + (i + 1) * STEP_MS;
			const { eye } = raidView(hole, boss.to, boss.at[i]!, ms, RAID, zoom ? boss.moment[i] : null);
			const p = boss.at[i]!;
			return Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z);
		};
		const during = boss.moment.map((m, i) => ({ m, i })).filter(({ m }) => m !== null);
		expect(during.length).toBeGreaterThan(0);
		const first = during[0]!.i;
		const last = during[during.length - 1]!.i;
		const mid = during[Math.floor(during.length / 2)]!.i;
		// About twice as tight as the follow shot at its height.
		expect(view(mid, true) / view(mid, false)).toBeLessThan(0.6);
		expect(view(mid, true)).toBeLessThan(view(first - 1, true) * 0.7);
		// ...and back to it after, as the shot follows her down.
		expect(view(last + 1, true)).toBeCloseTo(view(last + 1, false), 6);
		// Never a jump: the distance eases in and out.
		let jump = 0;
		for (let i = first; i <= last + 1; i++)
			jump = Math.max(jump, Math.abs(view(i, true) - view(i - 1, true)));
		expect(jump).toBeLessThan(8);
	});

	it('her wave runs about that much longer than without it', () => {
		const rigid = flyIn(7, 3, 2, true, true, led).foes[0]!;
		expect((boss.landedAt - rigid.landedAt) * STEP_MS).toBeGreaterThan(FLIGHT.moment.ms * 0.6);
	});

	it('the camera reads her moment between ticks too, so the push-in is smooth above 60 Hz', () => {
		const i = boss.moment.findIndex((m) => m !== null && m > 0.1);
		const lead = { drop: { flight: { moment: boss.moment[i]! * FLIGHT.moment.ms } } } as Lead;
		const at = (alpha: number) => bossMoment(lead, FLIGHT, alpha)!;
		expect(at(0)).toBeCloseTo(boss.moment[i]!, 9);
		expect(at(0.5)).toBeCloseTo(boss.moment[i]! + (0.5 * STEP_MS) / FLIGHT.moment.ms, 9);
		// Over by the end: never past 1.
		const end = { drop: { flight: { moment: FLIGHT.moment.ms - 1 } } } as Lead;
		expect(bossMoment(end, FLIGHT, 0.9)).toBeNull();
	});

	it('`?bosszoom=off` keeps the plain follow shot (view)', () => {
		expect(pickBossZoom('')).toBe(true);
		expect(pickBossZoom('?bosszoom=off')).toBe(false);
	});
});
