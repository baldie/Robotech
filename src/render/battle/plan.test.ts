import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createIntro, introCamera, SEAT } from '../../core/intro/launch';
import {
	BATTLE_CENTRE,
	BATTLE_LIGHT,
	BEAM_HALF_WIDTH,
	DEFAULT_BATTLE,
	flashKeeps,
	type BattleFront,
	type BattleLook,
	TRACER_HALF_WIDTH,
	LOOKS,
	generateBattle,
	pickBattle,
	shipOutline,
	type Vec3
} from './plan';

const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
/** The SDF-1 sits left of the spawn heading; the battle must not bury it. */
const SPAWN_TO_SDF1: Vec3 = [-350 / Math.hypot(350, 1150), 0, 1150 / Math.hypot(350, 1150)];

describe('pickBattle', () => {
	it('reads each look from ?battle=', () => {
		for (const id of ['off', 'a', 'b', 'c', 'd']) expect(pickBattle(`?battle=${id}`).id).toBe(id);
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
			'?battle=e',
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

	it('ships the look framed for the opening and the takeoff (#126)', () => {
		expect(DEFAULT_BATTLE).toBe('c');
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
		const sum = (look: BattleLook, count: (f: BattleFront) => number) =>
			look.fronts.reduce((n, f) => n + count(f), 0);
		for (const look of Object.values(LOOKS)) {
			const plan = generateBattle(look);
			expect(plan.ships).toHaveLength(sum(look, (f) => f.ships + (f.hero ? 1 : 0)));
			expect(plan.tracers).toHaveLength(sum(look, (f) => f.lanes * f.dashesPerLane + f.beams));
			expect(plan.flashes).toHaveLength(sum(look, (f) => f.flashes));
		}
		const a = generateBattle(LOOKS.a),
			b = generateBattle(LOOKS.b);
		expect(b.tracers.length).toBeGreaterThan(a.tracers.length);
		expect(b.flashes.length).toBeGreaterThan(a.flashes.length);
	});

	it('keeps everything on unit directions within its front', () => {
		for (const look of Object.values(LOOKS)) {
			for (const front of look.fronts) {
				const plan = generateBattle({ ...look, fronts: [front] });
				const directions = [
					...plan.ships.map((s) => s.direction),
					...plan.tracers.flatMap((t) => [t.from, t.to]),
					...plan.flashes.map((f) => f.centre)
				];
				for (const d of directions) {
					expect(length(d)).toBeCloseTo(1, 6);
					// Long beams carry far, but a front never reaches round behind you.
					expect(dot(d, front.centre)).toBeGreaterThan(Math.cos(80 * DEG));
				}
			}
		}
	});

	it('lays out A and B exactly as before #126, so the card compares against today', () => {
		const hash = (id: 'a' | 'b') =>
			createHash('sha256')
				.update(JSON.stringify(generateBattle(LOOKS[id])))
				.digest('hex')
				.slice(0, 16);
		expect(hash('a')).toBe('cafe7e41ed675a30');
		expect(hash('b')).toBe('88e3a4f416bc0653');
	});

	it('keeps the free-flight looks A and B clear of the SDF-1 at the spawn', () => {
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
			expect(t.width).toBeGreaterThan(0);
		}
		for (const f of plan.flashes) {
			expect(f.period).toBeGreaterThan(0.5);
			expect(f.size).toBeGreaterThan(0);
		}
	});
});

/**
 * Where a direction lands in a 1280x720 view along `forward` (world up, the
 * game's 0.83 rad vertical field of view), in pixels; null if behind.
 */
function onScreen(forward: Vec3, d: Vec3): [number, number] | null {
	const cross = (a: Vec3, b: Vec3): Vec3 => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	];
	const r0 = cross([0, 1, 0], forward);
	const right = r0.map((x) => x / length(r0)) as unknown as Vec3;
	const up = cross(forward, right);
	const z = dot(d, forward);
	if (z <= 0) return null;
	const f = 360 / Math.tan(0.83 / 2);
	return [640 + (f * dot(d, right)) / z, 360 - (f * dot(d, up)) / z];
}
const inFrame = (p: [number, number] | null): p is [number, number] =>
	!!p && p[0] > 0 && p[0] < 1280 && p[1] > 0 && p[1] < 720;

