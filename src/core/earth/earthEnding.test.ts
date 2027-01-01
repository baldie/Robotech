// Earth's ending and endless climb (#3411), written test-first on the sim clock:
// win after the last wave (the eighth, #4358), finish or go endless keeping state, scale past the cap without ceiling (Decision 0021).
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { applyHit, countdownLeft, endlessRun, quitRun, stepRun, wonOver, type Run } from '../run';
import { canGoAgain, canGoEndless, victorious, WAVES } from '../waves/waves';
import { ENFORCER } from './enforcer';
import { INVID_WAVES } from './invidWaves';
import { royalHull } from './royal';
import {
	begin,
	hidden,
	killAll,
	nextWave,
	play,
	READY,
	rules,
	rulesFor,
	STILL,
	up,
	world
} from './invidWaves.checks';
import {
	invidHull,
	SCOUT_EDGE,
	scoutAt,
	scoutEdgeClaw,
	scoutEdgeEyes,
	scoutEdgeSpeed,
	stepScout,
	type Scout
} from './scout';
import { at, hunt } from './scout.checks';
import { truckNow } from './truckStep';
import { truckTail } from './trucks';
import { EARTH_WAVES, invidCount, invidEdge } from './waveCounts';

/** Every Invid of the eight waves, and the Scouts among them (#4358). */
const ALL = 74;
const SCOUTS = 64;

/** Clears waves 1..8 cleanly on the sim clock and returns the run right as the last is cleared. */
function clearAll(start = hidden(begin())) {
	let run = start;
	let wonEvent = false;
	// Wave 1 -> lull -> Wave 2 -> ... -> Wave 8
	for (let index = 1; index < 8; index++) {
		expect(run.waves!.endless).toBeUndefined();
		run = nextWave(run);
		expect(run.waves!.index).toBe(index);
	}
	expect(up(run)).toHaveLength(invidCount(7));
	// Clear wave 8: should enter 'won' with waves.won === true, not 'quiet'.
	const won = play(killAll(run), 0.1, STILL, ({ waves }) => {
		if (waves?.won) wonEvent = true;
	});
	return { won, wonEvent };
}

