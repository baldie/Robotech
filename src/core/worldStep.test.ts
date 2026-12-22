import { describe, expect, it } from 'vitest';
import { ceilingBreach } from './arrival/ceiling';
import { cityLayout, type Building, type Part } from './city/layout';
import * as simCity from './city/simCity';
import { topAt } from './mind/world';
import { footprintOf } from './city/ruin';
import { FIGHTER_BODY, legsBody, type Body } from './city/breakThrough';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { defaultShieldTuning } from './collision/shield';
import { box } from './collision/proxy';
import { canRetry, DEATH, MIA_TIMELINE, msSinceMia } from './death/death';
import { createHitStop, defaultHitStopTuning, screenFrame, startHitStop } from './feel/hitstop';
import { killShot } from './net/probes';
import { createArcadeModel } from './flight/arcade';
import { defaultTuning } from './flight/model';
import { defaultGuardianTuning, stepGuardian } from './guardian/guardian';
import { createMode } from './guardian/mode';
import { boulevardZ, leadRoute } from './guide/route';
import { advance, createAccumulator, STEP_MS } from './loop';
import { defaultMissionTuning } from './mission/sequencer';
import * as onFootCode from './onfoot';
import { PILOT } from './onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from './run';
import type { Vec3 } from './math';
import {
	askStreet,
	breakThroughStreet,
	buildingDown,
	fallenBox,
	streetCrossings,
	worldStepMs
} from './worldStep';
import { ACTS, applyAct, isRunAct, type RunAct } from './net/acts';
import { createHealth } from './combat/damage';
import type { Lead } from './guide/lead';
import { LEGACY_CONTACT } from './world/contact';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: leadRoute(breach, boulevardZ(layout, breach)),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH
};
const noDeath: RunRules = { ...rules, death: null };

/** The chase, the craft at `speed` m/s going from `from` to `to`, the intruder out of the way. */
function flying(from: Vec3, to: Vec3, speed: number, over: Partial<Run> = {}): [Run, Run] {
	const run = { ...createRun(rules, 'chase', speed), lead: null } as Run;
	const prev = { ...run, craft: { ...run.craft, position: from, speed } };
	return [
		prev,
		{ ...prev, craftBefore: prev.craft, craft: { ...prev.craft, position: to }, ...over }
	];
}

describe('walkers knock the street over (#971 S3)', () => {
	const walker = (role: 'tactical' | 'officer', hovering = false): Lead =>
		({
			position: { x: 10, y: 13, z: 4 },
			before: { x: 10, y: 13, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			role,
			health: createHealth('grunt'),
			roam: {} as Lead['roam'],
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 0, hovering }
		}) as Lead;
	const podRules: RunRules = {
		...rules,
		pods: {
			models: {
				tactical: 'regult',
				officer: 'glaug',
				armour: 'queadluun',
				boss: 'queadluun',
				siege: 'torrak'
			},
			boosters: true
		}
	};

	it('runs every walking pod’s legs through the street, as the table says', () => {
		const [prev, now0] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 0 }, 0);
		const now = { ...now0, lead: walker('tactical') };
		const seen: { from: Vec3; to: Vec3; body: Body }[] = [];
		const out = breakThroughStreet(prev, now, podRules, (from, to, body) => {
			if (from !== prev.craft.position) seen.push({ from, to, body });
			return [1400];
		});
		expect(seen).toEqual([
			{ from: now.lead.before, to: now.lead.position, body: { reach: 3, below: 13, above: 2 } }
		]);
		// It loses no pace to a car.
		expect(out.run.lead).toBe(now.lead);
	});

	it('not a Glaug hovering over them, nor any walker with the switch off', () => {
		const [prev, now0] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 0 }, 0);
		const count = (lead: Lead, r: RunRules) => {
			let n = 0;
			breakThroughStreet(prev, { ...now0, lead }, r, (from) => {
				if (from !== prev.craft.position) n++;
				return [];
			});
			return n;
		};
		expect(count(walker('officer'), podRules)).toBe(1);
		expect(count(walker('officer', true), podRules)).toBe(0);
		expect(count(walker('tactical'), { ...podRules, contact: LEGACY_CONTACT })).toBe(0);
	});
});

