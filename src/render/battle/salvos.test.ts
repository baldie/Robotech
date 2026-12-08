import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../vec3';
import { generateBattle, LOOKS, tangents } from './plan';
import {
	arcPoint,
	FIRST_SALVO_AT,
	generateSalvos,
	IMPACT_LIFE,
	MAX_MISSILES,
	missileClock,
	pickSalvos,
	SMOKE_LIFE,
	smokeFade,
	trailSpan,
	type SalvoSpec
} from './salvos';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const close = (a: Vec3, b: Vec3, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]!) < eps);

function salvosFor(id: 'a' | 'c' | 'd', lowPower = false): SalvoSpec[] {
	const look = LOOKS[id];
	return generateSalvos(look, generateBattle(look), { lowPower });
}

describe('pickSalvos', () => {
	it('is on by default; off removes them', () => {
		expect(pickSalvos('')).toBe(true);
		expect(pickSalvos('?salvos=on')).toBe(true);
		expect(pickSalvos('?salvos=Off')).toBe(false);
		expect(pickSalvos('?light=b&salvos=off')).toBe(false);
		expect(pickSalvos('?salvos=what')).toBe(true);
	});
});

describe('missileClock', () => {
	const salvo = { period: 10, phase: 0.25 };
	it('counts seconds since this missile left its rail, cycle after cycle', () => {
		const missile = { delay: 0.5 };
		// At time 0 the salvo is 2.5 s into its cycle.
		expect(missileClock(salvo, missile, 0)).toBeCloseTo(2.0);
		expect(missileClock(salvo, missile, 1)).toBeCloseTo(3.0);
		// It wraps with the period: same moment, next salvo.
		expect(missileClock(salvo, missile, 11)).toBeCloseTo(missileClock(salvo, missile, 1));
		// Before its launch in a cycle it is negative: not fired yet.
		expect(missileClock(salvo, missile, 7.6)).toBeLessThan(0);
	});
});

describe('trailSpan and smokeFade', () => {
	it('the head runs launch to impact; the smoke tail follows a smoke life behind', () => {
		const flight = 3;
		expect(trailSpan(-0.1, flight)).toBeNull();
		const early = trailSpan(1.5, flight)!;
		expect(early.head).toBeCloseTo(0.5);
		expect(early.tail).toBe(0);
		const late = trailSpan(flight + 0.5, flight)!;
		expect(late.head).toBe(1);
		expect(late.tail).toBeCloseTo((flight + 0.5 - SMOKE_LIFE) / flight);
		// Once the last smoke has dissipated nothing is left to draw.
		expect(trailSpan(flight + SMOKE_LIFE + 0.01, flight)).toBeNull();
	});

	it('smoke is thickest fresh and gone at its life', () => {
		expect(smokeFade(0)).toBe(1);
		expect(smokeFade(SMOKE_LIFE / 2)).toBeGreaterThan(0);
		expect(smokeFade(SMOKE_LIFE / 2)).toBeLessThan(1);
		expect(smokeFade(SMOKE_LIFE)).toBe(0);
		expect(smokeFade(-1)).toBe(0);
	});
});

describe('arcPoint', () => {
	const from: Vec3 = [0, 0, 1];
	const to: Vec3 = [Math.sin(0.4), 0, Math.cos(0.4)];
	const ctrl: Vec3 = [Math.sin(0.2), 0.15, Math.cos(0.2)];
	const curl: Vec3 = [0, 0.01, 0];

	it('leaves the launcher and lands on the target, on the unit shell', () => {
		expect(close(arcPoint(from, ctrl, to, curl, 2, 0.3, 0), from)).toBe(true);
		expect(close(arcPoint(from, ctrl, to, curl, 2, 0.3, 1), to)).toBe(true);
		for (const u of [0.1, 0.5, 0.9]) {
			const p = arcPoint(from, ctrl, to, curl, 2, 0.3, u);
			expect(Math.hypot(...p)).toBeCloseTo(1);
		}
	});

	it('bows toward its control point, and the curl wobbles it either side', () => {
		const flat = arcPoint(from, ctrl, to, [0, 0, 0], 2, 0, 0.5);
		expect(flat[1]).toBeGreaterThan(0.05);
		const a = arcPoint(from, ctrl, to, curl, 2, 0, 0.125);
		const b = arcPoint(from, ctrl, to, curl, 2, 0, 0.375);
		const base = (u: number) => arcPoint(from, ctrl, to, [0, 0, 0], 2, 0, u);
		expect(a[1] - base(0.125)[1]).toBeGreaterThan(0);
		expect(b[1] - base(0.375)[1]).toBeLessThan(0);
	});
});