describe('framing (#126: the two cinematic moments)', () => {
	const view = introCamera(createIntro('title'))!;
	const toward: Vec3 = [
		view.target.x - view.eye.x,
		view.target.y - view.eye.y,
		view.target.z - view.eye.z
	];
	const opening = toward.map((x) => x / length(toward)) as unknown as Vec3;
	/**
	 * The chase seat during the takeoff: behind the fighter on the deck (nose
	 * along +X), looking down onto it from SEAT's height (src/core/intro/launch.ts).
	 */
	const back: Vec3 = [
		-Math.cos(SEAT.azimuth) * SEAT.radius,
		-SEAT.height,
		-Math.sin(SEAT.azimuth) * SEAT.radius
	];
	const seat = back.map((x) => x / length(back)) as unknown as Vec3;

	for (const id of ['c', 'd'] as const) {
		const plan = generateBattle(LOOKS[id]);
		const big = plan.ships.filter((s) => s.size >= 20);

		it(`${id}: puts a big cruiser in the opening view's sky, above the SDF-1`, () => {
			const shown = big.map((s) => onScreen(opening, s.direction)).filter(inFrame);
			expect(shown.length).toBeGreaterThan(0);
			// The ship fills the lower middle; the sky is the top of the frame.
			for (const [, y] of shown) expect(y).toBeLessThan(300);
			expect(
				plan.flashes.filter((f) => inFrame(onScreen(opening, f.centre))).length
			).toBeGreaterThanOrEqual(3);
		});

		it(`${id}: puts the battle straight off the bow, in the sky above the deck`, () => {
			const shown = big.map((s) => onScreen(seat, s.direction)).filter(inFrame);
			expect(shown.length).toBeGreaterThan(0);
			// The deck's far edge sits about 215 px down; the hero is above it, near the middle.
			for (const [x, y] of shown) {
				expect(y).toBeLessThan(215);
				expect(Math.abs(x - 640)).toBeLessThan(400);
			}
			expect(
				plan.flashes.filter((f) => inFrame(onScreen(seat, f.centre))).length
			).toBeGreaterThanOrEqual(4);
		});
	}

	it('makes D bigger than C', () => {
		const largest = (id: 'c' | 'd') =>
			Math.max(...generateBattle(LOOKS[id]).ships.map((s) => s.size));
		expect(largest('d')).toBeGreaterThan(largest('c'));
	});
});

describe('fire widths (#74: thin lines)', () => {
	const isBeam = (t: { length: number }) => t.length > 1;

	it('draws tracers and beams as thin lines that still cover a pixel', () => {
		for (const look of Object.values(LOOKS)) {
			const plan = generateBattle(look);
			const tracers = plan.tracers.filter((t) => !isBeam(t));
			const beams = plan.tracers.filter(isBeam);
			expect(beams).toHaveLength(look.fronts.reduce((n, f) => n + f.beams, 0));
			for (const t of tracers) {
				expect(t.width).toBeGreaterThanOrEqual(TRACER_HALF_WIDTH[0]);
				expect(t.width).toBeLessThanOrEqual(TRACER_HALF_WIDTH[1]);
			}
			for (const t of beams) {
				expect(t.width).toBeGreaterThanOrEqual(BEAM_HALF_WIDTH[0]);
				expect(t.width).toBeLessThanOrEqual(BEAM_HALF_WIDTH[1]);
			}
		}
		// Full width at 800 px of height: a tracer under 2 px, a beam under 3,
		// and neither below one pixel, where a line starts to break up.
		expect(TRACER_HALF_WIDTH[1] * 2).toBeLessThanOrEqual(2);
		expect(BEAM_HALF_WIDTH[1] * 2).toBeLessThanOrEqual(3);
		expect(TRACER_HALF_WIDTH[0] * 2).toBeGreaterThanOrEqual(1);
		expect(BEAM_HALF_WIDTH[0]).toBeGreaterThan(TRACER_HALF_WIDTH[1]);
	});
});

describe('explosion dissolve (#74: a crescent, not a ring)', () => {
	const up = [0, 1] as const;
	const rim = (x: number, y: number) => [x * 0.97, y * 0.97] as const;

	it('lights from above, agreeing with the hulls’ lit top band and the scene key', () => {
		expect(Math.hypot(...BATTLE_LIGHT)).toBeCloseTo(1, 6);
		expect(BATTLE_LIGHT[1]).toBeGreaterThan(0.5);
	});

	it('starts as a whole disc', () => {
		for (const [x, y] of [[0, 0], rim(1, 0), rim(-1, 0), rim(0, 1), rim(0, -1)]) {
			expect(flashKeeps(x!, y!, 0.05, up)).toBe(true);
		}
	});

	it('eats in from the side away from the light, leaving a crescent with horns', () => {
		const age = 0.75;
		expect(flashKeeps(0, 0, age, up)).toBe(false); // the middle is gone
		expect(flashKeeps(...rim(0, -1), age, up)).toBe(false); // so is the dark rim: not a ring
		expect(flashKeeps(...rim(0, 1), age, up)).toBe(true); // the lit rim stays
		expect(flashKeeps(...rim(1, 0.1), age, up)).toBe(true); // and the horns
		expect(flashKeeps(...rim(-1, 0.1), age, up)).toBe(true);
	});

	it('turns with the light', () => {
		const left = [-1, 0] as const;
		expect(flashKeeps(...rim(-1, 0), 0.75, left)).toBe(true);
		expect(flashKeeps(...rim(1, 0), 0.75, left)).toBe(false);
	});

	it('only ever shrinks as it ages', () => {
		for (let i = 0; i <= 20; i++) {
			const [x, y] = [Math.cos(i * 0.31) * (i / 20), Math.sin(i * 0.31) * (i / 20)];
			let kept = true;
			for (let age = 0; age < 1; age += 0.05) {
				const now = flashKeeps(x, y, age, up);
				if (!kept) expect(now).toBe(false);
				kept = now;
			}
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
