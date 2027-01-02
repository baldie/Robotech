// What the hive's tests share (#4365): what every seed's must keep to. A few seeds in
// hive.test.ts, ten in hive.sweep.test.ts.
import { expect } from 'vitest';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, driving, hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { groundTop } from '../city/ground';
import type { Rect } from '../city/layout';
import { riding } from './armourSkid.checks';
import { nearestOn, raycast, sweep } from '../collision/proxy';
import { atHive, cansOf, fromHive, HIVE, type Hive } from './hive';
import { PODS, podSolid } from './hivePods';
import { podExit, podsStruck } from './hivePodStep';
import { landTop, outwards, RINGS } from './land';
import { FLOWERS, PATCH, type Patch } from './flowers';
import { toRect } from './garage';
import { openGroundOf } from './openGround';
import { TROOPER_GROUND } from './scout';
import { dataOf, townOf } from './scout.checks';
import { townSpawn } from './town';

const ON = '&alphahives=on';
export const hiveTown = (seed: number) => townOf(seed, ON);

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/** The flowers by way in `k`, from the outermost in to the dome. */
export function laneOf(hive: Hive, flowers: readonly Patch[], k: number): Patch[] {
	const a = hive.gaps[k]!;
	const [s, c] = [Math.sin(a), Math.cos(a)];
	return flowers
		.filter((p) => p.kind === 'hive')
		.filter((p) => {
			const [x, z] = [p.x - hive.x, p.z - hive.z];
			return x * s + z * c > 0 && Math.abs(x * c - z * s) < 2;
		})
		.sort((p, q) => fromHive(hive, q) - fromHive(hive, p));
}

/** It stands among the ruins, off everything else, with cover outside and a way in. */
export function checkHive(seed: number): void {
	const { sim, ground } = hiveTown(seed);
	const { layout } = sim;
	const { hive } = layout;
	expect(hive, `seed ${seed} has a hive`).toBeDefined();
	if (!hive) return;

	// Inside the ruined city: past its green middle, short of the bare sand, with ruins round it.
	const out = outwards(hive.x, hive.z);
	expect(out).toBeGreaterThan(RINGS.green[0]);
	expect(out).toBeLessThan(RINGS.sand[0]);
	const middle = ({ lot: l }: (typeof layout.buildings)[number]) => ({
		x: (l.x0 + l.x1) / 2,
		z: (l.z0 + l.z1) / 2
	});
	const round = layout.buildings.filter((b) => fromHive(hive, middle(b)) < HIVE.reach + 75);
	expect(round.length, `seed ${seed}: ruins round it`).toBeGreaterThanOrEqual(3);
	expect(fromHive(hive, townSpawn().position)).toBeGreaterThan(HIVE.start);

	// Nothing else of the town's in its crater.
	const inside = (p: { x: number; z: number }) => atHive(hive, p.x, p.z, -HIVE.clear);
	for (const { lot: l } of layout.buildings) {
		const near = {
			x: Math.min(Math.max(hive.x, l.x0), l.x1),
			z: Math.min(Math.max(hive.z, l.z0), l.z1)
		};
		expect(inside(near), `seed ${seed}: a building in the crater`).toBe(false);
	}
	const things = [
		...sim.dressing.filter((p) => p.y < 1).map((p) => ({ what: p.item as string, ...p })),
		...(layout.garages ?? []).map((g) => ({ what: 'garage', x: g.x, z: g.z })),
		...(layout.trucks ?? []).map((t) => ({ what: 'truck', x: t.x, z: t.z })),
		...(layout.alpha ? [{ what: 'wreck', ...layout.alpha }] : []),
		...layout.flowers!.filter((p) => p.kind !== 'hive').map((p) => ({ what: 'flower', ...p })),
		...layout
			.land!.filter((m) => m.kind !== 'crater')
			.map((m) => ({ what: m.kind as string, ...m.box.center }))
	];
	expect(things.filter(inside).map((t) => t.what)).toEqual([]);

	// No flower of its own grows through a house or up a road, and the hangar is nowhere near.
	for (const p of layout.flowers!.filter((f) => f.kind === 'hive')) {
		const near = (r: Rect) => toRect(r, p.x, p.z) < PATCH.spread * 0.9;
		expect(
			layout.buildings.some((b) => near(b.lot)),
			`seed ${seed}: a flower in a house`
		).toBe(false);
		for (const s of layout.streets) {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			const on = along > s.from && along < s.to && Math.abs(across - s.at) < s.width / 2;
			expect(on, `seed ${seed}: a flower on a street`).toBe(false);
		}
	}
	expect(layout.hangar, `seed ${seed} has a hangar`).toBeDefined();
	expect(fromHive(hive, layout.hangar!), `seed ${seed}: the hangar`).toBeGreaterThan(350);

	// Every way in: flowers from outside the crater up to the dome, near enough one to the
	// next to be hidden all along, on the flat, with nothing in the way.
	expect(hive.gaps).toHaveLength(HIVE.gaps);
	hive.gaps.forEach((_, k) => {
		const lane = laneOf(hive, layout.flowers!, k);
		expect(fromHive(hive, lane[0]!)).toBeGreaterThan(HIVE.reach + 15);
		expect(fromHive(hive, lane.at(-1)!)).toBeLessThan(HIVE.dome.half + 5);
		lane
			.slice(1)
			.forEach((p, i) => expect(gap(p, lane[i]!)).toBeLessThan(2 * FLOWERS.shelterRadius));
		for (const p of lane) {
			expect(landTop(layout, p.x, p.z), `seed ${seed}: a flower up on the rim`).toBe(0);
			// The dome itself is no nearer than an Invid's own width.
			const free = ground.free(p);
			if (fromHive(hive, p) > HIVE.roots.out) expect(gap(free, p)).toBeLessThan(1e-6);
		}
	});
}

