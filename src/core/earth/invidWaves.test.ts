// A wave on Earth (#2906, #3597), through `stepRun`: chased in, beaten, a lull, then more.
import { describe, expect, it } from 'vitest';
import { Panes } from '../city/glass';
import { citySim } from '../city/simCity';
import { TIERS } from '../combat/damage';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import {
	applyHit,
	countdownLeft,
	quitRun,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { SCORE } from '../score/score';
import { invidCount } from './waveCounts';
import { INVID_WAVES, strays } from './invidWaves';
import { outwards } from './land';
import { atMesa } from './mesa';
import { atYard } from './passage';
import { scoutAt, scoutsApart, scoutUp, SCOUT, type Scout } from './scout';
import { apart, at, hunt, townOf } from './scout.checks';
import { stormHides } from './storm';
import { truckNow } from './truckStep';
import { truckTail } from './trucks';

const SEED = 5;
const { sim, world } = townOf(SEED);
const own = (words: string) => `?biome=earth&cityseed=${SEED}${words}`;
/** Rules whose start is not the visit's: a town of their own, for its spawn. */
function rulesFor(words: string, seed = SEED): RunRules {
	const search = own(words).replace(`cityseed=${SEED}`, `cityseed=${seed}`);
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}
const rules = rulesFor('&at=chase');
/** A run as the menu starts one; with its waves, or this fails. */
function begin(r = rules, draw = 0): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [], draw });
	expect(run.waves, 'the run has waves').toMatchObject({ escorts: [], phaseMs: 0 });
	return run;
}
const STILL = hands();
const RIDE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, gas: true }) });

type Seen = (step: RunStep, tick: number) => Run | void;
/** `run` on for `seconds`, or until it is lost; `each` may stage what follows a step. */
function play(
	run: Run,
	seconds: number,
	input: RunInput = STILL,
	each: Seen = () => {},
	r = rules
) {
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, input, r);
		run = each(step, t) ?? step.run;
	}
	return run;
}
/** The pilot off the Cyclone, stood far from anything that walks its rounds. */
function hidden(run: Run, spot = { x: 0, y: 0, z: 560 }): Run {
	expect(run.drive).toBeDefined();
	const out = placePilot(run, rules, spot, 0);
	expect(out.drive).toBeUndefined();
	return out;
}
const up = (run: Run) => (run.scouts ?? []).filter(scoutUp);
const kill = (run: Run, id: number): Run =>
	applyHit(run, { victim: { kind: 'scout', id }, damage: TIERS.grunt }, rules).run;
const killAll = (run: Run): Run => up(run).reduce((r, s) => kill(r, s.id), run);
/** `run` with the lull called off: its next wave setting out. */
const READY = hands({ ready: () => true });
function nextWave(run: Run): Run {
	const lulled = play(killAll(run), 0.1);
	expect(lulled.waves!.phase).toBe('quiet');
	const out = play(lulled, 0.1, READY);
	expect(out.waves!.phase).toBe('fighting');
	return out;
}

describe('the way in (#2906)', () => {
	it('opens riding for the town from outside the ruins, one Invid behind with its eyes on you', () => {
		const run = begin();
		const d = run.drive!;
		expect(outwards(d.x, d.z)).toBeGreaterThan(250);
		expect(d.vx).toBeGreaterThan(20);
		expect(up(run)).toHaveLength(1);
		const [invid] = up(run);
		expect(invid!.alert.state).toBe('spotted');
		expect(d.x - invid!.position.x).toBeCloseTo(INVID_WAVES.chase.gap, 0);
		// Ridden on, it is left behind and still coming; never lost sight of at once.
		const on = play(run, 3, RIDE);
		expect(on.drive!.x - on.scouts![0]!.position.x).toBeGreaterThan(INVID_WAVES.chase.gap);
		expect(on.scouts![0]!.position.x).toBeGreaterThan(invid!.position.x + 15);
		// Sat out, it kills.
		expect(play(run, 25).death.mia).not.toBeNull();
	});

	it('is the played start alone: a visit has one Scout and no waves, and so has `?waves=off`', () => {
		begin();
		begin(rulesFor('&at=yard'));
		for (const words of ['', '&at=street', '&at=chase&waves=off', '&at=chase&scout=off']) {
			const run = startRun(rulesFor(words), { from: 'deck', speed: 0, stages: [] });
			expect(run.waves, words).toBeNull();
			expect(run.drive, words).toBeUndefined();
			expect(run.scouts?.length ?? 0, words).toBe(words.includes('scout=off') ? 0 : 1);
		}
	});
});

