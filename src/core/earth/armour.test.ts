// Fighting with the Cyclone (#2915), as the game plays it: the pilot's hands
// through `stepRun`, in the saddle, folding it into armour and back.
import { describe, expect, it } from 'vitest';
import { driveCues } from '../audio/drive';
import { officePlanned } from '../city/office';
import { shopFitPlanned } from '../city/shopFit';
import { citySim } from '../city/simCity';
import { TIERS, VERITECH } from '../combat/damage';
import { CAR_FIRE, distanceToCar, DRIVE, forwardSpeed, type Drive, type MovedCar } from '../drive';
import { ARMOUR, createArmour, inArmour, standsArmoured } from '../drive/armour';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { applyAct } from '../net/acts';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import type { FootWorld } from '../onfoot/world';
import { heardBy } from '../players/events';
import { code, hands, rules as macross, start, use } from '../players/stepWorld.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { applyHit, driveOffer, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { FEEL } from './feel';
import { scoutAt, scoutUp } from './scout';
import { townOf } from './scout.checks';
import { clawing } from './thrown.checks';

// The main street open from end to end: no barricade (#3270), so no saddle gun (saddleGun.test).
const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const noSkidRules = buildCityRules(
	cityRulesData(`${SEARCH}&skid=off`, { seed: 5, lowPower: false, arrival: false }),
	code,
	{ sim }
);
const { world } = townOf(5, '&saddlegun=off');
const STILL = hands();
const change = hands({ transform: () => true });
const stick = (forward: number, right = 0, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, gas: forward > 0 }), ...more });
const FIRE = hands({ fire: () => true });
const MISSILES = hands({ missile: () => true });

function play(run: Run, ticks: number, input: RunInput, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
		if (steps.at(-1)!.run.death.mia) break;
	}
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput, r = rules) =>
	play(run, ticks, input, r).at(-1)!.run;
const CHANGE = Math.ceil(ARMOUR.changeMs / (1000 / 60)) + 2;

/** In the saddle on the main street, facing `heading`, with nothing else about. */
function riding(speed = 0, heading = Math.PI / 2, x = -40): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const on = after(placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), 1, use);
	expect(on.drive?.cls).toBe('cyclone');
	const at: Partial<Drive> = {
		x,
		z: 0,
		heading,
		vx: Math.sin(heading) * speed,
		vz: Math.cos(heading) * speed
	};
	return {
		...on,
		drive: { ...on.drive!, ...at },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
}
/** Stood up in armour there. */
function armoured(heading = Math.PI / 2, x = -40): Run {
	const run = after(after(riding(0, heading, x), 1, change), CHANGE, STILL);
	expect(standsArmoured(run.drive)).toBe(true);
	return run;
}
/** `run` with Scouts this far ahead of it, looking at it. */
const facing = (run: Run, ...off: number[]): Run => ({
	...run,
	scouts: off.map((d, k) => ({
		...scoutAt(world, { x: run.drive!.x + d, z: k * 4 }, -Math.PI / 2),
		id: k + 1
	}))
});
const clawed = (run: Run, more = {}) =>
	applyHit(
		run,
		{ victim: { kind: 'pilot' }, damage: 1, source: { x: 0, y: 0, z: 0 }, ...more },
		rules
	).run;

describe('where its fire leaves from (#3428)', () => {
	it('is the left forearm for a round, and either side of its shoulders for a salvo', () => {
		// Facing +x, so its left is +z.
		const run = armoured();
		const { x, y, z } = run.drive!;
		const shot = play(run, 30, FIRE).find((s) => s.armour?.shot)!.armour!.shot!;
		expect(shot.from.z - z).toBeGreaterThan(0.2);
		const off: { x: number; y: number; z: number }[] = [];
		for (const s of play(run, 30, MISSILES))
			for (const m of s.run.drive!.armour!.missiles.slots)
				if (m.live && 'position' in m && m.age <= 1000 / 60) off.push(m.position);
		expect(off.length).toBeGreaterThanOrEqual(4);
		for (const at of off) {
			expect(Math.abs(at.z - z)).toBeGreaterThan(0.35);
			expect(at.y - y).toBeGreaterThan(1.45);
			expect(Math.abs(at.x - x)).toBeLessThan(1);
		}
		expect(new Set(off.map((at) => Math.sign(at.z - z))).size).toBe(2);
	});
});

