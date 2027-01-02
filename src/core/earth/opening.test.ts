// The opening on Earth (#2913), played through `stepRun` as the game plays it:
// hidden behind the crates, an empty Cyclone, two canisters lying by it, and the moment they all turn.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { hands, use } from '../players/hands.checks';
import { stepRun, tankNow, type Run, type RunStep } from '../run';
import { ray } from '../world/occlusion';
import { chaseStart } from './invidWaves';
import { PICKUP } from './pickups';
import { atYard, fromMesa, MESA_AT, YARD_PLAN } from './mesa';
import {
	OPENING,
	gazeAt,
	openingBike,
	openingCans,
	openingStart,
	openingView,
	posesAt,
	type Opening
} from './opening';
import { cueOf } from './regisLines';
import { SCOUT } from './scout';
import {
	after,
	begin,
	facing,
	isOpening,
	openingOf,
	play,
	rulesAt,
	until,
	walked
} from './opening.checks';

const rules = rulesAt('opening');
const STILL = hands();
const GAS = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });
const ticks = (ms: number) => Math.ceil(ms / STEP_MS);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const phase = (run: Run) => (isOpening(run) ? openingOf(run).phase : null);

/** The run with the player given control, the landing watched to its end. */
function inYard(): Run {
	const run = begin(rules);
	expect(openingOf(run).phase).toBe('land');
	return until(run, (r) => phase(r) === 'yard', ticks(OPENING.landMs) + 2, rules).at(-1)!.run;
}
/** ...and so many of the canisters picked up by walking to them (#4505). */
function fetched(cans = 2): Run {
	const run = after(walked(inYard(), openingCans().slice(0, cans), rules), 40, STILL, rules);
	expect(run.cells).toMatchObject({ belt: 3 * cans, whole: 3 * cans });
	return run;
}
/** ...and carried to the Cyclone and poured in. */
function filled(): Run {
	const bike = openingBike();
	const there = facing(walked(fetched(), [bike], rules), bike, rules);
	expect(tankNow(there, rules)).toBe('fill');
	// The press going down does not fill it, nor get on it: held on, it pours.
	const pressed = after(there, 1, use, rules);
	expect([pressed.tank!.level, pressed.drive ?? null]).toEqual([0, null]);
	const run = after(pressed, 75, hands({ exitHeld: () => true }), rules);
	expect([run.tank!.level, run.cells!.belt]).toEqual([expect.closeTo(6), 0]);
	return after(run, 30, STILL, rules);
}

