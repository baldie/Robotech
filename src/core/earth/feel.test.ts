// The Invid feel a running engine (#2898), played through `stepRun`: on the
// Cyclone and off it by the pilot's own hands, with Scouts about the town.
import { describe, expect, it } from 'vitest';
import type { Drive } from '../drive';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { BLASTER } from '../onfoot/blaster';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { FEEL, feltFrom } from './feel';
import { herless } from './regis';
import { STORM } from './stormRing';
import { FLOWER_CODE } from './flowerStep';
import { SCOUT, scoutAt, scoutsApart, scoutUp, stepScout, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';

const { sim, world, ground } = townOf(5);
// Without the Regis: she stops one that is in the player's hearing, and this is what the Invid feel (#4340).
const rules = herless(buildCityRules(dataOf(5), code, { sim }));
const STAND = hands();
const press = hands({ shoot: () => true });
const moving = (forward: number, right = 0) =>
	hands({
		foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint: true, gas: forward > 0 })
	});

function play(run: Run, seconds: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
		if (steps.at(-1)!.run.death.mia) break;
	}
	return steps;
}
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const bike = begin().cars!.find(
	(c) => c.id === rules.drive!.cars.find((k) => k.cls === 'cyclone')!.id
)!;
/** Beside the parked Cyclone, with `scouts` about. */
const beside = (scouts: readonly Scout[]): Run => ({
	...placePilot(begin(), rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0),
	scouts
});
/** Which way `p` is from `s`, off the way it faces, radians. */
const off = (s: Scout, p: { x: number; z: number }) => {
	const a = Math.atan2(p.x - s.position.x, p.z - s.position.z) - s.heading;
	return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
};
/** Scouts `far` off the Cyclone, each round its own way, their backs to it. */
const around = (...far: number[]): Scout[] =>
	far.map((d, k) => {
		const a = 0.6 + k * 2.1;
		const spot = ground.free({ x: bike.x + Math.sin(a) * d, z: bike.z + Math.cos(a) * d });
		return scoutAt(world, spot, Math.atan2(spot.x - bike.x, spot.z - bike.z), k + 1);
	});
/** One Scout stood still, knowing nothing, for `seconds` with `pulses` on. */
function feels(
	scout: Scout,
	seconds: number,
	pulses: (t: number) => Parameters<typeof stepScout>[5]
) {
	const out: Scout[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		scout = stepScout(scout, null, world, STEP_MS, undefined, pulses((t * STEP_MS) / 1000)).scout;
		out.push(scout);
	}
	return out;
}

/** `scouts` a step on with nobody about, knowing of their own plants (#3228) what those of `run` do. */
function unwatched(scouts: readonly Scout[], run: Run): readonly Scout[] {
	const now = [...scouts];
	scouts.forEach((s, k) => {
		const plants = FLOWER_CODE.plantsNow(run, rules, now, k);
		// Each goes by where the rest look and peek, as in the run (#3237).
		const taken = now.flatMap((o, i) => (i !== k && scoutUp(o) ? (o.mind.place ?? []) : []));
		const peeked = now.flatMap((o, i) => (i !== k && scoutUp(o) ? (o.mind.peek ?? []) : []));
		const others = now.filter((o, i) => i !== k && scoutUp(o));
		const { world: eyes } = rules.scouts!;
		now[k] = stepScout(s, null, eyes, STEP_MS, undefined, [], taken, plants, peeked, others).scout;
	});
	// ...and keeps clear of the rest, as in the run (#2906).
	return scoutsApart(now, rules.scouts!.world, STEP_MS);
}

