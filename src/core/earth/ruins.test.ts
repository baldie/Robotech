// Standing ruins further out in the Earth town (#3405): walked into on foot,
// solid where solid and open where open for walking, shots and Invid sight, and
// brought down like any other building.
import { describe, expect, it } from 'vitest';
import { Ruins, RUIN, RUIN_STAGES } from '../city/ruin';
import { raycast } from '../collision/proxy';
import { sees } from '../guide/alert';
import { STAND_STILL } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { buildCityRules } from '../net/cityRules';
import { code, hands } from '../players/hands.checks';
import { pilotInvincible, stepRun, type Run, type RunRules } from '../run';
import { LAYER } from '../world/layers';
import { away as awayIn, begin as beginIn } from './flowers.checks';
import { INDOORS } from './indoors';
import { grown, openGround } from './openGround';
import { isRuinId, RUIN_CHECKS, RUIN_IDS, type RuinId } from './ruinPlans';
import { checkRuins, ruinPoint } from './ruins.checks';
import { SCOUT, scoutAt } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';

/** The gas stations as the wrecks they were (#3405), which `?gaspumps=off` brings back (#4345); a whole one is gasStation.test.ts's. */
const WRECKS = '&gaspumps=off';
const { sim, world } = townOf(5, WRECKS);
const rules = buildCityRules(dataOf(5, WRECKS), code, { sim });
const begin = (r = rules): Run => beginIn(r);
const away = (run: Run): Run => awayIn(run, rules);

const { layout } = sim;

/** First standing ruin of kind `id` in seed 5's town. */
function findRuin(id: RuinId) {
	const index = layout.buildings.findIndex((b) => b.prefab?.id === id);
	expect(index, id).toBeGreaterThanOrEqual(0);
	return { id: index, b: layout.buildings[index]! };
}

/** Walk pilot on foot toward (tx, tz) for up to `seconds`. */
function walkTo(run: Run, tx: number, tz: number, seconds = 6, r: RunRules = rules): Run {
	for (let t = 0; t < seconds * 60; t++) {
		const p = run.foot!.position;
		if (Math.hypot(tx - p.x, tz - p.z) < 0.45) break;
		const off = Math.atan2(tx - p.x, tz - p.z) - run.foot!.yaw;
		const turn = Math.atan2(Math.sin(off), Math.cos(off));
		run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1, turn }) }), r).run;
	}
	return run;
}

/** Raycast a shot segment `[a, b]` against solid building boxes in `world`. */
function shotHits(
	a: { readonly x: number; readonly y: number; readonly z: number },
	b: { readonly x: number; readonly y: number; readonly z: number }
): number | null {
	const dx = b.x - a.x,
		dy = b.y - a.y,
		dz = b.z - a.z;
	const dist = Math.hypot(dx, dy, dz);
	const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
	let best = dist;
	let hitBuilding: number | null = null;
	for (const e of world.world.boxes) {
		if (!(e.layers & LAYER.BUILDING)) continue;
		const hit = raycast([e.box], a, dir, best);
		if (hit !== null && hit < best) {
			best = hit;
			hitBuilding = e.building ?? -1;
		}
	}
	return hitBuilding;
}

