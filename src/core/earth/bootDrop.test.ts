// Boot drop (#3585, Experimental): jump or drop from height in the Cyclone's armour and come
// down boots first on an Invid Scout to crush it, throwing nearby Invid back to recover.
import { describe, expect, it } from 'vitest';
import { floorBelow } from '../collision/floor';
import { ARMOUR } from '../drive/armour';
import { BOOT_DROP, bootDropTargets, pickBootDrop } from '../drive/bootDrop';
import { EXPERIMENTS } from '../experiments';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunRules } from '../run';
import { code } from '../players/hands.checks';
import { armoured, besides, go, JUMP, layoutOf, play, STILL, storeysOf } from './armourJump.checks';
import { enforcerAt } from './enforcer';
import { apart, dataOf, townOf } from './scout.checks';
import { scoutAt, scoutUp, type Scout } from './scout';
import { softGround } from './softGround';
import { soldierAt, stepSoldier } from './soldier';
import { trooperAt } from './trooper';

const SEED = 5;
/** Open flat ground past the town's end, soft enough for Shock Troopers too. */
const OPEN = { x: 270, z: 0 };

function makeRules(more = ''): RunRules {
	const extra = `&saddlegun=off${more}`;
	return buildCityRules(dataOf(SEED, extra), code, { sim: townOf(SEED, extra).sim });
}

const offRules = makeRules('&bootdrop=off');
const onRules = makeRules();
const biggerOnRules = makeRules('&bigger=waves');
const world = townOf(SEED, '&saddlegun=off').world;

/** Put the Cyclone in armour airborne at `(x, y, z)` with vertical velocity `vy` and play until grounded + `after` ticks. */
function dropAt(
	rules: RunRules,
	x: number,
	y: number,
	z: number,
	scouts: readonly Scout[],
	vy = 0,
	after = 0
) {
	const base = armoured(rules, x, z, Math.PI / 2, y);
	const run: Run = {
		...base,
		drive: { ...base.drive!, vy, air: true },
		foot: { ...base.foot!, vy, grounded: false },
		scouts
	};
	const steps = [];
	let cur = run;
	for (let t = 0; t < 180; t++) {
		const s = stepRun(cur, STILL, rules);
		steps.push(s);
		cur = s.run;
		if (s.armour?.landed) break;
	}
	if (after > 0) steps.push(...play(rules, cur, after, STILL));
	return steps;
}

