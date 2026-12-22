import { describe, expect, it } from 'vitest';
import { bakedItems } from './city/kitMeshes.checks';
import { FIGHTER_SHAPE } from './collision/fighterShape';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { pushOut } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import { add, cross, dot, length, rotateVector, scale, sub, type Vec3 } from './math';
import { autopilotRoute, defaultAutopilotTuning, inBreachCone } from './mission/autopilot';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { lookRotation } from './mission/sequencer';
import { shipLength } from './sdf1';
import {
	WRECK_EXTENT,
	WRECK_LOOK,
	withWreck,
	wreckBox,
	wreckDrawn,
	wreckOrigin,
	wreckPieces,
	wreckPose,
	type WreckPiece
} from './spaceWreck';

const { breach, wayIn } = NEW_SDF1_LAYOUT;
const { center: C, normal: N, up: U } = breach;
const SIDE = cross(N, U);
/** Half the VF-1's 14.8 m wingspan (Canon.md), and a metre to spare. */
const FIGHTER = 8.5;
const SETTLED = 30_000;

const at = (p: WreckPiece, ms: number) => wreckPose(p, ms)!.position;
const speed = (p: WreckPiece, ms: number) => length(sub(at(p, ms + 10), at(p, ms))) / 0.01;
function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
	const d = sub(b, a);
	const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
	return length(sub(p, add(a, scale(d, t))));
}

describe('the breach’s wreckage (#2456)', () => {
	const pieces = wreckPieces();

	it('is not there before the hull blows', () => {
		expect(pieces.length).toBe(WRECK_LOOK.count);
		for (const p of pieces) expect(wreckPose(p, null)).toBeNull();
	});

	it('starts every piece at the hole', () => {
		expect(pieces.length).toBeGreaterThan(0);
		for (const p of pieces) {
			const off = sub(at(p, 0), C);
			expect(Math.abs(dot(off, N))).toBeLessThan(1e-6);
			// Inside the torn ellipse (core/breach/tear: 7.5 x 5.75 m canon, half).
			const ring = Math.hypot(dot(off, SIDE) / shipLength(7.5), dot(off, U) / shipLength(5.75));
			expect(ring).toBeLessThanOrEqual(1 + 1e-9);
		}
	});

	it('bursts outward and slows all the way, until it has nearly stopped', () => {
		expect(pieces.length).toBeGreaterThan(0);
		for (const p of pieces) {
			let last = Infinity;
			let far = -1;
			for (let ms = 0; ms <= SETTLED; ms += 1000) {
				const v = speed(p, ms);
				expect(v).toBeLessThan(last);
				last = v;
				const out = length(sub(at(p, ms), C));
				expect(out).toBeGreaterThan(far);
				far = out;
			}
			expect(speed(p, 0)).toBeGreaterThan(15);
			expect(speed(p, 20_000)).toBeLessThan(1);
			expect(speed(p, SETTLED)).toBeLessThan(0.1);
		}
	});

	it('spins some pieces slowly, each about its own axis, and leaves the rest still', () => {
		const spinning = pieces.filter((p) => p.spin > 0);
		expect(spinning.length).toBeGreaterThan(pieces.length * 0.3);
		expect(spinning.length).toBeLessThan(pieces.length * 0.8);
		expect(new Set(spinning.map((p) => JSON.stringify(p.axis))).size).toBe(spinning.length);
		for (const p of pieces) {
			// Slow: no quicker than a turn in twelve seconds.
			expect(p.spin).toBeLessThan((2 * Math.PI) / 12);
			const a = wreckPose(p, 0)!.orientation;
			const b = wreckPose(p, 5000)!.orientation;
			const same = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) > 1 - 1e-9;
			expect(same).toBe(p.spin === 0);
		}
	});

	it('gives the same burst for the same seed, and another for another', () => {
		expect(wreckPieces(7)).toEqual(wreckPieces(7));
		expect(wreckPieces(7)).not.toEqual(wreckPieces(8));
		const p = wreckPieces(7)[3]!;
		expect(wreckPose(p, 4321)).toEqual(wreckPose(wreckPieces(7)[3]!, 4321));
	});

	it('keeps the way in clear at every moment', () => {
		expect(pieces.length).toBeGreaterThan(0);
		const line = [...wayIn, C];
		for (const p of pieces)
			for (let ms = 0; ms <= SETTLED; ms += ms < 3000 ? 100 : 1000) {
				const q = at(p, ms);
				for (let i = 0; i + 1 < line.length; i++)
					expect(toSegment(q, line[i]!, line[i + 1]!) - p.radius).toBeGreaterThan(FIGHTER);
			}
	});

	it('keeps every route the autopilot can take clear, whenever it is flown', () => {
		expect(pieces.length).toBeGreaterThan(0);
		const T = defaultAutopilotTuning;
		const tan = Math.tan((T.halfAngle * Math.PI) / 180);
		// The whole span a piece crosses, so no moment of the burst is left out.
		const spans = pieces.map((p) => ({ a: at(p, 0), b: at(p, 1e9), r: p.radius + FIGHTER }));
		let flown = 0;
		let worst = Infinity;
		for (const out of [5, 15, 40, 80, 150, 250, 350, 450, 520, 599])
			for (const share of [0, 0.6, 0.99])
				for (let turn = 0; turn < 8; turn++)
					for (const nose of [0, 40, 64.9])
						for (let lean = 0; lean < 4; lean++) {
							const round = (turn * Math.PI) / 4;
							const across = share * (T.apex + out * tan);
							const off = add(scale(SIDE, Math.cos(round)), scale(U, Math.sin(round)));
							const position = add(add(C, scale(N, out)), scale(off, across));
							const a = (nose * Math.PI) / 180;
							const l = round + (lean * Math.PI) / 2;
							const to = add(scale(SIDE, Math.cos(l)), scale(U, Math.sin(l)));
							const forward = add(scale(N, -Math.cos(a)), scale(to, Math.sin(a)));
							const craft = { position, orientation: lookRotation(forward), speed: 200 };
							if (!inBreachCone(craft, breach, T)) continue;
							flown++;
							const { samples } = autopilotRoute(craft, breach, T);
							for (let i = 0; i < samples.length; i += 3)
								for (const s of spans)
									worst = Math.min(worst, toSegment(samples[i]!, s.a, s.b) - s.r);
						}
		expect(flown).toBeGreaterThan(300);
		expect(worst).toBeGreaterThan(0);
	});

	it('comes to rest off the hull', () => {
		expect(pieces.length).toBeGreaterThan(0);
		const { open } = hullProxies();
		for (const p of pieces) expect(pushOut(open, at(p, SETTLED), p.radius)).toBeNull();
	});

	it('draws half on low power, every solid piece among them', () => {
		const low = wreckDrawn(true);
		expect(wreckDrawn(false)).toEqual(pieces);
		expect(low.length).toBe(WRECK_LOOK.count / 2);
		expect(pieces.filter((p) => p.solid).length).toBeGreaterThan(0);
		for (const p of pieces) if (p.solid) expect(low).toContain(p);
	});

	it('is as big as its models are', async () => {
		expect(pieces.length).toBeGreaterThan(0);
		const baked = new Map([
			...(await bakedItems('holdjoin')),
			...(await bakedItems('depotstores'))
		]);
		for (const p of pieces) {
			const { min, max } = WRECK_EXTENT[p.item]!;
			for (let k = 0; k < 3; k++) {
				expect(min[k]).toBeCloseTo(baked.get(p.item)!.min![k]!, 3);
				expect(max[k]).toBeCloseTo(baked.get(p.item)!.max![k]!, 3);
			}
		}
	});
});