describe('the change (#2915)', () => {
	it('folds round its rider on one press of Transform, and back on the next, over a time', () => {
		const run = riding();
		const first = stepRun(run, change, rules);
		expect(first.armour?.change).toBe('up');
		const mid = after(first.run, Math.floor(CHANGE / 2), STILL);
		expect(inArmour(mid.drive)).toBe(true);
		expect(standsArmoured(mid.drive)).toBe(false);
		const up = after(mid, CHANGE, STILL);
		expect(standsArmoured(up.drive)).toBe(true);
		const back = play(up, 1, change).at(-1)!;
		expect(back.armour?.change).toBe('down');
		const down = after(back.run, CHANGE, STILL);
		expect(inArmour(down.drive)).toBe(false);
		// The same machine, still ridden, and it rides as before.
		expect(down.drive?.id).toBe(run.drive!.id);
		expect(forwardSpeed(after(down, 60, stick(1)).drive!)).toBeGreaterThan(8);
	});

	/** Ms of the run's clock from `run` to the first step `there` says yes to. */
	const lasts = (run: Run, press: RunInput, there: (d: Drive | null | undefined) => boolean) => {
		const first = stepRun(run, press, rules);
		const end = [first, ...play(first.run, 240, STILL)].find((s) => there(s.run.drive))!;
		return end.run.clock - run.clock;
	};

	it('takes three quarters of a second, both ways (#3298)', () => {
		const step = 1000 / 60;
		const up = lasts(riding(), change, standsArmoured);
		const down = lasts(armoured(), change, (d) => !inArmour(d));
		for (const ms of [up, down]) {
			expect(ms).toBeGreaterThan(750 - step);
			expect(ms).toBeLessThan(750 + 1.5 * step);
		}
	});

	it('a press part way turns it round at once, from where it had got to (#3298)', () => {
		const k = (run: Run) => run.drive!.armour!.k;
		const third = after(stepRun(riding(), change, rules).run, 15, STILL);
		expect(k(third)).toBeGreaterThan(0.3);
		expect(k(third)).toBeLessThan(0.4);
		expect(lasts(third, change, (d) => !inArmour(d))).toBeCloseTo(k(third) * 750, -2);
		const back = stepRun(third, change, rules);
		expect(back.armour?.change).toBe('down');
		expect(k(third) - k(back.run)).toBeCloseTo(1000 / 60 / 750, 5);

		const folding = after(stepRun(armoured(), change, rules).run, 15, STILL);
		const again = stepRun(folding, change, rules);
		expect(again.armour?.change).toBe('up');
		expect(k(again.run) - k(folding)).toBeCloseTo(1000 / 60 / 750, 5);
	});

	it('says as its parts begin to move, which way, and how long they will: for the sound (#3298, #3447)', () => {
		const said = (steps: RunStep[]) => steps.flatMap((s) => s.armour?.moves ?? []);
		const up = [stepRun(riding(), change, rules)];
		expect(up[0]!.armour?.moves).toBeCloseTo(750, 5);
		expect(up[0]!.armour?.way).toBe('up');
		up.push(...play(up[0]!.run, CHANGE, STILL));
		expect(said(up), 'once').toHaveLength(1);
		// Turned round part way, only what it has come is left.
		const part = after(up[0]!.run, 14, STILL);
		const back = stepRun(part, change, rules);
		expect(back.armour?.moves).toBeCloseTo(part.drive!.armour!.k * 750, 5);
		expect(back.armour?.way).toBe('down');
		// At speed it folds at once by default (#3731); with `?skid=off` it brakes first, with nothing moving yet.
		const skids = play(riding(30, Math.PI / 2, -120), 1, change);
		expect(skids[0]!.armour?.moves).toBeCloseTo(750, 5);
		expect(skids[0]!.armour?.way).toBe('up');
		const fast = play(riding(30, Math.PI / 2, -120), 1, change, noSkidRules);
		expect(fast[0]!.armour).toEqual({ change: 'up' });
		fast.push(...play(fast[0]!.run, 180, STILL, noSkidRules));
		const off = fast.findIndex((s) => s.armour?.moves);
		expect(fast[off]!.armour!.moves).toBeCloseTo(750, 5);
		expect(fast[off]!.armour!.way).toBe('up');
		expect(fast[off - 1]!.run.drive!.armour!.k).toBe(0);
		expect(fast[off]!.run.drive!.armour!.k).toBeGreaterThan(0);
	});

	it('guards its rider from half way, and gives the throttle back at half way (#3298)', () => {
		const at = (k: number, up: boolean): Run => {
			const run = riding();
			return { ...run, drive: { ...run.drive!, armour: { ...createArmour(), k, up } } };
		};
		for (const up of [true, false]) {
			expect(clawed(at(0.52, up)).death.mia).toBeNull();
			expect(clawed(at(0.45, up)).death.mia).not.toBeNull();
		}
		const pulls = (k: number) => forwardSpeed(stepRun(at(k, false), stick(1), rules).run.drive!);
		expect(pulls(0.55)).toBe(0);
		expect(pulls(0.45)).toBeGreaterThan(0);
	});

	it('a hold of the button does the same as a tap', () => {
		expect(stepRun(riding(), hands({ hold: () => true }), rules).armour?.change).toBe('up');
	});

	it('at speed, brakes first and then stands up', () => {
		const run = after(riding(30, Math.PI / 2, -120), 1, change, noSkidRules);
		const early = after(run, 10, stick(1), noSkidRules);
		expect(early.drive!.armour!.k).toBe(0);
		const later = after(early, 180, STILL, noSkidRules);
		expect(standsArmoured(later.drive)).toBe(true);
	});

	it('nobody gets off it folded round them: the Use does nothing until it is a bike', () => {
		const run = armoured();
		expect(driveOffer(run, rules)).toBeNull();
		expect(after(run, 5, use).drive?.id).toBe(run.drive!.id);
	});

	it('does nothing on foot, or with an empty tank', () => {
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(stepRun(run, change, rules).armour).toBeUndefined();
		const ride = riding();
		const dry = {
			...ride,
			drive: { ...ride.drive!, dry: true as const },
			tank: { level: 0, max: 10 }
		};
		expect(inArmour(stepRun(dry, change, rules).run.drive)).toBe(false);
	});
});

describe('on its feet (#2915)', () => {
	// (Slower than an Invid no more, #3417: ./armourRun.test has how it leaves one behind.)
	it('walks where the stick says along the look, faster than a pilot, slower than an Invid', () => {
		const run = armoured();
		const on = after(run, 60, stick(1));
		expect(on.drive!.x - run.drive!.x).toBeGreaterThan(5);
		expect(Math.abs(on.drive!.z - run.drive!.z)).toBeLessThan(0.5);
		expect(on.foot!.position).toEqual({ x: on.drive!.x, y: on.drive!.y, z: on.drive!.z });
		// Sideways, still facing the way they look.
		const side = after(run, 60, stick(0, 1));
		expect(side.drive!.z - run.drive!.z).toBeLessThan(-4);
		expect(side.drive!.heading).toBeCloseTo(run.drive!.heading, 1);
	});

	it('turns with the look', () => {
		const look = hands({ foot: () => ({ ...onFoot.STAND_STILL, turn: 0.02 }) });
		const run = after(armoured(), 50, look);
		expect(run.foot!.yaw).toBeCloseTo(Math.PI / 2 + 1, 2);
		expect(after(run, 30, STILL).drive!.heading).toBeCloseTo(run.foot!.yaw, 2);
	});

	it('never goes indoors, nor through a wall', () => {
		const house = rules.foot!.world.near(0, 0, 60, 1, 2).find((b) => b.half.x > 3 && b.half.z > 3);
		expect(house).toBeDefined();
		const { center, half } = house!;
		const run = armoured(0, -40);
		const at = { ...run.drive!, x: center.x, z: center.z - half.z - 3 };
		const foot = { ...run.foot!, position: { x: at.x, y: 0, z: at.z } };
		const met = after({ ...run, drive: at, foot }, 240, stick(1));
		expect(met.drive!.z).toBeLessThan(center.z - half.z);
	});
});

