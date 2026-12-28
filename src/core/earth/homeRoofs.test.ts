// The hole in a hurt home's roof (#3544) is open to a shot from however far off the
// lot, as it is from beside it, where the rooms stand in for the shut shell.
import { describe, expect, it } from 'vitest';
import type { Building } from '../city/layout';
import type { Vec3 } from '../math';
import { traceBeam } from '../onfoot/blaster';
import { SHOULDER } from '../onfoot/camera';
import { hands } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { armoured, go, layoutOf, openingOf, play, rulesOf } from './armourJump.checks';
import { openFloor } from './homeInterior';
import type { HomeId } from './homePlans';
import { homesOf } from './homes.checks';

const SEED = 5;
const rules = rulesOf(SEED);
const { world } = rules.foot!;
/** The roofs alone: the frames of windows and doorways are ./homeFrames.test's. */
const windows = { ...rules.windows!, all: [], doors: [] };
// (The ruin's rafters stand over its hole, and stop a shot from anywhere.)
const OPENED = homesOf(layoutOf(SEED).buildings).flatMap(({ b, id }) => {
	const hole = openingOf(b);
	return hole ? [{ b, id, hole }] : [];
});
type Opened = (typeof OPENED)[number];
const home = (id: HomeId) => OPENED.find((h) => h.id === id)!;
const top = (b: Building) => b.parts.at(-1)!.y1;
const FIRE = hands({ fire: () => true });

/** The four sides of `h`'s lot: a spot `off` m off the middle of the hole's side of it, and the way in. */
const sides = ({ b: { lot }, hole }: Opened, off: number) => {
	const [x, z] = [(hole.x0 + hole.x1) / 2, (hole.z0 + hole.z1) / 2];
	return [
		{ x: lot.x0 - off, z },
		{ x: lot.x1 + off, z },
		{ x, z: lot.z0 - off },
		{ x, z: lot.z1 + off }
	].map((p) => ({ ...p, heading: Math.atan2(x - p.x, z - p.z) }));
};
/** Spots on the floor under the hole, `n` by `n`. */
const floorOf = ({ b, id, hole }: Opened, n: number): Vec3[] =>
	Array.from({ length: n * n }, (_, k) => ({
		x: hole.x0 + ((hole.x1 - hole.x0) * ((k % n) + 0.5)) / n,
		y: openFloor(b, id),
		z: hole.z0 + ((hole.z1 - hole.z0) * (Math.floor(k / n) + 0.5)) / n
	}));

/** The armour at the top of its full jump from `at`, jump held all the way up (#3596). */
function aloft(at: { x: number; z: number; heading: number }): Run {
	const up = play(
		rules,
		stepRun(armoured(rules, at.x, at.z, at.heading), go({ jump: true, up: true }), rules).run,
		90,
		go({ up: true })
	);
	const { run } = up.reduce((a, s) => (s.run.foot!.position.y > a.run.foot!.position.y ? s : a));
	expect(run.foot!.position.y).toBeGreaterThan(3);
	return run;
}
/** Where the armour's round lands, fired at `to`. */
function shoots(run: Run, to: Vec3): Vec3 {
	const p = run.foot!.position;
	const tall = rules.drive!.tuning.classes.cyclone.armour!.legs.height;
	const flat = Math.hypot(to.x - p.x, to.z - p.z);
	// The eye is over the right shoulder: turned as much less.
	const yaw = Math.atan2(to.x - p.x, to.z - p.z) - Math.asin(Math.min(1, SHOULDER.right / flat));
	const pitch = Math.atan2(to.y - (p.y + tall - 0.12 + SHOULDER.up), flat);
	const foot = { ...run.foot!, yaw, facing: yaw, pitch };
	return stepRun({ ...run, foot, scouts: [] }, FIRE, rules).armour!.shot!.to;
}
/** How many of the armour's rounds at the floor under the hole land under the roof, from `off` m off the lot. */
const goIn = (h: Opened, off: number): number =>
	sides(h, off).reduce((n, side) => {
		const run = aloft(side);
		return n + floorOf(h, 4).filter((to) => shoots(run, to).y < top(h.b) - 0.35).length;
	}, 0);