describe("Earth's ending after wave 8 (#3411, #4358)", () => {
	it('wins after wave 8 instead of going into a lull, freezes under the stamp, and offers Finish or Endless', () => {
		expect(EARTH_WAVES).toBe(8);
		const start = hidden(begin());
		expect(start.waves!.endless).toBeUndefined();
		const { won, wonEvent } = clearAll(start);
		expect(wonEvent).toBe(true);
		expect(won.waves).toMatchObject({
			index: 7,
			phase: 'won',
			kills: ALL,
			scouts: SCOUTS
		});
		expect(won.waves!.endless).toBeUndefined();
		expect(countdownLeft(won, rules)).toBeNull();
		// Before victoryMs the world still steps; after victoryMs + promptMs the stamp and choices are up.
		expect(victorious(won.waves, rules.waves)).toBe(false);
		const stamped = play(won, (WAVES.victoryMs + WAVES.promptMs) / 1000 + 0.1);
		expect(victorious(stamped.waves, rules.waves)).toBe(true);
		expect(canGoAgain(stamped.waves, rules.waves)).toBe(true);
		expect(canGoEndless(stamped.waves, rules.waves)).toBe(true);
		// The final score summary is computed deterministically in core.
		const summary = wonOver(stamped);
		expect(summary).toMatchObject({
			why: 'won',
			kills: ALL,
			scouts: SCOUTS,
			wave: 8,
			endless: false
		});
		expect(summary!.worth).toBeGreaterThan(ALL * TIERS.grunt);
		expect(summary!.score).toBeGreaterThan(0);
	}, 20_000);

	it('dying before the last wave is beaten ends with endless: false, and quitRun is ignored before endless', () => {
		const start = hidden(begin());
		expect(quitRun(start)).toBe(start);
		const dead = applyHit(start, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
		const { over } = stepRun(dead, STILL, rules);
		expect(over).toMatchObject({ why: 'mia', wave: 1, endless: false });
		const eighth = rulesFor('&at=chase&wave=8');
		const last = applyHit(begin(eighth), { victim: { kind: 'pilot' }, damage: 1 }, eighth).run;
		expect(stepRun(last, STILL, eighth).over).toMatchObject({ wave: 8, endless: false });
	});

	it('stages ?wave=won and ?wave=endless on Earth', () => {
		const wonRules = rulesFor('&at=chase&wave=won');
		const wonStart = begin(wonRules);
		expect(wonStart.waves).toMatchObject({ index: 7, phase: 'won' });
		expect(wonStart.waves!.endless).toBeUndefined();
		expect(up(wonStart)).toHaveLength(0);

		const endlessRules = rulesFor('&at=chase&wave=endless');
		const endlessStart = begin(endlessRules);
		expect(endlessStart.waves).toMatchObject({ index: 8, phase: 'fighting' });
		expect(endlessStart.waves!.endless).toBeDefined();
		expect(up(endlessStart)).toHaveLength(invidCount(8));
	});
});

describe("the finished run's time (#3411)", () => {
	const CITY = { kills: 7, worth: 7 * TIERS.grunt, ms: 240_000 };

	it('is the city and Earth together, and stops at the last Invid of wave 8, however long Victory waits', () => {
		const start = hidden(startRun(rules, { from: 'deck', speed: 0, stages: [], carried: CITY }));
		let run = start;
		for (let wave = 1; wave < 8; wave++) run = nextWave(run);
		expect(run.waves!.index).toBe(7);
		// The step the last one falls on: that clock, and no later one, is the time.
		let took: number | null = null;
		run = play(killAll(run), 0.1, STILL, (step) => {
			if (step.waves?.won) took = step.run.clock + CITY.ms;
		});
		expect(took).not.toBeNull();
		expect(took).toBeGreaterThan(CITY.ms);
		const atOnce = wonOver(run)!;
		expect(atOnce.ms).toBe(took);
		expect(atOnce.kills).toBe(CITY.kills + ALL);
		// The stamp comes down, then somebody makes tea: not a millisecond more, nor a point less.
		const stamped = play(run, (WAVES.victoryMs + WAVES.promptMs) / 1000 + 0.1);
		expect(victorious(stamped.waves, rules.waves)).toBe(true);
		expect(wonOver(stamped)).toEqual(atOnce);
		expect(wonOver(play(stamped, 30))).toEqual(atOnce);
	}, 20_000);
});

describe('going endless from Earth Victory (#3411)', () => {
	it('continues without reload, keeping score, Cyclone, tank, and bought gear, with lull and trucks active', () => {
		const [truck] = rules.trucks!.at;
		const bikeId = rules.drive!.standing![0]!.id;
		const base = begin();
		// Put bike and pilot by a truck, adjust tank level and upgraded tank max (bought at a truck) to verify carry-over.
		const upgradedMax = rules.trucks!.tuning.sizes[1]!;
		const staged: Run = placePilot(
			{
				...base,
				cars: base.cars!.map((c) => (c.id === bikeId ? { ...c, ...truckTail(truck!, 3) } : c)),
				tank: { ...base.tank!, level: 0.42, max: upgradedMax }
			},
			rules,
			{ ...truckTail(truck!, 3, 0.9), y: 0 },
			0
		);
		const { won } = clearAll(staged);
		const stamped = play(won, (WAVES.victoryMs + WAVES.promptMs) / 1000 + 0.1);
		const continued = endlessRun(stamped);
		expect(continued.waves).toMatchObject({
			index: 7,
			phase: 'quiet',
			kills: ALL,
			scouts: SCOUTS
		});
		expect(continued.waves!.endless).toBeDefined();
		// Everything carried over intact.
		expect(continued.tank!.level).toBeCloseTo(0.42, 5);
		expect(continued.tank!.max).toBe(upgradedMax);
		expect(continued.cars!.find((c) => c.id === bikeId)).toEqual(
			staged.cars!.find((c) => c.id === bikeId)
		);
		// The lull counts down and trucks are open for business.
		expect(countdownLeft(continued, rules)).toBe(INVID_WAVES.quietMs / 1000);
		expect(truckNow(play(continued, 2), rules)).toBe(0);
		// Ready calls wave 9 (index 8), the first of endless.
		const wave9 = play(continued, 0.1, READY);
		expect(wave9.waves).toMatchObject({ index: 8, phase: 'fighting' });
		expect(up(wave9)).toHaveLength(invidCount(8));
		// In endless, End run works and reports endless: true.
		const quit = stepRun(quitRun(wave9), STILL, rules);
		expect(quit.over).toMatchObject({ why: 'quit', kills: ALL, wave: 9, endless: true });
	}, 20_000);
});

describe('endless scaling past the cap (#3411, Decision 0021)', () => {
	it('starts edge past the wave-count cap and climbs with no ceiling', () => {
		// Waves 1..9 grow to 16 (indices 0..8); in the #4360 climb Battloid edge starts at wave 17 (index 16).
		expect(invidCount(7)).toBeLessThan(16);
		expect(invidCount(8)).toBe(16);
		for (let i = 0; i <= 15; i++) expect(invidEdge(i), `wave ${i + 1}`).toBe(0);
		expect(invidEdge(16)).toBe(1);
		expect(invidEdge(17)).toBe(2);
		expect(invidEdge(50)).toBeGreaterThan(invidEdge(20));
		// Old endless schedule (`?earthendless=old`) still starts edge at wave 10.
		for (let i = 0; i <= 8; i++) expect(invidEdge(i, 'old'), `old wave ${i + 1}`).toBe(0);
		expect(invidEdge(9, 'old')).toBe(1);
	});

	it('sharpens notice, chase, and strike first (before hulls grow), then raises hulls with no ceiling', () => {
		const baseEyes = scoutEdgeEyes(0);
		const sharpEyes = scoutEdgeEyes(1);
		const maxEyes = scoutEdgeEyes(SCOUT_EDGE.sharpFull);
		expect(sharpEyes.spotMs).toBeLessThan(baseEyes.spotMs);
		expect(maxEyes.spotMs).toBeLessThan(sharpEyes.spotMs);
		expect(sharpEyes.sight.foot).toBeGreaterThan(baseEyes.sight.foot);
		expect(sharpEyes.sight.machine).toBeGreaterThan(baseEyes.sight.machine);
		expect(sharpEyes.cone).toBeGreaterThan(baseEyes.cone);

		const baseSpeed = scoutEdgeSpeed(0);
		const sharpSpeed = scoutEdgeSpeed(1);
		expect(sharpSpeed.chase).toBeGreaterThan(baseSpeed.chase);
		expect(sharpSpeed.turn).toBeGreaterThan(baseSpeed.turn);

		const baseClaw = scoutEdgeClaw(0);
		const sharpClaw = scoutEdgeClaw(1);
		expect(sharpClaw.raiseMs).toBeLessThan(baseClaw.raiseMs);
		expect(sharpClaw.restMs).toBeLessThan(baseClaw.restMs);

		// Hulls stay at base during early edge levels (smarter before tougher), then climb unbounded.
		expect(invidHull(TIERS.grunt, 0)).toBe(TIERS.grunt);
		expect(invidHull(TIERS.grunt, 1)).toBe(TIERS.grunt);
		expect(invidHull(TIERS.grunt, SCOUT_EDGE.hullFrom - 1)).toBe(TIERS.grunt);
		const tough1 = invidHull(TIERS.grunt, SCOUT_EDGE.hullFrom);
		const tough2 = invidHull(TIERS.grunt, SCOUT_EDGE.hullFrom + 5);
		const tough3 = invidHull(TIERS.grunt, SCOUT_EDGE.hullFrom + 20);
		expect(tough1).toBeGreaterThan(TIERS.grunt);
		expect(tough2).toBeGreaterThan(tough1);
		expect(tough3).toBeGreaterThan(tough2);
	});

	it('spawns edged Invid past the cap and counts their tougher hulls in worth', () => {
		// Under the #4360 climb, ground Invid stay base in wave 10 while Battloids scale from wave 17.
		const w10 = begin(rulesFor('&at=chase&wave=10'));
		expect(up(w10).every((s) => !s.edge)).toBe(true);
		const sizes = (kind?: Scout['kind']) =>
			up(w10)
				.filter((s) => s.kind === kind)
				.map((s) => s.health.max);
		expect(sizes('enforcer')).toEqual([ENFORCER.health]);
		expect(new Set(sizes())).toEqual(new Set([TIERS.grunt]));

		const w18 = begin(rulesFor('&at=chase&wave=18'));
		const expectedEdge = invidEdge(17);
		const expectedHull = royalHull('black', expectedEdge);
		expect(expectedEdge).toBe(2);
		expect(expectedHull).toBeGreaterThan(royalHull('black', 0));
		const target = up(w18).find((s) => s.royal?.hue === 'black')!;
		expect(target.edge).toBe(expectedEdge);
		expect(target.health.max).toBe(expectedHull);
		// Killing one tougher Battloid adds its full health.max to waves.worth.
		const killed = applyHit(
			w18,
			{ victim: { kind: 'scout', id: target.id }, damage: expectedHull },
			rulesFor('&at=chase&wave=18')
		).run;
		const stepped = stepRun(killed, STILL, rulesFor('&at=chase&wave=18')).run;
		expect(stepped.waves!.worth).toBe(expectedHull);
	});

	it('in play, an edged Scout spots faster, chases faster, and strikes faster, yet never knows where a hidden player is (Decision 0021)', () => {
		// Face-to-face on open ground: edged Scout spots sooner.
		const quarry = { position: at(0, 35), afoot: true };
		const timeToSpot = (edge: number) => {
			let s = { ...scoutAt(world, { x: 0, z: 0 }, 0, 1), ...(edge ? { edge } : {}) };
			for (let t = 0; t < 120; t++) {
				s = stepScout(s, quarry, world, STEP_MS).scout;
				if (s.alert.state === 'spotted') return t;
			}
			return Infinity;
		};
		expect(timeToSpot(6)).toBeLessThan(timeToSpot(0));

		// Chasing in the open: edged Scout reaches higher speed.
		const runSpeed = (edge: number) => {
			const s = { ...scoutAt(world, { x: -20, z: 0 }, Math.PI / 2, 1), ...(edge ? { edge } : {}) };
			const out = hunt(s, world, 4, at(40, 0));
			return Math.max(...out.steps.map((x) => x.scout.speed));
		};
		expect(runSpeed(6)).toBeGreaterThan(runSpeed(0) + 0.5);

		// Decision 0021: a player out of sight range behind the Scout is NEVER magically known, even at edge 20.
		let blind: Scout = { ...scoutAt(world, { x: 0, z: 0 }, 0, 1), edge: 20 };
		const behind = { position: at(0, -150), afoot: true };
		for (let t = 0; t < 180; t++) blind = stepScout(blind, behind, world, STEP_MS).scout;
		expect(blind.alert.state).toBe('unaware');
		expect(blind.alert.at).toBeNull();
	});
});