const rules = new Map<number, ReturnType<typeof make>>();
const make = (seed: number) => buildCityRules(dataOf(seed, ON), code, { sim: hiveTown(seed).sim });
export function hiveRulesOf(seed: number) {
	let r = rules.get(seed);
	if (!r) rules.set(seed, (r = make(seed)));
	return r;
}

/** The pilot walks straight at the dome from outside, `a` round it, for `sec`: where they got to, and how high they were. */
export function walkIn(seed: number, a: number, sec: number): { run: Run; high: number } {
	const r = hiveRulesOf(seed);
	const hive = r.hive!.at;
	const from = HIVE.reach + 6;
	const at = { x: hive.x + Math.sin(a) * from, z: hive.z + Math.cos(a) * from };
	const y = groundTop(hiveTown(seed).sim.layout, at.x, at.z);
	const start = startRun(r, { from: 'deck', speed: 0, stages: [] });
	let run: Run = { ...placePilot(start, r, { ...at, y }, a + Math.PI), scouts: [] };
	const ahead = hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) });
	let high = 0;
	for (let t = 0; t < (sec * 1000) / STEP_MS; t++) {
		run = stepRun(run, ahead, r).run;
		high = Math.max(high, run.foot!.position.y);
	}
	return { run, high };
}

/** The chamber (#4366): about 80 m across with nothing in it, shut all round and overhead but for its two ways in. */
export function checkChamber(seed: number): void {
	const { layout } = hiveTown(seed).sim;
	const { hive } = layout;
	if (!hive) return;
	const boxes = hive.built.map((e) => e.box);
	const shape = (u: number, y: number, o: (typeof HIVE.doors)[number]['outline']) => {
		// Inside the outline, and clear of its edge either way.
		const top = Math.max(
			...o.slice(1).map(([u1, y1], i) => {
				const [u0, y0] = o[i]!;
				if (u1 === u0 || u < u0 || u > u1) return -Infinity;
				return y0 + ((u - u0) / (u1 - u0)) * (y1 - y0);
			})
		);
		return Math.abs(u) < o.at(-1)![0] ? top - y : -1;
	};
	const TURN = 2 * Math.PI;
	let open = 0;
	for (let k = 0; k < 360; k++)
		for (const y of [0.6, 1.5, 4, 9, 13, 20]) {
			const a = (k / 360) * TURN;
			const from = { x: hive.x, y, z: hive.z };
			const hit = raycast(boxes, from, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 70);
			const where = `seed ${seed}: ${k} degrees, ${y} m up`;
			const edge = HIVE.doors.map(({ gap: g, outline }) => {
				const by = a - hive.gaps[g]!;
				return Math.cos(by) > 0 ? shape(Math.sin(by) * 41, y, outline) : -1;
			});
			if (edge.some((e) => e > 0.5)) open++;
			else if (edge.every((e) => e < -0.5)) {
				expect(hit, where).not.toBeNull();
				if (y < 10) expect(hit!, where).toBeGreaterThan(38);
				expect(hit!, where).toBeLessThan(44);
			}
		}
	expect(open).toBeGreaterThan(20);
	// Overhead, and nothing standing in it.
	for (let k = 0; k < 200; k++) {
		const [a, r] = [(k * 2.4) % TURN, 36 * Math.sqrt(k / 200)];
		const p = { x: hive.x + Math.sin(a) * r, y: 0.2, z: hive.z + Math.cos(a) * r };
		const up = raycast(boxes, p, { x: 0, y: 1, z: 0 }, 80);
		expect(up, `seed ${seed}: the roof`).not.toBeNull();
		expect(up!).toBeGreaterThan(12);
	}
	// A jet on its feet has all of the big way: a ball as big as half of one, through the middle of it.
	const a = hive.gaps[0]!;
	const at = (r: number) => ({
		x: hive.x + Math.sin(a) * r,
		y: 6.5,
		z: hive.z + Math.cos(a) * r
	});
	const all = hiveTown(seed).sim.world.boxes.map((e) => e.box);
	const near = all.filter((b) => fromHive(hive, b.center) < 75 && b.center.y + b.half.y > 0.1);
	const way = sweep(near, at(51), at(0), 6);
	expect(way.normal, `seed ${seed}: a jet by the big way`).toBeNull();
	// Every canister is out in the open, with a way to it from the big way in.
	const { ground } = hiveTown(seed);
	for (const c of cansOf(hive)) {
		expect(gap(ground.free(c), c)).toBeLessThan(1e-6);
		expect(gap(ground.way(at(52), c).at(-1)!, c)).toBeLessThan(1e-6);
	}
}

