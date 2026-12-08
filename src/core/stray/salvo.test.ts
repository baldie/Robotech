import { describe, expect, it } from 'vitest';
import {
	generateStray,
	pickStray,
	STRAY_AT_MS,
	STRAY_CLEARANCE,
	STRAY_COUNT,
	STRAY_COUNT_LOW,
	STRAY_SMOKE_LIFE,
	strayDue,
	strayLength,
	strayPoint,
	type StrayMissile
} from './salvo';
import type { Vec3 } from '../math';

const opts = { speed: 120, lowPower: false, reducedMotion: false };
const mission = (phase: 'free-flight' | 'contact', phaseMs: number) => ({ phase, phaseMs });
const STEP = 1000 / 60;

/** The missile at `t` seconds after the salvo fired, or null before launch and after its flight. */
function missileAt(m: StrayMissile, t: number): Vec3 | null {
	const u = (t - m.delay) / m.flight;
	return u < 0 || u > 1 ? null : strayPoint(m, u);
}

describe('pickStray', () => {
	it('is off unless the link (or its Options switch) says on', () => {
		expect(pickStray('')).toBe(false);
		expect(pickStray('?stray=off')).toBe(false);
		expect(pickStray('?stray=on')).toBe(true);
		expect(pickStray('?stray=ON')).toBe(true);
	});
});

describe('strayDue', () => {
	it('fires on the step free flight crosses its mark', () => {
		expect(
			strayDue(mission('free-flight', STRAY_AT_MS - 10), mission('free-flight', STRAY_AT_MS + 6))
		).toBe(true);
		expect(
			strayDue(mission('free-flight', STRAY_AT_MS - 20), mission('free-flight', STRAY_AT_MS - 4))
		).toBe(false);
		expect(
			strayDue(mission('free-flight', STRAY_AT_MS), mission('free-flight', STRAY_AT_MS + 16))
		).toBe(false);
	});

	it('fires once in a run, about six seconds into free flight', () => {
		let fired = 0;
		let at = -1;
		let before = mission('free-flight', 0);
		for (let ms = STEP; ms < 12000; ms += STEP) {
			const after = mission('free-flight', ms);
			if (strayDue(before, after)) {
				fired++;
				at = ms;
			}
			before = after;
		}
		expect(fired).toBe(1);
		expect(at).toBeGreaterThanOrEqual(5500);
		expect(at).toBeLessThanOrEqual(7000);
	});

	it('never fires once the intruder has made contact', () => {
		expect(strayDue(mission('free-flight', STRAY_AT_MS - 10), mission('contact', 0))).toBe(false);
		expect(
			strayDue(mission('contact', STRAY_AT_MS - 10), mission('contact', STRAY_AT_MS + 6))
		).toBe(false);
	});

	it('is done before free flight hands over to the contact beat', () => {
		for (let seed = 0; seed < 50; seed++) {
			const salvo = generateStray(seed, opts);
			expect(STRAY_AT_MS + strayLength(salvo) * 1000).toBeLessThan(12000);
		}
	});
});