describe('the wreckage is solid (#2456)', () => {
	const open: Graze = (_, next) => ({ state: next, contact: null });
	const solid = wreckPieces().filter((p) => p.solid);
	const small = wreckPieces().filter((p) => !p.solid);
	const run = (p: WreckPiece, ms: number | null) => {
		// Flown across the piece's middle, out from the ship.
		const mid = at(p, SETTLED);
		const orientation = lookRotation(N);
		const state = (k: number) => ({ position: add(mid, scale(N, k)), orientation, speed: 200 });
		return withWreck(open, ms, defaultGrazeTuning)(state(-1), state(1), 1000 / 60, FIGHTER_SHAPE);
	};

	it('stops a fighter where a large piece is, and nowhere before the blow', () => {
		expect(solid.length).toBeGreaterThan(0);
		for (const p of solid) {
			expect(run(p, SETTLED).contact).not.toBeNull();
			expect(run(p, null).contact).toBeNull();
			expect(run(p, 0).contact).toBeNull();
		}
	});

	it('lets it through the small pieces that stand clear of the large', () => {
		expect(small.some((p) => run(p, SETTLED).contact === null)).toBe(true);
	});

	it('is solid where it is drawn', () => {
		expect(solid.length).toBeGreaterThan(0);
		for (const p of solid) {
			const pose = wreckPose(p, 9000)!;
			const origin = wreckOrigin(p, pose);
			const { min, max } = WRECK_EXTENT[p.item]!;
			const b = wreckBox(p, pose);
			const back = { x: -b.orientation.x, y: -b.orientation.y, z: -b.orientation.z };
			for (const x of [min[0], max[0]])
				for (const y of [min[1], max[1]])
					for (const z of [min[2], max[2]]) {
						// A corner as drawn: the pack's x negated, scaled, turned, from its origin.
						const own = scale({ x: -x!, y: y!, z: z! }, p.scale);
						const corner = add(origin, rotateVector(pose.orientation, own));
						const local = rotateVector({ ...back, w: b.orientation.w }, sub(corner, b.center));
						for (const k of ['x', 'y', 'z'] as const)
							expect(Math.abs(local[k])).toBeCloseTo(b.half[k], 6);
					}
		}
	});

	it('gives the harder of the hull’s contact and a piece’s', () => {
		expect(solid.length).toBeGreaterThan(0);
		const p = solid[0]!;
		const from = add(at(p, SETTLED), scale(N, -1));
		const state = (k: number) => ({
			position: add(from, scale(N, k)),
			orientation: lookRotation(N),
			speed: 200
		});
		const hull = (impactSpeed: number): Graze => {
			const contact = { point: from, normal: N, impactSpeed };
			return (_, next) => ({ state: next, contact });
		};
		const meet = (speed: number, ms: number | null) =>
			withWreck(hull(speed), ms, defaultGrazeTuning)(state(0), state(2), 16, FIGHTER_SHAPE);
		expect(meet(1e6, SETTLED).contact!.impactSpeed).toBe(1e6);
		expect(meet(-1, SETTLED).contact!.impactSpeed).toBeGreaterThanOrEqual(0);
		expect(meet(5, null).contact!.impactSpeed).toBe(5);
	});
});
