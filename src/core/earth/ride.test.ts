// The ride out of the yard (#2914), played through `stepRun` as the game plays it: through
// the mesa with one of them behind, the rocks down on it, and the controls back outside the ruins.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { applyAct } from '../net/acts';
import * as onFoot from '../onfoot';
import { hands } from '../players/hands.checks';
import type { Run, RunStep } from '../run';
import { INVID_WAVES } from './invidWaves';
import { boulders, boulderUp, FALL_MS, fromMesa, inMesa, MESA_AT, TUNNEL, tunnelAt } from './mesa';
import { begin, isOpening, openingOf, play, rulesAt, turned, until } from './opening.checks';
import { openGroundOf } from './openGround';
import { RIDE, rideAt, rideMade, rideOver, rideSide, rideView, type RideTick } from './ride';
import { SCOUT } from './scout';

const rules = rulesAt('opening');
const riding = turned(rules);
/** How many of its ticks were worked out after each step. */
const made: number[] = [];
const steps: RunStep[] = until(
	riding,
	(r) => {
		made.push(rideMade());
		return !isOpening(r);
	},
	60 * 40,
	rules
);
/** Every tick of it, as those steps played them. */
const rideTicks = (): readonly RideTick[] => ALL;
const ALL = [0, ...steps.map((_, k) => k + 1)].map((k) => rideAt(k * STEP_MS));
const rideMs = () => steps.length * STEP_MS;
const runs = [riding, ...steps.map((s) => s.run)];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