describe('one wave after another (#2906)', () => {
	it('keeps the opening encounter active and the countdown hidden while the lone Scout is alive, even through a prolonged chase (#3597)', () => {
		const cleared: (number | null)[] = [];
		// Ride into town, dismount, and evade past a full lull duration without defeating the opening Scout.
		let run = play(begin(), 10, RIDE);
		run = stepRun(run, hands({ exit: () => true }), rules).run;
		run = play(run, 80, STILL, ({ waves }) => {
			if (waves?.cleared != null) cleared.push(waves.cleared);
		});
		expect(up(run)).toHaveLength(1);
		expect(up(run)[0]!.alert.state).toBe('unaware');
		expect(cleared).toEqual([]);
		expect(run.waves!.index).toBe(0);
		expect(run.waves!.phase).toBe('fighting');
		expect(run.waves!.kills ?? 0).toBe(0);
		expect(countdownLeft(run, rules)).toBeNull();
		expect(stepRun(run, READY, rules).store).toBeUndefined();
		// Once defeated, the countdown begins from the full lull and subsequent waves retain normal timing.
		const lull = play(killAll(run), 0.1, STILL, ({ waves }) => {
			if (waves?.cleared != null) cleared.push(waves.cleared);
		});
		expect(cleared).toEqual([0]);
		expect(lull.waves).toMatchObject({ index: 0, phase: 'quiet', kills: 1 });
		expect(countdownLeft(lull, rules)).toBe(INVID_WAVES.quietMs / 1000);
		const second = play(lull, INVID_WAVES.quietMs / 1000 + 0.1);
		expect(second.waves).toMatchObject({ index: 1, phase: 'fighting' });
		expect(up(second)).toHaveLength(invidCount(1));
		// The second wave also ends only once all of it is down.
		const later = play(second, 20);
		expect(later.waves!.phase).toBe('fighting');
		const afterSecond = play(killAll(later), 0.1);
		expect(afterSecond.waves).toMatchObject({
			phase: 'quiet',
			kills: 1 + invidCount(1)
		});
		expect(countdownLeft(afterSecond, rules)).toBe(INVID_WAVES.quietMs / 1000);
		const third = play(afterSecond, INVID_WAVES.quietMs / 1000 + 0.1);
		expect(third.waves).toMatchObject({ index: 2, phase: 'fighting' });
		expect(up(third)).toHaveLength(invidCount(2));
	}, 20_000);

	it('starts the countdown right after a quick kill of the opening Scout, with normal timing for later waves (#3597)', () => {
		const start = hidden(begin());
		expect(countdownLeft(start, rules)).toBeNull();
		const lull = play(killAll(start), 0.1);
		expect(lull.waves).toMatchObject({ index: 0, phase: 'quiet', kills: 1 });
		expect(countdownLeft(lull, rules)).toBe(INVID_WAVES.quietMs / 1000);
		const near = play(lull, INVID_WAVES.quietMs / 1000 - 1);
		expect(countdownLeft(near, rules)).toBe(1);
		const second = play(near, 1.1);
		expect(second.waves).toMatchObject({ index: 1, phase: 'fighting' });
		expect(up(second)).toHaveLength(invidCount(1));
		const lull2 = play(killAll(second), 0.1);
		expect(countdownLeft(lull2, rules)).toBe(INVID_WAVES.quietMs / 1000);
		const third = play(lull2, INVID_WAVES.quietMs / 1000 + 0.1);
		expect(third.waves).toMatchObject({ index: 2, phase: 'fighting' });
		expect(up(third)).toHaveLength(invidCount(2));
	});

	it('clears wave 1 only once the opening Scout falls on a yard start and with Meet one now guests (#3597)', () => {
		const yard = rulesFor('&at=yard');
		const yStart = begin(yard);
		const alerted: Run = {
			...yStart,
			scouts: yStart.scouts!.map((s) => ({
				...s,
				alert: { ...s.alert, state: 'spotted' as const, at: yStart.foot!.position }
			}))
		};
		const yLost = play(alerted, 60, STILL, () => {}, yard);
		expect(yLost.waves!.phase).toBe('fighting');
		expect(countdownLeft(yLost, yard)).toBeNull();
		const yDown = applyHit(
			yLost,
			{ victim: { kind: 'scout', id: yLost.scouts![0]!.id }, damage: TIERS.grunt },
			yard
		).run;
		const yLull = play(yDown, 0.1, STILL, () => {}, yard);
		expect(yLull.waves!.phase).toBe('quiet');
		expect(countdownLeft(yLull, yard)).toBe(INVID_WAVES.quietMs / 1000);

		const meet = rulesFor('&at=chase&bigger=soldier');
		const mStart = placePilot(begin(meet), meet, { x: 0, y: 0, z: 560 }, 0);
		const guests = up(mStart).filter((s) => s.guest);
		const first = up(mStart).find((s) => !s.guest)!;
		expect(guests.length).toBeGreaterThan(2);
		// Killing guests alone while the opening Scout lives never starts the countdown.
		const onlyFirst = guests.reduce(
			(r, s) =>
				applyHit(r, { victim: { kind: 'scout', id: s.id }, damage: TIERS.grunt * 4 }, meet).run,
			mStart
		);
		const stillFighting = play(onlyFirst, 60, STILL, () => {}, meet);
		expect(stillFighting.waves!.phase).toBe('fighting');
		expect(countdownLeft(stillFighting, meet)).toBeNull();
		// Defeating the opening Scout clears wave 1 even while guests remain alive.
		const firstDown = applyHit(
			mStart,
			{ victim: { kind: 'scout', id: first.id }, damage: TIERS.grunt },
			meet
		).run;
		const mLull = play(firstDown, 0.1, STILL, () => {}, meet);
		expect(mLull.waves!.phase).toBe('quiet');
		expect(countdownLeft(mLull, meet)).toBe(INVID_WAVES.quietMs / 1000);
	}, 20_000);

	it('grows: one, then a bunch, then a crowd, and never past what a phone can hold (#3417)', () => {
		const counts = Array.from({ length: 40 }, (_, i) => invidCount(i));
		expect(counts.slice(0, 4)).toEqual([1, 4, 8, 10]);
		counts.forEach((n, i) => {
			if (i) expect(n - counts[i - 1]!, `wave ${i + 1}`).toBeGreaterThanOrEqual(0);
			if (i > 2) expect(n - counts[i - 1]!, `wave ${i + 1}`).toBeLessThanOrEqual(2);
		});
		expect(Math.max(...counts)).toBe(16);
	});

	it('comes in two bunches, from two sides, far from the player (#3417, #3431)', () => {
		let run = hidden(begin());
		const sides = new Set<string>();
		for (let wave = 1; wave < 9; wave++) {
			run = nextWave(run);
			const came = up(run);
			expect(came).toHaveLength(invidCount(wave));
			for (const { position: p } of came) {
				expect(stormHides(p, { x: 0, z: 0 })).toBe(false);
				expect(apart(p, run.foot!.position)).toBeGreaterThan(INVID_WAVES.clear - 5);
				expect(atMesa(p.x, p.z, 4) || atYard(p.x, p.z)).toBe(false);
			}
			// Two bunches, each together, well apart from the other.
			const near = came.filter((s) => apart(s.position, came[0]!.position) < 120);
			const far = came.filter((s) => !near.includes(s));
			expect(Math.abs(near.length - far.length)).toBeLessThanOrEqual(1);
			for (const s of far) {
				expect(apart(s.position, far[0]!.position)).toBeLessThan(120);
				expect(apart(s.position, came[0]!.position)).toBeGreaterThan(300);
			}
			const { x, z } = came[0]!.position;
			sides.add(`${Math.sign(x)}${Math.sign(z)}`);
		}
		expect(sides.size).toBeGreaterThan(1);
	});

	it('plays from the chase to the third wave and past it, no Invid stuck and no wave without an end', () => {
		// Hidden till they are all in town and have had a look round, then beaten.
		let run = hidden(begin());
		const idle = new Map<number, number>();
		const ended: number[] = [];
		const met = new Set<number>();
		run = play(run, 360, READY, ({ run: now, waves }) => {
			if (waves?.cleared != null) ended.push(waves.cleared);
			for (const s of up(now)) {
				// (One bent over a Flower of Life stands there a while, #3228: ./flowerTend.test has how long.)
				const stands = !s.mind.tends && apart(s.position, s.before.position) < 1e-4;
				const still = stands ? (idle.get(s.id) ?? 0) + 1 : 0;
				idle.set(s.id, still);
				expect(still, `${s.id} stands at ${JSON.stringify(s.position)}`).toBeLessThan(60 * 6);
				if (outwards(s.position.x, s.position.z) < 200) met.add(s.id);
			}
			const { phase, phaseMs } = now.waves!;
			if (phase !== 'fighting' || phaseMs < 115_000) return undefined;
			expect(up(now).every((s) => met.has(s.id))).toBe(true);
			return killAll(now);
		});
		expect(ended).toEqual([0, 1, 2]);
		expect(run.waves).toMatchObject({ index: 3, phase: 'fighting', kills: 13, scouts: 13 });
		expect(run.waves!.worth).toBe(13 * TIERS.grunt);
	}, 30_000);

	it('is the same run from the same seed and presses, and another run comes from elsewhere', () => {
		const script = (draw: number) => {
			const first = play(begin(rules, draw), 4, RIDE);
			return nextWave(play(hidden(first), 12));
		};
		const [a, b, c] = [script(0), script(0), script(3)];
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
		expect(up(c)[0]!.position).not.toEqual(up(a)[0]!.position);
	});

	it('ends when you do: the score is what was brought down, and the menu can end it too', () => {
		const beaten = play(killAll(hidden(begin())), 0.1);
		expect(beaten.waves).toMatchObject({ kills: 1, endless: {} });
		const dead = applyHit(beaten, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
		expect(dead.death.mia).not.toBeNull();
		const { over } = stepRun(dead, STILL, rules);
		expect(over).toMatchObject({ why: 'mia', kills: 1, wave: 1, endless: true });
		expect(over).toMatchObject({ scouts: 1 });
		expect(over!.score).toBeGreaterThan(SCORE.perScout);
		expect(over!.score).toBeLessThan(SCORE.perKill);
		expect(stepRun(quitRun(beaten), STILL, rules).over).toMatchObject({ why: 'quit', kills: 1 });
	});
});

describe('the lull (#2906)', () => {
	it('counts down to the next wave, or the Ready press calls it', () => {
		const run = hidden(begin());
		expect(countdownLeft(run, rules)).toBeNull();
		const lull = play(killAll(run), 0.1);
		expect(countdownLeft(lull, rules)).toBe(INVID_WAVES.quietMs / 1000);
		const later = play(lull, INVID_WAVES.quietMs / 1000 - 1);
		expect(countdownLeft(later, rules)).toBe(1);
		expect(play(later, 1.1).waves).toMatchObject({ index: 1, phase: 'fighting' });
		const said = stepRun(lull, READY, rules);
		expect(said.store).toEqual({ ready: true });
		expect(play(said.run, 0.1).waves!.index).toBe(1);
		// Pressed in a fight, it does nothing.
		expect(stepRun(run, READY, rules).store).toBeUndefined();
	});

	it('is when the trucks sell, and no other time', () => {
		const [truck] = rules.trucks!.at;
		const id = rules.drive!.standing![0]!.id;
		const behind = (run: Run): Run => {
			const cars = run.cars!.map((c) => (c.id === id ? { ...c, ...truckTail(truck!, 3) } : c));
			return placePilot({ ...run, cars }, rules, { ...truckTail(truck!, 3, 0.9), y: 0 }, 0);
		};
		const run = behind(hidden(begin()));
		expect(truckNow(play(run, 2), rules)).toBeNull();
		expect(truckNow(play(killAll(run), 2), rules)).toBe(0);
	});
});

describe('an end to every wave (#2906)', () => {
	it('puts the last of an old wave on the radar, and none before', () => {
		const run = hidden(begin());
		const old: Run = {
			...run,
			waves: { ...run.waves!, index: 1, phaseMs: INVID_WAVES.strayMs },
			scouts: [7, 8].map((id) => scoutAt(world, { x: 40 * id, z: 0 }, 0, id))
		};
		expect(strays(old, rules)).toEqual([]);
		const one = kill(old, 7);
		expect(strays(one, rules)).toEqual([one.scouts![1]!.position]);
		expect(strays({ ...one, waves: { ...one.waves!, phaseMs: 0 } }, rules)).toEqual([]);
	});

	// (From a roof, until it could fly up there: #3301.)
	it('can be won with an empty tank and no mines: the hand blaster, from inside a house it cannot get into', () => {
		const run = hidden(begin());
		// Well inside a ground-floor window with no glass in it, looking out.
		const gone = new Set(sim.brokenPanes.map((p) => p.id));
		const pane = sim.layout.buildings
			.flatMap((_, id) => new Panes(sim.layout).ofBuilding(id))
			.find((p) => p.y < 3 && gone.has(p.id))!;
		const [ox, oz] = pane.out;
		const off = (d: number) => ({ x: pane.x + ox * d, z: pane.z + oz * d });
		let now: Run = {
			...placePilot(run, rules, { ...off(-2.5), y: 0.1 }, Math.atan2(ox, oz)),
			tank: { ...run.tank!, level: 0 },
			waves: { ...run.waves!, index: 1 },
			scouts: [scoutAt(world, off(9), Math.atan2(-ox, -oz))]
		};
		let t = 0;
		for (; t < 60 * 260 && now.waves!.phase === 'fighting' && !now.death.mia; t++) {
			const { position: p, yaw, pitch } = now.foot!;
			const s = now.scouts![0]!.position;
			const eye = { x: p.x, y: p.y + 1.6, z: p.z };
			const to = { x: s.x - eye.x, y: s.y + 1.2 - eye.y, z: s.z - eye.z };
			const flat = Math.hypot(to.x, to.z);
			const foot = {
				...onFoot.STAND_STILL,
				turn: Math.atan2(
					Math.sin(Math.atan2(to.x, to.z) - yaw),
					Math.cos(Math.atan2(to.x, to.z) - yaw)
				),
				tilt: Math.atan2(to.y, flat) - pitch
			};
			now = stepRun(now, hands({ foot: () => foot, shoot: () => t % 15 === 0 }), rules).run;
		}
		expect(now.death.mia).toBeNull();
		expect(now.waves).toMatchObject({ phase: 'quiet', kills: 1 });
	}, 30_000);
});

describe('several Scouts at once (#2906)', () => {
	it('come round their quarry, never two in one place', () => {
		const pack = [0, 1, 2, 3].map((k) => scoutAt(world, { x: 60 + 5 * k, z: 200 }, 0, k + 1));
		let now: readonly Scout[] = pack.map((s) => ({ ...s, position: pack[0]!.position }));
		for (let t = 0; t < 90; t++) now = scoutsApart(now, world, 1000 / 60);
		const gaps = now.flatMap((a, i) => now.slice(i + 1).map((b) => apart(a.position, b.position)));
		expect(Math.min(...gaps)).toBeGreaterThan(SCOUT.apart.least - 0.3);
		// One alone, or the fallen, are left where they are.
		expect(scoutsApart(pack.slice(0, 1), world, 16)).toHaveLength(1);
	});

	it('search different places for someone they all lost in one', () => {
		const lost = { ...scoutAt(world, { x: -20, z: 0 }, Math.PI / 2) };
		const run = placePilot(hidden(begin()), rules, { x: 0, y: 0, z: 560 }, 0);
		const seen = at(20, 0);
		const pair = [1, 2].map((id): Scout => ({
			...lost,
			id,
			alert: { ...lost.alert, state: 'heard', at: seen }
		}));
		const looked = [new Set<number>(), new Set<number>()];
		let both = 0;
		play(
			{ ...run, scouts: pair, waves: { ...run.waves!, index: 1 } },
			25,
			STILL,
			({ run: now }) => {
				now.scouts!.forEach((s, k) => s.mind.place !== null && looked[k]!.add(s.mind.place));
				const [a, b] = now.scouts!.map((s) => s.mind.place);
				if (a !== null && a === b) both++;
			}
		);
		expect(both).toBe(0);
		expect(looked[0]!.size).toBeGreaterThan(0);
		expect(looked[1]!.size).toBeGreaterThan(0);
	});

	it('cross the bare sand quicker than they walk the town', () => {
		const sand = scoutAt(rules.scouts!.world, { x: 0, z: 600 }, Math.PI);
		const { scout } = hunt(sand, rules.scouts!.world, 5, null);
		expect(scout.speed).toBeCloseTo(SCOUT.sand, 1);
		const town = hunt(scoutAt(world, { x: -20, z: 0 }, 0), world, 6, null);
		expect(Math.max(...town.steps.map((s) => s.scout.speed))).toBeLessThan(7);
	});
});