describe('the destructible city on the fixed step (#813)', () => {
	it('moves a step of game time each step, and none once MIA freezes the frame', () => {
		const run = createRun(rules, 'chase', 150);
		expect(worldStepMs(run, rules)).toBe(STEP_MS);
		expect(worldStepMs(run, noDeath)).toBe(STEP_MS);
		const dead = (since: number): Run => ({
			...run,
			death: {
				...run.death,
				mia: { atMs: run.clock - since, afoot: false, at: run.craft.position, from: null }
			}
		});
		// The killing blow plays out slowly on screen; the steps come at full rate (#1604).
		expect(worldStepMs(dead(0), rules)).toBe(STEP_MS);
		expect(worldStepMs(dead(500), rules)).toBe(STEP_MS);
		expect(worldStepMs(dead(MIA_TIMELINE.slowMs - 1), rules)).toBe(STEP_MS);
		// Then the frame holds, and the city with it.
		expect(worldStepMs(dead(MIA_TIMELINE.slowMs), rules)).toBe(0);
		expect(worldStepMs(dead(5000), rules)).toBe(0);
	});

	it('slows the craft by what it runs over, never stops it, and says how much it lost', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		const seen: { from: Vec3; to: Vec3; body: Body }[] = [];
		const out = breakThroughStreet(prev, now, rules, (from, to, body) => {
			seen.push({ from, to, body });
			return [1400];
		});
		expect(seen).toEqual([
			{ from: prev.craft.position, to: now.craft.position, body: FIGHTER_BODY }
		]);
		expect(out.run.craft.speed).toBeGreaterThan(0);
		expect(out.run.craft.speed).toBeLessThan(120);
		expect(out.lost).toBeCloseTo(120 - out.run.craft.speed, 9);
		// Backing up, it keeps its sign.
		const back = breakThroughStreet(
			prev,
			{ ...now, craft: { ...now.craft, speed: -20 } },
			rules,
			() => [1400]
		);
		expect(back.run.craft.speed).toBeLessThan(0);
		expect(back.run.craft.speed).toBeGreaterThan(-20);
	});

	it('leaves the run as it was when nothing is in the way, and reaches with the legs in Guardian', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		const out = breakThroughStreet(prev, now, rules, () => []);
		expect(out.run).toBe(now);
		expect(out.lost).toBe(0);
		const legged = { ...now, mode: { ...createMode(), form: 'guardian', progress: 1 } } as Run;
		const bodies: Body[] = [];
		breakThroughStreet(prev, legged, rules, (_, __, body) => {
			bodies.push(body);
			return [];
		});
		expect(bodies).toEqual([legsBody(defaultGuardianTuning.footHeight)]);
	});

	it("reaches with Battloid's own legs, not Guardian's (#966 §2.4, #971 S5)", () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 30);
		const stood = {
			...now,
			mode: { ...createMode(), form: 'battloid', progress: 1, stand: 1 }
		} as Run;
		const bodies: Body[] = [];
		breakThroughStreet(prev, stood, rules, (_, __, body) => {
			bodies.push(body);
			return [];
		});
		expect(bodies).toEqual([legsBody(defaultGuardianTuning.battloid.footHeight)]);
		expect(bodies[0]!.below).toBeGreaterThan(defaultGuardianTuning.footHeight + 4);
	});

	it('knocks nothing over for the craft on foot or on the autopilot', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		let asked = 0;
		const through = () => {
			asked++;
			return [1400];
		};
		const afoot = { ...now, foot: onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0) } as Run;
		expect(breakThroughStreet(prev, afoot, rules, through).run).toBe(afoot);
		const auto = { ...now, autopilot: {} } as Run;
		expect(breakThroughStreet(prev, auto, rules, through).run).toBe(auto);
		expect(asked).toBe(0);
	});

	const id = layout.buildings.findIndex((b) => b.parts.length > 0);
	const b = layout.buildings[id]!;
	const f = footprintOf(b);
	const top = Math.max(...b.parts.map((p) => p.y1));
	const middle = { x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 };
	const afoot = (at: Vec3): Run =>
		({
			...createRun(rules, 'chase', 0),
			foot: onFootCode.createPilot(at, 0)
		}) as Run;

	it('kills the pilot inside a building as it falls, with Death on (#454)', () => {
		const inside = afoot({ ...middle, y: 1 });
		const down = buildingDown(inside, rules, layout, id);
		expect(down.death.mia).not.toBeNull();
		expect(down.death.mia!.afoot).toBe(true);
		// The collapse death names the building that came down (#1518), for the outside shot.
		expect(down.death.mia!.building).toBe(id);
		// Death off: the pilot drops through its floors onto the pile instead.
		expect(buildingDown(inside, noDeath, layout, id).death.mia).toBeNull();
	});

	it('a `fell` act that kills the pilot carries the building id onto the MIA (#1518)', () => {
		const inside = afoot({ ...middle, y: 1 });
		const act: RunAct = { kind: 'fell', building: id, box: fallenBox(layout, id)! };
		expect(applyAct(inside, rules, act).death.mia).toMatchObject({ afoot: true, building: id });
	});

	it('spares the pilot outside it, or on its roof, and ignores a building not there', () => {
		const outside = afoot({ x: f.x1 + 5, y: 1, z: middle.z });
		expect(buildingDown(outside, rules, layout, id).death.mia).toBeNull();
		const roof = afoot({ ...middle, y: top });
		expect(buildingDown(roof, rules, layout, id).death.mia).toBeNull();
		const inside = afoot({ ...middle, y: 1 });
		expect(buildingDown(inside, rules, layout, layout.buildings.length + 5)).toBe(inside);
	});

	// #835, the no-amends slice: the client sends what happened as plain data
	// and core applies it, the same rule as the direct call.
	it('a `through` act of what the street answered is the direct call, and crosses as data', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		const answer = () => [1400, 900];
		const direct = breakThroughStreet(prev, now, rules, answer);
		const act: RunAct = {
			kind: 'through',
			...askStreet(streetCrossings(prev, now, rules), answer)
		};
		expect(act).toEqual({ kind: 'through', craft: [1400, 900], lead: [] });
		const copy = JSON.parse(JSON.stringify(structuredClone(act))) as unknown;
		expect(isRunAct(copy)).toBe(true);
		expect(applyAct(now, rules, copy as RunAct)).toEqual(direct.run);
	});

	it("a `fell` act carries the building's box and kills the pilot under its roof as the call does", () => {
		const inside = afoot({ ...middle, y: 1 });
		const box = fallenBox(layout, id)!;
		expect(box).toMatchObject({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, top });
		expect(box.roofs).toHaveLength(b.parts.length);
		expect(fallenBox(layout, layout.buildings.length + 5)).toBeNull();
		const act = structuredClone({ kind: 'fell', building: id, box } as RunAct);
		expect(isRunAct(act)).toBe(true);
		expect(applyAct(inside, rules, act)).toEqual(buildingDown(inside, rules, layout, id));
		expect(applyAct(inside, rules, act).death.mia).not.toBeNull();
	});

	it('a `fell` act refuses roofs of the wrong shape (#2059)', () => {
		const box = fallenBox(layout, id)!;
		const fell = (roofs: unknown) => ({ kind: 'fell', building: id, box: { ...box, roofs } });
		expect(isRunAct(fell(box.roofs))).toBe(true);
		expect(isRunAct(fell(undefined))).toBe(true);
		expect(isRunAct(fell('roof'))).toBe(false);
		expect(isRunAct(fell([{ x0: 0 }]))).toBe(false);
		const one = { x0: 0, x1: 1, z0: 0, z1: 1, y0: 0, y1: 5 };
		expect(isRunAct(fell([{ ...one, slope: { side: 'up', drop: 1 } }]))).toBe(false);
		expect(isRunAct(fell(Array.from({ length: 65 }, () => one)))).toBe(false);
	});

	it('what the street broke is no act any more, and off the wire it is refused (#2425)', () => {
		expect(ACTS).not.toContain('through');
		expect(isRunAct({ kind: 'through', craft: [1400], lead: [] })).toBe(false);
	});

	it('refuses an act of the wrong shape', () => {
		for (const bad of [
			null,
			{ kind: 'amend' },
			{ kind: 'collect' },
			{ kind: 'through', craft: [1], lead: ['x'] },
			{ kind: 'through', craft: [Infinity], lead: [] },
			{ kind: 'fell', building: 1, box: { x0: 0 } }
		])
			expect(isRunAct(bad)).toBe(false);
		expect(isRunAct({ kind: 'suspend' })).toBe(true);
	});
});

