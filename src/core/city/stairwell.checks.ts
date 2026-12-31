// The stairwell and wall joints (#311), shared by two test files (#472, #680):
//
//   stairwell.test.ts         buildings picked to cover every plan and shape,
//                             in `npm run ci:fast`;
//   stairwell.sweep.test.ts   every building of seed 1, with the avenue (#664)
//                             and without, in `npm test`, `npm run ci` and CI.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import type { Interior, Partition, Rect } from './interior';

const EPS = 0.01;

/** A wall's footprint on plan: walls here run along x or z. */
function footprint(w: Partition): Rect | null {
	const t = w.thickness / 2;
	if (Math.abs(w.a[1] - w.b[1]) < 1e-6)
		return {
			x0: Math.min(w.a[0], w.b[0]),
			x1: Math.max(w.a[0], w.b[0]),
			z0: w.a[1] - t,
			z1: w.a[1] + t
		};
	if (Math.abs(w.a[0] - w.b[0]) < 1e-6)
		return {
			x0: w.a[0] - t,
			x1: w.a[0] + t,
			z0: Math.min(w.a[1], w.b[1]),
			z1: Math.max(w.a[1], w.b[1])
		};
	return null;
}

const overlap = (p: Rect, q: Rect) => ({
	x: Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0),
	z: Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0)
});

/** Is the point inside the box (by its own axes)? Boxes here are upright, turned about y only. */
function inBox(b: Box, p: { x: number; y: number; z: number }) {
	const dx = p.x - b.center.x,
		dz = p.z - b.center.z;
	// Another storey's, or further off than it reaches however it is turned: most of them (#4032).
	const reach = b.half.x + b.half.z + 1e-3;
	if (Math.abs(p.y - b.center.y) > b.half.y + 1e-6) return false;
	if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
	const yaw = 2 * Math.atan2(b.orientation.y, b.orientation.w);
	const c = Math.cos(-yaw),
		s = Math.sin(-yaw);
	const lx = c * dx + s * dz,
		lz = -s * dx + c * dz;
	return Math.abs(lx) <= b.half.x + 1e-6 && Math.abs(lz) <= b.half.z + 1e-6;
}

