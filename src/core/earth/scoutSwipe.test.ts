// Scout swipe durability, knockback, and brief post-hit invincibility on Earth (#3739).
import { describe, expect, it } from 'vitest';
import { ARMOUR, createArmour, standsArmoured } from '../drive/armour';
import { DRIVE, type Drive } from '../drive/drive';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import {
	applyHit,
	pilotInvincible,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { SCOUT, scoutAt, type Scout } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${more}`), code, { sim });
const rules = rulesFor();
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const STAND = hands();
const SPRINT_AHEAD = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });

/** Open flat street spot on Earth with plenty of knockback room both ways along x. */
const STREET = { x: -20, y: 0, z: 0 } as const;

function play(run: Run, ticks: number, input: RunInput = STAND, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
		if (run.death.mia) break;
	}
	return steps;
}

/** A Scout spotted on `target`, ready to swipe from `(x, z)` facing `heading`. */
function readyScout(
	x: number,
	z: number,
	target: { readonly x: number; readonly y: number; readonly z: number },
	id = 1,
	claw: Scout['claw'] = null
): Scout {
	const heading = Math.atan2(target.x - x, target.z - z);
	const base = scoutAt(world, { x, z }, heading, id);
	return {
		...base,
		heading,
		before: { position: base.position, heading },
		alert: { ...base.alert, state: 'spotted', sees: true, at: { ...target }, unseenMs: 0 },
		claw
	};
}

/** On foot at `STREET` with `scouts` placed around them. */
function onFootWith(scouts: readonly Scout[], yaw = -Math.PI / 2): Run {
	const run = placePilot(begin(), rules, STREET, yaw);
	return { ...run, scouts };
}

/** Mounted on the Cyclone motorcycle at `STREET` (not in armour), facing +z. */
function onBikeWith(scouts: readonly Scout[], heading = 0): Run {
	const run = begin();
	const left = run.cars![0]!;
	const on = stepRun(
		placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
		use,
		rules
	).run;
	expect(on.drive?.cls).toBe('cyclone');
	const drive: Drive = {
		...on.drive!,
		x: STREET.x,
		y: 0,
		z: STREET.z,
		heading,
		vx: 0,
		vz: 0
	};
	return {
		...on,
		drive,
		foot: { ...on.foot!, position: { ...STREET }, facing: heading, yaw: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts
	};
}

/** Standing in Cyclone armour at `STREET`. */
function inArmourWith(scouts: readonly Scout[], heading = 0): Run {
	const base = onBikeWith(scouts, heading);
	const drive: Drive = { ...base.drive!, armour: { ...createArmour(), k: 1, up: true } };
	expect(standsArmoured(drive)).toBe(true);
	return { ...base, drive };
}

describe('single Scout swipe durability and knockback on foot (#3739)', () => {
	it('survives two separate swipes with knockback and goes MIA on the third with no knockback', () => {
		const scout = readyScout(STREET.x - 2.4, STREET.z, STREET, 1);
		const start = onFootWith([scout]);
		const steps = play(start, 60 * 15, STAND);

		const hitIndices: number[] = [];
		for (let i = 0; i < steps.length; i++) {
			if (steps[i]!.death?.pilot || steps[i]!.death?.mia) hitIndices.push(i);
		}
		expect(hitIndices, 'exactly three damaging swipes to down full health').toHaveLength(3);

		const [firstIdx, secondIdx, thirdIdx] = hitIndices as [number, number, number];
		const first = steps[firstIdx]!;
		const second = steps[secondIdx]!;
		const third = steps[thirdIdx]!;

		// First two swipes are survived, emit pilot hit event, and knock the pilot away (+x).
		expect(first.death?.mia).toBe(false);
		expect(first.death?.pilot).toBe(true);
		expect(first.run.death.mia).toBeNull();
		expect(first.run.foot!.vx).toBeGreaterThan(SCOUT.claw.knock.foot - 0.1);
		// Separation grows over the following frames as the knockback slides out.
		const posAtFirst = first.run.foot!.position.x;
		const posAfterFirstSlide = steps[Math.min(firstIdx + 25, secondIdx - 1)]!.run.foot!.position.x;
		expect(posAfterFirstSlide - posAtFirst, 'first swipe creates separation').toBeGreaterThan(1.0);

		expect(second.death?.mia).toBe(false);
		expect(second.death?.pilot).toBe(true);
		expect(second.run.death.mia).toBeNull();
		expect(second.run.foot!.vx).toBeGreaterThan(SCOUT.claw.knock.foot - 0.1);
		const posAtSecond = second.run.foot!.position.x;
		const posAfterSecondSlide = steps[Math.min(secondIdx + 25, thirdIdx - 1)]!.run.foot!.position.x;
		expect(posAfterSecondSlide - posAtSecond, 'second swipe creates separation').toBeGreaterThan(
			1.0
		);

		// Third swipe triggers normal MIA sequence and skips knockback.
		const beforeThird = steps[thirdIdx - 1]!.run.foot!;
		expect(third.death?.mia).toBe(true);
		expect(third.death?.pilot).toBeUndefined();
		expect(third.pilotDown).toEqual({ blast: false });
		expect(third.run.death.mia?.afoot).toBe(true);
		expect(third.run.death.mia?.from).toEqual(third.run.scouts![0]!.position);
		expect(third.run.foot!.vx, 'no knockback velocity on MIA').toBeCloseTo(beforeThird.vx, 5);
		expect(third.run.foot!.vz, 'no knockback velocity on MIA').toBeCloseTo(beforeThird.vz, 5);
		expect(third.run.foot!.position.x).toBeCloseTo(beforeThird.position.x, 5);
	});

	it('deals damage only once per swing even while the claw stays in contact across frames', () => {
		// Pin the Scout in reach across an entire raise -> swipe -> rest cycle.
		const scout = readyScout(STREET.x - 2.35, STREET.z, STREET, 1, { phase: 'raise', ms: 0 });
		let run = onFootWith([scout]);
		let damageEvents = 0;
		const cycleTicks = Math.ceil(
			(SCOUT.claw.raiseMs + SCOUT.claw.swipeMs + SCOUT.claw.restMs) / STEP_MS
		);
		for (let t = 0; t < cycleTicks; t++) {
			// Keep pilot right in front of the Scout so claw remains in contact on every frame.
			run = { ...run, foot: { ...run.foot!, position: { ...STREET }, vx: 0, vz: 0 } };
			const step = stepRun(run, STAND, rules);
			if (step.death?.pilot || step.death?.mia) damageEvents++;
			run = step.run;
		}
		expect(damageEvents).toBe(1);
		expect(run.pilotHurt?.damage).toBeCloseTo(SCOUT.claw.damage, 6);
		expect(run.death.mia).toBeNull();
	});

	it('cancels inward sprint velocity so a player running into the Scout is still knocked away', () => {
		// Pilot facing -x (toward Scout at STREET.x - 2.5) and sprinting into it.
		const scout = readyScout(STREET.x - 2.5, STREET.z, STREET, 1, {
			phase: 'swipe',
			ms: SCOUT.claw.swipeMs - STEP_MS
		});
		const start = onFootWith([scout], -Math.PI / 2);
		const sprinting = { ...start, foot: { ...start.foot!, vx: -8.5, vz: 0 } };
		const step = stepRun(sprinting, SPRINT_AHEAD, rules);
		expect(step.death?.pilot).toBe(true);
		expect(step.run.death.mia).toBeNull();
		expect(step.run.foot!.vx).toBeGreaterThanOrEqual(SCOUT.claw.knock.foot - 0.1);
		// Next step moves +x (away from Scout) even while holding sprint toward it.
		const next = stepRun(step.run, SPRINT_AHEAD, rules);
		expect(next.run.foot!.position.x).toBeGreaterThan(step.run.foot!.position.x);
	});
});

describe('brief invincibility after a surviving Scout swipe (#3739)', () => {
	it('is between 1 and 2 seconds', () => {
		expect(SCOUT.claw.invincibleMs).toBeGreaterThanOrEqual(1000);
		expect(SCOUT.claw.invincibleMs).toBeLessThanOrEqual(2000);
	});

	it('counts only the first hit when several Scouts swipe in the exact same frame', () => {
		// Three Scouts surrounding the pilot, all finishing their swipe on the very same tick.
		const almostDone = { phase: 'swipe' as const, ms: SCOUT.claw.swipeMs - STEP_MS };
		const scouts = [
			readyScout(STREET.x - 2.4, STREET.z, STREET, 1, almostDone),
			readyScout(STREET.x + 2.4, STREET.z, STREET, 2, almostDone),
			readyScout(STREET.x, STREET.z - 2.4, STREET, 3, almostDone)
		];
		const start = onFootWith(scouts);
		const step = stepRun(start, STAND, rules);
		expect(step.run.death.mia).toBeNull();
		expect(step.death?.pilot).toBe(true);
		// Only Scout 1's damage and knockback (+x) applied; Scouts 2 and 3 were blocked.
		expect(step.run.pilotHurt?.damage).toBeCloseTo(SCOUT.claw.damage, 6);
		expect(step.run.pilotHurt?.safeUntil).toBeCloseTo(step.run.clock + SCOUT.claw.invincibleMs, 6);
		expect(step.run.foot!.vx).toBeCloseTo(SCOUT.claw.knock.foot, 5);
		expect(step.run.foot!.vz).toBeCloseTo(0, 5);
		expect(pilotInvincible(step.run)).toBe(true);
	});

	it('blocks quick successive swipes without extra damage, knockback, or restarting the timer, then allows damage after expiry', () => {
		const scoutA = readyScout(STREET.x - 2.4, STREET.z, STREET, 1, {
			phase: 'swipe',
			ms: SCOUT.claw.swipeMs - STEP_MS
		});
		let run = onFootWith([scoutA]);
		const first = stepRun(run, STAND, rules);
		expect(first.death?.pilot).toBe(true);
		const safeUntil = first.run.pilotHurt!.safeUntil;
		const firstDamage = first.run.pilotHurt!.damage;

		// Step half-way into the invincibility window (0.75 s), then have another Scout swipe.
		run = first.run;
		const halfTicks = Math.floor(SCOUT.claw.invincibleMs / 2 / STEP_MS);
		for (let t = 0; t < halfTicks; t++) {
			run = { ...run, scouts: [] };
			run = stepRun(run, STAND, rules).run;
		}
		expect(pilotInvincible(run)).toBe(true);
		const midPos = { ...run.foot!.position };
		const scoutB = readyScout(midPos.x, midPos.z - 2.4, midPos, 2, {
			phase: 'swipe',
			ms: SCOUT.claw.swipeMs - STEP_MS
		});
		const blocked = stepRun({ ...run, scouts: [scoutB] }, STAND, rules);
		expect(blocked.death?.pilot).toBeUndefined();
		expect(blocked.death?.mia).toBeUndefined();
		expect(blocked.run.pilotHurt!.damage).toBe(firstDamage);
		expect(blocked.run.pilotHurt!.safeUntil, 'timer was not restarted').toBe(safeUntil);
		expect(Math.abs(blocked.run.foot!.vz), 'no knockback while invincible').toBeLessThan(1e-6);

		// Advance until just past the original expiry (proving the blocked hit did not extend it).
		run = blocked.run;
		while (run.clock < safeUntil) {
			run = { ...run, scouts: [] };
			run = stepRun(run, STAND, rules).run;
		}
		expect(pilotInvincible(run)).toBe(false);

		const afterPos = { ...run.foot!.position };
		const scoutC = readyScout(afterPos.x - 2.4, afterPos.z, afterPos, 3, {
			phase: 'swipe',
			ms: SCOUT.claw.swipeMs - STEP_MS
		});
		const second = stepRun({ ...run, scouts: [scoutC] }, STAND, rules);
		expect(second.death?.pilot).toBe(true);
		expect(second.run.death.mia).toBeNull();
		expect(second.run.pilotHurt!.damage).toBeCloseTo(SCOUT.claw.damage * 2, 6);
		expect(second.run.foot!.vx).toBeGreaterThan(SCOUT.claw.knock.foot - 0.1);
	});

	it('protects across all attackers (Soldier, Shock Trooper, Enforcer, Royal, mine) during the window', () => {
		const scout = readyScout(STREET.x - 2.4, STREET.z, STREET, 1, {
			phase: 'swipe',
			ms: SCOUT.claw.swipeMs - STEP_MS
		});
		const survived = stepRun(onFootWith([scout]), STAND, rules).run;
		expect(pilotInvincible(survived)).toBe(true);
		const safeUntil = survived.pilotHurt!.safeUntil;
		const damage = survived.pilotHurt!.damage;

		for (const invid of ['soldier', 'shockTrooper', 'enforcer', 'royalCommand'] as const) {
			const blocked = applyHit(
				survived,
				{ victim: { kind: 'pilot' }, damage: 1, source: { x: 0, y: 0, z: 10 }, invid },
				rules
			).run;
			expect(blocked.death.mia, `${invid} blocked during window`).toBeNull();
			expect(blocked.pilotHurt?.damage).toBe(damage);
			expect(blocked.pilotHurt?.safeUntil).toBe(safeUntil);
		}
		// Mine blast (no `invid`, no `through`) is also blocked.
		const mineBlocked = applyHit(
			survived,
			{ victim: { kind: 'pilot' }, damage: 1, source: { x: 0, y: 0, z: 5 } },
			rules
		).run;
		expect(mineBlocked.death.mia).toBeNull();
		// Environmental `through: true` (e.g., building collapse) still kills.
		const collapsed = applyHit(
			survived,
			{ victim: { kind: 'pilot' }, damage: 1, through: true, building: 1 },
			rules
		).run;
		expect(collapsed.death.mia).not.toBeNull();
	});
});

describe('sibling paths: Cyclone saddle, Cyclone armour, and co-op (#3739)', () => {
	it('riding the Cyclone motorcycle takes three Scout swipes with knockback and invincibility', () => {
		// Scout to the bike's left (-x); bike faces +z.
		const scout = readyScout(STREET.x - 2.4, STREET.z, STREET, 1);
		const start = onBikeWith([scout], 0);
		const steps = play(start, 60 * 15, STAND);
		const hits = steps.map((s, i) => ({ s, i })).filter(({ s }) => s.death?.pilot || s.death?.mia);
		expect(hits).toHaveLength(3);
		expect(hits[0]!.s.death?.mia).toBe(false);
		expect(hits[0]!.s.run.drive!.vx).toBeGreaterThan(SCOUT.claw.knock.bike - 0.1);
		expect(pilotInvincible(hits[0]!.s.run)).toBe(true);
		const movedAfterFirst =
			steps[Math.min(hits[0]!.i + 20, hits[1]!.i - 1)]!.run.drive!.x - hits[0]!.s.run.drive!.x;
		expect(movedAfterFirst, 'bike pushed away from Scout').toBeGreaterThan(0.5);

		expect(hits[1]!.s.death?.mia).toBe(false);
		const beforeThird = steps[hits[2]!.i - 1]!.run.drive!;
		expect(hits[2]!.s.death?.mia).toBe(true);
		expect(hits[2]!.s.run.drive?.blown, 'Cyclone lost with rider on 3rd swipe').toBe(true);
		expect(hits[2]!.s.run.drive!.vx, 'no knockback velocity on MIA').toBeCloseTo(beforeThird.vx, 5);
		expect(hits[2]!.s.run.drive!.vz, 'no knockback velocity on MIA').toBeCloseTo(beforeThird.vz, 5);
	});

	it('Cyclone armour gets the full 1.5 s cross-attacker invincibility after a surviving Scout swipe', () => {
		const almostDone = { phase: 'swipe' as const, ms: SCOUT.claw.swipeMs - STEP_MS };
		const scouts = [
			readyScout(STREET.x - 2.4, STREET.z, STREET, 1, almostDone),
			readyScout(STREET.x + 2.4, STREET.z, STREET, 2, almostDone)
		];
		const first = stepRun(inArmourWith(scouts), STAND, rules);
		expect(first.armour?.hurt).toBe(true);
		expect(first.run.drive!.health).toBe(DRIVE.classes.cyclone.health - 1);
		expect(pilotInvincible(first.run)).toBe(true);
		expect(first.run.drive!.vx).toBeGreaterThan(ARMOUR.knock - 0.1);

		// Step 1.0 s (past ARMOUR.grace = 700 ms, still inside 1500 ms Scout invincibility).
		let run = first.run;
		for (let t = 0; t < 60; t++) run = stepRun({ ...run, scouts: [] }, STAND, rules).run;
		expect(run.drive!.armour!.graceMs).toBe(0);
		expect(pilotInvincible(run)).toBe(true);

		const pos = { x: run.drive!.x, y: run.drive!.y, z: run.drive!.z };
		const nextScout = readyScout(pos.x - 2.4, pos.z, pos, 3, almostDone);
		const blocked = stepRun({ ...run, scouts: [nextScout] }, STAND, rules);
		expect(blocked.armour?.hurt).toBeUndefined();
		expect(blocked.run.drive!.health).toBe(DRIVE.classes.cyclone.health - 1);
	});

	it('keeps pilot harm and invincibility per-player in a shared world over JSON', () => {
		const almostDone = { phase: 'swipe' as const, ms: SCOUT.claw.swipeMs - STEP_MS };
		const scout = readyScout(STREET.x - 2.4, STREET.z, STREET, 1, almostDone);
		const ada = onFootWith([scout]);
		const ben = placePilot(begin(), rules, { x: 100, y: 0, z: 0 }, 0);
		let w = joinWorld(createWorld(ada, SOLO), 'ben', ben);
		w = stepWorld(w, { [SOLO]: STAND, ben: STAND }, rules).world;
		w = JSON.parse(JSON.stringify(w)) as typeof w;

		const adaAfter = seatOf(w, SOLO);
		const benAfter = seatOf(w, 'ben');
		expect(adaAfter.death.mia).toBeNull();
		expect(adaAfter.pilotHurt?.damage).toBeCloseTo(SCOUT.claw.damage, 6);
		expect(pilotInvincible(adaAfter)).toBe(true);
		expect(benAfter.pilotHurt).toBeUndefined();
		expect(pilotInvincible(benAfter)).toBe(false);
	});
});