/** The rim can be climbed anywhere, and walked through at a way in; the dome is solid. */
export function checkWalks(seed: number): void {
	const { hive } = hiveTown(seed).sim.layout;
	if (!hive) return;
	// Half a length on from a way in there is a length of rim.
	const over = walkIn(seed, hive.gaps[0]! + (2 * 2 * Math.PI) / HIVE.lengths, 14);
	expect(over.high, `seed ${seed}: over the rim`).toBeGreaterThan(HIVE.rim.tall * 0.7);
	expect(fromHive(hive, over.run.foot!.position)).toBeLessThan(HIVE.rim.inner);
	const shut = walkIn(seed, hive.gaps[2]! + 0.04, 30);
	expect(shut.high, `seed ${seed}: in by the gap`).toBeLessThan(2);
	const off = fromHive(hive, shut.run.foot!.position);
	expect(off).toBeLessThan(HIVE.rim.inner);
	expect(off).toBeGreaterThan(HIVE.dome.half - 1);
	// There is a way into the chamber behind the other two (#4366).
	for (const k of [0, 1]) {
		const { run } = walkIn(seed, hive.gaps[k]!, 18);
		expect(fromHive(hive, run.foot!.position), `seed ${seed}: way ${k}`).toBeLessThan(36);
	}

	// The Cyclone goes up and over it too, and comes to the dome in one piece.
	const r = hiveRulesOf(seed);
	const a = hive.gaps[0]! + (2 * 2 * Math.PI) / HIVE.lengths;
	const from = HIVE.reach + 12;
	const on = { x: hive.x + Math.sin(a) * from, z: hive.z + Math.cos(a) * from };
	let run = riding(r, on.x, on.z, a + Math.PI, 12);
	let high = 0;
	for (let t = 0; t < 4 * 60; t++) {
		run = stepRun(run, driving, r).run;
		high = Math.max(high, (run.drive ?? run.foot!.position).y);
	}
	expect(high, `seed ${seed}: the bike over the rim`).toBeGreaterThan(HIVE.rim.tall * 0.7);
	expect(fromHive(hive, run.drive ?? run.foot!.position)).toBeLessThan(HIVE.rim.inner + 2);
	expect(run.death.mia).toBeNull();
}

