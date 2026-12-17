/**
 * Players bump softly (#1788, David 2026-12-16: "Yes they should but no damage
 * to prevent griefing - just to make the world feel a bit more real. To
 * prevent door blocking it should be a soft collision so you can squeeze by").
 *
 * Two players on one world, as a unit: no room, no server. Each tick the core
 * step reads both players' records and says how fast each may go; the walk
 * here moves them by it on the 60 Hz tick, as the world's step will.
 */
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../city/simCity';
import type { SpacyHangar } from '../../city/spacyHangar';
import {
	BODY_RADIUS,
	BUMP,
	bumpStep,
	carHarmsMachine,
	pickBump,
	spacyGroundsOf,
	type BumpBody,
	type GroundsWeight
} from './bump';

const DT = 1 / 60;
/** Everywhere is the city: no U.N. Spacy grounds. */
const CITY: GroundsWeight = () => 1;
/** Everywhere is U.N. Spacy grounds. */
const LOT: GroundsWeight = () => 0;

const pilot = (id: number, x: number, z: number, vx = 0, vz = 0): BumpBody => ({
	id,
	x,
	y: 0,
	z,
	vx,
	vz,
	r: BODY_RADIUS.pilot,
	flying: false
});

interface Walk {
	readonly bodies: BumpBody[];
	/** Each body's slowest scale over the walk. */
	readonly slowest: Map<number, number>;
	readonly brushes: number;
}

/** Steps the bodies `ticks` times: the core decides each one's scale, the walk moves them by it. */
function walk(start: readonly BumpBody[], ticks: number, grounds = CITY): Walk {
	let bodies = start.map((b) => ({ ...b }));
	const slowest = new Map(bodies.map((b) => [b.id, 1]));
	let brushes = 0;
	for (let t = 0; t < ticks; t++) {
		const step = bumpStep(bodies, grounds);
		brushes += step.brushes.length;
		bodies = bodies.map((b) => {
			const s = step.scales.get(b.id) ?? 1;
			slowest.set(b.id, Math.min(slowest.get(b.id)!, s));
			return { ...b, x: b.x + b.vx * s * DT, z: b.z + b.vz * s * DT };
		});
	}
	return { bodies, slowest, brushes };
}

const WALK = 4;

const nearLot = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) =>
	x > r.x0 - BUMP.lotFade - 1 &&
	x < r.x1 + BUMP.lotFade + 1 &&
	z > r.z0 - BUMP.lotFade - 1 &&
	z < r.z1 + BUMP.lotFade + 1;

