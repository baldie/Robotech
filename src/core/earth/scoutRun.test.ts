// The Scout in a run of the Earth town (#2895): one there, it can kill, and be killed.
import { describe, expect, it } from 'vitest';
import {
	INVID_ALERT,
	INVID_ALERT_IDLE,
	stepInvidAlert,
	unvoicedSpotted,
	type InvidAlertPlay
} from '../audio/invidAlert';
import { DAMAGE } from '../combat/damage';
import { clearLine } from '../guide/alert';
import type { Vec3 } from '../math';
import { bodyAt } from '../playerMode';
import { stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { applyHit, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { isHurt } from './homePlans';
import { homesOf } from './homes.checks';
import { SCOUT, scoutAt, type Scout } from './scout';
import { apart, dataOf, townOf } from './scout.checks';
import { skyOf } from './scoutFly';

// The main street open from end to end: no barricade (#3270) to run into.
const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${more}`), code, { sim });
const rules = rulesFor();
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const STAND = hands();
const FORWARD = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });
const JOG = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });

function play(run: Run, ticks: number, input: RunInput, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
		if (run.death.mia) break;
	}
	return steps;
}
/** The pilot on the main street with the Scout down it, looking at them. */
function met(off = 35): Run {
	const run = placePilot(begin(), rules, { x: -20, y: 0, z: 0 }, 0);
	return { ...run, scouts: [scoutAt(world, { x: -20 - off, z: 0 }, Math.PI / 2)] };
}
const hitFor = (id: number, damage: number, more = {}) => ({
	victim: { kind: 'scout' as const, id },
	damage,
	...more
});

describe('a run of the Earth town with an Invid Scout in it (#2895)', () => {
	it('has one, on its feet and on the move; `?scout=off` has none', () => {
		const run = begin();
		expect(run.scouts).toHaveLength(1);
		const after = play(run, 120, STAND).at(-1)!.run.scouts![0]!;
		expect(after.walked).toBeGreaterThan(5);
		expect(begin(rulesFor('&scout=off')).scouts).toBeUndefined();
	});

	it('ends the run after three swipes, and the camera has its killer to turn to', () => {
		const steps = play(met(), 60 * 15, STAND);
		const end = steps.at(-1)!;
		expect(steps.filter((s) => s.death?.pilot)).toHaveLength(2);
		expect(end.death?.mia).toBe(true);
		const { mia } = end.run.death;
		expect(mia?.afoot).toBe(true);
		expect(mia?.from).toEqual(end.run.scouts![0]!.position);
		// Everybody hears it find them, once, and its feet all the way.
		const told = steps.flatMap((s, k) =>
			stepEvents('solo', k ? steps[k - 1]!.run : met(), s, rules).filter((e) => e.kind === 'scouts')
		);
		expect(told.length).toBeGreaterThan(5);
		expect(steps.filter((s) => s.scouts?.spotted)).toHaveLength(1);
	});

	it('is drawn standing still once it has killed a pilot on the run, not between two steps', () => {
		// Jogging away down the street (#3417: at a sprint they would get clear), so it is still moving as its claw lands.
		const from = placePilot(met(8), rules, { x: -20, y: 0, z: 0 }, Math.PI / 2);
		const last = play(from, 60 * 12, JOG).at(-1)!.run;
		expect(last.death.mia).not.toBeNull();
		const [killer] = last.scouts!;
		expect(apart(killer!.before.position, killer!.position)).toBeGreaterThan(0.05);
		const [held] = stepRun(last, STAND, rules).run.scouts!;
		expect(held!.position).toEqual(killer!.position);
		expect(held!.before).toEqual({ position: killer!.position, heading: killer!.heading });
	});

	it('is solid: a pilot runs up against it, not through it', () => {
		const run = placePilot(begin(), rules, { x: -20, y: 0, z: 0 }, -Math.PI / 2);
		const down: Scout = scoutAt(world, { x: -26, z: 0 }, -Math.PI / 2);
		// Held where it stands, its back to them.
		let now: Run = { ...run, scouts: [down] };
		for (let t = 0; t < 120; t++) now = { ...stepRun(now, FORWARD, rules).run, scouts: [down] };
		expect(now.foot!.position.x).toBeGreaterThan(-26 + 1.6);
		expect(now.foot!.position.x).toBeLessThan(-22);
	});

	it('is hurt by a hit, and killed by enough of them: it stops, and is in nobody’s way', () => {
		const run = met();
		const { id, health } = run.scouts![0]!;
		const once = applyHit(run, hitFor(id, DAMAGE.round), rules);
		expect(once.events).toEqual(['hit']);
		expect(once.run.scouts![0]!.health.left).toBeCloseTo(health.max - DAMAGE.round);
		expect(run.scouts![0]!.health.left).toBe(health.max);
		const dead = applyHit(once.run, hitFor(id, health.max), rules);
		expect(dead.events).toEqual(['killed']);
		const steps = play(dead.run, 60 * 6, STAND);
		expect(
			steps.filter((s) => s.scouts?.down),
			'said once'
		).toHaveLength(1);
		const end = steps.at(-1)!.run;
		expect(end.death.mia).toBeNull();
		expect(apart(end.scouts![0]!.position, run.scouts![0]!.position)).toBe(0);
		// Nobody there by that name: nothing is hit.
		expect(applyHit(run, hitFor(99, 5), rules).run).toBe(run);
	});

	it('shot from out of its sight, goes to where the shot came from', () => {
		const shooter = { x: 90, y: 0, z: 0 };
		const run: Run = {
			...placePilot(begin(), rules, { x: 180, y: 0, z: 100 }, 0),
			scouts: [scoutAt(world, { x: 20, z: 0 }, -Math.PI / 2)]
		};
		const struck = applyHit(run, hitFor(1, DAMAGE.round, { shooter }), rules).run;
		expect(struck.scouts![0]!.alert).toMatchObject({ state: 'heard', at: shooter });
		const near = play(struck, 60 * 14, STAND).map((s) =>
			apart(s.run.scouts![0]!.position, shooter)
		);
		expect(Math.min(...near)).toBeLessThan(2);
	});

	// The mesa's front corners are cut off (#3120): bare sand, which a pilot can stand on.
	it.each([
		{ x: -708, z: -56, from: { x: -672, z: -76 } },
		{ x: -708, z: 47, from: { x: -672, z: 65 } },
		// ...and in the notch where a rib meets the rock, on the front and on the side.
		{ x: -698, z: 16, from: { x: -672, z: 16 } },
		{ x: -741, z: -55, from: { x: -741, z: -85 } }
	])('reaches a pilot stood by the mesa at ($x, $z)', ({ x, z, from }) => {
		const placed = placePilot(begin(), rules, { x, y: 0, z }, 0);
		const heading = Math.atan2(x - from.x, z - from.z);
		const run: Run = { ...placed, scouts: [scoutAt(world, from, heading)] };
		const steps = play(run, 1800, STAND);
		const firstHit = steps.findIndex((s) => s.death?.pilot || s.death?.mia);
		expect(firstHit, 'the Scout reached them').toBeGreaterThan(0);
		const stood = steps[firstHit - 1]!.run.foot!.position;
		expect(apart(stood, { x, z }), 'the pilot stood there before the first swipe').toBeLessThan(
			0.5
		);
		const near = Math.min(...steps.map((s) => apart(s.run.scouts![0]!.position, stood)));
		expect(near, 'how near it came').toBeLessThan(SCOUT.claw.reach);
		expect(steps.at(-1)!.run.death.mia?.afoot).toBe(true);
	});

	// #3301: the roof is no safe place from one that has seen you there.
	it('gets a pilot up on a roof, in a run', () => {
		// At the edge of a low roof on the main street, one across the street looking up at them.
		const sky = skyOf(sim.layout, sim.world);
		const [{ up, from }] = sim.layout.buildings
			.map(({ lot, parts, prefab }, id) => ({ lot, id, low: !prefab && parts[0]!.y1 < 5 }))
			.concat(
				homesOf(sim.layout.buildings)
					.filter(({ id }) => !isHurt(id))
					.map(({ b, building }) => ({ lot: b.lot, id: building, low: true }))
			)
			.filter(({ lot, low }) => low && Math.min(Math.abs(lot.z0), Math.abs(lot.z1)) < 25)
			.flatMap(({ lot, id }) => {
				const side = lot.z0 > 0 ? 1 : -1;
				const x = (lot.x0 + lot.x1) / 2;
				const z = (side > 0 ? lot.z0 : lot.z1) + side * 3;
				const roof = sky.roof(id);
				if (!roof || roof.surface(x, z) < 3.4) return [];
				const up = { x, y: roof.surface(x, z), z };
				const from = { x: x - 12, y: 0, z: 0 };
				const eye = { ...from, y: SCOUT.eye };
				return clearLine(world.sight, eye, { ...up, y: up.y + 1.4 }) ? [{ up, from }] : [];
			}) as [{ up: Vec3; from: Vec3 }];
		const heading = Math.atan2(up.x - from.x, up.z - from.z);
		const run = placePilot(begin(), rules, up, 0);
		const steps = play({ ...run, scouts: [scoutAt(world, from, heading)] }, 60 * 30, STAND);
		const end = steps.at(-1)!.run;
		expect(steps.some((s) => s.run.scouts![0]!.flight?.phase === 'air')).toBe(true);
		expect(end.death.mia?.afoot).toBe(true);
		expect(end.foot!.position.y).toBeGreaterThan(3);
		// Heard as its ball begins to swell, once a flight, before its feet leave the ground.
		const lifts = steps.filter((s) => s.scouts?.lifts?.length);
		expect(lifts).toHaveLength(1);
		expect(lifts[0]!.scouts!.lifts![0]!.y).toBeCloseTo(0, 1);
	});
});

describe('a crowd at a house (#3417)', () => {
	it('never brings it down, however many claw at it: a pilot indoors has walls round them', () => {
		// Sixteen round a two-storey house near the middle, all after somebody inside it.
		const [id, house] = [...sim.layout.buildings.entries()]
			.filter(([, b]) => !b.prefab && b.parts[0]!.y1 === 8)
			.sort(([, a], [, b]) => Math.abs(a.lot.x0) - Math.abs(b.lot.x0))[0]!;
		const { x0, x1, z0, z1 } = house.lot;
		const middle = { x: (x0 + x1) / 2, y: 0, z: (z0 + z1) / 2 };
		const reach = Math.max(x1 - x0, z1 - z0) / 2 + 5;
		let run: Run = {
			...placePilot(begin(), rules, { x: 0, y: 0, z: 560 }, 0),
			scouts: Array.from({ length: 16 }, (_, k) => {
				const a = (k / 16) * 2 * Math.PI;
				const spot = { x: middle.x + Math.sin(a) * reach, z: middle.z + Math.cos(a) * reach };
				const s = scoutAt(world, spot, a + Math.PI, k + 1);
				return { ...s, alert: { ...s.alert, state: 'spotted' as const, at: middle } };
			})
		};
		const before = JSON.stringify(run.broken);
		let claws = 0;
		for (let t = 0; t < 60 * 20; t++) {
			// Kept sure of where they are, and swinging.
			const scouts = run.scouts!.map((s) => ({
				...s,
				alert: { ...s.alert, state: 'spotted' as const, at: middle, unseenMs: 0 },
				claw: s.claw ?? { phase: 'raise' as const, ms: 0 }
			}));
			run = stepRun({ ...run, scouts }, STAND, rules).run;
			claws += run.scouts!.filter((s) => s.claw?.phase === 'swipe').length;
		}
		expect(claws).toBeGreaterThan(100);
		// Wrecked, and it stops there (#3418): short of its last leg, what glass it had still in.
		const { hp, level, lastLegAt, rumbleAt } = run.ruins!.buildings.hurt[id]!;
		expect([level, lastLegAt, rumbleAt], `house ${id}`).toEqual([3, undefined, undefined]);
		expect(hp).toBeCloseTo(12.8);
		expect(JSON.stringify(run.broken)).toBe(before);
	});
});

describe('grouped, distance-attenuated Invid alerts in a real Earth run (#3692)', () => {
	function collectAlerts(run: Run, ticks: number): InvidAlertPlay[] {
		let state = INVID_ALERT_IDLE;
		const plays: InvidAlertPlay[] = [];
		for (let t = 0; t < ticks && !run.death.mia; t++) {
			const step = stepRun(run, STAND, rules);
			run = step.run;
			const spotted = step.scouts?.spotted ?? [];
			const pos = bodyAt(run);
			const ear = {
				eye: pos,
				target: { x: pos.x - 1, y: pos.y, z: pos.z },
				up: { x: 0, y: 1, z: 0 }
			};
			const out = stepInvidAlert(state, run.clock, spotted, pos, ear);
			state = out.state;
			if (out.play) plays.push(out.play);
		}
		return plays;
	}

	it('attenuates a lone Scout with distance, groups simultaneous and staggered squads by nearest distance, and alerts again on a later encounter', () => {
		const pilot = { x: -20, y: 0, z: 0 };
		const base = placePilot(begin(), rules, pilot, 0);
		const facingAt = (off: number, z: number, id: number) =>
			scoutAt(world, { x: pilot.x - off, z }, Math.PI / 2, id);

		// 1. Lone Scout at near vs far distance.
		const nearPlays = collectAlerts({ ...base, scouts: [facingAt(15, 0, 1)] }, 90);
		const farPlays = collectAlerts({ ...base, scouts: [facingAt(55, 0, 1)] }, 90);
		expect(nearPlays).toHaveLength(1);
		expect(farPlays).toHaveLength(1);
		expect(nearPlays[0]!.scale).toBeGreaterThan(farPlays[0]!.scale);

		// 2. Group alerting simultaneously: one shared alert, volume matches lone nearest Scout.
		const group = [facingAt(55, -2, 1), facingAt(35, 2, 2), facingAt(15, 0, 3)];
		const groupPlays = collectAlerts({ ...base, scouts: group }, 90);
		expect(groupPlays).toHaveLength(1);
		expect(groupPlays[0]!.scale).toBeCloseTo(nearPlays[0]!.scale, 2);

		// 3. Mixed-distance group alerting in quick succession (distant spots slightly before nearby).
		const farFirst = facingAt(55, -2, 1);
		const staggered = [
			{ ...farFirst, alert: { ...farFirst.alert, sees: true, seeMs: 50 } },
			facingAt(15, 0, 2)
		];
		const staggeredPlays = collectAlerts({ ...base, scouts: staggered }, 90);
		expect(staggeredPlays).toHaveLength(1);
		expect(staggeredPlays[0]!.scale).toBeCloseTo(nearPlays[0]!.scale, 2);

		// 4. Later encounter after cooldown still produces an alert.
		let run: Run = { ...base, scouts: [facingAt(45, 0, 1)] };
		let state = INVID_ALERT_IDLE;
		const plays: InvidAlertPlay[] = [];
		const stepOne = () => {
			const step = stepRun(run, STAND, rules);
			run = step.run;
			const spotted = step.scouts?.spotted ?? [];
			const pos = bodyAt(run);
			const out = stepInvidAlert(state, run.clock, spotted, pos, null);
			state = out.state;
			if (out.play) plays.push(out.play);
		};
		for (let t = 0; t < 90; t++) stepOne();
		expect(plays).toHaveLength(1);
		// Wait past the shared cooldown, then encounter a fresh Scout.
		run = { ...run, scouts: [] };
		const waitTicks = Math.ceil((INVID_ALERT.cooldownMs + 200) / (1000 / 60));
		for (let t = 0; t < waitTicks; t++) stepOne();
		run = { ...run, scouts: [facingAt(35, 0, 2)] };
		for (let t = 0; t < 90; t++) stepOne();
		expect(plays).toHaveLength(2);
	});

	it('tells where a bunched pack spotted them as its notices do, so none sounds twice under ?invidvoice', () => {
		const base = placePilot(begin(), rules, { x: -20, y: 0, z: 0 }, 0);
		// Closer together than `SCOUT.apart.least`: pushed apart on the tick they spot the pilot.
		const pack = [-0.3, 0, 0.3].map((z, k) => scoutAt(world, { x: -40, z }, Math.PI / 2, k + 1));
		const found = play({ ...base, scouts: pack }, 90, STAND).filter((s) => s.scouts?.spotted);
		expect(found.flatMap((s) => s.scouts!.spotted!)).toHaveLength(3);
		for (const { scouts, invidActs, run } of found) {
			const near = run.scouts!.map((s) => apart(s.position, run.scouts![1]!.position));
			expect(Math.max(...near), 'still bunched').toBeLessThan(SCOUT.apart.least);
			expect(unvoicedSpotted(scouts!.spotted!, invidActs ?? [])).toEqual([]);
		}
	});
});