describe('generateStray', () => {
	it('fires ten missiles, half on a low-power device', () => {
		expect(generateStray(1, opts)).toHaveLength(STRAY_COUNT);
		expect(STRAY_COUNT).toBeGreaterThanOrEqual(8);
		expect(STRAY_COUNT).toBeLessThanOrEqual(12);
		expect(generateStray(1, { ...opts, lowPower: true })).toHaveLength(STRAY_COUNT_LOW);
		expect(STRAY_COUNT_LOW).toBe(Math.ceil(STRAY_COUNT / 2));
	});

	it('is the same salvo for the same seed, another for another', () => {
		expect(generateStray(7, opts)).toEqual(generateStray(7, opts));
		expect(generateStray(8, opts)).not.toEqual(generateStray(7, opts));
	});

	it('starts each path at its launch and ends it at its target', () => {
		for (const m of generateStray(3, opts)) {
			const start = strayPoint(m, 0),
				end = strayPoint(m, 1);
			expect(start.x).toBeCloseTo(m.from.x, 6);
			expect(start.y).toBeCloseTo(m.from.y, 6);
			expect(end.z).toBeCloseTo(m.to.z, 6);
		}
	});

	it('crosses ahead, left to right, from below to above', () => {
		for (let seed = 0; seed < 50; seed++) {
			for (const m of generateStray(seed, opts)) {
				expect(m.from.x).toBeLessThan(-200);
				expect(m.to.x).toBeGreaterThan(200);
				expect(m.from.y).toBeLessThan(m.to.y);
				expect(m.from.z).toBeGreaterThan(0);
			}
		}
	});

	it('crosses the view in about a second and a half', () => {
		const m = generateStray(5, opts)[0]!;
		// Inside 40 degrees either side of the nose, seen from the craft.
		let inView = 0;
		for (let t = 0; t < 6; t += 0.01) {
			const p = missileAt(m, t);
			const z = p ? p.z - opts.speed * t : 0;
			if (p && z > 0 && Math.abs(p.x) < z * Math.tan((40 * Math.PI) / 180)) inView += 0.01;
		}
		expect(inView).toBeGreaterThan(0.8);
		expect(inView).toBeLessThan(2.2);
	});

	it('passes 150-300 m off the nose and never near the craft, at any speed', () => {
		for (const speed of [40, 80, 120, 160, 200, 260]) {
			for (let seed = 0; seed < 200; seed++) {
				const salvo = generateStray(seed, { ...opts, speed });
				let closest = Infinity;
				// The salvo's centre as it crosses: the missiles' middles, against where the craft is then.
				let mid = 0;
				for (const m of salvo) {
					const t = m.delay + m.flight / 2;
					const p = strayPoint(m, 0.5);
					mid += Math.hypot(p.x, p.y, p.z - speed * t) / salvo.length;
					for (let t2 = m.delay; t2 <= m.delay + m.flight; t2 += 0.01) {
						const q = missileAt(m, t2)!;
						closest = Math.min(closest, Math.hypot(q.x, q.y, q.z - speed * t2));
					}
				}
				expect(mid, `seed ${seed} at ${speed} m/s`).toBeGreaterThanOrEqual(150);
				expect(mid, `seed ${seed} at ${speed} m/s`).toBeLessThanOrEqual(300);
				expect(closest, `seed ${seed} at ${speed} m/s`).toBeGreaterThanOrEqual(STRAY_CLEARANCE);
			}
		}
		// Far outside the graze radius (core/collision/graze, 7 m).
		expect(STRAY_CLEARANCE).toBeGreaterThanOrEqual(80);
	});

	it('winds each missile on its own corkscrew, gentler for reduced motion', () => {
		const salvo = generateStray(11, opts);
		const turns = new Set(salvo.map((m) => m.curlTurns.toFixed(3)));
		expect(turns.size).toBe(salvo.length);
		for (const m of salvo) {
			expect(m.curlRadius).toBeGreaterThan(4);
			expect(m.curlTurns).toBeGreaterThanOrEqual(1);
		}
		const calm = generateStray(11, { ...opts, reducedMotion: true });
		for (let i = 0; i < salvo.length; i++) {
			expect(calm[i]!.curlRadius).toBeLessThan(salvo[i]!.curlRadius * 0.5);
		}
	});

	it('leaves the curve at the ends and swings off it in the middle', () => {
		const m = generateStray(2, opts)[0]!;
		const flat = { ...m, curlRadius: 0 };
		const off = (u: number) => {
			const a = strayPoint(m, u),
				b = strayPoint(flat, u);
			return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
		};
		expect(off(0)).toBeCloseTo(0, 6);
		expect(off(1)).toBeCloseTo(0, 6);
		expect(off(0.5)).toBeCloseTo(m.curlRadius, 6);
	});
});

describe('strayPoint', () => {
	it('writes into the point it is given, so a frame allocates nothing', () => {
		const m = generateStray(4, opts)[0]!;
		const out = { x: 0, y: 0, z: 0 };
		expect(strayPoint(m, 0.3, out)).toBe(out);
		expect(out).toEqual(strayPoint(m, 0.3));
	});
});

describe('strayLength', () => {
	it('lasts until the last trail has faded', () => {
		const salvo = generateStray(9, opts);
		const last = Math.max(...salvo.map((m) => m.delay + m.flight));
		expect(strayLength(salvo)).toBeCloseTo(last + STRAY_SMOKE_LIFE, 6);
		expect(STRAY_SMOKE_LIFE).toBe(2);
	});
});