/**
 * main.ts's frame, headless (#1604): the frame goes through `screenFrame`, the
 * same call main.ts makes, which ticks the hit-stop and gives the sim its
 * frame time; the fixed step runs on it, a hard hit starts the hit-stop, and
 * the MIA screen runs. Both are the screen's only: the sim's frame time is the
 * pause's and the suspend's, nothing else, so the run is the same with them
 * on or off. `stopAt` is a hard shield hit's frame (the hit-stop alone, no
 * kill), `killAt` the killing blow's.
 */
function play(
	start: Run,
	frames: number,
	effects: boolean,
	at: { killAt?: number; stopAt?: number } = {}
) {
	const level: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false })
	};
	let run = start;
	let acc = createAccumulator();
	let stop = createHitStop();
	let held = 0;
	const clocks: number[] = [];
	for (let f = 0; f < frames; f++) {
		const frame = screenFrame(stop, STEP_MS, { paused: false, held: false, discard: false });
		stop = frame.stop;
		if (frame.holdFrame) held++;
		acc = advance(acc, frame.simMs);
		for (let i = 0; i < acc.steps; i++) {
			const step = stepRun(run, level, rules);
			run = step.run;
			if (effects && (step.hit || step.death?.mia))
				stop = startHitStop(stop, { strength: 1 }, defaultHitStopTuning, false);
		}
		if (effects && f === at.stopAt)
			stop = startHitStop(stop, { strength: 1 }, defaultHitStopTuning, false);
		if (f === at.killAt) {
			run = killShot(run, rules, { x: 0, y: 2, z: 20 });
			if (effects) stop = startHitStop(stop, { strength: 1 }, defaultHitStopTuning, false);
		}
		clocks.push(run.clock);
	}
	return { run, clocks, held };
}