/**
 * The pilot goes in by way `k`, from the outermost flower to the one by the dome, its guards
 * about as they are in play. Nobody notices. Then a shot, and the same flowers hide nobody.
 */
export function checkSneak(seed: number, k: number): void {
	const r = hiveRulesOf(seed);
	const hive = r.hive!.at;
	const lane = laneOf(hive, r.flowers!.at, k);
	const first = lane[0]!;
	const start = startRun(r, { from: 'deck', speed: 0, stages: [] });
	const mine = start.scouts!.filter((s) => s.hive);
	let run: Run = {
		...placePilot(start, r, { x: first.x, y: 0, z: first.z }, hive.gaps[k]! + Math.PI),
		scouts: mine
	};
	let ticks = 0;
	for (const next of lane.slice(1)) {
		for (let t = 0; gap(run.foot!.position, next) > 0.6; t++) {
			expect(t, `seed ${seed}: stuck on the way in`).toBeLessThan(600);
			const { x, z } = run.foot!.position;
			const yaw = Math.atan2(next.x - x, next.z - z);
			run = { ...run, foot: { ...run.foot!, yaw, facing: yaw } };
			run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), r).run;
			ticks++;
			expect(run.hive!.alarm, `seed ${seed}: noticed after ${ticks} ticks`).toBeNull();
		}
	}
	expect(fromHive(hive, run.foot!.position)).toBeLessThan(HIVE.dome.half + 5);
	expect(run.death.mia).toBeNull();
	// Now a shot, by the very button, from a clear head: the flowers' own spell (#3713) disarms.
	const clear: { -readonly [K in keyof Run]: Run[K] } = { ...run };
	delete clear.hallucination;
	const shot = stepRun(clear, hands({ shoot: () => true }), r).run;
	expect(shot.hive!.alarm, `seed ${seed}: a shot sets it off`).not.toBeNull();
	const shelter = r.flowers!.code.shelterNow(shot, r);
	expect(shelter?.(mine[0]!.position, shot.foot!.position) ?? false).toBe(false);
}

/**
 * Its pods (#4502): a dozen or more, each flat on the wall, off its neighbours and the ways in.
 * A Shock Trooper out of any of them stands clear of the wall, with a way to the middle.
 */
