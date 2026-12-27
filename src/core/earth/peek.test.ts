import { describe, expect, it } from 'vitest';
import { shotFrom } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { PEEK, peekFan, peekLit, peekRay, pickSearchEye } from './peek';
import {
	EAST_SIDE,
	eastSide,
	eyeOf,
	floorSpots,
	HOUSE,
	inAtWindow,
	peeker,
	peekOn,
	plain,
	sim,
	throughWall,
	WIDE,
	world
} from './peek.checks';
import { peekLight, scoutAt, stepScout, type Scout } from './scout';
import { apart, at, hunt } from './scout.checks';

const EAST = Math.PI / 2;
const inside = world.peek!.inside(HOUSE);
const spots = floorSpots(inside);
const { wall, windowAt, besideWindow } = eastSide(inside);
/** Every third of them, for what plays a whole peek at each. */
const some = spots.filter((_, k) => k % 3 === 0);
/** Whether `s`'s light is on a pilot stood at `p` now. */
const litBody = (s: Scout, p: Vec3) => {
	const l = peekLight(s, world);
	return !!l && PEEK.body.some((up) => peekLit(l, { ...p, y: p.y + up }));
};
/** The first moment of a peek at HOUSE's east side: its eye still, its cone out. */
const opened = (house = HOUSE, side = EAST_SIDE) =>
	peekOn(peeker(house, side), 1, null, { until: (s) => s.scout.mind.peek !== undefined }).at(-1)!
		.scout;

describe('when the searching eye is out (#3237)', () => {
	it('is out only while it hunts one it has lost, stood still at a house’s side', () => {
		const found = hunt(
			scoutAt(world, { x: -60, z: 0 }, EAST),
			world,
			4,
			at(-20, 0),
			(s) => s.raised === 'spotted'
		);
		const { steps } = hunt(found.scout, world, 70, null, (s) => s.scout.alert.state === 'unaware');
		const out = steps.filter((s) => s.scout.mind.peek !== undefined);
		expect(out.length * STEP_MS, 'ms of it on one search').toBeGreaterThan(PEEK.ms);
		for (const { scout: s } of out) {
			expect(s.alert.state).toBe('heard');
			const place = world.places.hiding[s.mind.place!]!;
			expect(place.building).toBe(s.mind.peek);
			expect(apart(place, s.position)).toBeLessThan(1.3);
			expect(peekLight(s, world)?.building).toBe(s.mind.peek);
		}
		// Not on the way there, nor once it has given up.
		expect(steps.some((s) => s.scout.speed > 1 && s.scout.mind.peek !== undefined)).toBe(false);
		expect(steps.at(-1)!.scout.mind.peek).toBeUndefined();
		// With the toggle off, never.
		const off = hunt(found.scout, plain, 70, null).steps;
		expect(off.some((s) => s.scout.mind.peek !== undefined)).toBe(false);
	});

	it('sweeps both ways, once, then moves on to the next place', () => {
		const from = opened();
		expect(from.mind.peek).toBe(HOUSE);
		const steps = peekOn(from, 12, null, { until: (s) => s.scout.mind.peek === undefined });
		const ms = steps.length * STEP_MS;
		expect(ms).toBeGreaterThan(PEEK.ms - 200);
		expect(ms).toBeLessThan(PEEK.ms + 200);
		// Looking in from the east is looking west: -90 degrees.
		const off = steps.map((s) => Math.sin(s.scout.heading + EAST));
		expect(Math.max(...off)).toBeGreaterThan(0.6);
		expect(Math.min(...off)).toBeLessThan(-0.6);
		expect(steps.at(-1)!.scout.mind.place).not.toBe(from.mind.place);
	});

	it('goes in at once when it is shot, feels an engine, or falls', () => {
		const s = opened();
		expect(peekLight(s, world)?.building).toBe(HOUSE);
		const shot = { ...s, alert: shotFrom(s.alert, at(0, 0)) };
		expect(stepScout(shot, null, world, STEP_MS).scout.mind.peek).toBeUndefined();
		const pulse = { at: at(s.position.x + 20, s.position.z), reach: 200, runs: true } as const;
		const felt = stepScout(s, null, world, STEP_MS, undefined, [pulse]).scout;
		expect(felt.mind.peek).toBeUndefined();
		const down = { ...s, health: { ...s.health, left: 0 } };
		expect(peekLight(down, world)).toBeNull();
		// A house that has come down has nothing to look into.
		const gone = stepScout(s, null, world, STEP_MS, () => true).scout;
		expect(gone.mind.peek).toBeUndefined();
	});
});