describe('the opening on Earth (#2913)', () => {
	it('starts behind the crates, crouched, with the Cyclone empty and two canisters lying near it (#4505)', () => {
		const run = begin(rules);
		expect(openingOf(run)).toMatchObject({ phase: 'land', ms: 0 });
		const { x, z } = openingStart();
		expect(Math.hypot(run.foot!.position.x - x, run.foot!.position.z - z)).toBeLessThan(0.01);
		expect(run.foot!.crouch).toBe(1);
		expect(run.tank!.level).toBe(0);
		expect(run.waves ?? null).toBeNull();
		expect(run.cells).toMatchObject({ belt: 0, whole: 0 });
		const lying = run.hand!.dropped.filter((d) => atYard(d.at.x, d.at.z));
		expect(lying.map((d) => d.item)).toEqual([{ kind: 'cell' }, { kind: 'cell' }]);
		for (const { at } of lying) {
			// Near it, but never into the tank of whoever only gets on it, nor to hand from the crates.
			const off = Math.hypot(at.x - openingBike().x, at.z - openingBike().z);
			expect(off).toBeGreaterThan(PICKUP.ride + 2);
			expect(off).toBeLessThan(10);
		}
		const [a, b] = lying as [(typeof lying)[0], (typeof lying)[0]];
		// One at a time.
		expect(Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)).toBeGreaterThan(PICKUP.foot);
		const bike = run.cars!.find((c) => rules.drive!.cars[c.id]?.cls === 'cyclone')!;
		expect(Math.hypot(bike.x - openingBike().x, bike.z - openingBike().z)).toBeLessThan(0.01);
		expect(run.scouts).toHaveLength(OPENING.patrol);
	});

	it('one lands beyond the fence, sweeps right to left, the Regis orders the search, and then the player has control', () => {
		const run = begin(rules);
		expect(openingOf(run).phase).toBe('land');
		const steps = until(run, (r) => phase(r) === 'yard', ticks(OPENING.landMs) + 2, rules);
		const down = steps.findIndex((s) => s.opening?.landed);
		expect(down).toBeGreaterThan(30);
		const pilot = run.foot!.position;
		const lander = steps.map((s) => s.run.scouts![0]!);
		expect(lander[0]!.position.y).toBeGreaterThan(8);
		const off = (k: number) => {
			const { position: p, heading } = lander[k]!;
			return wrap(Math.atan2(pilot.x - p.x, pilot.z - p.z) - heading);
		};
		// It never rears up at them (#4330), nor stops with its light on them.
		expect(lander.some((s) => s.alert.sees)).toBe(false);
		const lit = steps.map(({ run: r }, k) => (gazeAt(r.opening, 0) ? k : -1)).filter((k) => k >= 0);
		expect(lit[0]!).toBeGreaterThan(down);
		const on = lit.filter((k) => Math.abs(off(k)) < 0.2);
		expect(on.length * STEP_MS).toBeLessThan(500);
		// From its right to its left, past them, all in one sweep.
		expect(off(lit[0]!)).toBeLessThan(-0.4);
		expect(off(lit.at(-1)!)).toBeGreaterThan(0.4);
		for (const k of lit.slice(1))
			expect(lander[k]!.heading).toBeLessThanOrEqual(lander[k - 1]!.heading);
		// Then, its light out, she has them go on looking: once, through it, and to the end of the line.
		const orders = steps.flatMap((s, k) => (s.regis ?? []).map((said) => ({ k, said })));
		expect(orders).toHaveLength(1);
		const [{ k: at, said }] = orders as [(typeof orders)[0]];
		expect(at).toBeGreaterThan(lit.at(-1)!);
		// Scripted cue timing preserved at 4150 ms (#4528).
		expect(Math.abs((at + 1) * STEP_MS - 4150)).toBeLessThanOrEqual(STEP_MS + 1e-6);
		expect(said).toMatchObject({ kind: 'starts', who: lander[0]!.id, moment: 'lost' });
		expect(cueOf(said.moment).lines[said.line]!.clip).toBe('regis_lost_2');
		expect((steps.length - at) * STEP_MS).toBeGreaterThan(cueOf('lost').lines[said.line]!.ms);
		expect(openingOf(steps.at(-1)!.run).lastClip).toBe('regis_lost_2');
		// The pilot never moved, and nobody was found.
		expect(steps.at(-1)!.run.foot!.position).toEqual(pilot);
		expect(steps.every((s) => s.run.scouts!.every((i) => i.alert.state === 'unaware'))).toBe(true);
		const moved = after(
			steps.at(-1)!.run,
			60,
			hands({ foot: () => ({ ...onFoot.STAND_STILL, right: 1 }) }),
			rules
		);
		expect(
			Math.hypot(moved.foot!.position.x - pilot.x, moved.foot!.position.z - pilot.z)
		).toBeGreaterThan(1);
	});

	it('has boards the Invid cannot see through, from the crates to the canisters and the Cyclone (#4330, #4505)', () => {
		const o = rules.scouts!.world.sight.occluders;
		const hide = openingStart();
		const ways = [openingBike(), ...openingCans()];
		for (let ms = 2200; ms < 120_000; ms += 400) {
			const phase = ms < OPENING.landMs ? 'land' : 'yard';
			for (const p of posesAt({ phase, ms, walkMs: ms })) {
				const eye = { x: p.x, y: p.y + SCOUT.eye, z: p.z };
				for (const to of ways)
					for (const k of [0, 0.25, 0.5, 0.75, 1]) {
						const [x, z] = [hide.x + (to.x - hide.x) * k, hide.z + (to.z - hide.z) * k];
						// Crouched, and standing up.
						for (const y of [0.9, 1.8])
							if (!ray(o, eye, { x, y, z }, 'enemySight')) expect.fail(`seen at ${ms}, ${k}, ${y}`);
					}
			}
		}
		// Nor does the light of its eye come through them, while the picture sees over.
		for (let ms = 2600; ms < 4000; ms += 100) {
			const at: Opening = { phase: 'land', ms, walkMs: ms, seed: 0 };
			expect(gazeAt(at, 0)!.to.x).toBeLessThan(YARD_PLAN.x0);
			const [p] = posesAt(at);
			const eye = { x: p!.x, y: SCOUT.eye, z: p!.z };
			expect(ray(o, openingView(at, 0)!.eye, eye, 'enemySight')).toBeNull();
		}
		for (const p of posesAt({ phase: 'turn', ms: OPENING.turnMs - 1, walkMs: 0 })) {
			const { eye } = openingView({ phase: 'turn', ms: 2700, walkMs: 0, seed: 0 }, 0)!;
			expect(ray(o, eye, { x: p.x, y: SCOUT.eye, z: p.z }, 'enemySight')).toBeNull();
		}
	});

	it('leaves a player who does nothing alone, for as long as they like', () => {
		let run = inYard();
		const from = run.foot!.position;
		const was = run.scouts!.map((s) => s.position);
		for (let t = 0; t < 60 * 180; t++) {
			run = stepRun(run, STILL, rules).run;
			for (const s of run.scouts!) {
				const { x, z } = s.position;
				const inside = x > YARD_PLAN.x0 && z > YARD_PLAN.z0 && z < YARD_PLAN.z1;
				if (inside) expect.fail(`in the yard at tick ${t}`);
				if (s.alert.state !== 'unaware') expect.fail(`it noticed at tick ${t}`);
				if (Math.hypot(x - s.before.position.x, z - s.before.position.z) > 0.12)
					expect.fail(`it jumped at tick ${t}`);
			}
		}
		expect(openingOf(run).phase).toBe('yard');
		expect(run.death.mia).toBeFalsy();
		expect(run.foot!.position.x).toBeCloseTo(from.x, 1);
		expect(
			run.scouts!.some((s, k) => Math.hypot(s.position.x - was[k]!.x, s.position.z - was[k]!.z) > 3)
		).toBe(true);
	});

	it('keeps the patrol apart, out past the fence and short of the storm', () => {
		expect(posesAt({ phase: 'yard', ms: 0, walkMs: OPENING.landMs })).toHaveLength(OPENING.patrol);
		for (let ms = OPENING.landMs; ms < 240_000; ms += 250) {
			const at = posesAt({ phase: 'yard', ms, walkMs: ms });
			at.forEach((a, i) => {
				const out = Math.hypot(
					a.x - (YARD_PLAN.x0 + YARD_PLAN.x1) / 2,
					a.z - (MESA_AT.yard.z - 40)
				);
				if (out > 110) expect.fail(`${i} is ${out} m out at ${ms}`);
				for (const b of at.slice(i + 1))
					if (Math.hypot(a.x - b.x, a.z - b.z) < 4) expect.fail(`two met at ${ms}`);
			});
		}
	});

	it('does not start empty: they get on (#4095), try it, and nothing turns', () => {
		const bike = openingBike();
		const there = facing(walked(fetched(1), [bike], rules), bike, rules);
		// A tap: held, the press would pour.
		const step = stepRun(after(there, 1, use, rules), hands({ exitTap: () => true }), rules);
		expect(step.drive?.in?.dry).toBe(true);
		const tried = after(after(step.run, 1, STILL, rules), 60, GAS, rules);
		expect([phase(tried), tried.drive?.id]).toEqual(['yard', step.run.drive!.id]);
		expect(tried.tank!.level).toBe(0);
		// Off again, to pour.
		const off = after(tried, 1, use, rules);
		expect([phase(off), off.drive ?? null]).toEqual(['yard', null]);
	});

	it('starts on one canister, got on with a tap, the other left lying (#4330, #4505)', () => {
		const bike = openingBike();
		const there = after(facing(walked(fetched(1), [bike], rules), bike, rules), 1, use, rules);
		const steps = play(there, 30, hands({ exitHeld: () => true }), rules);
		// The gauge rises as it is held.
		const levels = steps.map((s) => s.run.tank!.level);
		for (let k = 1; k < 25; k++) expect(levels[k]!).toBeGreaterThan(levels[k - 1]!);
		const one = after(steps.at(-1)!.run, 10, STILL, rules);
		expect(one.tank!.level).toBeGreaterThan(2.9);
		expect(one.hand!.dropped.filter((d) => atYard(d.at.x, d.at.z))).toHaveLength(1);
		const on = after(after(one, 1, use, rules), 1, hands({ exitTap: () => true }), rules);
		expect([phase(on), on.drive?.cls]).toEqual(['start', 'cyclone']);
		// Nothing of the yard's goes on to the town.
		const town = until(on, (r) => !isOpening(r), 60 * 40, rules).at(-1)!.run;
		expect(town.hand!.dropped.some((d) => atYard(d.at.x, d.at.z))).toBe(false);
	});

	it('has the Regis cry "Protoculture" once, as they all turn to the engine, and at nothing before it (#4505)', () => {
		const bike = openingBike();
		const quiet: RunStep[] = [];
		/** `input` for so long, and what it came to, with all that was said on the way. */
		const go = (run: Run, ticks: number, input = STILL) => {
			const steps = play(run, ticks, input, rules);
			quiet.push(...steps);
			return steps.at(-1)!.run;
		};
		const to = (run: Run, spot: { x: number; z: number }) => {
			for (let t = 0; t < 1200; t++) {
				const { x, z } = run.foot!.position;
				if (Math.hypot(spot.x - x, spot.z - z) < 1.2) break;
				const turn = wrap(Math.atan2(spot.x - x, spot.z - z) - run.foot!.yaw);
				run = go(run, 1, hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, turn }) }));
			}
			return run;
		};
		const tap = (run: Run) => go(go(run, 1, use), 1, hands({ exitTap: () => true }));
		// Picked up...
		let run = go(to(inYard(), openingCans()[0]!), 40);
		expect(run.cells!.belt).toBe(3);
		run = to(run, bike);
		// ...got on it dry, the throttle tried, and off again...
		run = go(go(tap(run), 1), 60, GAS);
		expect([run.drive?.dry, phase(run)]).toEqual(['boarded', 'yard']);
		run = go(go(run, 1, use), 2);
		expect(run.drive ?? null).toBeNull();
		// ...and filled, and left standing.
		run = go(go(go(run, 1, use), 45, hands({ exitHeld: () => true })), 300);
		expect([run.tank!.level, phase(run)]).toEqual([expect.closeTo(3), 'yard']);
		expect(quiet.flatMap((s) => s.regis ?? [])).toEqual([]);
		// Started: not as the engine catches, but as they turn.
		const steps = until(run, (r) => !isOpening(r), 60 * 40, rules, use);
		const said = steps.flatMap((s, k) => (s.regis ?? []).map((r) => ({ k, r })));
		expect(said).toHaveLength(1);
		const [{ k, r }] = said as [(typeof said)[0]];
		if (r.kind !== 'starts') expect.fail(r.kind);
		expect(r.moment).toBe('decoy');
		expect(cueOf(r.moment).lines[r.line]!.clip).toBe('regis_decoy_1');
		const scouts = (i: number) => steps[i]!.run.scouts!;
		expect(phase(steps[k]!.run)).toBe('turn');
		expect(scouts(k).every((s) => s.alert.sees)).toBe(true);
		expect(scouts(k - 1).some((s) => s.alert.sees)).toBe(false);
		// Through one of them, there to the end of the line.
		const over = steps[k + Math.ceil(r.lastsMs / STEP_MS)]!;
		expect(isOpening(over.run) && over.run.scouts!.some((s) => s.id === r.who)).toBe(true);
	});

	it('filled and started by the player, it hums, they all turn at the same moment, and the chase is on', () => {
		const run = filled();
		expect(phase(run)).toBe('yard');
		const on = stepRun(run, use, rules);
		expect(on.run.drive?.cls).toBe('cyclone');
		expect(phase(on.run)).toBe('start');
		const steps = [on, ...until(on.run, (r) => !isOpening(r), 60 * 40, rules)];
		// Held on the engine: it does not roll, nor burn what was put in.
		const held = steps.filter((s) => ['start', 'turn'].includes(phase(s.run)!));
		for (const s of held) {
			expect(s.run.drive!.x).toBeCloseTo(on.run.drive!.x);
			expect(s.run.tank!.level).toBeCloseTo(on.run.tank!.level);
		}
		const { x, z } = on.run.drive!;
		const turn = steps.filter((s) => phase(s.run) === 'turn').map((s) => s.run.scouts!);
		const off = (s: (typeof turn)[0][0]) =>
			Math.abs(wrap(Math.atan2(x - s.position.x, z - s.position.z) - s.heading));
		for (const s of turn[0]!) expect(off(s)).toBeGreaterThan(0.6);
		// The same step for every one of them, starting and there.
		const began = turn[0]!.map((_, k) =>
			turn.findIndex((now, t) => t > 0 && now[k]!.heading !== turn[0]![k]!.heading)
		);
		expect(new Set(began).size).toBe(1);
		expect(began[0]! * STEP_MS).toBeGreaterThan(300);
		const there = turn[0]!.map((_, k) => turn.findIndex((now) => off(now[k]!) < 0.02));
		expect(Math.max(...there) - Math.min(...there)).toBeLessThanOrEqual(2);
		expect((turn.length - Math.max(...there)) * STEP_MS).toBeGreaterThan(1200);
		// ...and nobody is caught in the yard: it goes on outside the ruins, one of them behind.
		const last = steps.at(-1)!.run;
		expect(phase(last)).toBeNull();
		expect(last.death.mia).toBeFalsy();
		expect(last.drive?.cls).toBe('cyclone');
		// Out of the mesa, on the way to where a cut to the chase begins (#4337).
		expect(last.drive!.x).toBeGreaterThan(MESA_AT.town.x + 100);
		expect(last.drive!.x).toBeLessThan(chaseStart().x);
		expect(Math.abs(last.drive!.z)).toBeLessThan(12);
		expect(last.scouts).toHaveLength(1);
		expect(last.scouts![0]!.alert.state).toBe('spotted');
		expect(last.waves).toMatchObject({ index: 0, phase: 'fighting' });
		expect(last.mesa?.shutAt).not.toBeNull();
	});

	it('is as the chase starts once it is over, however long the player took', () => {
		const chase = begin(rulesAt('chase'));
		const run = begin(rules, { opened: true });
		expect(isOpening(run)).toBe(false);
		expect(run.drive).toMatchObject({ x: chase.drive!.x, z: chase.drive!.z, vx: chase.drive!.vx });
		expect(run.tank).toEqual(chase.tank);
		expect(run.cells!.belt).toBe(chase.cells!.belt);
		expect(run.scouts!.map((s) => s.position)).toEqual(chase.scouts!.map((s) => s.position));
		// The time in the yard is not the score's, nor the ride's.
		const started = after(filled(), 1, use, rules);
		const on = until(started, (r) => !isOpening(r), 60 * 40, rules).at(-1)!.run;
		expect(on.clock).toBeGreaterThan(10_000);
		expect(on.clock + (on.waves!.beforeMs ?? 0)).toBeLessThan(200);
	});

	it('lets any press skip the landing, but not one from before it, and never the moment they turn', () => {
		const run = begin(rules);
		expect(openingOf(run).phase).toBe('land');
		const early = stepRun(run, hands({ skip: () => true }), rules).run;
		expect(phase(early)).toBe('land');
		const waited = after(run, ticks(OPENING.deafMs) + 2, STILL, rules);
		for (const press of ['skip', 'exit', 'fire', 'shoot', 'transform'] as const) {
			const cut = stepRun(waited, hands({ [press]: () => true }), rules).run;
			expect(phase(cut), press).toBe('yard');
			// The patrol is where it is with the landing watched to its end.
			expect(cut.scouts![0]!.position.x).toBeCloseTo(inYardAt().x, 0);
		}
		const mash = hands({ skip: () => true, exit: () => true, shoot: () => true });
		const started = after(filled(), 1, use, rules);
		expect(phase(started)).toBe('start');
		const on = play(started, ticks(OPENING.startMs + OPENING.turnMs) - 4, mash, rules);
		expect(on.every((s) => phase(s.run) !== null)).toBe(true);
	});

	it('never leaves the player stuck: the canisters cannot be thrown away, nor the yard walked out of, nor a shot fired', () => {
		const run = fetched();
		// Held, the Use throws a cell in town (#2900); here it stays in hand.
		const held = after(
			stepRun(run, hands({ exit: () => true, exitHeld: () => true }), rules).run,
			90,
			hands({ exitHeld: () => true }),
			rules
		);
		expect(held.cells!.belt).toBe(6);
		const put = stepRun(held, hands({ drop: () => true }), rules).run;
		const lying = after(put, 60 * 100, STILL, rules);
		expect(lying.cells!.belt).toBe(6);
		const shot = play(lying, 30, hands({ shoot: () => true }), rules);
		expect(shot.some((s) => s.blaster)).toBe(false);
		// Into the tunnel, and on: it is a dead end till the Cyclone rides it.
		const bend = [
			fromMesa('yard', -108, -38),
			fromMesa('yard', -60, -40),
			fromMesa('yard', -37, -1)
		];
		const deep = after(
			walked(lying, bend, rules),
			240,
			hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) }),
			rules
		);
		expect(atYard(deep.foot!.position.x, deep.foot!.position.z)).toBe(true);
		expect(phase(deep)).toBe('yard');
	});

	it('is seen by a camera of its own while it holds the player, with them or the Invid in the picture', () => {
		const at = (o: Partial<Opening>, alpha = 0): NonNullable<ReturnType<typeof openingView>> => {
			const v = openingView({ phase: 'land', ms: 0, walkMs: 0, seed: 0, ...o }, alpha);
			expect(v, JSON.stringify(o)).not.toBeNull();
			return v!;
		};
		const inShot = (v: ReturnType<typeof at>, p: { x: number; z: number }) => {
			const a = Math.atan2(v.target.x - v.eye.x, v.target.z - v.eye.z);
			return Math.abs(wrap(Math.atan2(p.x - v.eye.x, p.z - v.eye.z) - a));
		};
		const landed = OPENING.landMs - 2000;
		const land = at({ ms: landed, walkMs: landed });
		expect(inShot(land, openingStart())).toBeLessThan(0.6);
		expect(inShot(land, posesAt({ phase: 'land', ms: landed, walkMs: landed })[0]!)).toBeLessThan(
			0.4
		);
		const engine = at({ phase: 'start' });
		const bike = openingBike();
		expect(Math.hypot(engine.eye.x - bike.x, engine.eye.z - bike.z)).toBeLessThan(3);
		expect(engine.near).toBeLessThan(0.5);
		const turn = at({ phase: 'turn' });
		for (const p of posesAt({ phase: 'turn', ms: OPENING.turnMs - 1, walkMs: 0 }))
			expect(inShot(turn, p)).toBeLessThan(0.6);
		expect(openingView({ phase: 'yard', ms: 0, walkMs: 9000, seed: 0 }, 0)).toBeNull();
		expect(openingView(undefined, 0)).toBeNull();
	});

	it('is the opening start alone: a run from the yard, or with no Invid, has none', () => {
		expect(isOpening(begin(rules))).toBe(true);
		expect(isOpening(begin(rulesAt('yard')))).toBe(false);
		expect(isOpening(begin(rulesAt('opening', '&scout=off')))).toBe(false);
	});

	it('carries the last line the Regis said into town, so it is not repeated next (#4528)', () => {
		const code = rules.opening!.code;
		// Skipped before her search order: she has said nothing yet.
		expect(begin(rules, { opened: true }).regis?.lastClip).toBeUndefined();
		// Skipped from the yard, once she has given it (#4330).
		const ready = filled();
		expect(code.skipped(ready, rules).regis?.lastClip).toBe('regis_lost_2');
		// Ridden into town: her cry as they turned (#4505) is the last of hers.
		const started = after(ready, 1, use, rules);
		const town = until(started, (r) => !isOpening(r), 60 * 40, rules).at(-1)!.run;
		expect(town.regis?.lastClip).toBe('regis_decoy_1');
	});
});

/** Where the one that lands is as control is given. */
const inYardAt = () => posesAt({ phase: 'yard', ms: 0, walkMs: OPENING.landMs })[0]!;
