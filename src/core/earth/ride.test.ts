// The ride out of the yard (#2914), played through `stepRun` as the game plays it: through
// the mesa with one of them behind, the rocks down on it, and the controls back outside the ruins.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { applyAct } from '../net/acts';
import * as onFoot from '../onfoot';
import { hands } from '../players/hands.checks';
import type { Run, RunStep } from '../run';
import { discAt, DISCS, swell } from './invidDiscs';
import { boulders, boulderUp, FALL_MS, fromMesa, inMesa, MESA_AT, TUNNEL, tunnelAt } from './mesa';
import { begin, isOpening, openingOf, play, rulesAt, turned, until } from './opening.checks';
import { openGroundOf } from './openGround';
import { rideAt, rideMade, rideOver, rideSide, rideView, SETTLED_MS, type RideTick } from './ride';
import { landTop } from './land';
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
const fell = steps.findIndex((s) => s.rocks);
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
			expect(apart(i.position, i.before.position)).toBeLessThan(0.45);
		});
		// Once, in the dark, where neither end is seen.
		expect(jumps).toHaveLength(1);
		const at = steps[jumps[0]!]!.run.drive!;
		expect(tunnelAt(at.x, at.z)).toBe('town');
	});

	it('works out one tick a step, so no frame of it waits on the rest', () => {
		expect(made.length).toBeGreaterThan(900);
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
			// The show's own 64 km/h at most on its feet (Canon.md), but for its bound over the fence (#4337): the ride is staged, and faster than they are in town (#3417).
			if (invid[0]!.x > TUNNEL.line[0].x - 30)
				expect(invid[0]!.speed * 3.6).toBeLessThanOrEqual(64 + 1e-9);
		}
		const down = ticks.filter((t) => t.invid[0]!.claw?.phase === 'swipe');
		const nearest = Math.min(...down.map((t) => apart(t.bike, t.invid[0]!)));
		expect(nearest).toBeLessThan(SCOUT.claw.reach + 2.4);
		// Every swing is in the tunnel, and none after the rocks.
		for (const t of down) {
			const p = fromMesa(rideSide(t), t.invid[0]!.x, t.invid[0]!.z);
			expect(tunnelAt(p.x, p.z)).not.toBeNull();
			expect(t.rocks).toBeNull();
		}
		expect(runs.every((r) => !r.death.mia)).toBe(true);
	});

	it('shows the Invid bring the rocks down on the way in, behind it, and the gap that gives', () => {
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
		// A breath, and no more (#4337).
		expect(gap(FALL_MS)).toBeGreaterThan(10);
		expect(gap(FALL_MS)).toBeLessThan(16);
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

	it('keeps it close behind them, sooner and longer than a run from a stand would (#4337)', () => {
		const at = (x: number) => rideTicks().find((t) => t.bike.x >= x)!;
		// From the tunnel's mouth to the town's, and not far off as the controls come back.
		for (const t of rideTicks())
			if (t.bike.x > TUNNEL.line[0].x && t.bike.x < 0)
				expect(apart(t.bike, t.invid[0]!)).toBeLessThan(9);
		expect(apart(at(0).bike, at(0).invid[0]!)).toBeLessThan(5.5);
		const last = rideTicks().at(-1)!;
		expect(apart(last.bike, last.invid[0]!)).toBeLessThan(32);
	});

	it('fires discs that go by the rider narrowly and never touch them, seen growing first (#4337)', () => {
		/** The nearest each came to where a disc strikes a rider (./trooperStep `flying`), and to the eye. */
		const near = new Map<string, { body: number; eye: number }>();
		runs.forEach((r, k) => {
			if (!r.opening || !r.discs) return;
			const d = r.drive!;
			const { eye } = rideView(k * STEP_MS, 1, r.opening.floor!);
			for (const disc of r.discs) {
				const at = discAt(disc);
				const out = (v: number, half: number) => Math.max(0, Math.abs(v) - half);
				const half = 0.55 + DISCS.radius * 0.8;
				const body = Math.hypot(
					out(at.x - d.x, half),
					out(at.y - (d.y + 1), 1.1),
					out(at.z - d.z, half)
				);
				const was = near.get(disc.id) ?? { body: Infinity, eye: Infinity };
				near.set(disc.id, {
					body: Math.min(was.body, body),
					eye: Math.min(was.eye, Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z))
				});
			}
		});
		// A burst of four pairs; two pairs more, and the last disc alone.
		expect(near.size).toBe(13);
		for (const [id, { body, eye }] of near) {
			expect(body, `${id} at the rider`).toBeGreaterThan(0.1);
			if (id !== 'ride:last') expect(body, `${id} at the rider`).toBeLessThan(1);
			expect(eye, `${id} at the eye`).toBeGreaterThan(DISCS.radius * 2);
		}
		expect(runs.every((r) => !r.pilotHurt?.damage)).toBe(true);
		// The balls at its notches are seen before each burst, and its weapon heard charging, then firing.
		const lit = runs.filter((r) => r.scouts?.[0]?.discs && swell(r.scouts[0].discs.gun) > 0);
		expect(lit.length * STEP_MS).toBeGreaterThan(2 * DISCS.warnMs);
		const told = steps.flatMap((s) => s.invidWeapons ?? []);
		expect(told.filter((e) => e.kind === 'charge')).toHaveLength(2);
		expect(told.filter((e) => e.kind === 'fire')).toHaveLength(7);
		expect(told.some((e) => e.kind === 'cancel')).toBe(false);
	});

	it('strikes the top of the mouth with the last of them, and that is what brings the rocks down (#4337)', () => {
		const struck = steps.flatMap((s, k) => (s.opening?.mouth ? [{ k, at: s.opening.mouth }] : []));
		// The very step they come loose on, and no disc is let go after it.
		expect(struck.map((s) => s.k)).toEqual([fell]);
		const after = steps.slice(fell).flatMap((s) => s.invidWeapons ?? []);
		expect(after).toEqual([]);
		const { at } = struck[0]!;
		const p = inMesa('town', at.x, at.z);
		expect(Math.abs(p.x)).toBeLessThan(0.8);
		expect(Math.abs(p.z)).toBeLessThan(1);
		expect(at.y).toBeGreaterThan(TUNNEL.tall - 0.3);
		// In the picture, with the rider out in the day: the eye looks on it from before them.
		const ms = (fell + 1) * STEP_MS;
		const { eye, target } = rideView(ms, 1, 0);
		const level = Math.atan2(target.y - eye.y, Math.hypot(target.x - eye.x, target.z - eye.z));
		const up = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
		expect(Math.abs(up - level)).toBeLessThan(0.36);
		expect(rideAt(ms).bike.x).toBeGreaterThan(1);
	});

	it('lands the rest on what is really there: the rock, the floor or the sand (#4337)', () => {
		const { layout } = rules.scouts!.world;
		const landed = steps.flatMap((s) => (s.scouts?.discs ?? []).map((d) => d.at));
		expect(landed.length).toBeGreaterThan(8);
		for (const at of landed) {
			if (tunnelAt(at.x, at.z)) continue;
			expect(Math.abs(at.y - landTop(layout, at.x, at.z))).toBeLessThan(0.3);
		}
	});

	it('is heard coming: each of its feet as it comes down, told apart from the rest’s (#4337)', () => {
		let trod = 0;
		runs.slice(1).forEach((r, k) => {
			const [was, now] = [runs[k]!.scouts![0]!, r.scouts![0]!];
			const down = Math.floor(now.walked / SCOUT.stride) > Math.floor(was.walked / SCOUT.stride);
			const { footfall } = steps[k]!.opening ?? {};
			// (The last step is the town's.)
			if (k === steps.length - 1) return;
			expect(!!footfall, `step ${k}`).toBe(down && now.position.y < 1.5);
			if (!footfall) return;
			trod++;
			expect(footfall).toEqual(now.position);
			expect(steps[k]!.scouts?.steps ?? []).not.toContainEqual(footfall);
		});
		expect(trod).toBeGreaterThan(80);
	});

	it('gives the controls back a second after the eye has settled behind them (#4337)', () => {
		const settled = runs.findIndex((r, k) => !!r.opening && rideView(k * STEP_MS, 1, 0).own === 1);
		expect(settled).toBeGreaterThan(0);
		// Measured from there, not from when it began to come round.
		const held = runs.slice(settled).filter((r) => r.opening).length;
		expect(Math.abs(held * STEP_MS - 1000)).toBeLessThanOrEqual(2 * STEP_MS);
		expect(rideAt(settled * STEP_MS).rocks! - SETTLED_MS).toBeLessThan(STEP_MS + 1e-6);
		// Held till the very step before, the wheel does nothing; from the next it answers.
		const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, right: 1 });
		const turn = hands({ foot });
		const late = steps.length - 3;
		const [a, b, c, d] = play(runs[late]!, 4, turn, rules).map((s) => s.run);
		expect(isOpening(a!) && isOpening(b!)).toBe(true);
		expect(b!.drive!.heading).toBeCloseTo(runs[late + 2]!.drive!.heading, 9);
		expect(isOpening(c!)).toBe(false);
		expect(d!.drive!.steer).not.toBe(c!.drive!.steer);
	});

	it('leaves nothing of the staged shots behind: whatever the player does then, none of them strikes (#4337)', () => {
		const last = steps.at(-1)!.run;
		expect(last.discs).toBeUndefined();
		expect(last.scouts![0]!.discs).toBeUndefined();
		for (const right of [-1, 0, 1]) {
			const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, right });
			const on = play(last, 60 * 4, hands({ foot }), rules);
			expect(on.every((s) => !s.run.discs?.length && !s.run.pilotHurt?.damage)).toBe(true);
			expect(on.at(-1)!.run.death.mia).toBeFalsy();
		}
		// ...nor does a skip from the middle of a burst.
		const mid = runs.findIndex((r) => (r.discs?.length ?? 0) > 2);
		const town = applyAct(runs[mid]!, rules, { kind: 'skipOpening' });
		expect(town.discs).toBeUndefined();
		expect(town.scouts!.some((s) => s.discs)).toBe(false);
	});

	it('ends as the first wave begins: riding, the ruins ahead, one of them behind and after them', () => {
		const chase = begin(rulesAt('chase'));
		const last = steps.at(-1)!.run;
		expect(rideMs()).toBeLessThan(20_000);
		// On the way to where a cut to the chase begins, at a ride's pace, and short of it.
		expect(Math.abs(last.drive!.z - chase.drive!.z)).toBeLessThan(6);
		expect(last.drive!.x).toBeLessThan(chase.drive!.x);
		expect(Math.hypot(last.drive!.vx, last.drive!.vz)).toBeGreaterThan(18);
		expect(last.waves).toMatchObject({ index: 0, phase: 'fighting' });
		expect(last.tank).toEqual(chase.tank);
		const [i] = last.scouts!;
		expect(i!.alert).toMatchObject({ state: 'spotted', sees: true });
		expect(apart(i!.alert.at!, last.drive!)).toBeLessThan(1);
		expect(apart(i!.position, last.drive!)).toBeGreaterThan(20);
		// ...and the controls are theirs from the next step: the wheel answers, the Invid runs.
		const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, right: 1 });
		const on = play(last, 60, hands({ foot }), rules).at(-1)!.run;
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
		for (const k of [0, 200, 600, 900]) {
			const town: Run = applyAct(runs[k]!, rules, { kind: 'skipOpening' });
			expect(isOpening(town)).toBe(false);
			expect(apart(town.drive!, begin(rulesAt('chase')).drive!)).toBeLessThan(0.6);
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
	});
});
