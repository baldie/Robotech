// The Regis's first line, shown (#4164): once a run, whom it shows, and the player's own eye back.
import { describe, expect, it } from 'vitest';
import type { ChaseView } from '../camera/chase';
import type { Vec3 } from '../math';
import { applyHit, pilotInvincible, stepRun, type Run } from '../run';
import { clear, inside } from '../world/occlusion';
import { REGIS, type RegisLine } from './regis';
import { handRules, play, regisRules, stageOf, start, STILL, talks, world } from './regis.checks';
import {
	hearers,
	offCentre,
	REGIS_SHOT,
	shotEnds,
	shotOf,
	shotOn,
	shotView,
	type RegisShot
} from './regisShot';
import { scoutAt, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { soldierAt } from './soldier';

const ON = regisRules();
const soldiers = { kind: 'swarm', scene: 'soldier', count: 5 };
const begin = (rules = ON) => talks(start(rules, [soldiers]));
const OWN: ChaseView = {
	eye: { x: 3, y: 1.7, z: 1 },
	target: { x: -9, y: 1.5, z: 1 },
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
	zoom: 1.2
};
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** `run` till she begins to speak. */
function speaking(rules = ON, run = begin(rules)): Run {
	for (let t = 0; t < 900 && !run.regis?.speaks; t++) run = stepRun(run, STILL, rules).run;
	expect(run.regis!.speaks).toBeTruthy();
	return run;
}
const viewOf = (run: Run, alpha = 0) =>
	shotView(run.regis?.shot, run.scouts ?? [], run.clock, alpha, OWN);

describe('the Regis’s first line, shown (#4164)', () => {
	it('is shown as it begins, and no later line is, the whole run', () => {
		const shots = new Set<number>();
		let [seen, lines] = [0, 0];
		play(ON, begin(), 60 * 150, ({ run, regis }) => {
			lines += (regis ?? []).filter((s) => s.kind === 'starts').length;
			if (run.regis!.shot) shots.add(run.regis!.shot.at);
			if (viewOf(run)) seen++;
			// She goes on to the next as soon as she may.
			return { ...run, regis: { ...run.regis!, quietMs: 0, restMs: 0 } };
		});
		expect(lines).toBeGreaterThan(3);
		expect(shots.size).toBe(1);
		// Some four or five seconds of it, and then the player's own eye for good.
		expect(seen / 60).toBeGreaterThan(2);
		expect(seen / 60).toBeLessThan(7);
	});

	it('begins in the step the line does, on the one she is in', () => {
		const run = speaking();
		const { shot, speaks } = run.regis!;
		expect(shot).toMatchObject({ at: run.clock, who: speaks!.who });
		const s = run.scouts!.find((o) => o.id === speaks!.who)!;
		const { eye, target } = viewOf(run)!;
		expect(apart(target, s.position)).toBeLessThan(0.1);
		expect(gap(eye, target)).toBeLessThan(12);
		expect(clear(world.sight.occluders, eye, target, 'enemySight')).toBe(true);
	});

	it('is a word on the wire like the rest of her', () => {
		const { shot } = speaking().regis!;
		expect(JSON.parse(JSON.stringify(shot))).toEqual(shot);
	});

	it('never plays where cut scenes do not, nor with somebody else in the world', () => {
		expect(speaking({ ...ON, cutScenes: false }).regis).not.toHaveProperty('shot');
		const run = begin();
		const { regis } = speaking(ON, { ...run, others: [] as unknown as NonNullable<Run['others']> });
		expect(regis).not.toHaveProperty('shot');
	});

	it('goes on with the game, the player safe till their own eye is back', () => {
		const rules = handRules(false);
		let run = speaking(rules);
		const hit = { victim: { kind: 'pilot' }, damage: 0.3 } as const;
		const hurt = (r: Run) => applyHit(r, hit, rules).run.pilotHurt?.damage ?? 0;
		const before = run.pilotHurt?.damage ?? 0;
		const ends = shotEnds(run.regis!.shot!);
		const { clock } = run;
		while (run.clock < ends - 20) {
			expect(pilotInvincible(run)).toBe(true);
			expect(hurt(run)).toBeLessThanOrEqual(before);
			run = stepRun(run, STILL, rules).run;
		}
		expect(run.clock).toBeGreaterThan(clock);
		for (let t = 0; t < 3; t++) run = stepRun(run, STILL, rules).run;
		expect(viewOf(run)).toBeNull();
		expect(pilotInvincible(run)).toBe(false);
		expect(hurt(run)).toBeGreaterThan(before);
	});

	it('is home early when she is shot out of the one she is in', () => {
		let run = speaking();
		const full = run.regis!.shot!.leaves;
		for (let t = 0; t < 20; t++) run = stepRun(run, STILL, ON).run;
		const eye = viewOf(run)!.eye;
		const who = run.regis!.speaks!.who;
		run = applyHit(run, { victim: { kind: 'scout', id: who }, damage: 99 }, ON).run;
		for (let t = 0; t < 3; t++) run = stepRun(run, STILL, ON).run;
		expect(run.regis!.speaks).toBeNull();
		const { shot } = run.regis!;
		expect(shot!.leaves).toBeLessThan(full);
		expect(shotOn(shot, run.clock)).toBe(true);
		// No jump in the picture for it.
		expect(gap(viewOf(run)!.eye, eye)).toBeLessThan(1);
	});
});

it('keeps them in the picture as they run for the player (#4164)', () => {
	for (const stage of [stageOf('first'), soldiers]) {
		let run = speaking(ON, talks(start(ON, [stage])));
		const { shot } = run.regis!;
		expect(shot!.to.length).toBeGreaterThan(2);
		let [last, frames] = [viewOf(run)!, 0];
		for (;;) {
			run = stepRun(run, STILL, ON).run;
			if (run.clock > shot!.leaves) break;
			const v = viewOf(run)!;
			expect(gap(v.eye, last.eye), 'the eye').toBeLessThan(2.5);
			last = v;
			if (run.clock < shot!.pulls + REGIS_SHOT.pullMs) continue;
			frames++;
			for (const id of [shot!.who, ...shot!.to]) {
				const { position: p } = run.scouts!.find((s) => s.id === id)!;
				expect(offCentre(v.eye, v.target, { ...p, y: p.y + 1.4 }), `Invid ${id}`).toBeLessThan(0.7);
			}
		}
		expect(frames).toBeGreaterThan(30);
	}
});

it('`?shotregis=first:<m>` stages it, a tick off (#4164)', () => {
	const run = start(ON, [stageOf('first')]);
	expect(run.regis).not.toHaveProperty('shot');
	const { regis } = stepRun(run, STILL, ON).run;
	expect(regis!.shot).toMatchObject({ who: regis!.speaks!.who });
	expect(regis!.shot!.to).toHaveLength(3);
});

describe('whom it shows (#4164)', () => {
	const line = (more: Partial<RegisLine> = {}): RegisLine => ({
		...{ who: 1, moment: 'attack', line: 0, at: at(0, 0), ms: 0, lastsMs: 1370 },
		...more
	});
	const one = soldierAt(world, { x: -30, z: 0 }, Math.PI / 2, 1);
	const scout = (id: number, x: number, z = 0) => scoutAt(world, { x, z }, 0, id);
	const near = [scout(2, -36, 3), scout(3, -24, -3), scout(4, -40, -2)];
	const ids = (s: readonly Scout[]) => s.map((o) => o.id);

	it('is those of hers near enough to be told, the nearest first', () => {
		const far = scout(5, -30 - REGIS.tells - 2);
		const dead = scout(6, -31);
		const down = { ...dead, health: { ...dead.health, left: 0 } } as Scout;
		const got = hearers(line(), [one, ...near, far, down]);
		expect(ids(got)).not.toContain(5);
		expect(ids(got)).not.toContain(1);
		expect(ids(got).slice(0, 3).sort()).toEqual([2, 3, 4]);
		const gaps = got.map((s) => gap(s.position, one.position));
		expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
	});

	it('is only the one she speaks to, where she speaks to one of hers', () => {
		expect(ids(hearers(line({ moment: 'pink', whom: 4 }), [one, ...near]))).toEqual([4]);
		// Of a line to all of them, the one it speaks of is only the one it speaks of.
		expect(hearers(line({ whom: 4 }), [one, ...near])).toHaveLength(3);
	});

	it('has them all in the picture, and in sight, with the one she is in', () => {
		const all = [one, ...near];
		const shot = shotOf(line(), all, world, 1000)!;
		expect([...shot.to].sort()).toEqual([2, 3, 4]);
		const t = shot.pulls + REGIS_SHOT.pullMs + 1;
		expect(t).toBeLessThan(shot.leaves);
		const { eye, target } = shotView(shot, all, t, 0, OWN)!;
		expect(gap(eye, shot.wide!)).toBeLessThan(1e-6);
		for (const s of all) {
			const p = { ...s.position, y: s.position.y + 1.4 };
			expect(offCentre(eye, target, p), `Invid ${s.id}`).toBeLessThan(0.7);
			expect(clear(world.sight.occluders, eye, p, 'enemySight', { short: 0.5 })).toBe(true);
		}
	});

	it('stays on the one she is in when nobody hears her', () => {
		const shot = shotOf(line(), [one], world, 1000)!;
		expect(shot).toMatchObject({ to: [], wide: null });
		expect(shot.leaves - shot.at).toBe(REGIS_SHOT.aloneMs);
	});

	it('never stands in a wall or the ground, wherever they are', () => {
		const spots = world.places.rounds.filter((_, k) => k % 9 === 0);
		expect(spots.length).toBeGreaterThan(4);
		let framed = 0;
		for (const [k, p] of spots.entries()) {
			const who = soldierAt(world, p, k, 1);
			const rest = [scout(2, p.x + 7, p.z), scout(3, p.x, p.z - 9), scout(4, p.x - 20, p.z)];
			const shot = shotOf(line(), [who, ...rest], world, 0)!;
			for (const eye of [shot.close, ...(shot.wide ? [shot.wide] : [])]) {
				expect(inside(world.sight.occluders, eye, 'enemySight'), `spot ${k}`).toBe(false);
				expect(eye.y).toBeGreaterThan(who.position.y + 1);
			}
			if (shot.to.length) framed++;
		}
		expect(framed).toBe(spots.length);
	});
});

describe('how it moves (#4164)', () => {
	const all = [
		soldierAt(world, { x: -30, z: 0 }, Math.PI / 2, 1),
		scoutAt(world, { x: -36, z: 3 }, 0, 2),
		scoutAt(world, { x: -24, z: -3 }, 0, 3)
	];
	const line: RegisLine = {
		...{ who: 1, moment: 'attack', line: 0, at: at(0, 0), ms: 0, lastsMs: 1370 }
	};
	const shot = shotOf(line, all, world, 0) as RegisShot;
	const look = (v: ChaseView) => {
		const d = gap(v.eye, v.target);
		return {
			x: (v.target.x - v.eye.x) / d,
			y: (v.target.y - v.eye.y) / d,
			z: (v.target.z - v.eye.z) / d
		};
	};

	it('has no jump in it once it is there, and ends as the player’s own eye', () => {
		const ends = shotEnds(shot);
		let last = shotView(shot, all, 0, 0, OWN)!;
		for (let t = 16; t < ends; t += 16) {
			const v = shotView(shot, all, t, 0, OWN)!;
			expect(gap(v.eye, last.eye), `eye at ${t}`).toBeLessThan(2.5);
			expect(gap(look(v), look(last)), `look at ${t}`).toBeLessThan(0.12);
			last = v;
		}
		expect(gap(last.eye, OWN.eye)).toBeLessThan(0.1);
		expect(gap(look(last), look(OWN))).toBeLessThan(0.01);
		expect(last.zoom).toBeCloseTo(OWN.zoom!, 2);
		expect(shotView(shot, all, ends, 0, OWN)).toBeNull();
		expect(shotView(undefined, all, 0, 0, OWN)).toBeNull();
	});
});