describe('Boot drop (#3585)', () => {
	it('is on by default on Earth, off with ?bootdrop=off, and off the Experimental menu', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'bootdrop')).toBeUndefined();
		expect(['?bootdrop=on', '', '?bootdrop=off'].map(pickBootDrop)).toEqual([true, true, false]);
		expect(onRules.drive!.tuning.bootDrop).toEqual(BOOT_DROP);
		expect(offRules.drive!.tuning).not.toHaveProperty('bootDrop');
	});

	it('kills a Scout under your boots by default, and does nothing with ?bootdrop=off', () => {
		const makeScout = () => scoutAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);

		const offSteps = dropAt(offRules, OPEN.x, 10, OPEN.z, [makeScout()], 0, 5);
		expect(offSteps.some((s) => (s.armour?.landed ?? 0) >= ARMOUR.jump.hard)).toBe(true);
		expect(scoutUp(offSteps.at(-1)!.run.scouts![0]!)).toBe(true);

		const onSteps = dropAt(onRules, OPEN.x, 10, OPEN.z, [makeScout()], 0, 5);
		expect(onSteps.some((s) => (s.armour?.landed ?? 0) >= ARMOUR.jump.hard)).toBe(true);
		expect(scoutUp(onSteps.at(-1)!.run.scouts![0]!)).toBe(false);
		expect(onSteps.some((s) => (s.scouts?.down?.length ?? 0) === 1)).toBe(true);
	});

	it('says it is coming down on somebody, and landed on them, only when it is (#4087)', () => {
		const told = (rules: RunRules, y: number, off: number) => {
			const scout = scoutAt(world, { x: OPEN.x + off, z: OPEN.z }, -Math.PI / 2, 1);
			const steps = dropAt(rules, OPEN.x, y, OPEN.z, [scout], 0, 40);
			const landed = steps.findIndex((s) => s.armour?.landed);
			const armours = steps.map((s) => s.run.drive!.armour!);
			return {
				falls: armours.slice(0, landed).some((a) => a.drops),
				lands: !!armours[landed]!.bent?.drop,
				// Kept as its knees come up, and gone with them.
				holds: !!armours[landed + 20]!.bent?.drop,
				after: armours.slice(landed).some((a) => a.drops) || !!armours.at(-1)!.bent
			};
		};
		const none = { falls: false, lands: false, holds: false, after: false };
		expect(told(onRules, 10, 0)).toEqual({ falls: true, lands: true, holds: true, after: false });
		// Nobody near enough, too soft a landing, and switched off: a landing like any other.
		expect(told(onRules, 10, 14)).toEqual(none);
		expect(told(onRules, 2, 0)).toEqual(none);
		expect(told(offRules, 10, 0)).toEqual(none);
	});

	it('kills only one Scout per landing even when two are close, and throws the other back', () => {
		// Two Scouts 3.6 m apart; land closer to Scout 1 (0.9 m from 1, 2.7 m from 2).
		const s1 = scoutAt(world, { x: OPEN.x, z: OPEN.z - 0.9 }, 0, 1);
		const s2 = scoutAt(world, { x: OPEN.x, z: OPEN.z + 2.7 }, Math.PI, 2);
		const steps = dropAt(onRules, OPEN.x, 10, OPEN.z, [s1, s2], 0, 30);
		const end = steps.at(-1)!.run.scouts!;
		const dead = end.filter((s) => !scoutUp(s));
		const alive = end.filter((s) => scoutUp(s));
		expect(dead).toHaveLength(1);
		expect(dead[0]!.id).toBe(1);
		expect(alive).toHaveLength(1);
		expect(alive[0]!.health.left).toBe(s2.health.max);
		// Thrown back away from the landing spot (+z).
		expect(alive[0]!.position.z - s2.position.z).toBeGreaterThan(1);
	});

	it('knocks back nearby Scouts without hurting them, cancels their claw, lets them recover after a second, and leaves far Scouts untouched', () => {
		const target = scoutAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);
		const nearBase = scoutAt(world, { x: OPEN.x + 3.8, z: OPEN.z }, -Math.PI / 2, 2);
		const near: Scout = {
			...nearBase,
			alert: {
				...nearBase.alert,
				state: 'spotted',
				sees: true,
				at: { x: OPEN.x, y: 0, z: OPEN.z }
			},
			claw: { phase: 'raise', ms: 200 }
		};
		const far = scoutAt(world, { x: OPEN.x + 8.5, z: OPEN.z }, -Math.PI / 2, 3);

		// Descending at -14 m/s from 2.8 m: lands in ~180 ms at ~19 m/s while near is still mid-claw-raise.
		const steps = dropAt(onRules, OPEN.x, 2.8, OPEN.z, [target, near, far], -14, 80);
		const landAt = steps.findIndex((s) => (s.armour?.landed ?? 0) >= ARMOUR.jump.hard);
		expect(landAt).toBeGreaterThan(0);

		const rightAfter = steps[landAt]!.run.scouts!;
		const beforeLand = steps[landAt - 1]!.run.scouts!;
		expect(scoutUp(rightAfter[0]!)).toBe(false);
		// Near Scout is unhurt and its claw swipe is cancelled.
		expect(scoutUp(rightAfter[1]!)).toBe(true);
		expect(rightAfter[1]!.health.left).toBe(near.health.max);
		expect(rightAfter[1]!.claw).toBeNull();

		// Half a second later it has been thrown back (+x away from landing) and is still recovering (not walking toward the player).
		const mid = steps[landAt + 30]!.run.scouts![1]!;
		expect(mid.position.x - beforeLand[1]!.position.x).toBeGreaterThan(1);
		expect(mid.walked).toBe(rightAfter[1]!.walked);

		// Far Scout was not thrown back away from the landing spot.
		const farAfter = steps[landAt + 20]!.run.scouts![2]!;
		expect(farAfter.position.x - beforeLand[2]!.position.x).toBeLessThan(0.5);

		// After recovery (~1 s = 60 ticks), the near Scout moves again.
		const recovered = steps[landAt + 75]!.run.scouts![1]!;
		expect(recovered.walked).toBeGreaterThan(mid.walked);
	});

	it('kills a Scout from a rooftop drop too, while a small drop under ARMOUR.jump.hard does not kill or knock back', () => {
		// Soft drop: 1.2 m to street -> sqrt(2 * 30 * 1.2) = 8.5 m/s < ARMOUR.jump.hard (15 m/s).
		// Keep the two Scouts > 3.6 m apart so scoutsApart does not shove either of them.
		const softScout = scoutAt(world, { x: OPEN.x + 1.9, z: OPEN.z }, -Math.PI / 2, 1);
		const softNear = scoutAt(world, { x: OPEN.x - 3.6, z: OPEN.z }, Math.PI / 2, 2);
		const soft = dropAt(onRules, OPEN.x, 1.2, OPEN.z, [softScout, softNear], 0, 20);
		expect(soft.some((s) => (s.armour?.landed ?? 0) >= ARMOUR.jump.hard)).toBe(false);
		expect(scoutUp(soft.at(-1)!.run.scouts![0]!)).toBe(true);
		expect(softNear.position.x - soft.at(-1)!.run.scouts![1]!.position.x).toBeLessThan(0.5);

		// Rooftop-height drop (4.5 m -> ~16.4 m/s >= BOOT_DROP.hard): crushes the Scout.
		const hardScout = scoutAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);
		const hard = dropAt(onRules, OPEN.x, 4.5, OPEN.z, [hardScout], 0, 5);
		expect(hard.some((s) => (s.armour?.landed ?? 0) >= BOOT_DROP.hard)).toBe(true);
		expect(scoutUp(hard.at(-1)!.run.scouts![0]!)).toBe(false);
	});

	it('does not count a quick tap of jump, and counts a full jump and a storey-high drop', () => {
		/** Jump held for `held` ticks from the street; at the top of it, one Scout under the boots and one beside. */
		const hop = (held: number) => {
			const from = armoured(onRules, OPEN.x, OPEN.z, Math.PI / 2);
			let cur = play(onRules, from, held, go({ jump: true, up: true })).at(-1)!.run;
			while (cur.drive!.vy > 0) cur = stepRun(cur, STILL, onRules).run;
			const under = scoutAt(world, { x: OPEN.x + 2, z: OPEN.z }, -Math.PI / 2, 1);
			const beside = scoutAt(world, { x: OPEN.x - 4, z: OPEN.z }, Math.PI / 2, 2);
			cur = { ...cur, scouts: [under, beside] };
			for (let t = 0; t < 120; t++) {
				const s = stepRun(cur, STILL, onRules);
				if (s.armour?.landed) return { speed: s.armour.landed, scouts: s.run.scouts! };
				cur = s.run;
			}
			throw new Error(`held ${held} ticks: never landed`);
		};
		// 17, 50, 133 and 150 ms: all stay under BOOT_DROP.hard (15 m/s) and land ready (#4573).
		for (const held of [1, 3, 8, 9]) {
			const { scouts } = hop(held);
			expect(scouts.map(scoutUp), `held ${held} ticks: nobody crushed`).toEqual([true, true]);
			expect(
				scouts.map((s) => s.knocked),
				`held ${held} ticks: nobody thrown back`
			).toEqual([undefined, undefined]);
		}
		expect(hop(8).speed).toBeGreaterThan(10);
		expect(hop(8).speed).toBeLessThan(BOOT_DROP.hard);

		const full = hop(40);
		expect(full.scouts.map(scoutUp)).toEqual([false, true]);
		expect(full.scouts[1]!.knocked).toBeDefined();

		const storey = dropAt(onRules, OPEN.x, 4, OPEN.z, [scoutAt(world, OPEN, -Math.PI / 2, 1)]);
		expect(scoutUp(storey.at(-1)!.run.scouts![0]!)).toBe(false);
	});

	it('knocks back a Soldier and a surfaced Shock Trooper without killing them, and leaves a buried Shock Trooper alone', () => {
		const soldier = soldierAt(world, { x: OPEN.x + 2.2, z: OPEN.z }, -Math.PI / 2, 1);
		const aimingSoldier: Scout = {
			...soldier,
			soldier: {
				...soldier.soldier!,
				laser: { phase: 'aim', ms: 300, at: { x: OPEN.x, y: 1, z: OPEN.z } }
			}
		};
		const sSteps = dropAt(biggerOnRules, OPEN.x, 10, OPEN.z, [aimingSoldier], 0, 30);
		const sEnd = sSteps.at(-1)!.run.scouts![0]!;
		expect(scoutUp(sEnd)).toBe(true);
		expect(sEnd.health.left).toBe(soldier.health.max);
		expect(sEnd.soldier!.laser).toBeNull();
		expect(sEnd.position.x - soldier.position.x).toBeGreaterThan(0.8);

		// Surfaced Shock Trooper sat half out of real soft ground, mid-burst.
		const soft = softGround(world.layout, world.world);
		const patch = world.places.rounds.find(
			(p) => soft.at(p, 2.4) && soft.at({ x: p.x + 3, z: p.z }, 2.4)
		)!;
		expect(patch).toBeDefined();
		const surfacedBase = trooperAt(world, { x: patch.x + 3.0, z: patch.z }, -Math.PI / 2, 2, false);
		const surfaced: Scout = {
			...surfacedBase,
			trooper: {
				...surfacedBase.trooper!,
				phase: 'up',
				sunk: 0,
				sunkBefore: 0,
				gun: { heldMs: 200, gone: 1 }
			}
		};
		const tSteps = dropAt(biggerOnRules, patch.x, 10, patch.z, [surfaced], 0, 30);
		const tEnd = tSteps.at(-1)!.run.scouts![0]!;
		expect(scoutUp(tEnd)).toBe(true);
		expect(tEnd.health.left).toBe(surfaced.health.max);
		expect(tEnd.trooper!.gun.heldMs).toBeNull();
		expect(tEnd.position.x - surfaced.position.x).toBeGreaterThan(0.2);

		// Buried Shock Trooper under the ground is unaffected.
		const buriedTrooper = trooperAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 3, false);
		const bSteps = dropAt(biggerOnRules, OPEN.x, 10, OPEN.z, [buriedTrooper], 0, 20);
		const bEnd = bSteps.at(-1)!.run.scouts![0]!;
		expect(scoutUp(bEnd)).toBe(true);
		expect(bEnd.trooper!.phase).toBe('under');
	});

	it('leaves an Enforcer beside the landing unhurt and on its feet', () => {
		const giant = enforcerAt(world, OPEN, -Math.PI / 2, 1);
		const { x, z } = giant.position;
		const { crush, knock } = bootDropTargets({ x: x + 1, y: 0, z }, [giant]);
		expect(crush).toBeNull();
		expect(knock).toEqual([]);
	});

	it('kills a Soldier while it is thrown back, and it lies there without its knockback', () => {
		const soldier = soldierAt(world, OPEN, -Math.PI / 2, 1);
		const shot: Scout = {
			...soldier,
			health: { ...soldier.health, left: 0 },
			knocked: { vx: 11, vz: 0, ms: 1000 }
		};
		const { scout, down } = stepSoldier(shot, null, world, 1000 / 60);
		expect(down).toEqual(soldier.position);
		expect(scout.fell).toBe(true);
		expect(scout.knocked).toBeUndefined();
	});

	it('keeps knees bent for half a second after a boot drop and does not double-trigger when dropping off a Soldier', () => {
		const scout = scoutAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);
		const steps = dropAt(onRules, OPEN.x, 10, OPEN.z, [scout]);
		const landed = steps.at(-1)!;
		expect(scoutUp(landed.run.scouts![0]!)).toBe(false);
		expect(landed.run.drive!.y).toBeLessThan(0.1);
		// Knees are bent: jump waits ~500 ms (~30 ticks).
		const retry = play(onRules, landed.run, 60, JUMP).findIndex((s) => s.armour?.jumped);
		expect(retry).toBeGreaterThan(25);
		expect(retry).toBeLessThan(35);

		// Dropping directly onto a Soldier (y = 2.28 m) knocks it back, then falling 2.28 m to the
		// street while knees are still bent must NOT crush a Scout standing right there.
		const soldier = soldierAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);
		const nearbyScout = scoutAt(world, { x: OPEN.x - 4.6, z: OPEN.z }, Math.PI / 2, 2);
		const offSoldier = dropAt(biggerOnRules, OPEN.x, 10, OPEN.z, [soldier, nearbyScout], 0, 50);
		const sNow = offSoldier.at(-1)!.run.scouts![0]!;
		expect(scoutUp(sNow)).toBe(true);
		// Cyclone lands on street cleanly, never hovers on the Soldier's old spot.
		expect(offSoldier.at(-1)!.run.drive!.y).toBeLessThan(0.1);
		expect(apart(sNow.position, { x: OPEN.x, z: OPEN.z })).toBeGreaterThan(0.8);
	});

	it('respects vertical separation: landing on a roof does not hit a Scout on the street below, while landing on a roof Scout crushes it', () => {
		const b = layoutOf(SEED).buildings.find(
			(h) => !h.prefab && storeysOf(h) === 2 && besides(SEED, h).length > 0
		)!;
		expect(b).toBeDefined();
		const nearRoof = (x: number, z: number) =>
			floorBelow(onRules.foot!.world.near(x, z, 2, 0, 20), x, 20, z);

		// Street Scout right beside the wall at y = 0, within 4 m horizontally of the roof landing spot.
		const edgeX = b.lot.x0 + 1.0;
		const edgeZ = (b.lot.z0 + b.lot.z1) / 2;
		const edgeY = nearRoof(edgeX, edgeZ);
		expect(edgeY).toBeGreaterThan(5);
		const streetScout = scoutAt(world, { x: b.lot.x0 - 2.6, z: edgeZ }, Math.PI / 2, 1);
		expect(streetScout.position.y).toBeLessThan(0.5);
		const onRoofSteps = dropAt(onRules, edgeX, edgeY + 6, edgeZ, [streetScout], 0, 20);
		expect(onRoofSteps.at(-1)!.run.drive!.y).toBeCloseTo(edgeY, 1);
		expect(scoutUp(onRoofSteps.at(-1)!.run.scouts![0]!)).toBe(true);
		expect(apart(onRoofSteps.at(-1)!.run.scouts![0]!.position, streetScout.position)).toBeLessThan(
			0.5
		);

		// A Scout standing up on that roof IS crushed by a hard landing on the roof.
		const roofMid = { x: (b.lot.x0 + b.lot.x1) / 2, z: (b.lot.z0 + b.lot.z1) / 2 };
		const midY = nearRoof(roofMid.x, roofMid.z);
		const roofScout: Scout = {
			...scoutAt(world, roofMid, 0, 2),
			position: { x: roofMid.x, y: midY, z: roofMid.z },
			before: { position: { x: roofMid.x, y: midY, z: roofMid.z }, heading: 0 },
			roof: layoutOf(SEED).buildings.indexOf(b)
		};
		const crushRoof = dropAt(onRules, roofMid.x, midY + 6, roofMid.z, [roofScout], 0, 5);
		expect(scoutUp(crushRoof.at(-1)!.run.scouts![0]!)).toBe(false);
	});

	it('behaves identically in a shared world over JSON serialization', () => {
		const s1 = scoutAt(world, { x: OPEN.x, z: OPEN.z }, -Math.PI / 2, 1);
		const s2 = scoutAt(world, { x: OPEN.x + 3.8, z: OPEN.z }, -Math.PI / 2, 2);
		const base = armoured(onRules, OPEN.x, OPEN.z, Math.PI / 2, 10);
		const run: Run = {
			...base,
			drive: { ...base.drive!, vy: 0, air: true },
			foot: { ...base.foot!, vy: 0, grounded: false },
			scouts: [s1, s2]
		};
		const alone: Run[] = [];
		for (let t = 0; t < 120; t++) alone.push(stepRun(alone.at(-1) ?? run, STILL, onRules).run);
		const landTick = alone.findIndex((r) => !scoutUp(r.scouts![0]!));
		expect(landTick).toBeGreaterThan(0);
		expect(
			alone[landTick + 25]!.scouts![1]!.position.x - alone[landTick - 1]!.scouts![1]!.position.x
		).toBeGreaterThan(1);

		const friend = startRun(onRules, { from: 'deck', speed: 0, stages: [] });
		let shared = joinWorld(createWorld(run, SOLO), 'ben', friend);
		for (let t = 0; t < 120; t++) {
			shared = stepWorld(shared, { [SOLO]: STILL, ben: STILL }, onRules).world;
			shared = JSON.parse(JSON.stringify(shared)) as typeof shared;
			const mine = alone[t]!;
			const seat = seatOf(shared, SOLO);
			expect(seat.drive!.y, `tick ${t}`).toBe(mine.drive!.y);
			expect(
				seat.scouts!.map((s) => ({ p: s.position, h: s.health.left })),
				`tick ${t}`
			).toEqual(mine.scouts!.map((s) => ({ p: s.position, h: s.health.left })));
		}
	});
});