describe('generateSalvos', () => {
	it('is deterministic and leaves the rest of the battle as it was', () => {
		expect(salvosFor('c')).toEqual(salvosFor('c'));
		const look = LOOKS.c;
		const before = generateBattle(look);
		generateSalvos(look, before, { lowPower: false });
		expect(generateBattle(look)).toEqual(before);
	});

	it('gives every front salvos from both sides', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			const salvos = salvosFor(id);
			for (const front of LOOKS[id].fronts) {
				const mine = salvos.filter((s) => dot(s.from, front.centre) > Math.cos(0.9));
				expect(mine.some((s) => s.side === 'rdf')).toBe(true);
				expect(mine.some((s) => s.side === 'zentraedi')).toBe(true);
			}
		}
		expect(generateSalvos(LOOKS.off, generateBattle(LOOKS.off), { lowPower: false })).toEqual([]);
	});

	it('Zentraedi salvos leave a warship; RDF salvos land on one (Canon.md)', () => {
		const look = LOOKS.c;
		const ships = generateBattle(look).ships;
		const nearestShip = (d: Vec3) => Math.max(...ships.map((s) => dot(s.direction, d)));
		for (const salvo of salvosFor('c')) {
			const end = salvo.side === 'zentraedi' ? salvo.from : salvo.missiles[0]!.to;
			// Within about 4 degrees of a ship's centre.
			expect(nearestShip(end)).toBeGreaterThan(Math.cos(4.5 * (Math.PI / 180)));
		}
	});

	it('RDF missiles fly toward the Zentraedi side of the front, and back', () => {
		const look = LOOKS.c;
		for (const salvo of salvosFor('c')) {
			const front = look.fronts.reduce((p, q) =>
				dot(q.centre, salvo.from) > dot(p.centre, salvo.from) ? q : p
			);
			const [right] = tangents(front.centre);
			const drift = dot(salvo.missiles[0]!.to, right) - dot(salvo.from, right);
			expect(salvo.side === 'rdf' ? drift > 0 : drift < 0).toBe(true);
		}
	});

	it('a salvo finishes, smoke and all, before its launcher fires again', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			for (const salvo of salvosFor(id)) {
				for (const m of salvo.missiles) {
					expect(m.delay + m.flight + Math.max(SMOKE_LIFE, IMPACT_LIFE)).toBeLessThan(salvo.period);
					expect(m.delay).toBeGreaterThanOrEqual(0);
				}
			}
		}
	});

	it('the first salvo of each front is already in the air when the battle starts', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			const salvos = salvosFor(id);
			for (const front of LOOKS[id].fronts) {
				const first = salvos.find((s) => dot(s.from, front.centre) > Math.cos(0.9))!;
				const m = first.missiles[0]!;
				expect(missileClock(first, m, 0)).toBeCloseTo(FIRST_SALVO_AT);
				expect(trailSpan(missileClock(first, m, 1), m.flight)!.head).toBeLessThan(1);
			}
		}
	});

	it('every salvo repeats a whole number of times in the shader clock, so the 600 s wrap is seamless', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			for (const lowPower of [false, true]) {
				for (const salvo of salvosFor(id, lowPower)) {
					const repeats = 600 / salvo.period;
					expect(Math.abs(repeats - Math.round(repeats))).toBeLessThan(1e-9);
					// The clock seen just before and just after the wrap agrees.
					const m = salvo.missiles[0]!;
					expect(missileClock(salvo, m, 0)).toBeCloseTo(missileClock(salvo, m, 600), 6);
				}
			}
		}
	});

	it('a low-power device gets the same launchers, periods and phases, just fewer missiles', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			const full = salvosFor(id),
				low = salvosFor(id, true);
			expect(low.length).toBe(full.length);
			low.forEach((salvo, i) => {
				const f = full[i]!;
				expect(salvo.side).toBe(f.side);
				expect(salvo.from).toEqual(f.from);
				expect(salvo.period).toBe(f.period);
				expect(salvo.phase).toBe(f.phase);
				expect(salvo.missiles).toEqual(f.missiles.slice(0, salvo.missiles.length));
			});
		}
	});

	it('stays under the cap, and a low-power device gets fewer', () => {
		for (const id of ['a', 'c', 'd'] as const) {
			const count = (s: SalvoSpec[]) => s.reduce((n, x) => n + x.missiles.length, 0);
			const full = count(salvosFor(id)),
				low = count(salvosFor(id, true));
			expect(full).toBeLessThanOrEqual(MAX_MISSILES);
			expect(full).toBeGreaterThan(0);
			expect(low).toBeLessThan(full);
			expect(low).toBeLessThanOrEqual(full / 2);
		}
	});
});
