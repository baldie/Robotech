import { describe, expect, it } from 'vitest';
import {
	BATTLE_CENTRE,
	DEFAULT_BATTLE,
	LOOKS,
	generateBattle,
	pickBattle,
	shipOutline,
	type Vec3
} from './plan';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
/** The SDF-1 sits left of the spawn heading; the battle must not bury it. */
const SPAWN_TO_SDF1: Vec3 = [-350 / Math.hypot(350, 1150), 0, 1150 / Math.hypot(350, 1150)];

describe('pickBattle', () => {
	it('reads each look from ?battle=', () => {
		expect(pickBattle('?battle=off').id).toBe('off');
		expect(pickBattle('?battle=a').id).toBe('a');
		expect(pickBattle('?battle=b').id).toBe('b');
	});

	it('tolerates case, whitespace and other parameters', () => {
		expect(pickBattle('?stars=c&battle=B').id).toBe('b');
		expect(pickBattle('?battle=%20OFF%20').id).toBe('off');
	});

	it('falls back to the default for missing or unknown values', () => {
		for (const search of [
			'',
			'?',
			'?battle=',
			'?battle=c',
			'?battle=toString',
			'?battle=constructor',
			'?battle=__proto__',
			'?other=a'
		]) {
			expect(pickBattle(search)).toBe(LOOKS[DEFAULT_BATTLE]);
		}
	});

	it('ships a look that has a battle in it', () => {
		expect(DEFAULT_BATTLE).not.toBe('off');
	});
});

describe('generateBattle', () => {
	it('is reproducible for a seed and differs across seeds', () => {
		for (const look of Object.values(LOOKS)) {
			expect(generateBattle(look, 7)).toEqual(generateBattle(look, 7));
		}
		expect(generateBattle(LOOKS.b, 7)).not.toEqual(generateBattle(LOOKS.b, 8));
	});

	it('builds nothing when off', () => {
		expect(generateBattle(LOOKS.off)).toEqual({ ships: [], tracers: [], flashes: [] });
	});

	it('makes each look’s counts, and B is busier than A', () => {
		for (const look of Object.values(LOOKS)) {
			const plan = generateBattle(look);
			expect(plan.ships).toHaveLength(look.ships);
			expect(plan.tracers).toHaveLength(look.lanes * look.dashesPerLane + look.beams);
			expect(plan.flashes).toHaveLength(look.flashes);
		}
		const a = generateBattle(LOOKS.a),
			b = generateBattle(LOOKS.b);
		expect(b.tracers.length).toBeGreaterThan(a.tracers.length);
		expect(b.flashes.length).toBeGreaterThan(a.flashes.length);
	});

	it('keeps everything on unit directions within the battle region, clear of the SDF-1', () => {
		for (const look of [LOOKS.a, LOOKS.b]) {
			const plan = generateBattle(look);
			const directions = [
				...plan.ships.map((s) => s.direction),
				...plan.tracers.flatMap((t) => [t.from, t.to]),
				...plan.flashes.map((f) => f.centre)
			];
			for (const d of directions) {
				expect(length(d)).toBeCloseTo(1, 6);
				// Within ~50 degrees of the centre: one view's worth, never behind you.
				expect(dot(d, BATTLE_CENTRE)).toBeGreaterThan(Math.cos((50 * Math.PI) / 180));
			}
			// Cruisers hold the far side, away from the SDF-1's bearing.
			for (const ship of plan.ships) {
				expect(dot(ship.direction, SPAWN_TO_SDF1)).toBeLessThan(dot(BATTLE_CENTRE, SPAWN_TO_SDF1));
			}
		}
	});

	it('keeps animation parameters in the ranges the shaders assume', () => {
		const plan = generateBattle(LOOKS.b);
		for (const t of plan.tracers) {
			expect(t.speed).toBeGreaterThan(0);
			expect(t.gatePeriod).toBeGreaterThan(0);
			expect(t.sweep).toBeGreaterThan(0);
			expect(t.sweep).toBeLessThanOrEqual(1);
			expect(t.duty).toBeGreaterThan(0);
			expect(t.duty).toBeLessThanOrEqual(1);
			expect(t.width).toBeGreaterThanOrEqual(1);
		}
		for (const f of plan.flashes) {
			expect(f.period).toBeGreaterThan(0.5);
			expect(f.size).toBeGreaterThan(0);
		}
	});
});

describe('shipOutline', () => {
	it('is reproducible and made of convex, consistently wound pieces about a unit length', () => {
		expect(shipOutline(42)).toEqual(shipOutline(42));
		for (const seed of [1, 42, 9001]) {
			const pieces = shipOutline(seed);
			let minX = Infinity,
				maxX = -Infinity;
			for (const piece of pieces) {
				expect(piece.points.length).toBeGreaterThanOrEqual(3);
				const n = piece.points.length;
				let sign = 0;
				for (let i = 0; i < n; i++) {
					const [ax, ay] = piece.points[i]!,
						[bx, by] = piece.points[(i + 1) % n]!,
						[cx, cy] = piece.points[(i + 2) % n]!;
					const turn = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
					if (Math.abs(turn) < 1e-9) continue;
					if (sign === 0) sign = Math.sign(turn);
					// A fan triangulation is only right for convex pieces.
					expect(Math.sign(turn)).toBe(sign);
				}
				for (const [x] of piece.points) {
					minX = Math.min(minX, x);
					maxX = Math.max(maxX, x);
				}
			}
			expect(maxX - minX).toBeGreaterThan(0.95);
			expect(maxX - minX).toBeLessThan(1.1);
		}
	});
});
