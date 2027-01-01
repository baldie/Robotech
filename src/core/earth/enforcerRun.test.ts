// An Enforcer in a run of the Earth town (#3426): when it comes, what is felt of it, and what its beam does.
import { describe, expect, it } from 'vitest';
import { footprintOf } from '../city/ruin';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { applyHit, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { armoured } from './armourJump.checks';
import { ENFORCER, enforcerAt, FRESH, LIGHTS_MS, type EnforcerMind } from './enforcer';
import { outOf } from './enforcerBody';
import { beamLine } from './enforcerBeam';
import { scoutAt, scoutUp, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { tremorFelt } from './tremors';
import {
	blackCount,
	enforcerCount,
	invidCount,
	greenCount,
	pinkCount,
	soldierCount,
	trooperCount
} from './waveCounts';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const { layout } = world;
const rulesFor = (words: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const begin = (r: RunRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [], draw: 3 });
const rules = rulesFor('');
const isOne = (s: Scout) => s.kind === 'enforcer';
const STILL = hands();
const WALKS = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
const WEST = -Math.PI / 2;

function play(run: Run, seconds: number, r = rules, input: RunInput = STILL) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
/** The pilot at `p`, the Invid `scouts`. */
const met = (p: Vec3, scouts: readonly Scout[], yaw = 0): Run => ({
	...placePilot(begin(rules), rules, p, yaw),
	scouts
});
/** One with its beam just coming on, from `p` at `aim`. */
function firing(p: { x: number; z: number }, aim: Vec3, id = 50): Scout {
	const s = enforcerAt(world, p, Math.atan2(aim.x - p.x, aim.z - p.z), id);
	const line = beamLine(world, outOf(s, ENFORCER.muzzle), { ...aim, y: aim.y + ENFORCER.at });
	const enforcer: EnforcerMind = { ...FRESH, phase: 'beam', aim, line };
	return { ...s, enforcer };
}
/** The pilot at the wheel of a car, stood at `p`. */
function driving(p: Vec3): Run {
	const kit = rules.drive!;
	const car = kit.cars.find((c) => !kit.tuning.classes[c.cls].bike)!;
	const run = begin(rules);
	const boarded = kit.code.boardCar({ car, runs: true }, run.cars, kit.tuning);
	const drive = { ...boarded, ...p, heading: 0 };
	const foot = kit.code.seatedPilot(run.foot!, drive, kit.code.STILL, rules.foot!.tuning);
	return { ...run, foot, footBefore: foot, drive };
}
const HOUSE = layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
const plan = footprintOf(layout.buildings[HOUSE]!);
const mid = { x: (plan.x0 + plan.x1) / 2, z: (plan.z0 + plan.z1) / 2 };
const SAND = at(0, 420);

describe('when it comes (#3426)', () => {
	it('is one, in wave 6 by default, with Scouts alone in that one, then in every endless wave; none with ?bigger=off (#4358)', () => {
		const counts = Array.from({ length: 40 }, (_, k) => enforcerCount(k));
		expect(counts.slice(0, 16)).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 2, 2, 2, 2, 0]);
		expect(Math.max(...counts)).toBe(2);
		expect([soldierCount(5), trooperCount(5)]).toEqual([0, 0]);
		// None in the seventh and eighth, the Royal Command Battloids' own; all kinds together in the eleventh.
		for (const wave of [5, 6, 7, 8, 9, 11]) {
			const all = begin(rulesFor(`&at=chase&wave=${wave}`)).scouts!;
			expect(all).toHaveLength(invidCount(wave - 1));
			expect(all.filter(isOne), `wave ${wave}`).toHaveLength(enforcerCount(wave - 1));
			expect(all.filter((s) => s.royal)).toHaveLength(
				pinkCount(wave - 1) + greenCount(wave - 1) + blackCount(wave - 1)
			);
			expect(all.filter((s) => s.kind === 'soldier')).toHaveLength(soldierCount(wave - 1));
			expect(all.filter((s) => s.trooper)).toHaveLength(trooperCount(wave - 1));
		}
		expect(begin(rulesFor('&at=chase&wave=6&bigger=off')).scouts!.some(isOne)).toBe(false);
	});

	it('Meet one now puts one in the first wave with a few Scouts, off the score', () => {
		const guests = begin(rulesFor('&at=chase&bigger=enforcer')).scouts!.filter((s) => s.guest);
		expect(guests.filter(isOne)).toHaveLength(1);
		expect(guests.length).toBeGreaterThan(2);
	});

	it('comes down out of the sky, shakes the ground as it lands, and walks in', () => {
		const r = rulesFor('&at=chase&wave=6');
		const { run, steps } = play({ ...begin(r), drive: undefined } as unknown as Run, 48, r);
		const lands = steps.flatMap((s) => s.tremors ?? []).filter((t) => t.kind === 'land');
		expect(lands.some((t) => t.who === 'enforcer')).toBe(true);
		const one = run.scouts!.find(isOne);
		expect(one?.flight).toBeUndefined();
		expect(one?.walked).toBeGreaterThan(4);
	});
});