export function checkPods(seed: number): void {
	const { ground, sim } = townOf(seed, ON);
	const { hive } = sim.layout;
	if (!hive) return;
	const world = hiveRulesOf(seed).hive!.world;
	const begun = startRun(hiveRulesOf(seed), { from: 'deck', speed: 0, stages: [] });
	// As a Shock Trooper gets about in it (./trooperGround), and as a Scout does.
	const big = openGroundOf(world.layout, world.world, undefined, TROOPER_GROUND);
	expect(hive.pods.length, `seed ${seed}: pods`).toBeGreaterThanOrEqual(12);
	const boxes = hive.built.map((e) => e.box);
	hive.pods.forEach((pod, k) => {
		const where = `seed ${seed}: pod ${k}`;
		const [s, c] = [Math.sin(pod.yaw), Math.cos(pod.yaw)];
		// The wall is behind all of it, within a hand or so of where the pod has it, leaning in over it.
		for (const u of [-PODS.rim[0], 0, PODS.rim[0]])
			for (const y of [0.3, pod.at.y, pod.at.y + PODS.rim[1]]) {
				const from = { x: pod.at.x + s * 5 + c * u, y, z: pod.at.z + c * 5 - s * u };
				const hit = raycast(boxes, from, { x: -s, y: 0, z: -c }, 12);
				expect(hit, where).not.toBeNull();
				expect(hit! - 5 + (y - pod.at.y) * Math.tan(pod.lean), where).toBeCloseTo(0, 1);
			}
		// No round or blast from outside the dome reaches a pod, at any height (#4540).
		for (const y of [0.5, 1.5, 3, 5, 6, 6.5, 7, 7.5, 9]) {
			const from = { x: pod.at.x - s * 12, y, z: pod.at.z - c * 12 };
			const hit = raycast(boxes, from, { x: s, y: 0, z: c }, 20);
			expect(hit, `${where} at y=${y}: outside dome wall`).not.toBeNull();
			const to = { x: from.x + s * hit!, y, z: from.z + c * hit! };
			const shot = { from, to, travelMs: 0, lands: 'world' as const };
			expect(
				podsStruck({ run: begun, contact: null, hit: null, blaster: { shot } }, hive).run.hive!
					.pods,
				`${where} at y=${y}: round from outside`
			).toBeUndefined();
			expect(
				podsStruck({ run: begun, contact: null, hit: null, mines: { blew: [to] } }, hive).run.hive!
					.pods,
				`${where} at y=${y}: blast on outside`
			).toBeUndefined();
		}
		// ...and from inside the chamber, both a round and a blast still break it.
		const inside = { x: pod.at.x + s * 12, y: pod.at.y, z: pod.at.z + c * 12 };
		const inHit = raycast(boxes, inside, { x: -s, y: 0, z: -c }, 20);
		expect(inHit, `${where}: inner wall`).not.toBeNull();
		const inTo = { x: inside.x - s * inHit!, y: pod.at.y, z: inside.z - c * inHit! };
		expect(
			podsStruck(
				{
					run: begun,
					contact: null,
					hit: null,
					blaster: { shot: { from: inside, to: inTo, travelMs: 0, lands: 'world' } }
				},
				hive
			).run.hive!.pods?.[k]?.hits,
			`${where}: round from inside`
		).toBe(1);
		const blast = { x: pod.at.x + s * 2, y: pod.at.y, z: pod.at.z + c * 2 };
		expect(
			podsStruck({ run: begun, contact: null, hit: null, mines: { blew: [blast] } }, hive).run.hive!
				.pods?.[k]?.broke,
			`${where}: blast from inside`
		).toBeDefined();
		const solid = podSolid(pod, true);
		for (const o of hive.pods.slice(k + 1))
			expect(gap(o.at, pod.at), where).toBeGreaterThan(2 * solid.half.x + 0.5);
		for (const can of cansOf(hive))
			expect(gap(nearestOn(solid, { ...can, y: 1 }), can), where).toBeGreaterThan(0.5);
		const out = podExit(world, pod);
		expect(gap(big.free(out), out), where).toBeLessThan(0.05);
		expect(gap(out, pod.at), where).toBeLessThan(PODS.out[1]);
		expect(gap(big.way(out, hive).at(-1)!, hive), where).toBeLessThan(1);
		expect(ground.straight(out, { x: out.x + s * 4, z: out.z + c * 4 }), where).toBe(true);
	});
}