describe('in the air (#3267)', () => {
	/** Half way through the change. */
	const half = () => ({ ...createArmour(), k: 0.5 });
	/** `run` thrown up off a slope, `vy` m/s. */
	const thrown = (run: Run, y: number, vy: number, more: Partial<Drive> = {}): Run => ({
		...run,
		drive: { ...run.drive!, y, vy, air: true, ...more }
	});

	it('its change does not touch the hop: the same arc folding, unfolding or neither', () => {
		const ride = after(riding(10, Math.PI / 2, -120), 1, STILL);
		const arc = (press: RunInput) =>
			play(thrown(ride, 0.3, 4), 20, press).map((s) => [s.run.drive!.x, s.run.drive!.y]);
		const plain = arc(STILL);
		expect(Math.max(...plain.map(([, y]) => y!))).toBeGreaterThan(0.6);
		expect(arc(change)).toEqual(plain);
		const folding = { ...half(), up: false };
		const back = play(thrown(ride, 0.3, 4, { armour: folding }), 20, STILL);
		expect(back.map((s) => [s.run.drive!.x, s.run.drive!.y])).toEqual(plain);
	});

	it('up on its feet before it is down, it keeps rising and falls on them', () => {
		const ride = riding(4);
		const a = { ...half(), k: 0.999, up: true };
		const steps = play(thrown(ride, 0.3, 4, { armour: a }), 60, STILL);
		expect(standsArmoured(steps[0]!.run.drive)).toBe(true);
		const ys = steps.map((s) => s.run.drive!.y);
		// Not as high as on its wheels: its own weight has it now (#3299).
		expect(Math.max(...ys)).toBeGreaterThan(0.5);
		for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i]! - ys[i - 1]!)).toBeLessThan(0.2);
		expect(steps.at(-1)!.run.drive!.y).toBeCloseTo(0, 2);
		expect(steps.at(-1)!.run.drive!.air, 'stood on the ground').toBeUndefined();
	});

	it('up on its feet on the way down, it falls on, neither held up nor set down at once', () => {
		const ride = riding(4);
		const a = { ...half(), k: 0.999, up: true };
		for (const y of [0.35, 2.5]) {
			const steps = play(thrown(ride, y, -0.5, { armour: a }), 60, STILL);
			const first = steps[0]!.run.drive!;
			expect(standsArmoured(first)).toBe(true);
			expect(y - first.y, `from ${y} m`).toBeGreaterThan(0.005);
			expect(y - first.y, `from ${y} m`).toBeLessThan(0.03);
			expect(first.vx).toBeGreaterThan(3);
			expect(steps.at(-1)!.run.drive!.y).toBeCloseTo(0, 2);
		}
	});

	it('folding as it falls off something, its wheels do nothing until they are down', () => {
		const up = armoured();
		const high = {
			...up,
			drive: { ...up.drive!, y: 3, vy: -1 },
			foot: { ...up.foot!, grounded: false, vy: -1, position: { ...up.foot!.position, y: 3 } }
		};
		const falling = after(high, 1, STILL);
		expect(falling.drive!.air).toBe(true);
		const steps = play(after(falling, 1, change), 40, stick(1, 1));
		const down = steps.findIndex((s) => !s.run.drive!.air);
		expect(down).toBeGreaterThan(5);
		expect(steps[down]!.run.drive!.y).toBeCloseTo(0, 2);
		for (const s of steps.slice(0, down))
			expect(Math.hypot(s.run.drive!.vx, s.run.drive!.vz)).toBeLessThan(1e-6);
	});
});

describe('Protoculture (#2915)', () => {
	it('riding sips it and armour drinks it, standing still or not', () => {
		const spent = (run: Run) => run.tank!.level - after(run, 120, STILL).tank!.level;
		const sip = spent(riding());
		expect(sip).toBeGreaterThan(0);
		expect(spent(armoured()) / sip).toBeCloseTo(ARMOUR.burn, 1);
	});

	// What ten seconds took out of a tank of 10 before #4043: a full one lasted
	// 120 s riding, 48 s in armour.
	it.each([
		['riding', () => riding(), 100 / 120],
		['in armour', () => armoured(), 100 / 48]
	])('%s, it takes 65% of what it did for the same ten seconds (#4043)', (_, from, was) => {
		for (const input of [STILL, stick(1, 0)]) {
			const run = { ...from(), tank: { level: 10, max: 10 } };
			const end = after(run, 600, input);
			expect(end.tank!.max).toBe(10);
			expect((10 - end.tank!.level) / was).toBeCloseTo(0.65, 3);
		}
	});

	it('run dry, the guns stop, it folds away and its rider is off it', () => {
		const run = { ...facing(armoured(), 60), tank: { level: 0.02, max: 10 } };
		const calm = { ...run, scouts: [] };
		const steps = play(calm, CHANGE + 90, hands({ fire: () => true }));
		expect(steps.some((s) => s.cells?.dry)).toBe(true);
		const dry = steps.findIndex((s) => s.cells?.dry);
		expect(steps.slice(dry + 1).some((s) => s.armour?.shot)).toBe(false);
		expect(steps.at(-1)!.run.drive ?? null).toBeNull();
		expect(steps.at(-1)!.run.foot).toBeTruthy();
	});
});