describe('what is felt of it (#3426)', () => {
	it('every step shakes the ground from streets away, before it can be seen, and harder as it comes', () => {
		const feel = (off: number) => {
			const run = met(SAND, [enforcerAt(world, { x: off, z: SAND.z }, WEST, 50)]);
			const { steps } = play(run, 6);
			return Math.max(...steps.map((s) => tremorFelt(s.run, SAND, s.tremors)));
		};
		const [far, near] = [feel(150), feel(60)];
		expect(far).toBeGreaterThan(0.02);
		expect(near).toBeGreaterThan(far);
		const { steps } = play(met(SAND, [enforcerAt(world, { x: 150, z: SAND.z }, WEST, 50)]), 10);
		const feet = steps.flatMap((s) => s.scouts?.heavy?.steps ?? []);
		expect(feet.length).toBeGreaterThan(5);
		// None of them is a Scout's.
		expect(steps.some((s) => s.scouts?.steps)).toBe(false);
	});

	it('its beam shakes it for as long as it is on, by the spot it hits', () => {
		const aim = at(0, 0);
		const run = met(at(4, 6), [firing({ x: 50, z: 0 }, aim)]);
		const { steps } = play(run, 4);
		const shook = steps.filter((s) => tremorFelt(s.run, at(4, 6), s.tremors) > 0.4);
		expect(shook.length * STEP_MS).toBeCloseTo(ENFORCER.beam.beamMs, -2);
	});
});