describe('hit-stop and the MIA slow motion are the screen’s only (#1604, #1553 B)', () => {
	const start = (): Run => createRun(rules, 'chase', 150);

	it('during a hit-stop the sim clock and the intruder keep advancing at full rate', () => {
		// A hard hit, not a kill: the run is not frozen, so the intruder moves on under the held frame.
		const on = play(start(), 30, true, { stopAt: 5 });
		const off = play(start(), 30, false);
		// The frame held for the freeze, and the sim did not.
		expect(on.held).toBeGreaterThan(0);
		on.clocks.forEach((c, f) => expect(c - start().clock).toBeCloseTo((f + 1) * STEP_MS, 6));
		expect(on.run.lead?.position).not.toEqual(start().lead?.position);
		expect(on.run.lead?.position).toEqual(off.run.lead?.position);
		expect(on.run.clock).toBe(off.run.clock);
	});

	it('during the MIA slow motion the sim clock runs at full rate, and the world steps a full step', () => {
		const frames = 60 * 3;
		const { run, clocks } = play(start(), frames, true, { killAt: 0 });
		const atMs = run.death.mia!.atMs;
		clocks.forEach((c, f) => expect(c - start().clock).toBeCloseTo((f + 1) * STEP_MS, 6));
		// One second of frames is one second of the run since the blow: no slow clock.
		const second = clocks[60]! - atMs;
		expect(second).toBeCloseTo(60 * STEP_MS, 6);
		const at = (ms: number): Run => ({ ...run, clock: atMs + ms });
		expect(msSinceMia(at(second).death, at(second).clock)).toBeCloseTo(1000, 6);
		// The destructible world steps a full step through the slow blow, then holds.
		expect(worldStepMs(at(MIA_TIMELINE.slowMs - 1), rules)).toBe(STEP_MS);
		expect(worldStepMs(at(MIA_TIMELINE.slowMs), rules)).toBe(0);
		// The retry comes when it came in real time before: 1.85 s after the blow.
		expect(canRetry(run.death, atMs + 1800, DEATH)).toBe(false);
		expect(canRetry(run.death, atMs + 1850, DEATH)).toBe(true);
	});

	it('the same seed and inputs give the same run with the effects on or off', () => {
		const on = play(start(), 240, true, { stopAt: 60, killAt: 120 });
		const off = play(start(), 240, false, { stopAt: 60, killAt: 120 });
		expect(on.held).toBeGreaterThan(0);
		expect(off.held).toBe(0);
		expect(on.run).toEqual(off.run);
		expect(on.clocks).toEqual(off.clocks);
	});
});