describe('its guns (#2915)', () => {
	it('hold Fire and it fires steadily where they look, and brings a Scout down in about a second (#3417)', () => {
		const run = facing(armoured(), 60);
		// Held still, so it is the gun alone that is timed.
		let now = run;
		let shots = 0;
		let t = 0;
		for (; t < 60 * 8; t++) {
			const step = stepRun(now, FIRE, rules);
			if (step.armour?.shot) shots++;
			now = step.run;
			if (now.scouts![0]!.health.left <= 0) break;
			now = { ...now, scouts: [{ ...now.scouts![0]!, position: run.scouts![0]!.position }] };
		}
		expect(now.scouts![0]!.health.left).toBeLessThanOrEqual(0);
		expect(t / 60).toBeGreaterThan(0.6);
		expect(t / 60).toBeLessThan(1.4);
		expect(shots).toBeGreaterThan(5);
	});

	it('overheats held for good, and says so', () => {
		const steps = play(armoured(), 60 * 10, FIRE);
		expect(steps.some((s) => s.armour?.cue === 'overheat')).toBe(true);
	});

	it('a press sends a few missiles, which find the Scout ahead; the next waits for the reload', () => {
		const run = facing(armoured(), 45);
		const steps = play(run, 90, MISSILES);
		const sent = steps.reduce((n, s) => n + (s.armour?.launched ?? 0), 0);
		expect(sent).toBe(ARMOUR.missiles.salvo);
		expect(steps.at(-1)!.run.scouts![0]!.health.left).toBeLessThan(TIERS.grunt);
		const again = play(armoured(), 60 * 7, MISSILES);
		expect(again.filter((s) => s.armour?.salvo).length).toBe(2);
	});

	it('opens its panels for a tenth of a second, then sends them as it always has (#4088)', () => {
		const steps = play(facing(armoured(), 45), 40, MISSILES);
		const left = steps.flatMap((s, t) => (s.armour?.launched ? [t] : []));
		expect(steps[0]!.armour).toMatchObject({ salvo: true });
		expect(steps[0]!.armour!.away).toBeUndefined();
		// (Six steps after the press; then one every 90 ms (#4532), and one salvo said to leave.)
		expect(left).toEqual([6, 12, 17, 23]);
		expect(steps.flatMap((s, t) => (s.armour?.away ? [t] : []))).toEqual([6]);
		expect(steps[left[3]!]!.run.drive!.armour!.missiles.reloadMs).toBe(ARMOUR.missiles.reloadMs);
	});

	it('keeps the salvo where it folds before any has left, and spends it after (#4088)', () => {
		const folded = (after: number) => {
			const press = play(armoured(), after, MISSILES).at(-1)!.run;
			return stepRun(stepRun(press, change, rules).run, STILL, rules).run.drive!.armour!.missiles;
		};
		expect(folded(3)).toMatchObject({ queued: 0, reloadMs: 0, launched: 0 });
		const { queued, reloadMs, launched } = folded(9);
		expect([queued, launched]).toEqual([0, 1]);
		expect(reloadMs).toBeGreaterThan(4900);
	});

	describe('pressing for missiles while they reload (#3470)', () => {
		/** Run `armoured()` through a salvo, then press at the given ticks after launch. */
		const afterSalvo = () => {
			const launched = stepRun(armoured(), MISSILES, rules);
			expect(launched.armour?.salvo).toBe(true);
			expect(launched.armour?.empty).toBeUndefined();
			// Step until the last missile of the salvo leaves and the reload starts.
			let run = launched.run;
			let rippleTicks = 0;
			while (run.drive!.armour!.missiles.reloadMs <= 0) {
				const s = stepRun(run, MISSILES, rules);
				// Quiet while the current salvo is still rippling out.
				expect(s.armour?.empty, `ripple tick ${rippleTicks}`).toBeUndefined();
				expect(s.armour?.salvo).toBeUndefined();
				run = s.run;
				rippleTicks++;
			}
			expect(rippleTicks).toBeGreaterThan(0);
			return run;
		};

		it('says empty once per press while reloading, including the final reload tick, then fires again', () => {
			let run = afterSalvo();
			// No press: silent.
			const idle = stepRun(run, STILL, rules);
			expect(idle.armour?.empty).toBeUndefined();
			run = idle.run;

			// Press mid-reload: empty, once per press.
			const first = stepRun(run, MISSILES, rules);
			expect(first.armour?.empty).toBe(true);
			expect(first.armour?.salvo).toBeUndefined();
			const quiet = stepRun(first.run, STILL, rules);
			expect(quiet.armour?.empty).toBeUndefined();
			const second = stepRun(quiet.run, MISSILES, rules);
			expect(second.armour?.empty).toBe(true);

			// Step down to the very last tick before reload finishes (0 < reloadMs <= STEP_MS).
			run = second.run;
			while (run.drive!.armour!.missiles.reloadMs > 1000 / 60 + 1e-6) {
				run = stepRun(run, STILL, rules).run;
			}
			expect(run.drive!.armour!.missiles.reloadMs).toBeGreaterThan(0);
			// On that last reload tick, the press still cannot fire, so it says empty.
			const lastReload = stepRun(run, MISSILES, rules);
			expect(lastReload.armour?.empty).toBe(true);
			expect(lastReload.armour?.salvo).toBeUndefined();
			expect(lastReload.run.drive!.armour!.missiles.reloadMs).toBe(0);

			// Next tick: loaded, so a press launches the next salvo and does not say empty.
			const ready = stepRun(lastReload.run, MISSILES, rules);
			expect(ready.armour?.salvo).toBe(true);
			expect(ready.armour?.empty).toBeUndefined();
		});

		it('stays quiet in the saddle, mid-transform, dry, MIA, or on foot even while reloading', () => {
			const reloading = afterSalvo();
			expect(reloading.drive!.armour!.missiles.reloadMs).toBeGreaterThan(3000);

			// Mid-transform folding back to motorcycle.
			const folding = stepRun(reloading, change, rules).run;
			expect(inArmour(folding.drive)).toBe(true);
			expect(standsArmoured(folding.drive)).toBe(false);
			expect(stepRun(folding, MISSILES, rules).armour?.empty).toBeUndefined();

			// Folded back into the saddle while reloadMs is still > 0.
			const saddle = after(folding, CHANGE, STILL);
			expect(inArmour(saddle.drive)).toBe(false);
			expect(saddle.drive!.armour!.missiles.reloadMs).toBeGreaterThan(2000);
			expect(stepRun(saddle, MISSILES, rules).armour?.empty).toBeUndefined();

			// On foot.
			const onFootRun = after(saddle, 1, use);
			expect(onFootRun.drive ?? null).toBeNull();
			expect(stepRun(onFootRun, MISSILES, rules).armour?.empty).toBeUndefined();

			// Tank dry while standing in armour.
			const dry = {
				...reloading,
				drive: { ...reloading.drive!, dry: true as const },
				tank: { level: 0, max: 10 }
			};
			expect(stepRun(dry, MISSILES, rules).armour?.empty).toBeUndefined();

			// MIA while standing in armour.
			const mia = clawed(reloading, { building: 3 });
			expect(mia.death.mia).not.toBeNull();
			expect(stepRun(mia, MISSILES, rules).armour?.empty).toBeUndefined();
		});

		it('still says empty after getting off and back on while the pods are still loading', () => {
			const reloading = afterSalvo();
			const folded = after(after(reloading, 1, change), CHANGE, STILL);
			const off = after(folded, 1, use);
			expect(off.drive ?? null).toBeNull();
			const backOn = after(off, 1, use);
			const upAgain = after(after(backOn, 1, change), CHANGE, STILL);
			expect(standsArmoured(upAgain.drive)).toBe(true);
			expect(upAgain.drive!.armour!.missiles.reloadMs).toBeGreaterThan(1000);
			const pressed = stepRun(upAgain, MISSILES, rules);
			expect(pressed.armour?.empty).toBe(true);
			expect(pressed.armour?.salvo).toBeUndefined();
		});

		it('is heard only by the player who pressed in a shared world', () => {
			const reloading = afterSalvo();
			const friend = startRun(rules, { from: 'deck', speed: 0, stages: [] });
			const world = joinWorld(createWorld(reloading, SOLO), 'ben', friend);
			const out = stepWorld(world, { [SOLO]: MISSILES, ben: STILL }, rules);
			expect(
				heardBy(SOLO, { run: seatOf(out.world, SOLO), events: out.events }).armour?.empty
			).toBe(true);
			expect(
				heardBy('ben', { run: seatOf(out.world, 'ben'), events: out.events }).armour?.empty
			).toBeUndefined();
		});
	});

	/** Steps from the press to the last of a salvo leaving: its panels open first (#4088). */
	const ALL_AWAY = 26;

	/** `run` with Scouts at these spots ahead of it (m) and to its side, all after it. */
	const bunch = (run: Run, spots: readonly (readonly [ahead: number, aside: number])[]): Run => ({
		...run,
		scouts: spots.map(([ahead, aside], k) =>
			scoutAt(world, { x: run.drive!.x + ahead, z: aside }, -Math.PI / 2, k + 1)
		)
	});
	/** One salvo, and all it did. */
	const salvo = (run: Run) => {
		const first = stepRun(run, MISSILES, rules);
		const steps = [first, ...play(first.run, 110, STILL)];
		return {
			down: steps.at(-1)!.run.scouts!.filter((s) => !scoutUp(s)).length,
			on: steps.flatMap((s) => (s.armour?.bursts ?? []).flatMap((b) => b.foe ?? []))
		};
	};

	it('one missile is enough for a Scout, and on one alone the whole salvo goes for it (#3417)', () => {
		const run = facing(armoured(), 45);
		expect(salvo(run).down).toBe(1);
		const sent = play(stepRun(run, MISSILES, rules).run, ALL_AWAY, STILL).at(-1)!.run;
		const { slots } = sent.drive!.armour!.missiles;
		const after = slots.flatMap((m) => (m.live && m.homing ? m.on : []));
		expect(after).toEqual([1, 1, 1, 1]);
		expect(ARMOUR.missileDamage).toBeGreaterThanOrEqual(TIERS.grunt);
	});

	it('a salvo shares itself out over the Scouts ahead, each its own missile (#3417)', () => {
		const { down, on } = salvo(
			bunch(armoured(), [
				[45, 0],
				[45, 11],
				[45, -11],
				[60, 4]
			])
		);
		expect(new Set(on).size).toBe(4);
		expect(down).toBe(4);
	});

	it.each([
		['bunched down the street', 38],
		['close on its heels', 12]
	])('a salvo into six %s takes most of them down (#3417)', (_, off) => {
		const spots = [-4, 0, 4].flatMap((z) => [[off, z] as const, [off + 4, z] as const]);
		expect(salvo(bunch(armoured(), spots)).down).toBeGreaterThanOrEqual(5);
	});

	it('takes down as many, its panels opening first, as it did with none (#4088)', () => {
		const at = (openMs: number) => {
			const classes = rules.drive!.tuning.classes;
			const armour = { ...ARMOUR, missiles: { ...ARMOUR.missiles, openMs } };
			const tuning = { ...rules.drive!.tuning };
			tuning.classes = { ...classes, cyclone: { ...classes.cyclone, armour } };
			const its = { ...rules, drive: { ...rules.drive!, tuning } };
			return [12, 20, 30, 45, 60].map((off) => {
				const spots = [-5, 0, 5].flatMap((z) => [[off, z] as const, [off + 6, z] as const]);
				const first = stepRun(bunch(armoured(), spots), MISSILES, its);
				let now = first.run;
				for (let t = 0; t < 110; t++) now = stepRun(now, STILL, its).run;
				return now.scouts!.filter((s) => !scoutUp(s)).length;
			});
		};
		const total = (downs: number[]) => downs.reduce((a, b) => a + b, 0);
		const [was, is] = [at(0), at(ARMOUR.missiles.openMs)];
		expect(total(is), `${is} against ${was}`).toBeGreaterThanOrEqual(total(was));
	});

	it('a blast hurts no Scout well clear of it (#3417)', () => {
		const run = bunch(armoured(), [
			[45, 0],
			[45, 40]
		]);
		const { down } = salvo(run);
		expect(down, 'the one ahead alone').toBe(1);
	});

	describe('folded away with its missiles in the air (#3298)', () => {
		/** The salvo away, and `then` the hands from its last one's leaving, by the tick. */
		function sent(run: Run, then: (now: Run, t: number) => RunInput, ticks = 110) {
			const steps = play(run, ALL_AWAY, MISSILES);
			expect(steps.reduce((n, s) => n + (s.armour?.launched ?? 0), 0)).toBe(4);
			for (let t = 0; t < ticks; t++) {
				const now = steps.at(-1)!.run;
				steps.push(stepRun(now, then(now, t), rules));
			}
			return steps;
		}
		const stays = () => STILL;
		const folds = (_: Run, t: number) => (t ? STILL : change);
		/** Folds, and gets off the moment it is a motorcycle. */
		const leaves = (now: Run, t: number) =>
			!t ? change : now.drive && !inArmour(now.drive) ? use : STILL;
		const bursts = (steps: RunStep[]) =>
			steps.flatMap((s) => (s.armour?.bursts ?? []).map((b) => ({ ...b, clock: s.run.clock })));
		const offAt = (steps: RunStep[]) => steps.findIndex((s) => !s.run.drive);

		it('they reach as far and burst at the same moment and place, ridden or left', () => {
			const run = armoured();
			const plain = bursts(sent(run, stays));
			expect(plain).toHaveLength(4);
			const far = Math.max(...plain.map((b) => b.at.x - run.drive!.x));
			expect(far).toBeGreaterThan(80);
			const folded = sent(run, folds);
			expect(inArmour(folded.at(-1)!.run.drive)).toBe(false);
			expect(bursts(folded)).toEqual(plain);
			const left = sent(run, leaves);
			expect(offAt(left)).toBeGreaterThan(0);
			expect(left[offAt(left)]!.run.clock).toBeLessThan(plain[0]!.clock);
			expect(bursts(left)).toEqual(plain);
			expect(left.at(-1)!.run.aloft, 'gone once they are').toBeUndefined();
		});

		it.each([
			['ridden on', folds],
			['left', leaves]
		])('they still home on their Scout and hurt it, the Cyclone %s', (_, then) => {
			const run = facing(armoured(), 85);
			const steps = sent(run, then);
			const bike = steps.findIndex((s) => s.run.drive === null || !inArmour(s.run.drive));
			const hits = steps.slice(bike).flatMap((s) => s.armour?.bursts ?? []);
			expect(hits.filter((b) => b.foe !== undefined).length).toBeGreaterThan(0);
			const health = (s: RunStep) => s.run.scouts![0]!.health.left;
			expect(health(steps.at(-1)!)).toBeLessThan(health(steps[bike]!));
		});

		it('run dry, its rider off it at once, they fly on', () => {
			const run = armoured();
			const plain = bursts(sent(run, stays));
			const steps = play(run, ALL_AWAY, MISSILES);
			const last = steps.at(-1)!.run;
			steps.push(...play({ ...last, tank: { level: 1e-6, max: 10 } }, 110, STILL));
			expect(steps[offAt(steps)]!.run.clock).toBeLessThan(plain[0]!.clock);
			expect(bursts(steps)).toEqual(plain);
		});

		it('got straight back on, they fly on, and it loads no sooner', () => {
			const run = armoured();
			const plain = bursts(sent(run, stays));
			let off = false;
			const steps = sent(run, (now, t) => {
				if (!now.drive && !off) {
					off = true;
					return use;
				}
				return off ? STILL : leaves(now, t);
			});
			expect(steps.at(-1)!.run.drive?.cls).toBe('cyclone');
			expect(bursts(steps)).toEqual(plain);
			expect(steps.at(-1)!.run.drive!.armour!.missiles.reloadMs).toBeGreaterThan(2500);
		});

		it('another player taking it from under them does not take the missiles too', () => {
			const run = armoured();
			const plain = bursts(sent(run, stays));
			const steps = play(run, ALL_AWAY, MISSILES);
			const { id, x, y, z, heading, health } = steps.at(-1)!.run.drive!;
			const theirs = { id, x, y, z, heading, health, dead: false, drivenBy: 9 };
			const taken = applyAct(steps.at(-1)!.run, rules, { kind: 'cars', cars: [theirs] });
			expect(taken.drive).toBeNull();
			expect(bursts(play(taken, 110, STILL))).toEqual(plain);
		});

		it('a Scout’s claw knocking its rider off the motorcycle does not take the missiles too (#4449)', () => {
			const run = armoured();
			const plain = bursts(sent(run, stays));
			// Folded back, and away on the gas fast enough for a claw to throw them (#4093).
			const steps = sent(run, folds, 1);
			const last = () => steps.at(-1)!.run;
			while (inArmour(last().drive)) steps.push(stepRun(last(), STILL, rules));
			const throws = rules.drive!.tuning.thrown!.claw;
			while (forwardSpeed(last().drive!) < throws + 0.5)
				steps.push(stepRun(last(), stick(1), rules));
			const up = last().drive!.armour!.missiles.slots.filter((m) => m.live);
			expect(up, 'still in the air').toHaveLength(4);
			const off = stepRun(clawing(last(), rules), STILL, rules);
			expect(off.drive?.thrown, 'thrown off').toBe(true);
			expect(off.run.drive).toBeNull();
			steps.push(off, ...play(off.run, 110, STILL));
			expect(bursts(steps)).toEqual(plain);
			expect(steps.at(-1)!.run.aloft, 'gone once they are').toBeUndefined();
		});

		it('the server’s run is the same run, each time (#3298)', () => {
			const run = armoured();
			const mine = sent(run, leaves);
			const served = () => {
				let world = createWorld(run, SOLO);
				return mine.map((_, t) => {
					const now = seatOf(world, SOLO);
					const input = t < ALL_AWAY ? MISSILES : leaves(now, t - ALL_AWAY);
					const out = stepWorld(world, { [SOLO]: input }, rules);
					world = JSON.parse(JSON.stringify(out.world)) as typeof world;
					const { drive, foot, aloft } = seatOf(world, SOLO);
					return { drive, foot, aloft, armour: out.steps[SOLO]!.armour };
				});
			};
			const once = served();
			expect(served()).toEqual(once);
			expect(once).toEqual(
				mine.map(({ run: { drive, foot, aloft }, armour }) => ({ drive, foot, aloft, armour }))
			);
			expect(once.some((s) => s.aloft)).toBe(true);
		});
	});

	it('takes windows and crates as well as Invid: what it fires says where it landed', () => {
		const up = armoured(0);
		const aimed = { ...up, foot: { ...up.foot!, yaw: 0.4, facing: 0.4 } };
		const steps = play(aimed, 60, FIRE);
		const shot = steps.find((s) => s.armour?.shot)?.armour?.shot;
		expect(shot?.lands).toBe('world');
	});

	it('with no Scout ahead, a salvo comes down round what the reticle is on, not at its own feet', () => {
		const up = armoured();
		const run = { ...up, foot: { ...up.foot!, pitch: -0.12 } };
		// Its eyes over the road, by the slope of its look.
		const aim = 1.85 / Math.tan(0.12);
		const first = stepRun(run, MISSILES, rules);
		const off = [first, ...play(first.run, 120, STILL)]
			.flatMap((s) => s.armour?.bursts ?? [])
			.map((b) => b.at.x - run.drive!.x);
		expect(off).toHaveLength(ARMOUR.missiles.salvo);
		expect(Math.min(...off)).toBeGreaterThan(aim * 0.6);
		expect(off.reduce((a, b) => a + b, 0) / off.length).toBeGreaterThan(aim * 0.85);
	});

	/** In armour, looking at a car the player shoved out side on into the street, and that car. */
	function atShoved() {
		const run = armoured();
		const kit = rules.drive!;
		const car = kit.cars.find((c) => !kit.tuning.classes[c.cls].bike)!;
		const shoved: MovedCar = {
			...{ id: car.id, x: run.drive!.x + 12, y: 0, z: 0, heading: 0 },
			...{ health: 100, dead: false }
		};
		const cars = [...(run.cars ?? []), shoved];
		const before: Run = { ...run, cars, foot: { ...run.foot!, pitch: -0.1 } };
		const worn = (steps: RunStep[]) =>
			100 - steps.at(-1)!.run.cars!.find((c) => c.id === car.id)!.health;
		return { before, car, shoved, worn };
	}

	it('its rounds wear a car the player moved as they do a parked one (#3275)', () => {
		const { before, worn } = atShoved();
		const fired = play(before, 60, FIRE);
		const steps = [...fired, ...play(fired.at(-1)!.run, 10, STILL)];
		const rounds = fired.filter((s) => s.armour?.shot).length;
		expect(rounds).toBeGreaterThan(5);
		expect(worn(steps)).toBeCloseTo(rounds * VERITECH.round, 6);
		expect(steps.flatMap((s) => s.cars ?? [])).toHaveLength(rounds);
	});

	it('its missiles burst on a car the player moved, and wear it, as they do a parked one (#3275)', () => {
		const { before, car, shoved, worn } = atShoved();
		const sent = stepRun(before, MISSILES, rules);
		const steps = [sent, ...play(sent.run, 120, STILL)];
		const near = steps
			.flatMap((s) => s.armour?.bursts ?? [])
			.filter((b) => distanceToCar(car, shoved, b.at) <= CAR_FIRE.burstReach).length;
		// It stops them: with nothing in their way they would come down 80 m past it.
		expect(near, 'bursts on the car').toBeGreaterThan(0);
		expect(worn(steps)).toBeCloseTo(near * CAR_FIRE.burstDamage * VERITECH.missile, 6);
	});

	it('getting off and back on is no quicker than the reload (#3275)', () => {
		const sent = stepRun(armoured(), MISSILES, rules).run;
		const folded = after(after(after(sent, 30, STILL), 1, change), CHANGE, STILL);
		const off = after(folded, 1, use);
		expect(off.drive ?? null).toBeNull();
		const again = (from: Run): RunStep[] => {
			const on = after(from, 1, use);
			expect(on.drive?.cls).toBe('cyclone');
			return play(after(after(on, 1, change), CHANGE, STILL), 60 * 5, MISSILES);
		};
		const next = again(off).find((s) => s.armour?.salvo)!;
		expect(next.run.clock - sent.clock).toBeGreaterThanOrEqual(ARMOUR.missiles.reloadMs);
		// Left standing long enough, it is loaded when they come back to it.
		expect(again(after(off, 60 * 5, STILL))[0]!.armour?.salvo).toBe(true);
	});

	it('breaks the glass its rounds and missiles reach', () => {
		const run = armoured();
		const gone = new Set(run.broken);
		const pane = rules.windows!.all.find((p) => p.y < 3 && !p.shop && !gone.has(p.id))!;
		// Stood so that the middle of the view, over its shoulder, is on the glass.
		const [ox, oz] = pane.out;
		const yaw = Math.atan2(-ox, -oz);
		const at = {
			x: pane.x + ox * 6 + oz * SHOULDER.right,
			y: 0,
			z: pane.z + oz * 6 - ox * SHOULDER.right
		};
		const pitch = Math.atan2(pane.y - (ARMOUR.legs.height - 0.12 + SHOULDER.up), 6);
		const before: Run = {
			...run,
			drive: { ...run.drive!, x: at.x, z: at.z, heading: yaw },
			foot: { ...run.foot!, position: at, yaw, facing: yaw, pitch }
		};
		for (const hands of [FIRE, MISSILES]) {
			const steps = play(before, 60, hands);
			expect(steps.some((s) => s.glass)).toBe(true);
			expect(steps.at(-1)!.run.broken).toContain(pane.id);
		}
	});

	it('fires nothing from the saddle, nor part way through the change', () => {
		const both = hands({ fire: () => true, missile: () => true, shoot: () => true });
		for (const s of play(riding(), 60, both)) {
			expect(s.armour).toBeUndefined();
			expect(s.blaster).toBeUndefined();
		}
		const up = play(after(riding(), 1, change), 40, both);
		expect(up.some((s) => s.armour?.shot || s.armour?.launched)).toBe(false);
	});

	it('is felt from further off than riding is: the loudest it ever gets', () => {
		const off = FEEL.engine * 1.2;
		const felt = (run: Run) => !!after(facing(run, off), 30, stick(1)).scouts![0]!.mind.felt;
		expect(felt(riding(10))).toBe(false);
		expect(felt(armoured())).toBe(true);
	});

	it('firing calls no more Invid than the engine does', () => {
		const far = facing(armoured(), 60);
		const heard = play(far, 30, FIRE);
		expect(heard.some((s) => s.blaster?.ping)).toBe(false);
	});
});