describe('what its beam does (#3426)', () => {
	/** Down across the house, from out in front of it, at somebody behind it. */
	const front = { x: mid.x, z: plan.z0 - 25 };
	const behind = at(mid.x, plan.z1 + 3);
	it('puts down whoever is in it, and not from behind a house, which takes it for them (#4293)', () => {
		const open = play(met(at(0, 0), [firing({ x: 40, z: 0 }, at(0, 0))]), 1);
		expect(open.run.death.mia).not.toBeNull();
		expect(open.steps.at(-1)!.death?.mia).toBe(true);
		const { run } = play(met(behind, [firing(front, behind)]), 1);
		expect(run.death.mia).toBeNull();
		expect(run.ruins?.buildings.hurt[HOUSE]?.hp).toBeLessThan(80);
	});

	it('brings the house down by the damage done: one untouched stands a whole one, one burning badly does not, and there is time to get out', () => {
		const whole = play(met(SAND, [firing(front, behind)]), 3).run;
		const hp = whole.ruins?.buildings.hurt[HOUSE]?.hp ?? 80;
		expect(80 - hp).toBeGreaterThan(38);
		expect(hp).toBeGreaterThan(0);
		// Again, the same house as it is now.
		const { steps } = play({ ...whole, scouts: [firing(front, behind)] }, 24);
		const events = steps.flatMap((s) =>
			(s.ruins?.events ?? []).flatMap((e) =>
				e.building === HOUSE ? [{ ...e, t: s.run.clock / 1000 }] : []
			)
		);
		const last = events.find((e) => e.stage === 'lastLeg')!.t;
		const falls = events.find((e) => e.kind === 'fall')!.t;
		expect(falls - last).toBeGreaterThan(13.5);
		expect(events.some((e) => e.kind === 'wounded')).toBe(true);
	});

	it('breaks the glass it goes in by', () => {
		const pane = rules.windows!.all.find(
			(p) => Number.parseInt(p.id, 10) === HOUSE && p.out[1] < -0.9
		)!;
		const from = { x: pane.x, z: pane.z - 22 };
		const aim = at(pane.x, pane.z + 8);
		// Its third light on, and about to go.
		const s = firing(from, aim);
		const enforcer = { ...s.enforcer!, phase: 'lights' as const, ms: LIGHTS_MS, line: null };
		const { steps } = play(met(SAND, [{ ...s, enforcer }]), 1);
		expect(steps.flatMap((s) => s.glass?.broke ?? []).length).toBeGreaterThan(0);
	});

	it('clears its own side out of the way, and hurts no one clear of it', () => {
		const row = [20, 14, 8].map((x, k) => scoutAt(world, { x, z: 0 }, 0, k + 1));
		const clear = scoutAt(world, { x: 14, z: 12 }, 0, 9);
		const s = firing({ x: 45, z: 0 }, at(5, 0));
		const { run } = play(met(SAND, [...row, clear, s]), 1);
		const up = run.scouts!.filter(scoutUp).map((o) => o.id);
		expect(up).toContain(9);
		expect(up).toContain(50);
		expect(up.filter((id) => id < 4).length).toBeLessThan(3);
	});

	it('takes the armour, or a car somebody drives, a hit at a time, not all of it at once', () => {
		for (const at0 of [armoured(rules, 0, 0, 0), driving(at(0, 0))]) {
			const whole = at0.drive!.health;
			const { steps } = play({ ...at0, scouts: [firing({ x: 45, z: 0 }, at(0, 0))] }, 1);
			const lost = (s: number) => whole - steps[Math.round(s * 60)]!.run.drive!.health;
			expect(lost(0.1), at0.drive!.cls).toBe(1);
			expect(lost(0.6), at0.drive!.cls).toBe(1);
			expect(lost(0.9), at0.drive!.cls).toBe(2);
		}
	});
});

describe('the beam that is drawn, when it hits them in front of a house (#4308)', () => {
	/** Two metres out from the front wall, the beam on its way into it. */
	const out = at(mid.x, plan.z0 - 2);
	const one = () => firing({ x: mid.x, z: plan.z0 - 25 }, out);
	/** How far into the house the line the view draws goes, past the face of the wall (m). */
	const past = (run: Run) => run.scouts!.find(isOne)!.enforcer!.line!.to.z - plan.z0;
	const onWall = (run: Run) => expect(Math.abs(past(run))).toBeLessThan(0.3);

	it('would go on into the house, if nothing stopped it', () => {
		expect(one().enforcer!.line!.to.z - plan.z0).toBeGreaterThan(1);
	});

	it('ends on the wall as it puts down the pilot, and a second after', () => {
		let { run } = play(met(out, [one()]), 1);
		expect(run.death.mia).not.toBeNull();
		onWall(run);
		for (let t = 0; t < 60; t++) run = stepRun(run, STILL, rules).run;
		onWall(run);
	});

	it.each(['car', 'armour'] as const)(
		'ends on the wall at every step, each hit on the %s too',
		(what) => {
			const on = what === 'car' ? driving(out) : armoured(rules, out.x, out.z, 0);
			const { steps } = play({ ...on, scouts: [one()] }, 1);
			const health = [on, ...steps.map((s) => s.run)].map((r) => r.drive!.health);
			expect(health.filter((h, k) => k > 0 && h < health[k - 1]!).length).toBe(2);
			for (const s of steps) onWall(s.run);
		}
	);
});