/** Registers the stairwell checks on the interiors (or a function making them), the interiors of city `seed`. */
export function stairwellChecks(
	pick: readonly Interior[] | (() => readonly Interior[]),
	seed: number,
	// A sweep's chunk may hold no lift, or no building at all; a pick must.
	{ requireLifts = true }: { requireLifts?: boolean } = {}
): void {
	// A function builds the sample on first use, inside a test, so a sweep's
	// chunks cost nothing at load (#506) and each is built once.
	let built: readonly Interior[] | undefined;
	const sampleOf = () => (built ??= typeof pick === 'function' ? pick() : pick);
	const where = (inside: Interior, level: number) =>
		`seed ${seed} building ${inside.id} level ${level}`;

	it('stands every wall on its floor and runs it to the ceiling', () => {
		for (const inside of sampleOf())
			for (const f of inside.floors)
				for (const w of f.walls) {
					expect(w.y0, where(inside, f.level)).toBeCloseTo(f.y, 6);
					expect(w.y1, where(inside, f.level)).toBeGreaterThanOrEqual(f.ceiling - 1e-6);
				}
	});

	it('rails every floor’s hole but where its flights come and go (#533)', () => {
		for (const inside of sampleOf()) {
			const { stair } = inside;
			inside.floors.forEach((f, k) => {
				const h = f.floorHole;
				if (!h) return;
				// The flight up through this hole, and whether one goes on up from here.
				const into = stair.flights.find((fl) => Math.abs(fl.y1 - f.y) < 1e-6)!;
				const goesOn = stair.flights.some((fl) => Math.abs(fl.y0 - f.y) < 1e-6);
				const alongX = Math.abs(into.to[1] - into.from[1]) < 1e-6;
				const y = f.y + 0.5;
				/** Does a line from the floor into the hole meet a rail (or a flight) at knee height? */
				const guarded = (p: readonly [number, number], q: readonly [number, number]) => {
					for (let t = 0; t <= 1; t += 0.02) {
						const x = p[0] + (q[0] - p[0]) * t,
							z = p[1] + (q[1] - p[1]) * t;
						if (stair.boxes.some((b) => inBox(b, { x, y, z }))) return true;
					}
					return false;
				};
				const edges: { p: [number, number]; q: [number, number] }[] = [];
				const lo = alongX ? [h.x0, h.x1] : [h.z0, h.z1];
				const head = alongX ? into.to[0] : into.to[1];
				const deadAt = Math.abs(head - lo[0]!) < Math.abs(head - lo[1]!) ? lo[1]! : lo[0]!;
				const sideLo = alongX ? h.z0 : h.x0,
					sideHi = alongX ? h.z1 : h.x1;
				const pt = (u: number, v: number): [number, number] => (alongX ? [u, v] : [v, u]);
				const dir = deadAt === lo[0] ? -1 : 1;
				// Across the dead end.
				for (const v of [0.2, 0.5, 0.8].map((t) => sideLo + (sideHi - sideLo) * t))
					edges.push({ p: pt(deadAt + dir * 0.35, v), q: pt(deadAt - dir * 0.35, v) });
				// Along both sides (one is the flight going on up's, where one does).
				for (const u of [0.2, 0.5, 0.8].map((t) => lo[0]! + (lo[1]! - lo[0]!) * t))
					for (const [edge, out] of [
						[sideLo, -1],
						[sideHi, 1]
					] as const)
						edges.push({ p: pt(u, edge + out * 0.35), q: pt(u, edge - out * 0.35) });
				for (const e of edges)
					expect(
						guarded(e.p, e.q),
						`${where(inside, f.level)}: open into the hole from ${e.p[0].toFixed(2)}, ${e.p[1].toFixed(2)}${goesOn ? '' : ' (top)'}`
					).toBe(true);
				void k;
			});
		}
	});

	it('never doubles two walls up on one spot', () => {
		for (const inside of sampleOf())
			for (const f of inside.floors) {
				const rects = f.walls.map(footprint);
				for (let i = 0; i < rects.length; i++)
					for (let j = i + 1; j < rects.length; j++) {
						const p = rects[i],
							q = rects[j];
						if (!p || !q) continue;
						const o = overlap(p, q);
						expect(
							o.x > EPS && o.z > EPS,
							`${where(inside, f.level)}: ${f.walls[i]!.kind} and ${f.walls[j]!.kind} overlap ${o.x.toFixed(3)} x ${o.z.toFixed(3)}`
						).toBe(false);
					}
			}
	});

	it('closes every corner where two walls meet: no notch at the joint', () => {
		for (const inside of sampleOf())
			for (const f of inside.floors) {
				const rects = f.walls.map(footprint);
				for (let i = 0; i < rects.length; i++)
					for (let j = 0; j < rects.length; j++) {
						const p = rects[i],
							q = rects[j];
						if (!p || !q || i === j) continue;
						// p along x, q along z: the square where their bands cross.
						if (p.x1 - p.x0 < p.z1 - p.z0 || q.z1 - q.z0 < q.x1 - q.x0) continue;
						const joint: Rect = { x0: q.x0, x1: q.x1, z0: p.z0, z1: p.z1 };
						const o1 = overlap(p, joint),
							o2 = overlap(q, joint);
						// Both reach the joint: it must be filled by one of them.
						if (o1.x < -EPS || o1.z < -EPS || o2.x < -EPS || o2.z < -EPS) continue;
						// Filled by the walls there: these two, or a wall carrying one of them on.
						const filled = [0.05, 0.5, 0.95].every((u) =>
							[0.05, 0.5, 0.95].every((v) => {
								const x = joint.x0 + (joint.x1 - joint.x0) * u,
									z = joint.z0 + (joint.z1 - joint.z0) * v;
								return rects.some((r) => r && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
							})
						);
						expect(
							filled,
							`${where(inside, f.level)}: ${f.walls[i]!.kind} meets ${f.walls[j]!.kind} with a notch at ${joint.x0.toFixed(2)}, ${joint.z0.toFixed(2)}`
						).toBe(true);
					}
			}
	});

	it('ends a wall on the wall it runs into, not short of it', () => {
		for (const inside of sampleOf())
			for (const f of inside.floors) {
				const rects = f.walls.map(footprint);
				f.walls.forEach((w, i) => {
					const p = rects[i];
					if (!p) return;
					const alongX = Math.abs(w.a[1] - w.b[1]) < 1e-6;
					for (const end of [w.a, w.b]) {
						for (let j = 0; j < rects.length; j++) {
							const q = rects[j];
							if (!q || j === i) continue;
							// Only a wall square across this one's end.
							const across = alongX
								? end[1] > q.z0 + EPS && end[1] < q.z1 - EPS
								: end[0] > q.x0 + EPS && end[0] < q.x1 - EPS;
							if (!across) continue;
							const d = alongX
								? Math.max(q.x0 - end[0], end[0] - q.x1)
								: Math.max(q.z0 - end[1], end[1] - q.z1);
							expect(
								d <= EPS || d > 0.3,
								`${where(inside, f.level)}: ${w.kind} stops ${d.toFixed(3)} m short of a ${f.walls[j]!.kind}`
							).toBe(true);
						}
					}
				});
			}
	});

	it('starts and ends every flight on a landing or a floor', () => {
		for (const inside of sampleOf()) {
			const { stair, floors, roof } = inside;
			const standing = (x: number, z: number, y: number) =>
				stair.landings.some(
					(l) =>
						Math.abs(l.y - y) < 1e-6 &&
						x >= l.x0 - 1e-6 &&
						x <= l.x1 + 1e-6 &&
						z >= l.z0 - 1e-6 &&
						z <= l.z1 + 1e-6
				) ||
				floors.some(
					(f) =>
						Math.abs(f.y - y) < 1e-6 &&
						!(
							f.floorHole &&
							x > f.floorHole.x0 &&
							x < f.floorHole.x1 &&
							z > f.floorHole.z0 &&
							z < f.floorHole.z1
						)
				) ||
				// The roof, where the stair comes out on it (#409, #680): the top
				// floor's slab inside the headhouse, clear of the stair's hole.
				(!!roof &&
					Math.abs(roof.y - y) < 1e-6 &&
					x >= roof.house.x0 - 1e-6 &&
					x <= roof.house.x1 + 1e-6 &&
					z >= roof.house.z0 - 1e-6 &&
					z <= roof.house.z1 + 1e-6 &&
					!stair.holes.some(
						(h) =>
							Math.abs(h.y - y) < 1e-6 &&
							x > h.rect.x0 &&
							x < h.rect.x1 &&
							z > h.rect.z0 &&
							z < h.rect.z1
					));
			for (const fl of stair.flights) {
				const l = Math.hypot(fl.to[0] - fl.from[0], fl.to[1] - fl.from[1]);
				const d = [(fl.to[0] - fl.from[0]) / l, (fl.to[1] - fl.from[1]) / l];
				// A step's depth off each end, and across the flight's width.
				for (const s of [-0.4, 0, 0.4]) {
					const side = [-d[1]! * fl.width * s, d[0]! * fl.width * s];
					expect(
						standing(
							fl.from[0] - d[0]! * 0.1 + side[0]!,
							fl.from[1] - d[1]! * 0.1 + side[1]!,
							fl.y0
						),
						`seed ${seed} building ${inside.id}: foot of the flight at ${fl.y0}`
					).toBe(true);
					expect(
						standing(fl.to[0] + d[0]! * 0.1 + side[0]!, fl.to[1] + d[1]! * 0.1 + side[1]!, fl.y1),
						`seed ${seed} building ${inside.id}: head of the flight at ${fl.y1}`
					).toBe(true);
				}
			}
		}
	});

	it('never runs a flight through a wall', () => {
		for (const inside of sampleOf())
			for (const fl of inside.stair.flights) {
				const hw = fl.width / 2;
				const xs = [fl.from[0], fl.to[0]],
					zs = [fl.from[1], fl.to[1]];
				const alongX = Math.abs(fl.from[1] - fl.to[1]) < 1e-6;
				const r: Rect = alongX
					? { x0: Math.min(...xs), x1: Math.max(...xs), z0: zs[0]! - hw, z1: zs[0]! + hw }
					: { x0: xs[0]! - hw, x1: xs[0]! + hw, z0: Math.min(...zs), z1: Math.max(...zs) };
				for (const f of inside.floors) {
					if (f.ceiling < fl.y0 || f.y > fl.y1) continue;
					for (const w of f.walls) {
						const p = footprint(w);
						if (!p) continue;
						const o = overlap(p, r);
						expect(
							o.x > EPS && o.z > EPS,
							`seed ${seed} building ${inside.id}: a flight crosses a ${w.kind} wall`
						).toBe(false);
					}
				}
			}
	});

	it('gives the lift shaft’s walls collision as tall as the walls drawn', () => {
		let walls = 0;
		for (const inside of sampleOf())
			for (const f of inside.floors)
				for (const w of f.walls.filter((w) => w.kind === 'lift')) {
					walls++;
					const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
					// Clear of the door: 0.3 m in from the wall's first end.
					const t = 0.3 / l;
					const p = { x: w.a[0] + (w.b[0] - w.a[0]) * t, z: w.a[1] + (w.b[1] - w.a[1]) * t };
					for (const y of [w.y0 + 0.05, w.y1 - 0.05])
						expect(
							f.boxes.some((b) => inBox(b, { x: p.x, y, z: p.z })),
							`${where(inside, f.level)}: lift wall at ${y.toFixed(2)}`
						).toBe(true);
				}
		if (requireLifts) expect(walls).toBeGreaterThan(0);
	});
}
