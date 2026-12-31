// The Cyclone's saddle gun (#3270), as the game plays it: ridden at a barricade
// through `stepRun`, alone and with a friend in the world.
import { describe, expect, it } from 'vitest';
import { forwardSpeed, inArmour, SADDLE } from '../drive';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { BLASTER } from '../onfoot/blaster';
import { placePilot } from '../onfoot/placePilot';
import { code, go, hands, two, use } from '../players/stepWorld.checks';
import { seatOf } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Placement } from '../city/dressing';
import { barricadesOf, middle, town } from './debris.checks';
import { scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';
import { staysOn } from './thrown.checks';

const rulesFor = (more = '') => {
	const sim = town(5, more);
	return { sim, rules: buildCityRules(dataOf(5, more), code, { sim }) };
};
const { sim, rules } = rulesFor();
const bare = rulesFor('&saddlegun=off');
const all = barricadesOf(sim);
/** They are there to ride at: no check below passes for want of one. */
function lying() {
	expect(all.length).toBeGreaterThan(3);
	return all;
}
const shotsOf = (b: readonly Placement[]) => b[0]!.barricade!.shots;
const gone = (run: Run, b: readonly Placement[]) =>
	b.every((p) => run.street?.breaks.gone[sim.dressing.indexOf(p)] === 'heap');

/** Whether any piece of it is. */
const some = (run: Run, b: readonly Placement[]) => b.some((p) => gone(run, [p]));
/** The first pieces its gun breaks from square before its middle, `off` m back: one, and what is piled on it (#4291), foot first. */
function aimedAt(b: readonly Placement[], off: number): Placement[] {
	let run = before(b, off);
	for (let n = 0; n < 2 && !some(run, b); n++) run = last(press(run));
	return b.filter((p) => gone(run, [p])).sort((p, q) => p.y - q.y);
}

const stick = (forward: number, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: forward > 0 }), ...more });
/** The button held, the trigger pressed over and over. */
const RIDDEN = hands({
	foot: () => ({ ...onFoot.STAND_STILL, gas: true }),
	shoot: () => true
});
const SHOOT = hands({ shoot: () => true });
const STILL = hands();

