import { describe, expect, it } from 'vitest';
import { dressCity, facing } from './dressing';
import { frontYaw } from './kits';
import { KERB, LAWN } from './ground';

import { cityLayout, type CityLayout, type Rect } from './layout';
import { groundAt, macrossCity } from './levels';
import { PARK_PATH, PLAN_MIN, parkPlan, type ParkPlan } from './parkPlan';
import type { XZ } from './ways';

/** Inside a convex polygon, edges excluded by `pad` metres. */
function inside(poly: readonly XZ[], x: number, z: number, pad = 0): boolean {
	let sign = 0;
	for (let i = 0; i < poly.length; i++) {
		const [ax, az] = poly[i]!,
			[bx, bz] = poly[(i + 1) % poly.length]!;
		const len = Math.hypot(bx - ax, bz - az);
		const c = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / len;
		if (Math.abs(c) < pad) return false;
		const s = Math.sign(c);
		if (sign && s && s !== sign) return false;
		if (s) sign = s;
	}
	return true;
}

const onLawn = (plan: ParkPlan, x: number, z: number, pad = 0) =>
	plan.lawns.some((l) => inside(l, x, z, pad));

const within = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

const CITIES: CityLayout[] = [cityLayout(5), macrossCity(7)];

describe('a laid-out park (#2274)', () => {
	const area: Rect = { x0: -78, x1: 79, z0: -41, z1: 41 };
	const plan = parkPlan(area, 'park')!;

	it('cuts its lawn into four convex pieces inside it, none over the court', () => {
		expect(plan.lawns).toHaveLength(4);
		for (const l of plan.lawns) for (const [x, z] of l) expect(within(area, x, z)).toBe(true);
		const c = plan.court!;
		for (let x = c.x0 + 0.5; x < c.x1; x += 2)
			for (let z = c.z0 + 0.5; z < c.z1; z += 2) expect(onLawn(plan, x, z)).toBe(false);
	});

	it('leaves an open path from each corner, where the crossings land, to the court', () => {
		const c = plan.court!;
		for (const [ax, cx] of [
			[area.x0, c.x0],
			[area.x1, c.x1]
		] as const)
			for (const [az, cz] of [
				[area.z0, c.z0],
				[area.z1, c.z1]
			] as const)
				for (let t = 0; t <= 1; t += 0.02) {
					const x = ax + (cx - ax) * t,
						z = az + (cz - az) * t;
					// The path's middle, and a metre less than half its width either side.
					const len = Math.hypot(cx - ax, cz - az);
					const n = [-(cz - az) / len, (cx - ax) / len];
					for (const s of [-1, 0, 1]) {
						const o = s * (PARK_PATH / 2 - 1);
						expect(onLawn(plan, x + n[0]! * o, z + n[1]! * o)).toBe(false);
					}
				}
	});

	it('stands its trees on the lawn, clear of the paths', () => {
		for (const [x, z] of plan.plantings) expect(onLawn(plan, x, z, 1.5)).toBe(true);
	});

	it('keeps its seats inside it: benches round the court and along the paths, tables in groups', () => {
		for (const s of plan.seats) expect(within(area, s.x, s.z)).toBe(true);
		expect(
			plan.seats.filter((s) => s.kind === 'bench' && within(plan.court!, s.x, s.z))
		).toHaveLength(8);
		expect(plan.seats.filter((s) => s.kind === 'table')).toHaveLength(6);
	});
});

describe('a laid-out plaza (#2274)', () => {
	const area: Rect = { x0: 0, x1: 148, z0: 0, z1: 73 };
	const plan = parkPlan(area, 'plaza', { planters: true })!;

	it('lays a green round a paved court, quartered by its paths, paving all round it', () => {
		expect(plan.lawns.length).toBe(8);
		const c = plan.court!;
		expect(onLawn(plan, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)).toBe(false);
		// The cross through it is paving, out to the green's edges.
		for (let x = area.x0; x < area.x1; x += 1)
			expect(onLawn(plan, x, (area.z0 + area.z1) / 2)).toBe(false);
		for (let z = area.z0; z < area.z1; z += 1)
			expect(onLawn(plan, (area.x0 + area.x1) / 2, z)).toBe(false);
	});

	it('stands its planters on the paving, off the green, and its tables beside them', () => {
		for (const [x, z] of plan.plantings.slice(0, 6)) {
			expect(within(area, x, z)).toBe(true);
			expect(onLawn(plan, x, z)).toBe(false);
		}
		for (const t of plan.seats.filter((s) => s.kind === 'table')) {
			const near = Math.min(
				...plan.plantings.slice(0, 4).map(([x, z]) => Math.hypot(x - t.x, z - t.z))
			);
			expect(near).toBeLessThan(8);
		}
	});
});

it('keeps no plan for a place too narrow for one: the forecourt strips', () => {
	expect(parkPlan({ x0: 0, x1: 200, z0: 0, z1: PLAN_MIN - 1 }, 'plaza')).toBeNull();
});

describe.each(CITIES.map((c) => [c.seed, c] as const))(
	'the laid-out places of city %i',
	(_, layout) => {
		const placed = dressCity(layout, { lowPower: false });
		const planned = layout.open
			.map((o) => ({ o, plan: parkPlan(o, o.kind) }))
			.filter((p): p is { o: (typeof layout.open)[number]; plan: ParkPlan } => p.plan !== null);

		it('has some', () => {
			expect(planned.length).toBeGreaterThan(2);
		});

		it('stands a landmark on every court', () => {
			for (const { plan } of planned) {
				if (!plan.court) continue;
				const c = plan.court;
				expect(
					placed.some((p) => p.item.startsWith('rcprops/') && within(c, p.x, p.z)),
					`${plan.kind} at ${plan.centre}`
				).toBe(true);
			}
		});

		it('stands every park tree on its lawn', () => {
			for (const { o, plan } of planned) {
				if (plan.kind !== 'park') continue;
				const trees = layout.props.filter((p) => p.kind === 'tree' && within(o, p.x, p.z));
				expect(trees.length).toBeGreaterThan(0);
				for (const t of trees) expect(onLawn(plan, t.x, t.z), `tree at ${t.x},${t.z}`).toBe(true);
			}
		});

		it('stands every seat on the lawn or paving it is drawn on, never under the lawn (#2274 review)', () => {
			for (const { o, plan } of planned)
				for (const p of placed) {
					if (!within(o, p.x, p.z) || (p.item !== 'street/cafe' && !p.item.endsWith('/bench')))
						continue;
					if (!onLawn(plan, p.x, p.z, 0.5)) continue;
					// On a lawn: it stands on the lawn's top, as core/city/ground lays it.
					const top = (groundAt(layout, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) || KERB) + LAWN;
					expect(p.y, `${p.item} at ${p.x},${p.z}`).toBeCloseTo(top, 6);
				}
		});

		it('sets out most of each plan’s seats, each benches facing the way its plan says', () => {
			for (const { o, plan } of planned) {
				const seats = placed.filter(
					(p) => within(o, p.x, p.z) && (p.item === 'street/cafe' || p.item.endsWith('/bench'))
				);
				expect(seats.length, `${plan.kind} at ${plan.centre}`).toBeGreaterThanOrEqual(
					Math.ceil(plan.seats.length * 0.6)
				);
				for (const p of seats) {
					const s = plan.seats.find((s) => Math.hypot(s.x - p.x, s.z - p.z) < 1e-6);
					if (!s || s.kind !== 'bench') continue;
					const yaw = p.yaw - frontYaw(p.item);
					expect(Math.cos(yaw - facing(s.face))).toBeCloseTo(1, 6);
				}
			}
		});
	}
);