describe('players bump softly (#1788)', () => {
	it('A walking through standing B slows, gets past, and B does not move', () => {
		const a = pilot(1, -3, 0, WALK);
		const b = pilot(2, 0, 0.1);
		const out = walk([a, b], 120);
		const [a2, b2] = out.bodies;
		expect(out.slowest.get(1)!).toBeLessThan(0.9);
		expect(out.slowest.get(1)!).toBeGreaterThanOrEqual(1 - BUMP.slow - 1e-9);
		expect(a2!.x).toBeGreaterThan(b2!.x + a.r + b.r);
		expect(b2!.x).toBe(0);
		expect(b2!.z).toBe(0.1);
	});

	it('two players walking at each other both slow and both get through', () => {
		const out = walk([pilot(1, -3, 0, WALK), pilot(2, 3, 0.1, -WALK)], 120);
		const [a, b] = out.bodies;
		expect(out.slowest.get(1)!).toBeLessThan(0.9);
		expect(out.slowest.get(2)!).toBeLessThan(0.9);
		expect(a!.x).toBeGreaterThan(2);
		expect(b!.x).toBeLessThan(-2);
	});

	it('nobody can be pinned in a doorway: B walks through three players standing in it', () => {
		const door = [pilot(2, 0, 0), pilot(3, 0, 0.25), pilot(4, 0, -0.25)];
		const b = pilot(1, -4, 0, WALK);
		const free = 8 / WALK / DT;
		const out = walk([b, ...door], Math.ceil(free / (1 - BUMP.slow)));
		expect(out.bodies[0]!.x).toBeGreaterThan(4 - 1e-6);
		// B feels the crowd, but never more than the one slow.
		expect(out.slowest.get(1)!).toBeLessThan(0.9);
		expect(out.slowest.get(1)!).toBeGreaterThanOrEqual(1 - BUMP.slow - 1e-9);
		for (const d of out.bodies.slice(1)) expect(d.x).toBe(0);
	});

	it('a player standing still is never moved, by anyone', () => {
		const out = walk([pilot(1, -2, 0, WALK), pilot(2, 2, 0, -WALK), pilot(3, 0, 0)], 90);
		// Both walkers meet the one standing (and each other), and slow for it…
		expect(out.slowest.get(1)!).toBeLessThan(0.9);
		expect(out.slowest.get(2)!).toBeLessThan(0.9);
		// …which is not moved.
		expect(out.bodies[2]).toMatchObject({ x: 0, z: 0 });
	});

	it('B walking alongside A, overlapping, slows neither (Scout, #1788)', () => {
		const out = walk([pilot(1, 0, 0, WALK), pilot(2, 0.2, 0.3, WALK)], 120);
		expect(out.slowest.get(1)).toBe(1);
		expect(out.slowest.get(2)).toBe(1);
		// The same overlap with B cutting across into A does slow B.
		const across = walk([pilot(1, 0, 0, WALK), pilot(2, 0.2, 0.3, WALK, -WALK)], 6);
		expect(across.slowest.get(2)!).toBeLessThan(1);
	});

	it('chasing a friend slows the chaser, never the one ahead', () => {
		const out = walk([pilot(1, -1, 0, WALK * 1.5), pilot(2, 0, 0.1, WALK)], 60);
		expect(out.slowest.get(1)!).toBeLessThan(1);
		expect(out.slowest.get(2)).toBe(1);
	});

	it('the slow ramps in with overlap, never a step at contact', () => {
		const r = BODY_RADIUS.pilot * 2;
		const touch = bumpStep([pilot(1, -r + 0.01, 0, WALK), pilot(2, 0, 0)], CITY).scales.get(1)!;
		const deep = bumpStep([pilot(1, -r / 2, 0, WALK), pilot(2, 0, 0)], CITY).scales.get(1)!;
		expect(touch).toBeGreaterThan(0.95);
		expect(deep).toBeLessThan(touch);
	});

	it('on U.N. Spacy grounds they pass through: neither slows', () => {
		const meet = [pilot(1, -3, 0, WALK), pilot(2, 3, 0.1, -WALK)];
		const out = walk(meet, 120, LOT);
		expect(out.slowest.get(1)).toBe(1);
		expect(out.slowest.get(2)).toBe(1);
		// The same meeting in the city slows both.
		const city = walk(meet, 120, CITY);
		expect(city.slowest.get(1)!).toBeLessThan(1);
		expect(city.slowest.get(2)!).toBeLessThan(1);
	});

	it('at the lot line the bump fades in, never switching off in one tick', () => {
		const lineAt = 0;
		const grounds: GroundsWeight = (x) => Math.min(1, Math.max(0, (x - lineAt) / BUMP.lotFade));
		const at = (x: number) =>
			bumpStep([pilot(1, x - 0.3, 0, WALK), pilot(2, x, 0)], grounds).scales.get(1)!;
		const inside = at(-1),
			edge = at(BUMP.lotFade / 2),
			out = at(BUMP.lotFade + 1);
		expect(inside).toBe(1);
		expect(edge).toBeLessThan(1);
		expect(edge).toBeGreaterThan(out);
	});

	it('two Fighters in flight pass through each other, with a brush and no slowdown', () => {
		const jet = (id: number, x: number, vx: number): BumpBody => ({
			id,
			x,
			y: 120,
			z: 0,
			vx,
			vz: 0,
			r: BODY_RADIUS.fighter,
			flying: true
		});
		const out = walk([jet(1, -20, 150), jet(2, 20, -150)], 30);
		expect(out.slowest.get(1)).toBe(1);
		expect(out.slowest.get(2)).toBe(1);
		expect(out.brushes).toBeGreaterThan(0);
	});

	it('a Battloid walking through a pilot slows the same way and moves nobody', () => {
		const battloid: BumpBody = { ...pilot(1, -6, 0, WALK), r: BODY_RADIUS.battloid };
		const out = walk([battloid, pilot(2, 0, 0.5)], 240);
		expect(out.slowest.get(1)!).toBeLessThan(0.9);
		expect(out.bodies[0]!.x).toBeGreaterThan(BODY_RADIUS.battloid + BODY_RADIUS.pilot);
		expect(out.bodies[1]).toMatchObject({ x: 0, z: 0.5 });
	});

	it('a car another player drives does that player’s Veritech no harm; #1510 stands for your own and foes’', () => {
		expect(carHarmsMachine(2, 1)).toBe(false);
		expect(carHarmsMachine(1, 1)).toBe(true);
		expect(carHarmsMachine(1, null)).toBe(true);
	});

	it('changes no one’s health: the step says only how fast each goes and who brushed', () => {
		const step = bumpStep([pilot(1, -0.2, 0, WALK), pilot(2, 0, 0, -WALK)], CITY);
		expect(Object.keys(step).sort()).toEqual(['brushes', 'scales']);
		// A hard meeting: both slow, and that is all that happens.
		expect(step.scales.get(1)!).toBeLessThan(1);
		expect(step.scales.get(2)!).toBeLessThan(1);
		expect(step.brushes).toEqual([]);
	});

	it('is deterministic and does not lean on the order of the list', () => {
		const list = [pilot(1, -0.3, 0, WALK), pilot(2, 0, 0.1, -1), pilot(3, 0.2, -0.1)];
		const one = bumpStep(list, CITY);
		const two = bumpStep([...list].reverse(), CITY);
		expect([...two.scales].sort()).toEqual([...one.scales].sort());
		expect(bumpStep(list, CITY)).toEqual(one);
		expect(Math.min(...one.scales.values())).toBeLessThan(1);
	});

	it('`?bump=off` (sim) has players pass through each other everywhere', () => {
		expect(pickBump('')).toBe(true);
		expect(pickBump('?bump=off')).toBe(false);
		const step = bumpStep([pilot(1, -0.2, 0, WALK), pilot(2, 0, 0, -WALK)], CITY, false);
		expect([...step.scales.values()]).toEqual([1, 1]);
	});

	for (const seed of [1, 7])
		it(`city ${seed}: every depot's lot and the hangar's hall are U.N. Spacy grounds, the street is not`, () => {
			const layout = cityLayout('?unhangar=on', seed);
			const grounds = spacyGroundsOf(layout);
			const bunkers = layout.buildings.flatMap((b) => (b.bunker ? [b.bunker] : []));
			expect(bunkers.length).toBeGreaterThan(0);
			for (const b of bunkers) {
				const mid = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
					x: (r.x0 + r.x1) / 2,
					z: (r.z0 + r.z1) / 2
				});
				for (const r of [b.foot, b.house, b.room])
					expect(grounds(mid(r).x, b.ground, mid(r).z)).toBe(0);
				// Just past the lot's front, out on the street, the bump is back in full.
				const front = mid(b.foot);
				const depth =
					Math.abs((b.foot.x1 - b.foot.x0) * b.out[0]) +
					Math.abs((b.foot.z1 - b.foot.z0) * b.out[1]);
				const past = depth / 2 + BUMP.lotFade + 0.5;
				const street = { x: front.x + b.out[0] * past, z: front.z + b.out[1] * past };
				if (bunkers.every((o) => o === b || !nearLot(o.foot, street.x, street.z)))
					expect(grounds(street.x, b.ground, street.z)).toBe(1);
			}
			const h = layout.spacyHangars?.[0] as SpacyHangar;
			const hall = { x: (h.hall.x0 + h.hall.x1) / 2, z: (h.hall.z0 + h.hall.z1) / 2 };
			expect(grounds(hall.x, h.floor, hall.z)).toBe(0);
			expect(grounds(1e5, 0, 1e5)).toBe(1);
		});
});