describe('the ride out of the yard (#2914)', () => {
	it('goes on from the turn to the first wave with no jump: each step on from the last, but for the bend', () => {
		expect(openingOf(riding).phase).toBe('ride');
		const jumps: number[] = [];
		steps.forEach(({ run, storm }, k) => {
			const was = runs[k]!;
			const by = storm
				? { x: MESA_AT.town.x - MESA_AT.yard.x, z: MESA_AT.town.z - MESA_AT.yard.z }
				: { x: 0, z: 0 };
			if (storm) jumps.push(k);
			const d = run.drive!;
			const from = { x: was.drive!.x + by.x, z: was.drive!.z + by.z };
			const far = apart(d, from);
			const speed = Math.hypot(d.vx, d.vz);
			if (Math.abs(far - speed * (STEP_MS / 1000)) > 0.02) expect.fail(`it jumped at tick ${k}`);
			if (Math.abs(wrap(d.heading - was.drive!.heading)) > 0.03) expect.fail(`it spun at ${k}`);
			if (Math.abs(d.y - was.drive!.y) > 0.13) expect.fail(`it hopped at ${k}`);
			// Drawn from where it was a step ago, rider and Invid with it, to the last step.
			expect(apart(run.footBefore!.position, from)).toBeLessThan(1e-6);
			expect(apart(run.foot!.position, d)).toBeLessThan(1e-6);
			const i = run.scouts![0]!;
			const back = was.scouts![0]!.position;
			expect(apart(i.before.position, { x: back.x + by.x, z: back.z + by.z })).toBeLessThan(1e-6);
			expect(apart(i.position, i.before.position)).toBeLessThan(0.31);
		});
		// Once, in the dark, where neither end is seen.
		expect(jumps).toHaveLength(1);
		const at = steps[jumps[0]!]!.run.drive!;
		expect(tunnelAt(at.x, at.z)).toBe('town');
	});

	it('works out one tick a step, so no frame of it waits on the rest', () => {
		expect(made.length).toBeGreaterThan(1500);
		made.forEach((n, k) => {
			if (n > k + 2) expect.fail(`${n} worked out by step ${k}`);
		});
		expect(rideOver(rideMs())).toBe(true);
		expect(rideOver(rideMs() - STEP_MS)).toBe(false);
	});

	it('is deadly to look at and impossible to lose: a claw comes down just short, and nothing touches them', () => {
		const ticks = rideTicks();
		for (const { bike, invid } of ticks) {
			expect(apart(bike, invid[0]!)).toBeGreaterThan(4.4);
			// The show's own 64 km/h at most (Canon.md): the ride is staged, and faster than they are in town (#3417).
			expect(invid[0]!.speed * 3.6).toBeLessThanOrEqual(64 + 1e-9);
		}
		const down = ticks.filter((t) => t.invid[0]!.claw?.phase === 'swipe');
		const nearest = Math.min(...down.map((t) => apart(t.bike, t.invid[0]!)));
		expect(nearest).toBeLessThan(SCOUT.claw.reach + 2.2);
		// Every swing is in the tunnel, and none after the rocks.
		for (const t of down) {
			const p = fromMesa(rideSide(t), t.invid[0]!.x, t.invid[0]!.z);
			expect(tunnelAt(p.x, p.z)).not.toBeNull();
			expect(t.rocks).toBeNull();
		}
		expect(runs.every((r) => !r.death.mia)).toBe(true);
	});

	it('shows the Invid bring the rocks down on the way in, behind it, and the gap that gives', () => {
		const fell = steps.findIndex((s) => s.rocks);
		expect(steps.filter((s) => s.rocks)).toHaveLength(1);
		expect(steps[fell]!.run.mesa?.shutAt).not.toBeNull();
		for (const r of runs.slice(0, fell + 1)) expect(r.mesa?.shutAt).toBeNull();
		// It is out from under each of them before it lands.
		for (const b of boulders()) {
			let ms = 0;
			while (boulderUp(b, ms) > SCOUT.size.y) ms += STEP_MS;
			const t = rideTicks().find((q) => q.rocks !== null && q.rocks >= ms)!;
			const reach = MESA_AT.town.x;
			const edge = b.box.center.x - reach + b.box.half.x;
			expect(t.invid[0]!.x - SCOUT.size.z / 2).toBeGreaterThan(edge - 0.4);
			expect(t.bike.x).toBeGreaterThan(edge + 1);
		}
		const gap = (ms: number) => {
			const t = rideTicks().find((q) => q.rocks !== null && q.rocks >= ms)!;
			return apart(t.bike, t.invid[0]!);
		};
		expect(gap(0)).toBeLessThan(6);
		expect(gap(FALL_MS)).toBeGreaterThan(15);
		// One follows: the rest never leave the yard's side.
		expect(steps[fell - 1]!.run.scouts).toHaveLength(riding.scouts!.length);
		expect(steps.at(-1)!.run.scouts).toHaveLength(1);
		for (const { invid } of rideTicks())
			for (const i of invid.slice(1)) expect(i.x).toBeLessThan(TUNNEL.line[1].x - 10);
	});

	it('keeps the Invid out of each other, and over the fence', () => {
		for (const { invid } of rideTicks())
			invid.forEach((a, i) => {
				for (const b of invid.slice(i + 1)) expect(apart(a, b)).toBeGreaterThan(3.4);
				const wire = Math.abs(a.x - (TUNNEL.line[0].x - 52));
				if (wire < 1.6) expect(a.up).toBeGreaterThan(2.7);
			});
	});

	it('ends as the first wave begins: riding, outside the ruins, one of them behind and after them', () => {
		const chase = begin(rulesAt('chase'));
		const last = steps.at(-1)!.run;
		expect(rideMs()).toBeLessThan(30_000);
		expect(apart(last.drive!, chase.drive!)).toBeLessThan(0.6);
		expect(last.drive!.vx).toBeCloseTo(chase.drive!.vx, 0);
		expect(last.waves).toMatchObject({ index: 0, phase: 'fighting' });
		expect(last.tank).toEqual(chase.tank);
		const [i] = last.scouts!;
		expect(i!.alert).toMatchObject({ state: 'spotted', sees: true });
		expect(Math.abs(apart(i!.position, last.drive!) - 60)).toBeLessThan(8);
		// ...and the controls are theirs from the next step: the wheel answers, the Invid runs.
		const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, right: 1 });
		const on = play(last, 30, hands({ foot }), rules).at(-1)!.run;
		expect(Math.abs(wrap(on.drive!.heading - last.drive!.heading))).toBeGreaterThan(0.1);
		expect(on.scouts![0]!.position.x).toBeGreaterThan(i!.position.x + 4);
	});

	it('is real from there on: one who stops is caught', () => {
		const stop = () => ({ ...onFoot.STAND_STILL, forward: -1 });
		const last = steps.at(-1)!.run;
		until(last, (r) => !!r.death.mia, 60 * 20, rules, hands({ foot: stop }));
	});

	it('drops every press on the way, and the menu skips to the end of it from anywhere', () => {
		const mash = hands({
			skip: () => true,
			exit: () => true,
			shoot: () => true,
			fire: () => true,
			transform: () => true,
			foot: () => ({ ...onFoot.STAND_STILL, forward: -1, right: 1, turn: 0.05 })
		});
		const at = 60 * 5;
		const mashed = play(riding, at, mash, rules);
		expect(mashed.at(-1)!.run.drive).toEqual(runs[at]!.drive);
		expect(mashed.some((s) => s.blaster)).toBe(false);
		for (const k of [0, 200, 900]) {
			const town: Run = applyAct(runs[k]!, rules, { kind: 'skipOpening' });
			expect(isOpening(town)).toBe(false);
			expect(apart(town.drive!, steps.at(-1)!.run.drive!)).toBeLessThan(0.6);
			expect(town.scouts).toHaveLength(1);
			expect(town.mesa?.shutAt).not.toBeNull();
		}
	});

	it('has nothing in its way, in any town', () => {
		for (const seed of [1, 5, 12, 33]) {
			const { layout, world } = rulesAt('opening', '', seed).scouts!.world;
			const ground = openGroundOf(layout, world);
			for (const t of rideTicks().filter((_, k) => k % 6 === 0)) {
				const { x, z } = t.bike;
				if (x < TUNNEL.line[0].x || x < 8) continue;
				const p = fromMesa('town', x, z);
				expect(apart(ground.free(p), p), `seed ${seed}, ${x.toFixed(0)} m out`).toBeLessThan(1e-6);
			}
		}
	});

	it('is seen by an eye that never goes into the rock, moves smoothly, and ends as the player’s own', () => {
		let was: ReturnType<typeof rideView> | null = null;
		for (let ms = STEP_MS; ms <= rideMs() + 1; ms += STEP_MS) {
			const v = rideView(ms, 1, 0);
			const side = rideSide(rideAt(ms));
			const p = inMesa(side, v.eye.x, v.eye.z);
			if (p.x < 0 && p.x > TUNNEL.line[0].x) expect(tunnelAt(v.eye.x, v.eye.z)).toBe(side);
			// From one step's end to the next one's start, it is where it was.
			if (was) {
				const start = rideView(ms, 0, 0);
				const q = inMesa(rideSide(rideAt(ms - STEP_MS)), was.eye.x, was.eye.z);
				expect(apart(inMesa(side, start.eye.x, start.eye.z), q)).toBeLessThan(1e-6);
				expect(apart(start.eye, v.eye)).toBeLessThan(0.6);
			}
			was = v;
		}
		expect(was!.own).toBe(1);
		expect(rideView(STEP_MS, 1, 0).own).toBe(0);
		expect(RIDE.end).toBe(INVID_WAVES.chase.speed);
	});
});