/** In the saddle, `off` m short of the barricade `b`, aimed square at its middle and `turn` off that. */
function before(b: readonly Placement[], off: number, speed = 0, turn = 0, r = rules): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const beside = placePilot(run, r, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
	const on = stepRun(beside, use, r).run;
	expect(on.drive?.cls).toBe('cyclone');
	const at = middle(b);
	const square = Math.atan2(Math.sin(b[0]!.yaw), Math.cos(b[0]!.yaw));
	const heading = square + turn;
	return {
		...on,
		drive: {
			...on.drive!,
			x: at.x - Math.sin(square) * off,
			y: 0,
			z: at.z - Math.cos(square) * off,
			heading,
			vx: Math.sin(heading) * speed,
			vz: Math.cos(heading) * speed
		},
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
}
/** ...and `side` m along its row. */
function aside(run: Run, side: number): Run {
	const d = run.drive!;
	const [sin, cos] = [Math.sin(d.heading), Math.cos(d.heading)];
	return { ...run, drive: { ...d, x: d.x + cos * side, z: d.z - sin * side } };
}
function play(run: Run, ticks: number, input: RunInput, r: RunRules = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;
/** One press, and time for it to land and the gun to be ready again. */
const press = (run: Run, r = rules) => {
	const first = stepRun(run, SHOOT, r);
	return [first, ...play(first.run, 30, STILL, r)];
};
/** How far past the row it has got (m). */
function past(run: Run, b: readonly Placement[]): number {
	// Thrown off it: not past anything.
	if (!run.drive) return -Infinity;
	const at = middle(b);
	const yaw = b[0]!.yaw;
	return (run.drive.x - at.x) * Math.sin(yaw) + (run.drive.z - at.z) * Math.cos(yaw);
}

describe('the saddle gun (#3270)', () => {
	it('has barricades of more than one kind to shoot', () => {
		expect(new Set(all.map(shotsOf)).size).toBeGreaterThan(1);
	});

	it.each([20, 34, 50])('clears one ridden at, and goes through without a bump, at %i m/s', (v) => {
		let rode = 0;
		// Dead at its middle, and either side: at a piece, or where two meet.
		for (const [b, side] of lying().flatMap((b) =>
			[-0.5, 0, 0.5].map((side) => [b, side] as const)
		)) {
			const off = 9 + v * 0.8;
			// Where the town itself is open that far back: a ride with no barricade meets nothing.
			const open = play(aside(before(b, off, v, 0, bare.rules), side), 60, RIDDEN, bare.rules);
			if (open.some((s) => s.drive?.step?.bump)) continue;
			rode++;
			const steps = play(aside(before(b, off, v), side), 60, RIDDEN);
			const through = steps.findIndex((s) => past(s.run, b) > 3);
			expect(through, `barricade ${b[0]!.barricade!.id}`).toBeGreaterThan(0);
			const way = steps.slice(0, through + 1);
			expect(Math.max(...way.map((s) => s.drive?.step?.bump ?? 0))).toBe(0);
			expect(forwardSpeed(steps[through]!.run.drive!)).toBeGreaterThan(v - 1);
			// Through the gap it shot (#4291).
			expect(some(steps[through]!.run, b)).toBe(true);
		}
		expect(rode).toBeGreaterThan(8);
	});

	it('is in the way until then: ridden into, it stops the Cyclone and stands', () => {
		for (const b of lying()) {
			const steps = play(before(b, 15, 34), 60, stick(1), staysOn(rules));
			expect(Math.max(...steps.map((s) => s.drive?.step?.bump ?? 0))).toBeGreaterThan(10);
			expect(Math.max(...steps.map((s) => past(s.run, b)))).toBeLessThan(0.5);
			expect(some(last(steps), b)).toBe(false);
		}
	});

	it('takes each piece its own shot or two, and it stays cleared', () => {
		for (const b of lying()) {
			let run = before(b, 25);
			for (let n = 1; n <= shotsOf(aimedAt(b, 25)); n++) {
				expect(some(run, b)).toBe(false);
				run = last(press(run));
			}
			const went = b.filter((p) => gone(run, [p]));
			// One, and what was piled on it: the rest of the row stands (#4291).
			expect(went.length).toBeGreaterThan(0);
			for (const p of went)
				expect(Math.hypot(p.x - went[0]!.x, p.z - went[0]!.z)).toBeLessThan(0.02);
			expect(gone(run, b)).toBe(false);
			const later = last(play(run, 300, STILL));
			expect(b.filter((p) => gone(later, [p]))).toEqual(went);
		}
	});

	it('fires ahead of the bike only, wherever its rider looks', () => {
		const b = lying()[0]!;
		const run = before(b, 25, 0, 0.6);
		const looking = { ...run, foot: { ...run.foot!, yaw: run.drive!.heading - 0.6 } };
		const [step] = press(looking);
		const { from, to } = step!.blaster!.shot!;
		const way = Math.atan2(to.x - from.x, to.z - from.z);
		expect(Math.cos(way - run.drive!.heading)).toBeGreaterThan(Math.cos(SADDLE.arc));
		expect(some(last(press(looking)), b)).toBe(false);
	});

	it('overheats and cools like the hand blaster, and costs no protoculture', () => {
		const run = before(lying()[0]!, 25, 0, Math.PI);
		const steps = play(run, 200, SHOOT);
		const shots = steps.filter((s) => s.blaster?.shot).length;
		expect(shots).toBe(BLASTER.gun.base);
		expect(steps.some((s) => s.blaster?.cue === 'overheat')).toBe(true);
		const cooled = play(last(steps), 300, STILL);
		expect(stepRun(last(cooled), SHOOT, rules).blaster?.shot).toBeDefined();
		expect(last(steps).tank).toEqual(last(play(run, 200, STILL)).tank);
		// The one on foot is another gun: as it was.
		expect(last(steps).blaster).toBeUndefined();
	});

	it('takes nothing off an Invid, and draws it no further than the engine', () => {
		const run = before(lying()[0]!, 25, 0, Math.PI);
		const { x, z, heading } = run.drive!;
		const spot = { x: x + Math.sin(heading) * 15, z: z + Math.cos(heading) * 15 };
		// Looking the other way.
		const scout = scoutAt(townOf(5).world, spot, heading);
		const met = { ...run, scouts: [scout] };
		const first = stepRun(met, SHOOT, rules);
		expect(first.blaster?.shot).toMatchObject({ lands: 'target' });
		expect(first.blaster?.ping).toBeUndefined();
		const hit = first.run.scouts![0]!;
		expect(hit.health).toEqual(scout.health);
		// It turns to where that came from: the Cyclone, whose engine it feels as well.
		expect(hit.alert.state).not.toBe('unaware');
		expect(Math.hypot(hit.alert.at!.x - x, hit.alert.at!.z - z)).toBeLessThan(1);
		for (const s of play(first.run, 240, SHOOT)) expect(s.run.scouts![0]!.health.left).toBe(6);
	});

	it('does not fire folded into armour, nor on an empty tank', () => {
		const run = before(lying()[0]!, 25, 15);
		const up = last(play(run, 1, hands({ transform: () => true })));
		expect(inArmour(up.drive)).toBe(true);
		expect(stepRun(up, SHOOT, rules).blaster).toBeUndefined();
		const dry = {
			...run,
			tank: { level: 0, max: 10 },
			drive: { ...run.drive!, dry: true as const }
		};
		expect(stepRun(dry, SHOOT, rules).blaster?.shot).toBeUndefined();
	});

	it('is put away in the opening, as the hand blaster is (#2913)', () => {
		const run = before(lying()[0]!, 25);
		const opening = { phase: 'yard' as const, ms: 0, walkMs: 0, seed: 1 };
		expect(stepRun(run, SHOOT, rules).blaster?.shot).toBeDefined();
		expect(stepRun({ ...run, opening }, SHOOT, rules).blaster).toBeUndefined();
	});

	it('brings down no dead car, tree, lamp or house', () => {
		const run = before(lying()[0]!, 25, 0, Math.PI);
		const things = sim.dressing.filter((p) => !p.barricade && !p.item.startsWith('breakprops/'));
		const some = things.filter((_, k) => k % 6 === 0);
		expect(some.length).toBeGreaterThan(5);
		for (const p of some) {
			const heading = 0;
			const drive = { ...run.drive!, x: p.x, z: p.z - 8, heading };
			const steps = play({ ...run, drive }, 120, SHOOT);
			const { breaks, damage } = last(steps).street!;
			const id = sim.dressing.indexOf(p);
			expect([breaks.down[id], breaks.gone[id], breaks.wounds[id], damage.taken[id]]).toEqual([
				undefined,
				undefined,
				undefined,
				undefined
			]);
		}
	});

	describe('at a parked Cyclone (#3278)', () => {
		const spare = rules.drive!.cars.filter((c) => c.cls === 'cyclone')[1]!;
		const { health } = rules.drive!.tuning.classes.cyclone;
		/** Another Cyclone, standing side on 8 m ahead of the one ridden, in the open. */
		function facing(): Run {
			const run = before(lying()[0]!, 25, 0, Math.PI);
			const { x, z, heading } = run.drive!;
			const at = { x: x + Math.sin(heading) * 8, y: 0, z: z + Math.cos(heading) * 8 };
			const record = { ...at, id: spare.id, heading: heading + Math.PI / 2, health, dead: false };
			return { ...run, cars: [...run.cars!.filter((c) => c.id !== spare.id), record] };
		}
		const parked = (run: Run) => run.cars!.find((c) => c.id === spare.id)!;

		it('leaves its health as it was, however many land on it', () => {
			const run = facing();
			const steps = [1, 2, 3, 4].reduce<RunStep[]>(
				(all) => [...all, ...press(all.at(-1)?.run ?? run)],
				[]
			);
			const shots = steps.flatMap((s) => s.blaster?.shot ?? []);
			expect(shots).toHaveLength(4);
			// They do meet it: no pass for want of a hit.
			for (const { lands, to } of shots) {
				expect(lands).toBe('world');
				expect(Math.hypot(to.x - parked(run).x, to.z - parked(run).z)).toBeLessThan(1);
			}
			expect(parked(last(steps)).health).toBe(health);
			expect(parked(last(steps))).toEqual(parked(run));
			expect(last(steps).carStrikes ?? []).toEqual([]);
		});

		it('is not the hand blaster: from the same spot on foot, a shot hurts it', () => {
			const run = facing();
			const { x, z, heading } = run.drive!;
			const off = placePilot({ ...run, drive: null }, rules, { x, y: 0, z }, heading);
			// Aimed down at it, as a player would.
			const down = hands({ foot: () => ({ ...onFoot.STAND_STILL, tilt: -0.003 }) });
			const steps = press(last(play(off, 30, down)));
			expect(steps[0]!.blaster?.shot).toMatchObject({ lands: 'world' });
			expect(parked(last(steps)).health).toBe(health - 1);
		});
	});

	it('is gone, barricades and all, with ?saddlegun=off', () => {
		const run = before(lying()[0]!, 25, 0, 0, bare.rules);
		expect(stepRun(run, SHOOT, bare.rules).blaster).toBeUndefined();
	});
});

describe('with a friend in the world (#3270)', () => {
	it('what one clears is cleared for both, and each gun has its own heat', () => {
		const row = lying().find((p) => shotsOf(aimedAt(p, 25)) === 1)!;
		const b = aimedAt(row, 25);
		const ada = before(row, 25);
		const parked = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		let world = two(ada, parked);
		for (let n = 0; n < shotsOf(b); n++) {
			world = go(world, 1, { ada: SHOOT, ben: STILL }, rules).world;
			world = go(world, 30, { ada: STILL, ben: STILL }, rules).world;
		}
		const [hers, his] = [seatOf(world, 'ada'), seatOf(world, 'ben')];
		expect([gone(hers, b), gone(his, b)]).toEqual([true, true]);
		expect(hers.drive?.saddle?.fired).toBe(shotsOf(b));
		expect(his.drive).toBeFalsy();
	});

	it('two riders’ shots at one barricade add up', () => {
		const row = lying().find((p) => shotsOf(aimedAt(p, 25)) > 1)!;
		const b = aimedAt(row, 25);
		const ada = before(row, 25);
		// Ben on another Cyclone, beside her.
		const spare = rules.drive!.cars.filter((c) => c.cls === 'cyclone')[1]!;
		const ben = {
			...ada,
			drive: { ...ada.drive!, id: spare.id, x: ada.drive!.x + 1, z: ada.drive!.z + 1 }
		};
		const { world } = go(
			two(ada, ben),
			40,
			(t) => ({
				ada: t === 0 ? SHOOT : STILL,
				ben: t === 0 ? SHOOT : STILL
			}),
			rules
		);
		expect(gone(seatOf(world, 'ada'), b)).toBe(true);
		expect(gone(seatOf(world, 'ben'), b)).toBe(true);
	});
});