describe('standing ruins in the Earth town (#3405)', () => {
	it.each([1, 5, 42])(
		'stand outside the middle blocks with all five kinds and block nothing (seed %i)',
		(seed) => {
			expect(checkRuins(seed)).toEqual([]);
		}
	);

	it('let the pilot walk straight in on foot through each ruin’s gap, and stop at solid walls', () => {
		for (const kind of RUIN_IDS) {
			const { b } = findRuin(kind);
			const check = RUIN_CHECKS[kind];
			const start = ruinPoint(b, check.walkIn[0][0], 0, check.walkIn[0][1]);
			const goal = ruinPoint(b, check.walkIn[1][0], 0, check.walkIn[1][1]);
			const heading = Math.atan2(goal.x - start.x, goal.z - start.z);
			let run = placePilot(away(begin()), rules, at(start.x, start.z), heading);
			run = walkTo({ ...run, scouts: [] }, goal.x, goal.z, 6);
			const end = run.foot!.position;
			expect(Math.hypot(end.x - goal.x, end.z - goal.z), `${kind}: walk into gap`).toBeLessThan(
				0.55
			);

			// Now walk straight at the solid wall check: pilot must be stopped before reaching the far side.
			const wallFrom = ruinPoint(b, check.solidLine[0][0], 0, check.solidLine[0][2]);
			const wallTo = ruinPoint(b, check.solidLine[1][0], 0, check.solidLine[1][2]);
			const wallYaw = Math.atan2(wallTo.x - wallFrom.x, wallTo.z - wallFrom.z);
			let blocked = placePilot(away(begin()), rules, at(wallFrom.x, wallFrom.z), wallYaw);
			blocked = walkTo({ ...blocked, scouts: [] }, wallTo.x, wallTo.z, 3);
			const stop = blocked.foot!.position;
			expect(
				Math.hypot(stop.x - wallTo.x, stop.z - wallTo.z),
				`${kind}: stopped by solid wall`
			).toBeGreaterThan(0.9);
		}
	}, 30_000);

	it('let shots pass through open gaps and stop shots at solid walls', () => {
		for (const kind of RUIN_IDS) {
			const { id, b } = findRuin(kind);
			const check = RUIN_CHECKS[kind];
			const openA = ruinPoint(b, ...check.openLine[0]);
			const openB = ruinPoint(b, ...check.openLine[1]);
			expect(shotHits(openA, openB), `${kind}: open shot`).toBeNull();

			const solidA = ruinPoint(b, ...check.solidLine[0]);
			const solidB = ruinPoint(b, ...check.solidLine[1]);
			expect(shotHits(solidA, solidB), `${kind}: solid shot`).toBe(id);
		}
	});

	it('let an Invid see through open windows and gaps, and block its sight behind solid walls', () => {
		for (const kind of RUIN_IDS) {
			const { b } = findRuin(kind);
			const check = RUIN_CHECKS[kind];
			const see = (from: [number, number, number], to: [number, number, number]) => {
				const eye = ruinPoint(b, ...from);
				const target = ruinPoint(b, ...to);
				const yaw = Math.atan2(target.x - eye.x, target.z - eye.z);
				const ori = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
				// `sees`/`glimpse` aims at pilot chest (position.y + 1.4): put pilot feet 1.4 m under `target.y`.
				const feet = { x: target.x, y: Math.max(0, target.y - 1.4), z: target.z };
				return sees(world.sight, eye, ori, { position: feet, afoot: true });
			};
			expect(
				see([...check.openLine[0]], [...check.openLine[1]]),
				`${kind}: Invid sees through open gap`
			).toBe(true);
			expect(
				see([...check.solidLine[0]], [...check.solidLine[1]]),
				`${kind}: solid wall hides pilot from Invid`
			).toBe(false);
		}
	});

	it('break and fall to rubble just as the town’s other buildings do', () => {
		const { id, b } = findRuin('ruin-shell');
		const ruins = new Ruins(layout);
		const hit = ruinPoint(b, ...RUIN_CHECKS['ruin-shell'].solidLine[0]);
		// First heavy barrage takes it through damage stages to its last leg; wait past the
		// last-leg floor, then finish it off and step through rumble + sink.
		let t = 0;
		for (let i = 0; i < 4; i++) {
			ruins.hit('dumbfire', hit, t);
			ruins.step(t + 0.01);
			t += 0.1;
		}
		expect(ruins.health(id).hp, 'damaged').toBeLessThan(ruins.max[id]!);
		// Advance past RUIN_STAGES.floorS (10 s) so a finishing blow triggers collapse.
		t += RUIN_STAGES.floorS + 1;
		ruins.hit('dumbfire', hit, t);
		const rumbleEvents = ruins.step(t + 0.01);
		expect(rumbleEvents.some((e) => e.kind === 'rumble' && e.building === id)).toBe(true);
		// Step through rumble + sink -> fallen & settled to rubble.
		let fell = false;
		let settled = false;
		for (let k = 0; k < Math.ceil((RUIN.rumbleS + RUIN.sinkS + 1) * 10); k++) {
			t += 0.1;
			for (const e of ruins.step(t)) {
				if (e.kind === 'fall' && e.building === id) fell = true;
				if (e.kind === 'settle' && e.building === id) settled = true;
			}
		}
		expect(fell, 'ruin fell').toBe(true);
		expect(settled, 'ruin settled to rubble').toBe(true);
		expect(ruins.health(id).stage).toBe('fallen');
		// Confirm all standing ruins are tracked by the same ruin system.
		const ruinCount = layout.buildings.filter((x) => x.prefab && isRuinId(x.prefab.id)).length;
		expect(ruinCount).toBeGreaterThanOrEqual(RUIN_IDS.length);
	});

	it.each([
		['water-tower', 0, 0, 1],
		['ruin-gas', 0, 0, 1],
		// Between the pumps and the shop, by either pump, and under the low end of the canopy.
		['ruin-gas', 0, -3.5, 1],
		['ruin-gas', 3.4, -2, 1],
		['ruin-gas', 4.5, 0.2, 1],
		// Here a canopy pillar can stand between one Scout and the pilot; a few of them get there.
		['ruin-gas', -3.5, -2, 4]
	] as const)(
		'Invid Scouts walk into the open space of %s (%d, %d) and hit a pilot standing there (#3963, %d of them)',
		(kind, lx, lz, many) => {
			const { b } = findRuin(kind);
			const pilotAt = ruinPoint(b, lx, 0, lz);
			const from = ruinPoint(b, lx, 0, lz + 22);
			const yaw = Math.atan2(pilotAt.x - from.x, pilotAt.z - from.z);
			const scouts = Array.from({ length: many }, (_, k) => {
				const spot = ruinPoint(b, lx + (k - (many - 1) / 2) * 4, 0, lz + (many > 1 ? 14 : 22));
				const scout = scoutAt(
					rules.scouts!.world,
					spot,
					Math.atan2(pilotAt.x - spot.x, pilotAt.z - spot.z),
					k + 1
				);
				// It has heard them: what stands on the forecourt hides some of these spots from where it
				// starts, and its rounds need not bring it this way (#3815).
				return { ...scout, alert: { ...scout.alert, state: 'heard' as const, at: pilotAt } };
			});
			let run: Run = {
				...placePilot(begin(), rules, at(pilotAt.x, pilotAt.z), yaw + Math.PI),
				scouts
			};
			const still = hands();
			let saw = false;
			let nearest = Infinity;
			let hit = false;
			for (let t = 0; t < 20 * 60; t++) {
				const step = stepRun(run, still, rules);
				run = step.run;
				for (const s of run.scouts!) {
					if (s.alert.state === 'spotted' && s.alert.sees) saw = true;
					nearest = Math.min(nearest, apart(s.position, pilotAt));
				}
				// With a claw: only that makes them safe for a while, and a disc (#3895) does not.
				if (pilotInvincible(run)) {
					hit = true;
					break;
				}
			}
			expect(saw, `${kind}: Invid Scout spots pilot`).toBe(true);
			expect(nearest, `${kind}: Invid Scout closes within claw reach`).toBeLessThan(
				SCOUT.claw.reach
			);
			expect(hit, `${kind}: Invid Scout hits pilot`).toBe(true);
		}
	);

	it.each([
		// The left rear canopy pillar is between them and the nearest spot to them a Scout can stand on.
		['ruin-gas', -3.5, -2, 22, 1],
		['ruin-gas', -3.5, -2, 22, 5],
		['ruin-gas', -3.5, -2, 22, 7],
		['ruin-gas', -3.5, -2, 22, 9],
		// In at a window: it must step along the wall, not push at it, though they are in reach.
		['ruin-shell', -5.64, -4.15, -22, 5]
	] as const)(
		'one Invid Scout steps to where its claw can get at a pilot in %s (%d, %d) (#3995, from %d m, seed %i)',
		(kind, lx, lz, off, seed) => {
			const { sim } = townOf(seed, WRECKS);
			const town = buildCityRules(dataOf(seed, WRECKS), code, { sim });
			const b = sim.layout.buildings.find((x) => x.prefab?.id === kind)!;
			const pilotAt = ruinPoint(b, lx, 0, lz);
			const from = ruinPoint(b, lx, 0, lz + off);
			const yaw = Math.atan2(pilotAt.x - from.x, pilotAt.z - from.z);
			const scout = scoutAt(town.scouts!.world, from, yaw);
			const alert = { ...scout.alert, state: 'heard' as const, at: pilotAt };
			let run: Run = {
				...placePilot(begin(town), town, at(pilotAt.x, pilotAt.z), yaw + Math.PI),
				scouts: [{ ...scout, alert }]
			};
			const still = hands();
			let hit = false;
			for (let t = 0; t < 20 * 60 && !hit; t++) {
				run = stepRun(run, still, town).run;
				// With a claw: a disc (#3895) does not make them safe for a while.
				hit = pilotInvincible(run);
			}
			expect(hit, `${kind}, seed ${seed}: Invid Scout hits pilot`).toBe(true);
		}
	);

	it('has the gas station’s shop be one thing to go round, and its forecourt open (#3963)', () => {
		const { id, b } = findRuin('ruin-gas');
		const ground = openGround(layout, sim.world.boxes);
		const parts = ground.standing.filter((s) => s.building === id);
		const shop = ruinPoint(b, 0, 0, -8);
		// Its walls apart, each step by them cost tens of times what it does (every pair of their sides tried).
		const behind = parts.filter((s) => {
			const r = grown(s, 0.01);
			const [p, q] = [ruinPoint(b, -3.5, 0, -10.5), ruinPoint(b, 3.5, 0, -5.5)];
			return (
				r.x0 < Math.max(p.x, q.x) &&
				r.x1 > Math.min(p.x, q.x) &&
				r.z0 < Math.max(p.z, q.z) &&
				r.z1 > Math.min(p.z, q.z)
			);
		});
		expect(behind).toHaveLength(1);
		const [walls] = behind;
		expect(shop.x > walls!.x0 && shop.x < walls!.x1).toBe(true);
		expect(shop.z > walls!.z0 && shop.z < walls!.z1).toBe(true);
		// The lane between the pumps is 0.1 m off the middle.
		for (const z of [-2.5, 0, 2]) {
			const spot = ruinPoint(b, 0, 0, z);
			expect(apart(ground.free(spot), spot), `forecourt, ${z}`).toBeLessThan(0.15);
		}
	});

	it('has a Soldier walk under a canopy over its head, and round the end that sags below it (#3963)', () => {
		const { b } = findRuin('ruin-gas');
		const ground = openGround(layout, sim.world.boxes, [], INDOORS.outside);
		const high = ruinPoint(b, 0, 0, -3);
		expect(apart(ground.free(high), high)).toBeLessThan(1e-6);
		// The low end's underside is 1.9 m up, and a Soldier stands 2.28 m.
		const low = ruinPoint(b, 5.2, 0, 0);
		expect(apart(ground.free(low), low)).toBeGreaterThan(INDOORS.outside.body);
	});
});