describe('what it sees by it (#3237)', () => {
	it('is blind outside the cone, where its open eyes would have you', () => {
		// Out beside it in the open: near, and well off to one side.
		const s = opened();
		const beside = [
			at(s.position.x + 0.5, s.position.z + 3),
			at(s.position.x + 3, s.position.z),
			at(s.position.x - 1, s.position.z - 5)
		];
		for (const p of beside) {
			const seen = peekOn(s, 1, p);
			expect(seen.every((x) => x.scout.mind.peek === HOUSE && !x.scout.alert.sees)).toBe(true);
			expect(peekOn(s, 1, p, { w: plain }).some((x) => x.scout.alert.sees)).toBe(true);
		}
	});

	it('has you exactly when the light has been on you, wherever you stand in the house', () => {
		let had = 0;
		let safe = 0;
		for (const p of some) {
			let run = 0;
			let on = litBody(opened(), p);
			const steps = peekOn(opened(), 5, p, { until: (s) => s.raised === 'spotted' });
			for (const { scout: s, raised } of steps.slice(0, -1)) {
				// The step sees by the light it began with.
				expect(s.alert.sees, `${p.x}, ${p.z}`).toBe(on);
				run = on ? run + STEP_MS : 0;
				on = litBody(s, p);
				expect(raised).toBeUndefined();
				expect(run).toBeLessThan(PEEK.spotMs + STEP_MS);
			}
			if (steps.at(-1)!.raised === 'spotted') {
				had++;
				expect(run).toBeGreaterThan(PEEK.spotMs - 2 * STEP_MS);
				// It has you, and its eyes are wide open again.
				expect(steps.at(-1)!.scout.mind.peek).toBeUndefined();
			} else safe++;
		}
		// Some of the house is in its way and some is not: there is somewhere to hide.
		expect(had).toBeGreaterThan(5);
		expect(safe).toBeGreaterThan(10);
	});

	it('finds nobody through a window but by its light, on its way up to the house or after', () => {
		// Walking up from 12 m off, a pilot stood in plain view behind a window all the way.
		const there = peeker();
		const s = { ...there, position: { ...there.position, x: there.position.x + 12 } };
		const p = at(wall.a[0] - 0.75, windowAt(there.position.z), 0.3);
		const steps = peekOn(s, 8, p, { until: (x) => x.raised === 'spotted' });
		const first = steps.findIndex((x) => x.scout.alert.sees);
		expect(steps[first - 1]?.scout.mind.peek).toBe(HOUSE);
		expect(steps.at(-1)!.raised).toBe('spotted');
		// With the toggle off its open eyes have them long before it is there.
		const off = peekOn(s, 8, p, { w: plain, until: (x) => x.raised === 'spotted' });
		expect(off.length).toBeLessThan(first / 2);
		// Out in the open it sees them coming up as ever.
		const open = peekOn(s, 1, at(s.position.x - 6, s.position.z)).find((x) => x.scout.alert.sees);
		expect(open).toBeDefined();
		expect(open!.scout.mind.peek).toBeUndefined();
	});

	it('stops on you, and goes on sweeping if you slip out before it has you', () => {
		// As soon in its sweep as there is a spot to be caught at.
		const { scout: s } = peekOn(opened(), 2, null).find(({ scout }) =>
			spots.some((q) => litBody(scout, q))
		)!;
		const p = spots.find((q) => litBody(s, q))!;
		expect(p, 'a spot in the light as it opens').toBeDefined();
		const seen = peekOn(s, 0.15, p).at(-1)!.scout;
		expect(seen.alert).toMatchObject({ sees: true, state: 'heard' });
		expect(seen.mind.peek).toBe(HOUSE);
		const after = peekOn(seen, PEEK.ms / 1000 - 0.3, null);
		expect(after.every((x) => x.scout.mind.peek === HOUSE && !x.raised)).toBe(true);
	});

	it('finds one stood at a window, and passes over one pressed to the wall beside it', () => {
		const caught = (z: number) =>
			peekOn(opened(), 8, at(wall.a[0] - 0.75, z, 0.3)).some((x) => x.raised === 'spotted');
		// The window nearest its eye, and the middle of the wall between that and the next.
		const pane = windowAt(peeker().position.z);
		expect([caught(pane), caught(besideWindow(pane))]).toEqual([true, false]);
	});
});