/** A line down at `to`, from `off` m off a side of the lot and `up` m over the shell. */
function* lines(h: Opened, off: number, n: number) {
	const { lot } = h.b;
	const body = h.b.parts.at(-1)!;
	for (const side of sides(h, off))
		for (const up of [0.5, 2, 5])
			for (let i = 0; i < n * n; i++) {
				// All over the house, the hole and what roof it has left.
				const to = {
					x: lot.x0 + ((lot.x1 - lot.x0) * ((i % n) + 0.5)) / n,
					y: openFloor(h.b, h.id),
					z: lot.z0 + ((lot.z1 - lot.z0) * (Math.floor(i / n) + 0.5)) / n
				};
				const from = { x: side.x, y: top(h.b) + up, z: side.z };
				const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
				// Clear of the rim, where the shell stands a hair wider than the rooms' lid.
				const k = (top(h.b) - from.y) / way.y;
				const [x, z] = [from.x + way.x * k, from.z + way.z * k];
				if (Math.min(x - body.x0, body.x1 - x, z - body.z0, body.z1 - z) < 0.1) continue;
				const l = Math.hypot(way.x, way.y, way.z);
				yield { from, dir: { x: way.x / l, y: way.y / l, z: way.z / l } };
			}
}

/** The fallen homes whose rubble a laser at the old hole gets any further into than the heap itself lets it: none. */
function throughRubble(): string[] {
	const { ruins } = rules;
	return OPENED.flatMap((h) => {
		const building = layoutOf(SEED).buildings.indexOf(h.b);
		ruins!.stand(fallen(building), 100_000);
		const none = { ...windows, roofs: [] };
		const further = [...lines(h, 3, 4)].filter(({ from, dir }) => {
			const met = traceBeam(from, dir, 40, world, windows, null, []).at;
			const heap = traceBeam(from, dir, 40, world, none, null, []).at;
			return Math.hypot(met.x - heap.x, met.y - heap.y, met.z - heap.z) > 1e-3;
		});
		ruins!.stand(undefined, 0);
		return further.length ? [`${h.id}: ${further.length}`] : [];
	});
}
/** A town where that building has long been rubble. */
const fallen = (building: number) =>
	({
		buildings: {
			hurt: {
				[building]: {
					hp: 0,
					level: 4,
					wound: true,
					hits: [],
					lastLegAt: 1,
					rumbleAt: 5,
					fallAt: 10,
					settled: true
				}
			},
			pending: []
		},
		tears: {},
		thrown: []
	}) as unknown as NonNullable<Run['ruins']>;

describe('the hole in a hurt home’s roof (#3544)', () => {
	it.each([1.6, 2, 4])('lets the armour’s gun in on a jump, %d m off the lot', (off) => {
		expect(OPENED.length).toBe(6);
		const bungalow = home('bungalow-hurt');
		// The control: near enough that its rooms stood there already.
		expect(goIn(bungalow, 1.4)).toBeGreaterThan(20);
		expect(goIn(bungalow, off)).toBeGreaterThan(20);
		for (const id of ['ranch-hurt', 'farmhouse-hurt', 'mobile-hurt'] as const)
			expect(goIn(home(id), off), id).toBeGreaterThan(4);
	});

	it('stops a laser from out there where one from over the house stops', () => {
		let through = 0;
		const wrong = OPENED.flatMap((h) => {
			const [x, z] = [(h.hole.x0 + h.hole.x1) / 2, (h.hole.z0 + h.hole.z1) / 2];
			// The house with its rooms standing there, wherever the line begins.
			const rooms = {
				near: (_x: number, _z: number, reach: number, y0: number, y1: number) =>
					world.near(x, z, reach + 40, y0, y1)
			};
			return [...lines(h, 3, 7)].flatMap(({ from, dir }) => {
				const met = traceBeam(from, dir, 40, world, windows, null, []).at;
				const should = traceBeam(from, dir, 40, rooms, windows, null, []).at;
				if (should.y < top(h.b) - 0.35) through++;
				// The roof it has left, where the shell's top and the rooms' lid are a hand apart.
				if (met.y > top(h.b) - 0.01 && should.y > top(h.b) - 0.06) return [];
				const apart = Math.hypot(met.x - should.x, met.y - should.y, met.z - should.z);
				return apart < 0.05 ? [] : [`${h.id}: ${JSON.stringify({ from, met, should })}`];
			});
		});
		expect(through).toBeGreaterThan(100);
		expect(wrong.length, wrong.slice(0, 5).join('\n')).toBe(0);
		// A home that has come down has no roof to have a hole in: its heap stops a line as it did.
		expect(throughRubble()).toEqual([]);
	});
});