describe('winning and losing (#2915)', () => {
	it('takes a few blows, each one told, no two at once, and the last ends the run', () => {
		let run = armoured();
		const { health } = DRIVE.classes.cyclone;
		for (let n = 1; n < health; n++) {
			run = clawed(run);
			expect(run.death.mia).toBeNull();
			expect(run.drive!.health).toBe(health - n);
			expect(clawed(run).drive!.health, 'a second in the same moment').toBe(health - n);
			const steps = play(run, 60, STILL);
			run = steps.at(-1)!.run;
		}
		const lost = clawed(run);
		expect(lost.death.mia).not.toBeNull();
	});

	it('a Scout’s blow is told as the armour’s, and never sounds a car crash as well (#3448)', () => {
		const steps = play(facing(armoured(), 20), 60 * 20, STILL);
		const blows = steps.filter((s) => s.armour?.hurt);
		expect(blows.length).toBeGreaterThan(0);
		for (const { drive } of blows) expect(!!drive && driveCues(drive, 0).crunch).toBe(false);
	});

	it('says which blow was the last it can take, and only that one (#3462)', () => {
		// Clawed by one it lets be, till it is lost.
		const steps = play(facing(armoured(), 5), 60 * 40, STILL);
		expect(steps.at(-1)!.run.death.mia).not.toBeNull();
		const blows = steps.filter((s) => s.armour?.hurt);
		expect(blows).toHaveLength(DRIVE.classes.cyclone.health - 1);
		expect(blows.map((s) => !!s.armour!.last)).toEqual(blows.map((s) => s.run.drive!.health === 1));
		expect(steps.filter((s) => s.armour?.last)).toHaveLength(1);
	});

	it('in the saddle one is still enough', () => {
		expect(clawed(riding()).death.mia).not.toBeNull();
	});

	it('a house coming down on it is no blow to shrug off', () => {
		expect(clawed(armoured(), { building: 3 }).death.mia).not.toBeNull();
	});

	it('beats one Scout that finds it, fought well', () => {
		let run = facing(armoured(), 45);
		for (let t = 0; t < 60 * 12 && !run.death.mia; t++) {
			const s = run.scouts![0]!;
			if (s.health.left <= 0) break;
			const { x, z } = run.foot!.position;
			const yaw = Math.atan2(s.position.x - x, s.position.z - z);
			const pitch = -Math.atan2(0.6, Math.hypot(s.position.x - x, s.position.z - z));
			run = { ...run, foot: { ...run.foot!, yaw, pitch } };
			run = stepRun(run, hands({ fire: () => true, missile: () => true }), rules).run;
		}
		expect(run.death.mia).toBeNull();
		expect(run.scouts![0]!.health.left).toBeLessThanOrEqual(0);
	});

	it('is lost stood still among four', () => {
		const end = play(facing(armoured(), 20, 22, 24, 26), 60 * 20, STILL).at(-1)!.run;
		expect(end.death.mia).not.toBeNull();
		expect(end.drive?.blown, 'the Cyclone goes with them').toBe(true);
	});

	it('gets away: folded and flat out, it leaves a Scout behind', () => {
		const run = facing(armoured(-Math.PI / 2, 60), 30);
		// The button pressed anew (#3294) once it is more bike than not.
		const folding = after(after(run, 1, change), Math.ceil(CHANGE * 0.55), STILL);
		const away = play(folding, 60 * 6 - Math.ceil(CHANGE * 0.55), stick(1, 0));
		const end = away.at(-1)!.run;
		expect(end.death.mia).toBeNull();
		const gap = Math.hypot(
			end.drive!.x - end.scouts![0]!.position.x,
			end.drive!.z - end.scouts![0]!.position.z
		);
		expect(gap).toBeGreaterThan(40);
	});

	it('a canister poured in the tank fills it without mending (#3435)', () => {
		// Stood still again after the blow: knocked back, it would roll on as it folds (#3827).
		let run = after(clawed(armoured()), 60, STILL);
		run = after(after(run, 1, change), CHANGE, STILL);
		run = after(after(run, 1, use), 1, hands({ exitTap: () => true }));
		expect(run.drive ?? null).toBeNull();
		const bike = run.cars![0]!;
		expect(bike.health).toBe(DRIVE.classes.cyclone.health - 1);
		const held: Run = {
			...run,
			tank: { level: 2, max: 10 },
			cells: { ...run.cells!, belt: 3, whole: 3 }
		};
		const steps = play(held, 40, hands({ exitHeld: () => true }));
		expect(steps.filter((s) => s.cells?.filled)).toHaveLength(1);
		expect(steps.at(-1)!.run.tank!.level).toBeCloseTo(5, 1);
		expect(steps.at(-1)!.run.cars![0]!.health).toBe(DRIVE.classes.cyclone.health - 1);
	});
});