describe('where its light falls (#3237)', () => {
	it('is what a straight line from the eye reaches: in at a window, through doorways, never a wall', () => {
		let lit = 0;
		for (const house of [HOUSE, WIDE])
			for (const side of [0, 1, 2, 3]) {
				const s = opened(house, side);
				const l = peekLight(s, world);
				expect(l?.building, `house ${house}, side ${side}`).toBe(house);
				const eye = eyeOf(s);
				for (const q of floorSpots(l!.inside))
					for (const up of [0.4, 1.2, 2.1, 3]) {
						const p = { ...q, y: q.y + up };
						// Turned straight at it, so only the house can keep it off.
						const yaw = Math.atan2(p.x - eye.x, p.z - eye.z);
						const down = Math.atan2(Math.abs(p.y - eye.y), apart(p, eye));
						const aimed = { ...l!, yaw };
						const clear = inAtWindow(eye, p) && !throughWall(l!.inside, eye, p);
						const on = down < (PEEK.half * Math.PI) / 180 && clear;
						expect(peekLit(aimed, p), `${house}/${side}: ${p.x}, ${p.y}, ${p.z}`).toBe(on);
						if (on) lit++;
						// ...and turned more than the cone away, nothing.
						expect(peekLit({ ...l!, yaw: yaw + 0.24 }, p)).toBe(false);
					}
			}
		expect(lit).toBeGreaterThan(200);
	});

	it('is stopped by what stands outside the window', () => {
		const l = peekLight(opened(), world)!;
		expect(l).not.toBeNull();
		const yaws = Array.from({ length: 40 }, (_, k) => l.yaw + (k - 20) * 0.04);
		const open = yaws.filter((yaw) => peekRay(l, yaw));
		expect(open.length).toBeGreaterThan(8);
		expect(open.some((yaw) => peekRay({ ...l, blocked: () => true }, yaw))).toBe(false);
	});

	it('hands the view the same rays, as a fan', () => {
		const l = peekLight(opened(), world)!;
		expect(l).not.toBeNull();
		const fan = peekFan(l, l.yaw);
		const { rays, wide } = PEEK.fan;
		expect(fan).toHaveLength(rays * 8);
		let open = 0;
		for (let k = 0; k < rays; k++) {
			const ray = peekRay(l, l.yaw + ((k + 0.5) / rays - 0.5) * 2 * wide);
			expect(fan[k * 4 + 3], `ray ${k}`).toBe(ray ? 1 : 0);
			if (!ray) continue;
			open++;
			const got = [
				...fan.slice(k * 4, k * 4 + 3),
				...fan.slice((rays + k) * 4, (rays + k) * 4 + 3)
			];
			[ray.near, ray.lo, ray.hi, ray.far, ray.top, ray.at].forEach((v, i) =>
				expect(got[i], `ray ${k}, ${i}`).toBeCloseTo(v, 4)
			);
		}
		expect(open).toBeGreaterThan(rays / 5);
	});

	it('is asked for by its own word', () => {
		expect(peekLight(opened(), world)).not.toBeNull();
		expect(peekLight(opened(), plain)).toBeNull();
		expect(['on', 'off', ''].map((v) => pickSearchEye(`?searchingeye=${v}`))).toEqual([
			true,
			false,
			true
		]);
		expect(pickSearchEye('')).toBe(true);
		expect(sim.layout.buildings[HOUSE]).toBeDefined();
	});
});