describe('beating it (#3426)', () => {
	it('is not done with the Cyclone’s saddle gun, which hurts no Invid, from behind or in front', () => {
		const more = '&bigger=waves';
		const r = buildCityRules(dataOf(5, more), code, { sim: townOf(5, more).sim });
		const start = startRun(r, { from: 'deck', speed: 0, stages: [] });
		const left = start.cars![0]!;
		const on = stepRun(placePilot(start, r, { x: left.x, y: 0, z: left.z - 0.9 }, 0), use, r).run;
		expect(on.drive?.cls).toBe('cyclone');
		for (const facing of [0, Math.PI]) {
			// Straight ahead of the saddle, one leg in the line of it.
			const drive = { ...on.drive!, x: 1.7, y: 0, z: SAND.z, heading: 0, vx: 0, vz: 0 };
			const foot = { ...on.foot!, yaw: 0, facing: 0, pitch: 0 };
			const one = enforcerAt(world, { x: 0, z: SAND.z + 14 }, facing, 50);
			const run = { ...on, drive, foot, scouts: [one] };
			const { run: after, steps } = play(run, 1, r, hands({ shoot: () => true }));
			expect(steps.filter((s) => s.blaster?.shot?.lands === 'target').length).toBeGreaterThan(1);
			expect(after.scouts![0]!.health.left).toBe(ENFORCER.health);
		}
	});

	it('is worth ten of a Scout to the score, and counted once', () => {
		const r = rulesFor('&at=chase&wave=6');
		const run = begin(r);
		const one = run.scouts!.find(isOne);
		expect(one).toBeDefined();
		const landed = { ...enforcerAt(world, { x: 0, z: 0 }, 0, one!.id) };
		const near: Run = { ...run, scouts: [landed, ...run.scouts!.filter((s) => s !== one)] };
		const hit = { victim: { kind: 'scout' as const, id: one!.id }, damage: ENFORCER.health };
		const { run: after } = play(applyHit(near, hit, r).run, 0.5, r);
		expect(after.waves!.kills).toBe(1);
		expect(after.waves!.scouts ?? 0).toBe(0);
		expect(after.waves!.worth).toBe(ENFORCER.health);
	});

	it('the hand blaster does it from behind, slowly', () => {
		// Behind it, its beam on and nobody near its front: every shot goes in the back.
		let run = met(at(74, 0), [firing({ x: 62, z: 0 }, at(20, 0))], WEST);
		run = { ...run, foot: { ...run.foot!, pitch: 0.42 } };
		const shoot = hands({ shoot: () => true });
		const { run: after, steps } = play(run, 2, rules, shoot);
		const shots = steps.filter((s) => s.blaster?.shot).length;
		expect(shots).toBeGreaterThan(3);
		const lost = ENFORCER.health - after.scouts![0]!.health.left;
		expect(lost / shots).toBeGreaterThan(1);
		expect(lost).toBeLessThan(ENFORCER.health / 3);
	});

	it('is solid, and has the others keep out from under it', () => {
		const one = enforcerAt(world, { x: 0, z: SAND.z + 8 }, Math.PI, 50);
		const { run } = play(met(at(1.7, SAND.z), [one]), 2.5, rules, WALKS);
		expect(run.foot!.position.z).toBeLessThan(SAND.z + 7.5);
		const pair = met(at(0, -420), [one, scoutAt(world, { x: 3, z: SAND.z + 9 }, 0, 2)]);
		const [a, b] = play(pair, 1.5).run.scouts!;
		expect(apart(a!.position, b!.position)).toBeGreaterThan(5);
	});
});