describe('everywhere else (#2915)', () => {
	it('no car has armour: Transform in one does nothing', () => {
		const { classes } = DRIVE;
		expect([classes.car, classes.sedan, classes.van].some((c) => c.armour)).toBe(false);
		expect(stepRun(start(macross), change, macross).armour).toBeUndefined();
	});
});

describe('a salvo past houses nobody has looked into (#4661)', () => {
	it('plans none of their furniture while it works out its curls', () => {
		// Its own rules, so its own town: no other test has looked into a house of it.
		const fresh = buildCityRules(data, code, { sim });
		const run = facing(armoured(Math.PI / 2, -60), 60, 63, 66, 69);
		const end = after(after(run, 2, MISSILES, fresh), 128, STILL, fresh);
		expect(end.drive!.armour!.missiles.launched).toBe(4);
		expect(end.drive!.armour!.missiles.hits).toBe(4);
		const { interiors, layout } = fresh.foot!.world as FootWorld;
		const planned = layout.buildings.flatMap((_, id) =>
			(interiors.peek(id)?.floors ?? [])
				.map((_floor, k) => k)
				.filter((k) => {
					const inside = interiors.peek(id)!;
					return officePlanned(inside, k) || shopFitPlanned(inside, k);
				})
				.map((k) => `${id}:${k}`)
		);
		expect(planned).toEqual([]);
	});
});
