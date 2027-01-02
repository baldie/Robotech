// Cyclone armour immediate landing jumps, loose air speed cap, Scout-pack check and ?armourhop=off (#4573).
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { ARMOUR, pickArmourHop } from '../drive/armour';
import { BOOT_DROP } from '../drive/bootDrop';
import { EXPERIMENTS } from '../experiments';
import { clamp } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { PILOT, turnBetween } from '../onfoot/pilot';
import { strafeHop } from '../onfoot/strafeHop';
import { code } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { armoured, go, play, rulesOf, STILL } from './armourJump.checks';
import { scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';

const SEED = 5;
const OPEN = { x: 380, z: 0 };
const rules = rulesOf(SEED);
const oldRules = buildCityRules(dataOf(SEED, '&saddlegun=off&armourhop=off'), code, {
	sim: townOf(SEED, '&saddlegun=off&armourhop=off').sim
});
const { world } = townOf(SEED, '&saddlegun=off');
const AIR_LIMIT = ARMOUR.legs.sprint * 1.5;

const speedOf = (run: Run) => Math.hypot(run.drive!.vx, run.drive!.vz);

/** Jump held for `hold` ticks, returning the steps through the landing step and the run just before landing. */
function hopToLanding(start: Run, hold: number, r: RunRules) {
	let cur = start;
	for (let t = 0; t < 200; t++) {
		const input = go({ jump: t === 0, up: t < hold });
		const s = stepRun(cur, input, r);
		if (s.armour?.landed) return { beforeLanding: cur, landed: s };
		cur = s.run;
	}
	throw new Error(`hold ${hold}: never landed`);
}

/** Perfect Quake-style strafe-jumping in armour for `seconds` seconds on flat ground. */
function perfectStrafe(r: RunRules, seconds: number) {
	let run = armoured(r, 250, -80, 0);
	for (let t = 0; t < 60; t++) run = stepRun(run, go({ forward: 1, sprint: true }), r).run;
	let top = 0;
	let hops = 0;
	const dt = 1 / 60;
	const wish = ARMOUR.legs.sprint;
	const push = ARMOUR.legs.airAccelerate * dt * wish;
	for (let i = 0; i < 60 * seconds; i++) {
		const side = Math.floor(i / 30) % 2 === 0 ? 1 : -1;
		const d = run.drive!;
		const v = Math.hypot(d.vx, d.vz);
		const heading = Math.atan2(d.vx, d.vz);
		const off = v > 1e-6 ? Math.acos(clamp((wish - push) / v, -1, 1)) : 0;
		const yaw = heading + side * off - side * (Math.PI / 4);
		const s = stepRun(
			run,
			go({
				forward: 1,
				right: side,
				turn: turnBetween(run.foot!.yaw, yaw),
				sprint: true,
				jump: true,
				up: false
			}),
			r
		);
		run = s.run;
		if (s.armour?.jumped) hops++;
		top = Math.max(top, speedOf(run));
	}
	return { top, hops, run };
}

/** Realistic player strafe-jumping (W + A/D + steady turn, jumping on landing) for `seconds` seconds. */
function realisticStrafe(r: RunRules, seconds: number) {
	let run = armoured(r, 250, -80, 0);
	for (let t = 0; t < 60; t++) run = stepRun(run, go({ forward: 1, sprint: true }), r).run;
	let top = 0;
	let hops = 0;
	for (let i = 0; i < 60 * seconds; i++) {
		const side = Math.floor(i / 45) % 2 === 0 ? 1 : -1;
		const grounded = !run.drive!.air;
		const s = stepRun(
			run,
			go({
				forward: 1,
				right: side,
				turn: side * (1.2 / 60),
				sprint: true,
				jump: grounded,
				up: grounded
			}),
			r
		);
		run = s.run;
		if (s.armour?.jumped) hops++;
		top = Math.max(top, speedOf(run));
	}
	return { top, hops, run };
}

describe('Cyclone armour landing jumps and air cap (#4573)', () => {
	it('jumps on the next step when pressed on the landing step of a tap or medium jump, and still waits after a boot-drop landing', () => {
		// Tap (1 tick ~9 m/s) and medium jumps (3, 8, 9 ticks ~10.3–14.4 m/s, all < BOOT_DROP.hard = 15 m/s).
		for (const hold of [1, 3, 8, 9]) {
			const { beforeLanding } = hopToLanding(
				armoured(rules, OPEN.x, OPEN.z, Math.PI / 2),
				hold,
				rules
			);
			const landing = stepRun(beforeLanding, go({ jump: true, up: true }), rules);
			expect(landing.armour?.landed, `hold ${hold}: landed`).toBeLessThan(BOOT_DROP.hard);
			expect(landing.run.drive!.armour!.bent, `hold ${hold}: no knee bend`).toBeUndefined();

			// Next step jumps immediately, and holding jump lights the thrusters.
			const next = stepRun(landing.run, go({ up: true }), rules);
			expect(next.armour?.jumped, `hold ${hold}: jumps on next step`).toBe(true);
			expect(next.run.drive!.armour!.burnMs ?? 0, `hold ${hold}: thrusters light`).toBeGreaterThan(
				0
			);
		}

		// Boot-drop landings (10 ticks ~15.0 m/s and full 35-tick jump ~28.9 m/s) still bend the knees for 500 ms.
		for (const hold of [10, 35]) {
			const { beforeLanding } = hopToLanding(
				armoured(rules, OPEN.x, OPEN.z, Math.PI / 2),
				hold,
				rules
			);
			const landing = stepRun(beforeLanding, go({ jump: true, up: true }), rules);
			expect(landing.armour?.landed, `hold ${hold}: boot-drop landing`).toBeGreaterThanOrEqual(
				BOOT_DROP.hard
			);
			expect(landing.run.drive!.armour!.bent?.ms, `hold ${hold}: bends knees`).toBe(
				ARMOUR.jump.bentMs
			);
			// Does not jump on the next step.
			const next = stepRun(landing.run, go({ up: true }), rules);
			expect(next.armour?.jumped, `hold ${hold}: waits on next step`).toBeUndefined();
		}

		// Pressing jump during a boot-drop bend and keeping jump held burns the thrusters to full height when straight.
		const { landed } = hopToLanding(armoured(rules, OPEN.x, OPEN.z, Math.PI / 2), 35, rules);
		let cur = play(rules, landed.run, 10, STILL).at(-1)!.run;
		expect(cur.drive!.armour!.bent?.ms ?? 0).toBeGreaterThan(200);
		const pressed = stepRun(cur, go({ jump: true, up: true }), rules);
		expect(pressed.armour?.jumped).toBeUndefined();
		cur = pressed.run;
		let jumpedAt = -1;
		let peak = 0;
		for (let t = 0; t < 180; t++) {
			const s = stepRun(cur, go({ up: true }), rules);
			if (s.armour?.jumped && jumpedAt < 0) jumpedAt = t;
			peak = Math.max(peak, s.run.drive!.y);
			cur = s.run;
		}
		expect(jumpedAt, 'fires once knees straighten').toBeGreaterThan(15);
		expect(jumpedAt, 'fires within bend window').toBeLessThan(25);
		expect(peak, 'held through bend burns to full three-storey height').toBeGreaterThan(13.2);
	});

	it('keeps realistic and perfect strafe-jumping under the armor air speed limit while preserving skid speed and on-foot hopping', () => {
		const real = realisticStrafe(rules, 10);
		expect(real.hops).toBeGreaterThan(10);
		expect(real.top).toBeGreaterThan(ARMOUR.legs.sprint + 1);
		expect(real.top).toBeLessThanOrEqual(AIR_LIMIT + 0.01);

		const perf = perfectStrafe(rules, 10);
		expect(perf.hops).toBeGreaterThan(10);
		expect(perf.top).toBeGreaterThan(ARMOUR.legs.sprint + 1);
		expect(perf.top).toBeLessThanOrEqual(AIR_LIMIT + 0.01);

		// Speed carried into the air from a bike skid (> AIR_LIMIT) is kept, without hops adding more.
		const base = armoured(rules, 250, -80, 0, 5);
		const skidAir: Run = {
			...base,
			drive: {
				...base.drive!,
				vx: 0,
				vz: 30,
				vy: 2,
				air: true,
				armour: { ...base.drive!.armour!, skid: {} }
			},
			foot: { ...base.foot!, vx: 0, vz: 30, vy: 2, grounded: false }
		};
		let cur = skidAir;
		let minAir = Infinity;
		let maxAir = 0;
		const dt = 1 / 60;
		const wish = ARMOUR.legs.sprint;
		const push = ARMOUR.legs.airAccelerate * dt * wish;
		for (let t = 0; t < 20 && cur.drive!.air; t++) {
			const d = cur.drive!;
			const v = Math.hypot(d.vx, d.vz);
			const heading = Math.atan2(d.vx, d.vz);
			const off = Math.acos(clamp((wish - push) / v, -1, 1));
			const yaw = heading + off - Math.PI / 4;
			cur = stepRun(
				cur,
				go({ forward: 1, right: 1, turn: turnBetween(cur.foot!.yaw, yaw), sprint: true }),
				rules
			).run;
			const sp = speedOf(cur);
			minAir = Math.min(minAir, sp);
			maxAir = Math.max(maxAir, sp);
		}
		expect(minAir, 'skid speed kept in the air').toBeGreaterThan(29.5);
		expect(maxAir, 'air strafe adds nothing past carried skid speed').toBeLessThanOrEqual(30.01);

		// On foot nothing changes: Quake strafe-jumping remains uncapped (#1008).
		const flat = box({ x: 0, y: -0.5, z: 0 }, { x: 500, y: 0.5, z: 500 });
		const footHop = strafeHop(PILOT, [flat], 10);
		expect(footHop.top).toBeGreaterThan(PILOT.sprint * 4);
	});

	it('hopping in place among three Scouts for 30 seconds lands ready on medium jumps and still gets hit', () => {
		for (const hold of [1, 5, 8, 9]) {
			const scouts = [
				scoutAt(world, { x: OPEN.x + 8, z: OPEN.z }, -Math.PI / 2, 1),
				scoutAt(world, { x: OPEN.x - 6, z: OPEN.z + 6 }, Math.PI / 4, 2),
				scoutAt(world, { x: OPEN.x - 6, z: OPEN.z - 6 }, (3 * Math.PI) / 4, 3)
			];
			let run: Run = { ...armoured(rules, OPEN.x, OPEN.z, Math.PI / 2), scouts };
			let hits = 0;
			let bentTicks = 0;
			let heldFor = 0;
			let inJump = false;
			for (let t = 0; t < 60 * 30 && !run.death.mia; t++) {
				const grounded = !run.drive!.air;
				let jump = false;
				let up = false;
				if (grounded || (run.drive!.vy < 0 && run.drive!.y < 0.6)) {
					jump = true;
					up = true;
					heldFor = 1;
					inJump = true;
				} else if (inJump && heldFor < hold) {
					up = true;
					heldFor++;
				} else {
					inJump = false;
				}
				const s = stepRun(run, go({ jump, up }), rules);
				if (s.armour?.jumped) {
					heldFor = 1;
					inJump = true;
				}
				if (s.run.drive!.armour?.bent) bentTicks++;
				if (s.armour?.hurt || s.run.death.mia) hits++;
				run = s.run;
			}
			expect(bentTicks, `hold ${hold}: medium jump lands ready without bend`).toBe(0);
			expect(hits, `hold ${hold}: pack of three Scouts still lands hits`).toBeGreaterThan(0);
		}
	});

	it('honours the ?armourhop=off sim kill switch, stays off the Experimental menu, and matches in a shared world', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'armourhop')).toBeUndefined();
		expect(['?armourhop=on', '', '?armourhop=off'].map(pickArmourHop)).toEqual([true, true, false]);

		// With ?armourhop=off: medium jump (8 ticks ~13.7 m/s) bends knees for 500 ms again,
		// and air strafe-jumping is uncapped again.
		const { beforeLanding } = hopToLanding(
			armoured(oldRules, OPEN.x, OPEN.z, Math.PI / 2),
			8,
			oldRules
		);
		const oldLand = stepRun(beforeLanding, go({ jump: true, up: true }), oldRules);
		expect(oldLand.run.drive!.armour!.bent?.ms).toBe(ARMOUR.jump.bentMs);
		const oldNext = stepRun(oldLand.run, go({ up: true }), oldRules);
		expect(oldNext.armour?.jumped).toBeUndefined();
		expect(perfectStrafe(oldRules, 5).top).toBeGreaterThan(35);

		// Shared world parity with JSON serialization every tick.
		const start = armoured(rules, 250, -80, 0);
		const script = (t: number): RunInput => {
			if (t < 45) return go({ forward: 1, sprint: true });
			const side = Math.floor(t / 30) % 2 === 0 ? 1 : -1;
			return go({
				forward: 1,
				right: side,
				turn: side * (1.2 / 60),
				sprint: true,
				jump: t % 5 === 0,
				up: t % 45 < 6
			});
		};
		let alone = start;
		let shared = joinWorld(
			createWorld(start, SOLO),
			'ben',
			startRun(rules, { from: 'deck', speed: 0, stages: [] })
		);
		for (let t = 0; t < 240; t++) {
			const input = script(t);
			alone = stepRun(alone, input, rules).run;
			shared = stepWorld(shared, { [SOLO]: input, ben: STILL }, rules).world;
			shared = JSON.parse(JSON.stringify(shared)) as typeof shared;
			const plain = (r: Run) => JSON.parse(JSON.stringify([r.drive ?? null, r.foot])) as unknown;
			expect(plain(seatOf(shared, SOLO)), `tick ${t}`).toEqual(plain(alone));
		}
	});
});