describe('the Invid feel a running engine (#2898)', () => {
	it('all stop, turn to it and come, together, as the pilot gets on', () => {
		const run = beside(around(85, 130, 190));
		const before = play(run, 1, STAND).at(-1)!.run;
		expect(before.scouts!.map((s) => s.alert.state)).toEqual(['unaware', 'unaware', 'unaware']);
		const on = stepRun(before, use, rules);
		expect(on.run.drive?.cls).toBe('cyclone');
		// Every one of them, on the very step it starts.
		expect(on.run.scouts!.map((s) => s.alert.state)).toEqual(['heard', 'heard', 'heard']);
		const breath = play(on.run, SCOUT.startle.ms / 1000, STAND).at(-1)!.run;
		for (const s of breath.scouts!)
			expect(off(s, bike), `Scout ${s.id} turned to it`).toBeLessThan(0.1);
		// They stood to do it...
		const turning = play(on.run, 0.6, STAND).at(-1)!.run;
		for (const s of turning.scouts!) expect(s.speed).toBe(0);
		// ...and then they come, one of them round a home first (#2912).
		const later = play(breath, 4, STAND).at(-1)!.run;
		later.scouts!.forEach((s, k) =>
			expect(apart(s.position, bike)).toBeLessThan(apart(breath.scouts![k]!.position, bike) - 15)
		);
	});

	it('go to where it stopped once the pilot is off and away, look round there, and give up', () => {
		const start = beside(around(150));
		// Down the road a little, so where it stops is not where it began, then off and away.
		const ridden = play(stepRun(start, use, rules).run, 1.5, moving(0.4)).at(-1)!.run;
		const halted = play(ridden, 1.5, moving(-0.2)).at(-1)!.run;
		const still = { ...halted, drive: { ...halted.drive!, vx: 0, vz: 0 } as Drive };
		const offIt = stepRun(still, use, rules).run;
		expect(offIt.drive).toBeNull();
		const left = offIt.cars!.find((c) => c.id === bike.id)!;
		expect(apart(left, bike)).toBeGreaterThan(2);
		const hidden = placePilot(offIt, rules, { x: left.x, y: 0, z: left.z + 230 }, 0);
		const steps = play(hidden, 75, STAND);
		expect(steps.at(-1)!.run.death.mia).toBeNull();
		const all = steps.map((s) => s.run.scouts![0]!);
		// While it is the Cyclone it is after: on its way to look beside a garage near by (#2902) it may brush past.
		const after = all.filter((s) => s.mind.place === null);
		const nearest = Math.min(...after.map((s) => apart(s.position, left)));
		expect(nearest, 'at the Cyclone').toBeLessThan(SCOUT.stand + 0.2);
		expect(nearest, 'not on top of it').toBeGreaterThan(1.8);
		expect(Math.max(...all.map((s) => s.mind.looked.length)), 'places looked in').toBeGreaterThan(
			1
		);
		expect(all.at(-1)!.alert.state).toBe('unaware');
		expect(all.at(-1)!.mind.felt).toBeUndefined();
	});

	it('never learn where a silent pilot is: wherever they went, the Scouts do the very same', () => {
		const on = play(stepRun(beside(around(90, 140, 200)), use, rules).run, 1.5, STAND).at(-1)!.run;
		const offIt = stepRun(on, use, rules).run;
		expect(offIt.drive).toBeNull();
		// Nobody there to see at all.
		let blind = offIt.scouts!;
		const alone = Array.from({ length: 30 * 60 }, () => (blind = unwatched(blind, offIt)));
		// On the run a street away, and holding still behind something close to where it stopped.
		const close = world.places.hiding
			.filter((p) => apart(p, bike) > 15 && apart(p, bike) < 55)
			.filter((_, k) => k % 4 === 0);
		const hidden: [{ x: number; z: number }, RunInput][] = [
			[{ x: 0, z: 260 }, moving(1)],
			[{ x: -250, z: -200 }, moving(1)],
			...close.map((p): [typeof p, RunInput] => [p, STAND])
		];
		let compared = 0;
		let by = Infinity;
		for (const [spot, input] of hidden) {
			let run = placePilot(offIt, rules, at(spot.x, spot.z), 0);
			for (const was of alone) {
				run = stepRun(run, input, rules).run;
				// Found by eye, fair and square.
				if (run.death.mia || run.scouts!.some((s) => s.alert.sees)) break;
				expect(run.scouts).toEqual(was);
				compared++;
				by = Math.min(by, ...run.scouts!.map((s) => apart(s.position, run.foot!.position)));
			}
		}
		expect(by, 'one came close by and knew nothing').toBeLessThan(35);
		expect(compared).toBeGreaterThan(alone.length);
	});

	it('leave alone a parked Cyclone, a pilot running about beside it, and a bang', () => {
		const run = beside(around(85, 130));
		// The rounds they would walk with nobody in the world at all.
		let alone = run.scouts!;
		let compared = 0;
		const walked = play(run, 6, moving(0.3, 1));
		for (const { run: r } of walked) {
			alone = unwatched(alone, r);
			if (r.scouts!.some((s) => s.alert.sees)) break;
			expect(r.scouts).toEqual(alone);
			compared++;
		}
		expect(compared).toBeGreaterThan(300);
		// Loud, and no protoculture in it: the run's own noises never reach them.
		const loud = { ...run, noise: [{ at: at(bike.x, bike.z), reach: 900 }] } as Run;
		expect(stepRun(loud, STAND, rules).run.scouts!.map((s) => s.alert.state)).toEqual([
			'unaware',
			'unaware'
		]);
	});

	it('feel it from most of the way across town, and not from far out on the sand', () => {
		const ridingAt = (x: number, z: number): Run => {
			const on = stepRun(beside([]), use, rules).run;
			return {
				...on,
				drive: { ...on.drive!, x, z },
				scouts: [scoutAt(world, { x: 100, z: 0 }, 0)]
			};
		};
		const state = (run: Run) => stepRun(run, STAND, rules).run.scouts![0]!.alert.state;
		expect(state(ridingAt(-140, 0)), 'across town').toBe('heard');
		expect(state(ridingAt(0, 420)), 'out on the sand').toBe('unaware');
	});

	it('feel it through the storm’s dust, which hides the pilot from their eyes (#2899)', () => {
		// Out in the dust, one near enough to see the pilot in clear air, and facing them.
		const { x, z } = { x: 0, z: STORM.blind - 15 };
		const scouts = [scoutAt(world, { x, z: z - 40 }, 0)];
		expect(rules.storm!.stormHides(scouts[0]!.position, at(x, z))).toBe(true);
		const onFootThere = { ...placePilot(begin(), rules, at(x, z), 0), scouts };
		const unseen = play(onFootThere, 0.6, STAND).at(-1)!.run.scouts![0]!;
		expect([unseen.alert.sees, unseen.alert.state]).toEqual([false, 'unaware']);
		const on = stepRun(beside([]), use, rules).run;
		const riding = { ...on, drive: { ...on.drive!, x, z }, scouts };
		expect(stepRun(riding, STAND, rules).run.scouts![0]!.alert).toMatchObject({
			sees: false,
			state: 'heard'
		});
	});

	it('feel a shot from close by and no further', () => {
		const shot = (d: number) => {
			const run = placePilot(begin(), rules, at(-20, 0), 0);
			// Its back to the pilot, down the street.
			return stepRun(
				{ ...run, scouts: [scoutAt(world, { x: -20 - d, z: 0 }, -Math.PI / 2)] },
				press,
				rules
			).run;
		};
		const near = shot(BLASTER.ping - 4);
		expect(near.scouts![0]!.alert).toMatchObject({ state: 'heard', at: near.foot!.position });
		expect(shot(BLASTER.ping + 4).scouts![0]!.alert.state).toBe('unaware');
	});

	it('come faster the nearer they are to it', () => {
		const engine = { at: at(0, 0), reach: FEEL.engine, runs: true } as const;
		const pace = (x: number) =>
			Math.max(
				...feels(scoutAt(world, { x, z: 0 }, -Math.PI / 2), 2.5, () => [engine]).map((s) => s.speed)
			);
		const [far, near] = [pace(180), pace(60)];
		expect(far).toBeGreaterThan(SCOUT.speed.search);
		expect(near).toBeGreaterThan(far + (SCOUT.speed.chase - SCOUT.speed.search) / 4);
		expect(near).toBeLessThanOrEqual(SCOUT.speed.chase);
	});

	it('are not held where they stand by an engine switched on and off', () => {
		const engine = { at: at(0, 0), reach: FEEL.engine, runs: true } as const;
		const scout = scoutAt(world, { x: 150, z: 0 }, Math.PI / 2);
		const end = feels(scout, 15, (t) => (t % 1 < 0.5 ? [engine] : [])).at(-1)!;
		expect(apart(end.position, engine.at)).toBeLessThan(80);
	});

	it('follow what runs before what only flashed, then the nearest', () => {
		const engine = { at: at(50, 0), reach: 100, runs: true } as const;
		const further = { ...engine, at: at(80, 0) };
		const flash = { at: at(5, 0), reach: 30 };
		expect(feltFrom(at(0, 0), [flash, further, engine])).toBe(engine);
		expect(feltFrom(at(0, 0), [engine, flash])).toBe(engine);
		expect(feltFrom(at(0, 0), [flash])).toBe(flash);
		expect(feltFrom(at(200, 0), [flash, engine, further])).toBeNull();
	});
});