// #2059: a pilot on a building's lower roof (a podium's terrace, a stepped
// tower's setback, a slanted roof's low edge) stands on it, not in it, so the
// collapse spares them as it spares one on the top roof. The shipped city.
describe('a collapse and the roof under the pilot (#2059)', () => {
	const shipped = simCity.cityLayout('', 42);
	const afoot = (at: Vec3): Run =>
		({
			...createRun(rules, 'chase', 0),
			foot: onFootCode.createPilot(at, 0)
		}) as Run;
	const fell = (run: Run, id: number) =>
		applyAct(run, rules, { kind: 'fell', building: id, box: fallenBox(shipped, id)! });
	const covers = (p: Part, x: number, z: number) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1;
	/** A spot well inside part `low`'s box roof that no taller part stands over, or null. */
	const lowSpot = (b: Building, low: Part): { x: number; z: number } | null => {
		for (let i = 1; i < 10; i++)
			for (let j = 1; j < 10; j++) {
				const x = low.x0 + ((low.x1 - low.x0) * i) / 10;
				const z = low.z0 + ((low.z1 - low.z0) * j) / 10;
				if (b.parts.every((p) => p === low || p.y1 <= low.y1 || !covers(p, x, z))) return { x, z };
			}
		return null;
	};
	const stepped = shipped.buildings.flatMap((b, id) => {
		const top = Math.max(...b.parts.map((p) => p.y1));
		const low = b.parts.find((p) => p.shape === 'box' && p.y1 < top - 2);
		const at = low && lowSpot(b, low);
		return low && at ? [{ id, low, at, top }] : [];
	});

	it('spares the pilot on a lower box roof, and still kills the one inside it', () => {
		expect(stepped.length).toBeGreaterThan(20);
		for (const { id, low, at } of stepped) {
			expect(fell(afoot({ ...at, y: low.y1 }), id).death.mia, `building ${id}`).toBeNull();
			expect(fell(afoot({ ...at, y: low.y1 - 3 }), id).death.mia, `building ${id}`).not.toBeNull();
		}
	});

	it("spares the pilot on a slanted roof's low edge", () => {
		const wedges = shipped.buildings.flatMap((b, id) =>
			b.parts.filter((p) => p.slope && p.slope.drop > 2).map((p) => ({ id, p }))
		);
		expect(wedges.length).toBeGreaterThan(0);
		for (const { id, p } of wedges) {
			const sl = p.slope!;
			const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
			const edge = { x0: p.x0 + 0.5, x1: p.x1 - 0.5, z0: p.z0 + 0.5, z1: p.z1 - 0.5 }[sl.side];
			const at = sl.side[0] === 'x' ? { x: edge, z: mid.z } : { x: mid.x, z: edge };
			const roof = topAt(p, at.x, at.z);
			const over = shipped.buildings[id]!.parts.some(
				(q) => q !== p && q.y1 > roof && covers(q, at.x, at.z)
			);
			if (over) continue;
			expect(fell(afoot({ ...at, y: roof }), id).death.mia, `building ${id}`).toBeNull();
		}
	});
});
